/**
 * Pure, framework-agnostic DM Notifications Control logic for Ghrab.
 * Shared across the root app, standalone /bot, and standalone /dashboard.
 *
 * Enforces:
 * - Per-guild independent DM settings stored in SQLite (`guild_dm_settings`).
 * - Master Toggle override (`masterEnabled = false` blocks ALL outgoing DMs).
 * - Independent toggles for Giveaways, Announcements, Ticket Open, Ticket Reply,
 *   Ticket Close, and Transcript attachment on Ticket Close.
 * - Safe detection of Discord closed-DM errors (code 50007 / Cannot send messages to this user).
 */

export type DmNotificationCategory =
  | 'giveaways'
  | 'announcements'
  | 'welcome'
  | 'badges'
  | 'ticket_open'
  | 'ticket_reply'
  | 'ticket_close';

export interface GuildDmSettings {
  guildId: string;
  masterEnabled: boolean;
  giveawaysDmEnabled: boolean;
  announcementsDmEnabled: boolean;
  ticketOpenDmEnabled: boolean;
  ticketReplyDmEnabled: boolean;
  ticketCloseDmEnabled: boolean;
  ticketCloseIncludeTranscript: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export const DEFAULT_GUILD_ID = 'default';

export const DEFAULT_GUILD_DM_SETTINGS: Omit<GuildDmSettings, 'guildId'> = {
  masterEnabled: true,
  giveawaysDmEnabled: true,
  announcementsDmEnabled: true,
  ticketOpenDmEnabled: true,
  ticketReplyDmEnabled: true,
  ticketCloseDmEnabled: true,
  ticketCloseIncludeTranscript: true,
  updatedBy: null,
  updatedAt: null,
};

export function normalizeGuildId(raw?: string | null): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return DEFAULT_GUILD_ID;
  if (trimmed === DEFAULT_GUILD_ID) return DEFAULT_GUILD_ID;
  if (/^\d{5,25}$/.test(trimmed)) return trimmed;
  const safe = trimmed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return safe || DEFAULT_GUILD_ID;
}

function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  return fallback;
}

export function normalizeGuildDmSettings(
  raw?: Partial<Record<string, unknown>> | null,
  guildId?: string | null
): GuildDmSettings {
  const src = raw ?? {};
  return {
    guildId: normalizeGuildId(guildId ?? (typeof src.guildId === 'string' ? src.guildId : typeof src.guild_id === 'string' ? src.guild_id : undefined)),
    masterEnabled: toBool(src.masterEnabled ?? src.master_enabled, DEFAULT_GUILD_DM_SETTINGS.masterEnabled),
    giveawaysDmEnabled: toBool(src.giveawaysDmEnabled ?? src.giveaways_dm_enabled, DEFAULT_GUILD_DM_SETTINGS.giveawaysDmEnabled),
    announcementsDmEnabled: toBool(
      src.announcementsDmEnabled ?? src.announcements_dm_enabled,
      DEFAULT_GUILD_DM_SETTINGS.announcementsDmEnabled
    ),
    ticketOpenDmEnabled: toBool(
      src.ticketOpenDmEnabled ?? src.ticket_open_dm_enabled,
      DEFAULT_GUILD_DM_SETTINGS.ticketOpenDmEnabled
    ),
    ticketReplyDmEnabled: toBool(
      src.ticketReplyDmEnabled ?? src.ticket_reply_dm_enabled,
      DEFAULT_GUILD_DM_SETTINGS.ticketReplyDmEnabled
    ),
    ticketCloseDmEnabled: toBool(
      src.ticketCloseDmEnabled ?? src.ticket_close_dm_enabled,
      DEFAULT_GUILD_DM_SETTINGS.ticketCloseDmEnabled
    ),
    ticketCloseIncludeTranscript: toBool(
      src.ticketCloseIncludeTranscript ?? src.ticket_close_include_transcript,
      DEFAULT_GUILD_DM_SETTINGS.ticketCloseIncludeTranscript
    ),
    updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy : typeof src.updated_by === 'string' ? src.updated_by : null,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : typeof src.updated_at === 'string' ? src.updated_at : null,
  };
}

export interface DmDecision {
  allowed: boolean;
  reason: 'allowed' | 'master_disabled' | 'category_disabled';
}

/**
 * Pure decision gate checked before ANY outgoing Discord DM.
 * Master Toggle (`masterEnabled === false`) unconditionally blocks every category.
 */
