/**
 * Pure, framework-agnostic Tickets System core logic for Ghrab (Arabic RTL).
 * Shared across the root app, standalone /bot, and standalone /dashboard.
 *
 * Covers:
 * - Validation (Unicode-only emoji, channel slug, staff roles, max 25 types)
 * - Permission checks (claim / close authorization)
 * - Discord Components V2 builders (Open Panel, Rules Panel, Ticket Welcome, Close Confirm, Logs)
 * - XSS-safe Dark-Mode RTL HTML Transcript generator (`ticket-<id>.html`)
 */

export const IS_COMPONENTS_V2_FLAG = 1 << 15;
export const TICKET_ACCENT_CRIMSON = 0xb91c1c;
export const TICKET_ACCENT_CLAIMED_GREEN = 0x16a34a;
export const TICKET_ACCENT_CLOSED_SLATE = 0x475569;
export const MAX_TICKET_TYPES = 25;

export const TICKET_SETTING_KEYS = [
  'ticket_open_channel',
  'ticket_rules_channel',
  'ticket_default_category',
  'ticket_panel_title',
  'ticket_panel_text',
  'ticket_rules_text',
] as const;

export type TicketSettingKey = (typeof TICKET_SETTING_KEYS)[number];

export const TICKET_INTERNAL_SETTING_KEYS = [
  'ticket_msg_open',
  'ticket_msg_rules',
  'log_tickets',
] as const;

export const DEFAULT_TICKET_SETTINGS: Record<TicketSettingKey | 'log_tickets' | 'ticket_msg_open' | 'ticket_msg_rules', string> = {
  ticket_open_channel: '',
  ticket_rules_channel: '',
  ticket_default_category: '',
  ticket_panel_title: 'مركز الدعم والتيكتات',
  ticket_panel_text: 'اختر نوع التذكرة المناسب من القائمة المنسدلة أدناه لفتح روم دعم خاص بك مع فريق الإدارة.',
  ticket_rules_text:
    '1. يرجى احترام جميع أعضاء فريق الدعم والالتزام بالهدوء.\n2. يمنع فتح تذكرة بدون سبب واضح أو للتجربة.\n3. يرجى توضيح مشكلتك بالتفصيل وإرفاق الأدلة إن وجدت.\n4. يمنع تكرار المنشن لفريق الدعم؛ سيتم الرد عليك بأقرب وقت.',
  log_tickets: '',
  ticket_msg_open: '',
  ticket_msg_rules: '',
};

export interface TicketTypeRecord {
  id: number;
  name: string;
  emoji: string;
  description: string;
  category_id: string | null;
  staff_roles: string[];
  intro: string;
}

export interface TicketRecord {
  id: number;
  channel_id: string;
  type_id: number | null;
  opener_id: string;
  claimed_by: string | null;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at: string | null;
  closed_by: string | null;
}

export interface TicketMessageExtra {
  files?: Array<{ name: string; url: string; contentType?: string | null }>;
  embeds?: Array<{
    title?: string | null;
    description?: string | null;
    url?: string | null;
    fields?: Array<{ name: string; value: string }>;
  }>;
}

export interface TicketMessageRecord {
  id: string;
  ticket_id: number;
  author_id: string;
  author_name: string;
  content: string;
  extra: string | TicketMessageExtra;
  created_at: string;
  edited: number | boolean;
  deleted: number | boolean;
}

/**
 * Validates that an emoji string is either empty or a valid standard Unicode emoji.
 * Strictly rejects Discord custom emoji syntax (<:name:id> / <a:name:id>) and plain ASCII text.
 */
export function validateUnicodeEmoji(raw?: string | null): { valid: boolean; normalized: string; error?: string } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { valid: true, normalized: '' };

  if (/<a?:[\w~]+:\d+>/i.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'يُسمح بإيموجي Unicode عادي فقط ولا يُسمح بإيموجي السيرفر المخصص.',
    };
  }

  if (trimmed.length > 16 || /[A-Za-z0-9<>]/.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'يرجى إدخال إيموجي Unicode صحيح فقط (مثل 🎫 أو 🛠️).',
    };
  }

  const hasEmoji = /\p{Extended_Pictographic}/u.test(trimmed);
  if (!hasEmoji) {
    return {
      valid: false,
      normalized: '',
      error: 'يرجى إدخال إيموجي Unicode صحيح فقط.',
    };
  }

  return { valid: true, normalized: trimmed };
}