export function shouldSendDm(settings: GuildDmSettings, category: DmNotificationCategory): DmDecision {
  if (!settings.masterEnabled) {
    return { allowed: false, reason: 'master_disabled' };
  }

  switch (category) {
    case 'giveaways':
      return settings.giveawaysDmEnabled
        ? { allowed: true, reason: 'allowed' }
        : { allowed: false, reason: 'category_disabled' };
    case 'announcements':
      return settings.announcementsDmEnabled
        ? { allowed: true, reason: 'allowed' }
        : { allowed: false, reason: 'category_disabled' };
    case 'ticket_open':
      return settings.ticketOpenDmEnabled
        ? { allowed: true, reason: 'allowed' }
        : { allowed: false, reason: 'category_disabled' };
    case 'ticket_reply':
      return settings.ticketReplyDmEnabled
        ? { allowed: true, reason: 'allowed' }
        : { allowed: false, reason: 'category_disabled' };
    case 'ticket_close':
      return settings.ticketCloseDmEnabled
        ? { allowed: true, reason: 'allowed' }
        : { allowed: false, reason: 'category_disabled' };
    case 'welcome':
    case 'badges':
      return { allowed: true, reason: 'allowed' };
    default:
      return { allowed: false, reason: 'category_disabled' };
  }
}

/**
 * Detects Discord's standard closed-DM error (REST code 50007: Cannot send messages to this user).
 */
export function isDiscordDmClosedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return typeof err === 'string' && /50007|cannot send messages to this user/i.test(err);
  }
  const rec = err as { code?: unknown; rawError?: { code?: unknown }; message?: unknown };
  if (rec.code === 50007 || rec.code === '50007') return true;
  if (rec.rawError && (rec.rawError.code === 50007 || rec.rawError.code === '50007')) return true;
  if (typeof rec.message === 'string' && /50007|cannot send messages to this user/i.test(rec.message)) {
    return true;
  }
  return false;
}

export function buildGiveawayWinnerDmContent(params: {
  guildName: string;
  prize: string;
}): string {
  return [
    `**𖤍・مبروك! فزت في جيفاوي ${params.guildName}**`,
    `الجائزة: **${params.prize.trim()}**`,
    'تواصل مع إدارة السيرفر لاستلام جائزتك.',
  ].join('\n');
}

export function buildAnnouncementDmContent(params: {
  guildName: string;
  title: string;
  body: string;
}): string {
  const cleanBody = params.body.trim().slice(0, 1500);
  return [`**𖤍・إعلان مهم من ${params.guildName}**`, `**${params.title.trim()}**`, cleanBody].join('\n\n');
}

export function buildTicketOpenDmContent(params: {
  guildName: string;
  ticketId: number;
  typeName: string;
  channelId: string;
}): string {
  return [
    `**𖤍・تم فتح تذكرتك رقم #${params.ticketId} في ${params.guildName}**`,
    `النوع: **${params.typeName}**`,
    `روم التذكرة: <#${params.channelId}>`,
    'تم إشعار فريق الدعم وسيتواصل معك أحد المشرفين في أقرب وقت.',
  ].join('\n');
}

export function buildTicketReplyDmContent(params: {
  guildName: string;
  ticketId: number;
  typeName: string;
  channelId: string;
  replierName: string;
  snippet?: string;
  isClaim?: boolean;
}): string {
  const cleanSnippet = (params.snippet ?? '').trim().replace(/\s+/g, ' ').slice(0, 180);
  if (params.isClaim) {
    return [
      `**𖤍・تم استلام تذكرتك #${params.ticketId} في ${params.guildName}**`,
      `النوع: **${params.typeName}**`,
      `المشرف المستلم: **${params.replierName}**`,
      `العودة للتذكرة: <#${params.channelId}>`,
    ].join('\n');
  }
  return [
    `**𖤍・رد جديد على تذكرتك #${params.ticketId} في ${params.guildName}**`,
    `المرسل: **${params.replierName}**`,
    cleanSnippet ? `> ${cleanSnippet}` : null,
    `العودة للتذكرة: <#${params.channelId}>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildTicketCloseDmContent(params: {
  guildName: string;
  ticketId: number;
  typeName: string;
  closedByName: string;
  messageCount: number;
  durationMinutes: number;
  includeTranscript: boolean;
}): string {
  return [
    `**𖤍・تم إغلاق تذكرتك #${params.ticketId} في ${params.guildName}**`,
    `النوع: **${params.typeName}**`,
    `أُغلقت بواسطة: **${params.closedByName}**`,
    `عدد الرسائل: **${params.messageCount}** · المدة: **${params.durationMinutes} دقيقة**`,
    params.includeTranscript
      ? '📎 تجد ملف سجل المحادثة الكامل (Transcript) مرفقاً مع هذه الرسالة.'
      : 'شكراً لتواصلك مع فريق الدعم.',
  ].join('\n');
}