/**
 * Generates a clean Discord-safe channel name: `ticket-<username>`.
 */
export function formatTicketChannelName(username: string): string {
  const cleaned = (username || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\u0600-\u06FF_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `ticket-${cleaned || 'member'}`;
}

export function parseStaffRolesJson(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((v) => String(v).trim()).filter((v) => /^\d{5,25}$/.test(v) || v.length > 0)));
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(new Set(parsed.map((v) => String(v).trim()).filter(Boolean)));
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function canClaimTicket(params: {
  isAdmin: boolean;
  memberRoleIds: string[];
  staffRoles: string[];
}): boolean {
  if (params.isAdmin) return true;
  if (!params.staffRoles.length) return false;
  const set = new Set(params.staffRoles);
  return params.memberRoleIds.some((id) => set.has(id));
}

export function canCloseTicket(params: {
  userId: string;
  openerId: string;
  isAdmin: boolean;
  memberRoleIds: string[];
  staffRoles: string[];
}): boolean {
  if (params.userId === params.openerId) return true;
  return canClaimTicket({
    isAdmin: params.isAdmin,
    memberRoleIds: params.memberRoleIds,
    staffRoles: params.staffRoles,
  });
}

// ============================================================================
// DISCORD COMPONENTS V2 PAYLOAD BUILDERS
// ============================================================================

export function buildTicketRulesPanelPayload(params: {
  text: string;
  hasBanner?: boolean;
}) {
  const inner: unknown[] = [
    {
      type: 10,
      content: `## 📜 قوانين التيكتات\n${params.text.trim() || DEFAULT_TICKET_SETTINGS.ticket_rules_text}`,
    },
  ];

  if (params.hasBanner !== false) {
    inner.push({ type: 14, divider: true, spacing: 1 });
    inner.push({
      type: 12, // MediaGallery
      items: [
        {
          media: { url: 'attachment://banner.jpg' },
        },
      ],
    });
  }

  return {
    flags: IS_COMPONENTS_V2_FLAG,
    components: [
      {
        type: 17, // Container
        accent_color: TICKET_ACCENT_CRIMSON,
        components: inner,
      },
    ],
  };
}

export function buildTicketOpenPanelPayload(params: {
  title: string;
  text: string;
  types: TicketTypeRecord[];
  hasBanner?: boolean;
}) {
  const safeTypes = params.types.slice(0, MAX_TICKET_TYPES);
  const inner: unknown[] = [
    {
      type: 10,
      content: `## 🎫 ${params.title.trim() || DEFAULT_TICKET_SETTINGS.ticket_panel_title}\n${params.text.trim() || DEFAULT_TICKET_SETTINGS.ticket_panel_text}`,
    },
  ];

  if (params.hasBanner !== false) {
    inner.push({ type: 14, divider: true, spacing: 1 });
    inner.push({
      type: 12, // MediaGallery
      items: [
        {
          media: { url: 'attachment://banner.jpg' },
        },
      ],
    });
  }

  if (safeTypes.length > 0) {
    inner.push({ type: 14, divider: true, spacing: 1 });
    inner.push({
      type: 1, // ActionRow
      components: [
        {
          type: 3, // StringSelect
          custom_id: 'tk:open',
          placeholder: 'اختر نوع التذكرة لفتحها...',
          min_values: 1,
          max_values: 1,
          options: safeTypes.map((t) => {
            const option: Record<string, unknown> = {
              label: t.name.slice(0, 100),
              value: String(t.id),
            };
            if (t.description.trim()) {
              option.description = t.description.trim().slice(0, 100);
            }
            const emojiCheck = validateUnicodeEmoji(t.emoji);
            if (emojiCheck.valid && emojiCheck.normalized) {
              option.emoji = { name: emojiCheck.normalized };
            }
            return option;
          }),
        },
      ],
    });
  } else {
    inner.push({ type: 14, divider: true, spacing: 1 });
    inner.push({
      type: 10,
      content: '-# لم يتم إضافة أنواع تذاكر بعد من لوحة التحكم.',
    });
  }

  return {
    flags: IS_COMPONENTS_V2_FLAG,
    components: [
      {
        type: 17,
        accent_color: TICKET_ACCENT_CRIMSON,
        components: inner,
      },
    ],
  };
}

export function buildTicketWelcomePayload(params: {
  ticketId: number;
  typeName: string;
  typeEmoji?: string;
  openerId: string;
  staffRoles: string[];
  intro?: string;
  claimedBy?: string | null;
  hasBanner?: boolean;
}) {
  const isClaimed = Boolean(params.claimedBy);
  const roleMentions = params.staffRoles
    .filter((id) => /^\d{5,25}$/.test(id))
    .map((id) => `<@&${id}>`)
    .join(' ');
  const mentionLine = roleMentions ? `<@${params.openerId}> ${roleMentions}` : `<@${params.openerId}>`;

  const introText =
    params.intro?.trim() ||
    'أهلاً بك في تذكرتك! يرجى كتابة تفاصيل طلبك أو مشكلتك بوضوح وسيقوم فريق الدعم بمساعدتك في أقرب وقت.';

  const emojiPrefix = params.typeEmoji?.trim() ? `${params.typeEmoji.trim()} ` : '🎫 ';
  const statusValue = isClaimed ? `مستلم بواسطة <@${params.claimedBy}>` : 'بانتظار الاستلام';

  const inner: unknown[] = [
    {
      type: 10,
      content: `${mentionLine}\n## ${emojiPrefix}تذكرة #${params.ticketId} — ${params.typeName}\n${introText}`,
    },
    { type: 14, divider: true, spacing: 1 },
    {
      type: 10,
      content: `**صاحب التذكرة:** <@${params.openerId}>\n**الحالة:** ${statusValue}`,
    },
  ];

  if (params.hasBanner !== false) {
    inner.push({ type: 14, divider: true, spacing: 1 });
    inner.push({
      type: 12,
      items: [
        {
          media: { url: 'attachment://banner.jpg' },
        },
      ],
    });
  }

  inner.push({ type: 14, divider: true, spacing: 1 });
  inner.push({
    type: 1,
    components: [
      {
        type: 2,
        style: 3, // Success (Green)
        custom_id: 'tk:claim',
        label: isClaimed ? 'مستلم' : 'استلام',
        emoji: { name: '🙋' },
        disabled: isClaimed,
      },
      {
        type: 2,
        style: 4, // Danger (Red)
        custom_id: 'tk:close',
        label: 'إغلاق',
        emoji: { name: '🔒' },
      },
    ],
  });

  return {
    flags: IS_COMPONENTS_V2_FLAG,
    components: [
      {
        type: 17,
        accent_color: isClaimed ? TICKET_ACCENT_CLAIMED_GREEN : TICKET_ACCENT_CRIMSON,
        components: inner,
      },
    ],
  };
}

export function buildTicketCloseConfirmPayload(ticketId: number) {
  return {
    flags: IS_COMPONENTS_V2_FLAG | (1 << 6), // Components V2 + Ephemeral
    components: [
      {
        type: 17,
        accent_color: TICKET_ACCENT_CRIMSON,
        components: [
          {
            type: 10,
            content: `### 🔒 تأكيد إغلاق التذكرة #${ticketId}\nهل أنت متأكد من إغلاق هذه التذكرة؟ سيتم حفظ نسخة HTML كاملة من المحادثة في سجل التذاكر وحذف الروم خلال 3 ثوانٍ.`,
          },
          { type: 14, divider: true, spacing: 1 },
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 4,
                custom_id: 'tk:close_yes',
                label: 'تأكيد الإغلاق',
              },
              {
                type: 2,
                style: 2,
                custom_id: 'tk:close_no',
                label: 'إلغاء',
              },
            ],
          },
        ],
      },
    ],
  };
}

export function buildTicketLogPayload(params: {
  event: 'open' | 'claim' | 'close';
  ticketId: number;
  typeName: string;
  openerId: string;
  channelId?: string | null;
  claimedBy?: string | null;
  closedBy?: string | null;
  messageCount?: number;
  durationMinutes?: number;
}) {
  if (params.event === 'open') {
    return {
      flags: IS_COMPONENTS_V2_FLAG,
      components: [
        {
          type: 17,
          accent_color: TICKET_ACCENT_CRIMSON,
          components: [
            {
              type: 10,
              content: [
                `### 🎫 تم فتح تذكرة جديدة #${params.ticketId}`,
                `**النوع:** ${params.typeName}`,
                `**صاحب التذكرة:** <@${params.openerId}> (\`${params.openerId}\`)`,
                params.channelId ? `**الروم:** <#${params.channelId}>` : '',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ],
        },
      ],
    };
  }

  if (params.event === 'claim') {
    return {
      flags: IS_COMPONENTS_V2_FLAG,
      components: [
        {
          type: 17,
          accent_color: TICKET_ACCENT_CLAIMED_GREEN,
          components: [
            {
              type: 10,
              content: [
                `### 🙋 تم استلام التذكرة #${params.ticketId}`,
                `**النوع:** ${params.typeName}`,
                `**صاحب التذكرة:** <@${params.openerId}>`,
                `**المستلم:** ${params.claimedBy ? `<@${params.claimedBy}>` : '—'}`,
                params.channelId ? `**الروم:** <#${params.channelId}>` : '',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ],
        },
      ],
    };
  }

  return {
    flags: IS_COMPONENTS_V2_FLAG,
    components: [
      {
        type: 17,
        accent_color: TICKET_ACCENT_CLOSED_SLATE,
        components: [
          {
            type: 10,
            content: [
              `### 🔒 تم إغلاق التذكرة #${params.ticketId}`,
              `**الرقم:** #${params.ticketId}`,
              `**النوع:** ${params.typeName}`,
              `**صاحب التذكرة:** <@${params.openerId}> (\`${params.openerId}\`)`,
              `**المستلم:** ${params.claimedBy ? `<@${params.claimedBy}>` : 'غير مستلمة'}`,
              `**أُغلقت بواسطة:** ${params.closedBy ? `<@${params.closedBy}>` : 'حذف يدوي للروم'}`,
              `**عدد الرسائل:** ${params.messageCount ?? 0}`,
              `**المدة:** ${Math.max(0, Math.round(params.durationMinutes ?? 0))} دقيقة`,
            ].join('\n'),
          },
        ],
      },
    ],
  };
}

// ============================================================================
// RTL DARK-MODE HTML TRANSCRIPT GENERATOR (XSS-SAFE)
// ============================================================================

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeTranscriptUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function computeDurationMinutes(openedAtIso: string, closedAtIso: string): number {
  const start = new Date(openedAtIso).getTime();
  const end = new Date(closedAtIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.max(1, Math.round((end - start) / 60_000));
}

export function renderTicketTranscriptHtml(params: {
  ticket: TicketRecord;
  typeName: string;
  openerLabel?: string;
  claimerLabel?: string;
  closerLabel?: string;
  messages: TicketMessageRecord[];
}): string {
  const closedAt = params.ticket.closed_at || new Date().toISOString();
  const durationMinutes = computeDurationMinutes(params.ticket.opened_at, closedAt);

  const messageCards =
    params.messages.length === 0
      ? '<div class="empty">لا توجد رسائل مسجلة في هذه التذكرة.</div>'
      : params.messages
          .map((m) => {
            let extra: TicketMessageExtra = {};
            if (typeof m.extra === 'string' && m.extra.trim()) {
              try {
                extra = JSON.parse(m.extra) as TicketMessageExtra;
              } catch {
                extra = {};
              }
            } else if (m.extra && typeof m.extra === 'object') {
              extra = m.extra as TicketMessageExtra;
            }

            const isEdited = Boolean(m.edited);
            const isDeleted = Boolean(m.deleted);
            const badges: string[] = [];
            if (isEdited) badges.push('<span class="flag edited">تم التعديل</span>');
            if (isDeleted) badges.push('<span class="flag deleted">تم الحذف</span>');

            const safeContent = escapeHtml(m.content || '').replace(/\n/g, '<br />');

            const embedsHtml = Array.isArray(extra.embeds) && extra.embeds.length > 0
              ? extra.embeds
                  .map((emb) => {
                    const fieldsHtml = Array.isArray(emb.fields)
                      ? emb.fields
                          .map(
                            (f) =>
                              `<div class="embed-field"><strong>${escapeHtml(f.name)}</strong><div>${escapeHtml(f.value).replace(/\n/g, '<br />')}</div></div>`
                          )
                          .join('')
                      : '';
                    return `<div class="embed">${
                      emb.title ? `<div class="embed-title">${escapeHtml(emb.title)}</div>` : ''
                    }${
                      emb.description
                        ? `<div class="embed-desc">${escapeHtml(emb.description).replace(/\n/g, '<br />')}</div>`
                        : ''
                    }${fieldsHtml}</div>`;
                  })
                  .join('')
              : '';

            const filesHtml = Array.isArray(extra.files) && extra.files.length > 0
              ? `<div class="attachments">${extra.files
                  .map((file) => {
                    const safeUrl = sanitizeTranscriptUrl(file.url);
                    const safeName = escapeHtml(file.name || 'مرفق');
                    if (!safeUrl) {
                      return `<span class="att-link">📎 ${safeName}</span>`;
                    }
                    return `<a class="att-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">📎 ${safeName}</a>`;
                  })
                  .join('')}</div>`
              : '';

            const timeLabel = escapeHtml(new Date(m.created_at).toLocaleString('ar-SA'));

            return `<article class="msg ${isDeleted ? 'msg-deleted' : ''}">
  <div class="msg-head">
    <span class="author">${escapeHtml(m.author_name)}</span>
    <span class="author-id">(${escapeHtml(m.author_id)})</span>
    <span class="time">${timeLabel}</span>
    ${badges.join('')}
  </div>
  ${safeContent ? `<div class="msg-body">${safeContent}</div>` : ''}
  ${embedsHtml}
  ${filesHtml}
</article>`;
          })
          .join('\n');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>سجل التذكرة #${params.ticket.id} — ${escapeHtml(params.typeName)}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 18px;
      background: #09090d;
      color: #f4f4f5;
      font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
      line-height: 1.65;
    }
    .wrap { max-width: 920px; margin: 0 auto; }
    .header {
      background: #12121a;
      border: 1px solid #272734;
      border-radius: 14px;
      padding: 20px 24px;
      margin-bottom: 20px;
    }
    .header h1 { margin: 0 0 12px; font-size: 22px; color: #ffffff; }
    .meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 10px 16px;
      font-size: 13px;
      color: #a1a1aa;
    }
    .meta strong { color: #ffffff; display: block; font-size: 14px; }
    .messages { display: flex; flex-direction: column; gap: 12px; }
    .msg {
      background: #12121a;
      border: 1px solid #22222e;
      border-radius: 12px;
      padding: 14px 18px;
    }
    .msg-deleted { opacity: 0.72; border-style: dashed; border-color: #7f1d1d; }
    .msg-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
      font-size: 13px;
    }
    .author { font-weight: 700; color: #ffffff; }
    .author-id { color: #71717a; font-family: monospace; font-size: 12px; }
    .time { color: #a1a1aa; font-size: 12px; margin-right: auto; }
    .flag { font-size: 11px; padding: 2px 8px; border-radius: 6px; font-weight: 600; }
    .flag.edited { background: #3f2e12; color: #fbbf24; }
    .flag.deleted { background: #450a0a; color: #f87171; }
    .msg-body { font-size: 14px; color: #e4e4e7; word-break: break-word; }
    .embed {
      margin-top: 10px;
      background: #181822;
      border: 1px solid #2e2e3d;
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 13px;
    }
    .embed-title { font-weight: 700; color: #ffffff; margin-bottom: 4px; }
    .embed-desc { color: #d4d4d8; }
    .embed-field { margin-top: 8px; padding-top: 8px; border-top: 1px solid #272734; }
    .attachments { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px; }
    .att-link {
      display: inline-block;
      background: #1d1d29;
      border: 1px solid #303040;
      color: #fca5a5;
      text-decoration: none;
      padding: 4px 10px;
      border-radius: 8px;
      font-size: 12px;
    }
    .empty { text-align: center; padding: 40px; color: #71717a; background: #12121a; border-radius: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="header">
      <h1>سجل محادثة التذكرة #${params.ticket.id} — ${escapeHtml(params.typeName)}</h1>
      <div class="meta">
        <div>صاحب التذكرة<strong>${escapeHtml(params.openerLabel || params.ticket.opener_id)}</strong></div>
        <div>المستلم<strong>${escapeHtml(params.claimerLabel || params.ticket.claimed_by || 'غير مستلمة')}</strong></div>
        <div>أُغلقت بواسطة<strong>${escapeHtml(params.closerLabel || params.ticket.closed_by || 'حذف يدوي')}</strong></div>
        <div>عدد الرسائل<strong>${params.messages.length}</strong></div>
        <div>المدة<strong>${durationMinutes} دقيقة</strong></div>
        <div>وقت الفتح<strong>${escapeHtml(new Date(params.ticket.opened_at).toLocaleString('ar-SA'))}</strong></div>
      </div>
    </header>
    <main class="messages">
      ${messageCards}
    </main>
  </div>
</body>
</html>`;
}
