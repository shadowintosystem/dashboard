/**
 * Direct Discord REST API v10 client for /dashboard (Vercel Serverless).
 * Completely decouples the dashboard from discord.js / in-memory bot client.
 * Features TTL response caching and 429 Retry-After rate-limit protection.
 */

import fs from 'fs';
import path from 'path';
import {
  buildTicketOpenPanelPayload,
  buildTicketRulesPanelPayload,
  type TicketTypeRecord,
} from '../core/tickets';

const DISCORD_API_BASE = 'https://discord.com/api/v10';

function loadDashboardBannerBuffer(): Buffer | null {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'assets', 'banner.jpg'),
    path.resolve(process.cwd(), 'dist', 'assets', 'banner.jpg'),
    path.resolve(process.cwd(), 'assets', 'banner.jpg'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p);
    } catch {
      // try next
    }
  }
  return null;
}

export interface BotRuntimeTelemetry {
  status: 'connected' | 'connecting' | 'standby_no_token' | 'error';
  botTag: string | null;
  guildCount: number;
  wsPingMs: number | null;
  startedAt: string | null;
  lastError: string | null;
  intents: string[];
  source?: 'rest_and_heartbeat' | 'discord_rest' | 'standby';
}

export interface DiscordRestGuild {
  id: string;
  name: string;
  icon: string | null;
  approximate_member_count?: number;
  approximate_presence_count?: number;
  system_channel_id?: string | null;
}

export interface DiscordRestChannel {
  id: string;
  type: number;
  name?: string;
  parent_id?: string | null;
  rate_limit_per_user?: number;
}

export interface DiscordRestRole {
  id: string;
  name: string;
  color: number;
  position: number;
  permissions: string;
  hoist: boolean;
  mentionable: boolean;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_INTENTS = [
  'Guilds',
  'GuildMembers',
  'GuildInvites',
  'GuildMessages',
  'GuildMessageReactions',
  'MessageContent',
  'GuildVoiceStates',
  'GuildModeration',
];

class DiscordRestService {
  private cache = new Map<string, CacheEntry<unknown>>();
  private rateLimitedUntilMs = 0;

  private getBotToken(): string {
    return (process.env.BOT_TOKEN || process.env.DISCORD_BOT_TOKEN || '').trim();
  }

  private getDefaultGuildId(): string {
    return (process.env.DISCORD_GUILD_ID || '').trim();
  }

  private readCache<T>(key: string): T | undefined {
    const hit = this.cache.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt < Date.now()) {
      this.cache.delete(key);
      return undefined;
    }
    return hit.value as T;
  }

  private writeCache<T>(key: string, value: T, ttlMs: number): T {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  public invalidateCache(prefix?: string): void {
    if (!prefix) {
      this.cache.clear();
      return;
    }
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) this.cache.delete(key);
    }
  }

  private async request<T>(
    endpoint: string,
    init: {
      method?: string;
      body?: unknown;
      formData?: FormData;
      auditReason?: string;
      cacheKey?: string;
      cacheTtlMs?: number;
    } = {}
  ): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
    const token = this.getBotToken();
    if (!token) {
      return { ok: false, status: 0, error: 'BOT_TOKEN is not configured.' };
    }

    if (init.cacheKey && (!init.method || init.method === 'GET')) {
      const cached = this.readCache<T>(init.cacheKey);
      if (cached !== undefined) {
        return { ok: true, status: 200, data: cached };
      }
    }

    if (Date.now() < this.rateLimitedUntilMs) {
      const waitSec = Math.ceil((this.rateLimitedUntilMs - Date.now()) / 1000);
      return { ok: false, status: 429, error: `Discord REST rate-limit cooldown (${waitSec}s remaining).` };
    }

    const headers: Record<string, string> = {
      Authorization: `Bot ${token}`,
      'User-Agent': 'Ghrab-Dashboard-REST/1.0',
    };
    if (init.auditReason) {
      headers['X-Audit-Log-Reason'] = encodeURIComponent(init.auditReason.slice(0, 512));
    }

    let body: BodyInit | undefined;
    if (init.formData) {
      body = init.formData;
    } else if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.body);
    }

    try {
      const resp = await fetch(`${DISCORD_API_BASE}${endpoint}`, {
        method: init.method || 'GET',
        headers,
        body,
      });

      if (resp.status === 429) {
        const retryHeader = Number(resp.headers.get('retry-after') || '5');
        const retryMs = Number.isFinite(retryHeader) ? Math.max(1000, Math.min(60_000, retryHeader * 1000)) : 5000;
        this.rateLimitedUntilMs = Date.now() + retryMs;
        return { ok: false, status: 429, error: `Discord REST rate limited. Retry after ${Math.ceil(retryMs / 1000)}s.` };
      }

      if (resp.status === 204) {
        return { ok: true, status: 204 };
      }

      const text = await resp.text();
      let json: unknown;
      try {
        json = text ? JSON.parse(text) : undefined;
      } catch {
        json = undefined;
      }

      if (!resp.ok) {
        const msg =
          typeof json === 'object' && json && 'message' in json
            ? String((json as { message: string }).message)
            : `Discord REST error (${resp.status})`;
        return { ok: false, status: resp.status, error: msg };
      }

      const data = json as T;
      if (init.cacheKey && init.cacheTtlMs && (!init.method || init.method === 'GET')) {
        this.writeCache(init.cacheKey, data, init.cacheTtlMs);
      }
      return { ok: true, status: resp.status, data };
    } catch (err) {
      return {
        ok: false,
        status: 500,
        error: err instanceof Error ? err.message : 'Discord REST network request failed.',
      };
    }
  }

  public async getBotUser(): Promise<{ id: string; username: string; discriminator?: string } | null> {
    const res = await this.request<{ id: string; username: string; discriminator?: string }>('/users/@me', {
      cacheKey: 'discord:bot_user',
      cacheTtlMs: 60_000,
    });
    return res.ok && res.data ? res.data : null;
  }

  public async getBotGuilds(): Promise<Array<{ id: string; name: string; icon: string | null }>> {
    const res = await this.request<Array<{ id: string; name: string; icon: string | null }>>('/users/@me/guilds', {
      cacheKey: 'discord:bot_guilds',
      cacheTtlMs: 45_000,
    });
    return res.ok && res.data ? res.data : [];
  }

  public async resolveGuildId(override?: string): Promise<string | null> {
    const direct = (override || this.getDefaultGuildId()).trim();
    if (direct) return direct;
    const guilds = await this.getBotGuilds();
    return guilds[0]?.id ?? null;
  }

  public async getGuild(guildId?: string): Promise<DiscordRestGuild | null> {
    const id = await this.resolveGuildId(guildId);
    if (!id) return null;
    const res = await this.request<DiscordRestGuild>(`/guilds/${id}?with_counts=true`, {
      cacheKey: `discord:guild:${id}`,
      cacheTtlMs: 45_000,
    });
    return res.ok && res.data ? res.data : null;
  }

  public async getGuildChannels(guildId?: string): Promise<DiscordRestChannel[]> {
    const id = await this.resolveGuildId(guildId);
    if (!id) return [];
    const res = await this.request<DiscordRestChannel[]>(`/guilds/${id}/channels`, {
      cacheKey: `discord:channels:${id}`,
      cacheTtlMs: 45_000,
    });
    return res.ok && res.data ? res.data : [];
  }

  public async getGuildRoles(guildId?: string): Promise<DiscordRestRole[]> {
    const id = await this.resolveGuildId(guildId);
    if (!id) return [];
    const res = await this.request<DiscordRestRole[]>(`/guilds/${id}/roles`, {
      cacheKey: `discord:roles:${id}`,
      cacheTtlMs: 45_000,
    });
    return res.ok && res.data ? res.data : [];
  }

  private async findTextChannel(channelName: string, guildId?: string): Promise<DiscordRestChannel | null> {
    const channels = await this.getGuildChannels(guildId);
    const normalized = channelName.toLowerCase().replace('𖤍・', '').trim();
    const textChannels = channels.filter((c) => c.type === 0 || c.type === 5);

    const exact = textChannels.find((c) => (c.name || '').toLowerCase() === channelName.toLowerCase());
    if (exact) return exact;

    const partial = textChannels.find((c) => (c.name || '').toLowerCase().includes(normalized || 'welcome'));
    if (partial) return partial;

    const guild = await this.getGuild(guildId);
    if (guild?.system_channel_id) {
      return textChannels.find((c) => c.id === guild.system_channel_id) ?? null;
    }
    return null;
  }

  /**
   * Resolves bot status purely via Discord REST API + shared DB heartbeat from /bot.
   */
  public async getBotTelemetry(heartbeatFromDb?: Partial<BotRuntimeTelemetry> & { updatedAt?: string } | null): Promise<BotRuntimeTelemetry> {
    const token = this.getBotToken();
    const heartbeatFresh =
      heartbeatFromDb?.updatedAt &&
      Date.now() - new Date(heartbeatFromDb.updatedAt).getTime() < 90_000 &&
      heartbeatFromDb.status === 'connected';

    if (!token) {
      if (heartbeatFresh) {
        return {
          status: 'connected',
          botTag: heartbeatFromDb.botTag ?? null,
          guildCount: heartbeatFromDb.guildCount ?? 0,
          wsPingMs: heartbeatFromDb.wsPingMs ?? null,
          startedAt: heartbeatFromDb.startedAt ?? null,
          lastError: null,
          intents: heartbeatFromDb.intents ?? DEFAULT_INTENTS,
          source: 'rest_and_heartbeat',
        };
      }
      return {
        status: 'standby_no_token',
        botTag: heartbeatFromDb?.botTag ?? null,
        guildCount: heartbeatFromDb?.guildCount ?? 0,
        wsPingMs: null,
        startedAt: heartbeatFromDb?.startedAt ?? null,
        lastError: null,
        intents: DEFAULT_INTENTS,
        source: 'standby',
      };
    }

    const [botUser, guilds] = await Promise.all([this.getBotUser(), this.getBotGuilds()]);
    if (!botUser) {
      return {
        status: heartbeatFresh ? 'connected' : 'error',
        botTag: heartbeatFromDb?.botTag ?? null,
        guildCount: heartbeatFromDb?.guildCount ?? 0,
        wsPingMs: heartbeatFromDb?.wsPingMs ?? null,
        startedAt: heartbeatFromDb?.startedAt ?? null,
        lastError: heartbeatFresh ? null : 'Unable to reach Discord REST API with current BOT_TOKEN.',
        intents: DEFAULT_INTENTS,
        source: heartbeatFresh ? 'rest_and_heartbeat' : 'discord_rest',
      };
    }

    const tag =
      botUser.discriminator && botUser.discriminator !== '0'
        ? `${botUser.username}#${botUser.discriminator}`
        : botUser.username;

    return {
      status: 'connected',
      botTag: heartbeatFromDb?.botTag || tag,
      guildCount: guilds.length || heartbeatFromDb?.guildCount || 0,
      wsPingMs: heartbeatFresh ? (heartbeatFromDb?.wsPingMs ?? null) : null,
      startedAt: heartbeatFromDb?.startedAt ?? null,
      lastError: null,
      intents: heartbeatFromDb?.intents ?? DEFAULT_INTENTS,
      source: heartbeatFresh ? 'rest_and_heartbeat' : 'discord_rest',
    };
  }

  public async kickMemberInLiveGuild(
    discordUserId: string,
    reason: string
  ): Promise<{ executedLive: boolean; error?: string }> {
    const guildId = await this.resolveGuildId();
    if (!guildId || !this.getBotToken()) return { executedLive: false };
    const res = await this.request(`/guilds/${guildId}/members/${encodeURIComponent(discordUserId)}`, {
      method: 'DELETE',
      auditReason: reason,
    });
    return res.ok ? { executedLive: true } : { executedLive: false, error: res.error };
  }

  public async clearChannelMessagesInLiveGuild(
    channelName: string,
    count: number
  ): Promise<{ executedLive: boolean; deletedCount?: number; error?: string }> {
    if (!this.getBotToken()) return { executedLive: false };
    const channel = await this.findTextChannel(channelName);
    if (!channel) return { executedLive: false, error: `Channel "${channelName}" not found in Discord guild.` };

    const limit = Math.min(100, Math.max(1, Math.round(count)));
    const msgRes = await this.request<Array<{ id: string; timestamp: string }>>(
      `/channels/${channel.id}/messages?limit=${limit}`
    );
    if (!msgRes.ok || !msgRes.data) {
      return { executedLive: false, error: msgRes.error };
    }

    const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const recentIds = msgRes.data
      .filter((m) => new Date(m.timestamp).getTime() > fourteenDaysAgo)
      .map((m) => m.id);

    if (recentIds.length === 0) {
      return { executedLive: true, deletedCount: 0 };
    }
    if (recentIds.length === 1) {
      const del = await this.request(`/channels/${channel.id}/messages/${recentIds[0]}`, {
        method: 'DELETE',
        auditReason: 'Ghrab Quick Actions Clear Chat',
      });
      return del.ok ? { executedLive: true, deletedCount: 1 } : { executedLive: false, error: del.error };
    }

    const bulk = await this.request(`/channels/${channel.id}/messages/bulk-delete`, {
      method: 'POST',
      body: { messages: recentIds },
      auditReason: 'Ghrab Quick Actions Clear Chat',
    });
    return bulk.ok ? { executedLive: true, deletedCount: recentIds.length } : { executedLive: false, error: bulk.error };
  }

  public async setChannelSlowModeInLiveGuild(
    channelName: string,
    delaySeconds: number
  ): Promise<{ executedLive: boolean; error?: string }> {
    if (!this.getBotToken()) return { executedLive: false };
    const channel = await this.findTextChannel(channelName);
    if (!channel) return { executedLive: false, error: `Channel "${channelName}" not found in Discord guild.` };

    const res = await this.request(`/channels/${channel.id}`, {
      method: 'PATCH',
      body: { rate_limit_per_user: Math.max(0, Math.min(21600, Math.round(delaySeconds))) },
      auditReason: 'Ghrab Quick Actions Slow Mode toggle',
    });
    if (res.ok) this.invalidateCache('discord:channels:');
    return res.ok ? { executedLive: true } : { executedLive: false, error: res.error };
  }

  public async sendWelcomeCardToLiveGuild(payload: {
    channelName: string;
    content: string;
    buffer: Buffer;
    fileName: string;
  }): Promise<{ delivered: boolean; channelName?: string; error?: string }> {
    if (!this.getBotToken()) return { delivered: false };
    const channel = await this.findTextChannel(payload.channelName);
    if (!channel) {
      return { delivered: false, error: `No sendable channel matching "${payload.channelName}" found in guild.` };
    }

    const form = new FormData();
    form.append(
      'payload_json',
      JSON.stringify({
        content: payload.content,
        attachments: [{ id: 0, filename: payload.fileName }],
      })
    );
    form.append('files[0]', new Blob([new Uint8Array(payload.buffer)], { type: 'image/gif' }), payload.fileName);

    const res = await this.request(`/channels/${channel.id}/messages`, {
      method: 'POST',
      formData: form,
    });
    return res.ok
      ? { delivered: true, channelName: channel.name || payload.channelName }
      : { delivered: false, error: res.error };
  }

  public async sendDirectMessage(
    discordUserId: string,
    content: string
  ): Promise<{ sent: boolean; error?: string }> {
    if (!this.getBotToken() || !/^\d{15,22}$/.test(discordUserId)) {
      return { sent: false };
    }
    const dmCh = await this.request<{ id: string }>('/users/@me/channels', {
      method: 'POST',
      body: { recipient_id: discordUserId },
    });
    if (!dmCh.ok || !dmCh.data?.id) {
      return { sent: false, error: dmCh.error };
    }
    const msg = await this.request(`/channels/${dmCh.data.id}/messages`, {
      method: 'POST',
      body: { content: content.slice(0, 1950) },
    });
    return msg.ok ? { sent: true } : { sent: false, error: msg.error };
  }

  public async clearAllSlashCommands(): Promise<{ cleared: boolean; error?: string }> {
    if (!this.getBotToken()) {
      return { cleared: false, error: 'BOT_TOKEN is not configured.' };
    }
    const botUser = await this.getBotUser();
    if (!botUser?.id) {
      return { cleared: false, error: 'Unable to resolve bot application ID.' };
    }
    const globalRes = await this.request(`/applications/${botUser.id}/commands`, {
      method: 'PUT',
      body: [],
    });
    const guildId = await this.resolveGuildId();
    if (guildId) {
      await this.request(`/applications/${botUser.id}/guilds/${guildId}/commands`, {
        method: 'PUT',
        body: [],
      });
    }
    return globalRes.ok ? { cleared: true } : { cleared: false, error: globalRes.error };
  }

  public async deployDiscordPanel(opts: {
    panelType: 'profile_panel' | 'voice_control_panel' | 'ticket_panel';
    channelIdOrName: string;
    title?: string;
    body?: string;
    ticketTypes?: Array<{ id: string; name: string; description: string }>;
  }): Promise<{ sent: boolean; channelName?: string; error?: string }> {
    if (!this.getBotToken()) {
      return { sent: false, error: 'BOT_TOKEN is not configured.' };
    }
    const channels = await this.getGuildChannels();
    const target = opts.channelIdOrName.trim();
    const channel =
      channels.find((c) => c.id === target && (c.type === 0 || c.type === 5)) ||
      (await this.findTextChannel(target));
    if (!channel) {
      return { sent: false, error: `Text channel "${target}" not found.` };
    }

    let payload: Record<string, unknown>;
    if (opts.panelType === 'profile_panel') {
      payload = {
        embeds: [
          {
            color: 0xdc2626,
            title: opts.title || 'ملفك الشخصي في السيرفر',
            description:
              opts.body ||
              'اضغط على الزر أدناه لعرض ملخص ملفك الشخصي ومستواك وأوسمتك داخل الديسكورد مباشرة.',
            footer: { text: 'Ghrab Profile System' },
          },
        ],
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 1,
                custom_id: 'ghrab_view_profile',
                label: 'عرض بروفايلي | View Profile',
                emoji: { name: '👤' },
              },
            ],
          },
        ],
      };
    } else if (opts.panelType === 'voice_control_panel') {
      payload = {
        embeds: [
          {
            color: 0xdc2626,
            title: opts.title || 'لوحة تحكم الغرف الصوتية المؤقتة',
            description:
              opts.body ||
              'استخدم الأزرار أدناه للتحكم بغرفتك الصوتية المؤقتة: القفل، الفتح، تعديل السعة، تغيير الاسم، أو منع/السماح لأشخاص محددين.',
            footer: { text: 'Ghrab Temporary Voice System' },
          },
        ],
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 4, custom_id: 'tv_lock', label: '🔒 قفل | Lock' },
              { type: 2, style: 3, custom_id: 'tv_unlock', label: '🔓 فتح | Unlock' },
              { type: 2, style: 1, custom_id: 'tv_limit_modal', label: '👥 الحد | Limit' },
              { type: 2, style: 2, custom_id: 'tv_rename_modal', label: '✏️ الاسم | Rename' },
            ],
          },
          {
            type: 1,
            components: [
              { type: 2, style: 4, custom_id: 'tv_block_modal', label: '🚫 منع شخص | Block' },
              { type: 2, style: 3, custom_id: 'tv_allow_modal', label: '✅ سماح لشخص | Allow' },
            ],
          },
        ],
      };
    } else {
      const options = (opts.ticketTypes || []).slice(0, 25).map((t) => ({
        label: t.name.slice(0, 100),
        value: t.id,
        description: (t.description || t.name).slice(0, 100),
      }));
      payload = {
        embeds: [
          {
            color: 0xdc2626,
            title: opts.title || 'لوحة الدعم والتذاكر — غراب',
            description: opts.body || 'اختر نوع التذكرة لفتح قناة دعم خاصة مع الفريق.',
            footer: { text: 'Ghrab Support System' },
          },
        ],
        components:
          options.length > 0
            ? [
                {
                  type: 1,
                  components: [
                    {
                      type: 3,
                      custom_id: 'ticket_panel_select',
                      placeholder: 'اختر نوع التذكرة...',
                      options,
                    },
                  ],
                },
              ]
            : [],
      };
    }

    const res = await this.request(`/channels/${channel.id}/messages`, {
      method: 'POST',
      body: payload,
    });
    return res.ok
      ? { sent: true, channelName: channel.name || target }
      : { sent: false, error: res.error };
  }

  public async deleteMessage(channelId: string, messageId: string): Promise<boolean> {
    if (!this.getBotToken() || !channelId || !messageId) return false;
    const res = await this.request(
      `/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    );
    return res.ok;
  }

  public async sendComponentsV2WithBanner(
    channelId: string,
    payload: { flags: number; components: unknown[] },
    bannerBuffer: Buffer | null
  ): Promise<{ ok: boolean; messageId?: string; error?: string }> {
    if (!this.getBotToken()) {
      return { ok: false, error: 'BOT_TOKEN غير مُعدّ في متغيرات البيئة.' };
    }

    if (bannerBuffer) {
      const form = new FormData();
      form.append(
        'payload_json',
        JSON.stringify({
          flags: payload.flags,
          components: payload.components,
          attachments: [{ id: 0, filename: 'banner.jpg' }],
        })
      );
      form.append('files[0]', new Blob([new Uint8Array(bannerBuffer)], { type: 'image/jpeg' }), 'banner.jpg');

      const res = await this.request<{ id: string }>(`/channels/${encodeURIComponent(channelId)}/messages`, {
        method: 'POST',
        formData: form,
      });
      return res.ok && res.data?.id
        ? { ok: true, messageId: res.data.id }
        : { ok: false, error: res.error || 'فشل إرسال الرسالة عبر Discord REST.' };
    }

    const res = await this.request<{ id: string }>(`/channels/${encodeURIComponent(channelId)}/messages`, {
      method: 'POST',
      body: payload,
    });
    return res.ok && res.data?.id
      ? { ok: true, messageId: res.data.id }
      : { ok: false, error: res.error || 'فشل إرسال الرسالة عبر Discord REST.' };
  }

  public async publishTicketPanels(params: {
    openChannelId: string;
    rulesChannelId: string;
    panelTitle: string;
    panelText: string;
    rulesText: string;
    oldOpenMessageId: string;
    oldRulesMessageId: string;
    types: TicketTypeRecord[];
  }): Promise<{
    open: { ok: boolean; messageId?: string; error?: string };
    rules: { ok: boolean; messageId?: string; error?: string };
  }> {
    const bannerBuf = loadDashboardBannerBuffer();
    const result: {
      open: { ok: boolean; messageId?: string; error?: string };
      rules: { ok: boolean; messageId?: string; error?: string };
    } = {
      open: { ok: false, error: 'لم يتم تحديد روم فتح التيكتات.' },
      rules: { ok: false, error: 'لم يتم تحديد روم قوانين التيكتات.' },
    };

    if (!this.getBotToken()) {
      return {
        open: { ok: false, error: 'BOT_TOKEN غير مُعدّ.' },
        rules: { ok: false, error: 'BOT_TOKEN غير مُعدّ.' },
      };
    }

    if (params.rulesChannelId.trim()) {
      if (params.oldRulesMessageId.trim()) {
        await this.deleteMessage(params.rulesChannelId.trim(), params.oldRulesMessageId.trim()).catch(() => false);
      }
      const rulesPayload = buildTicketRulesPanelPayload({
        text: params.rulesText,
        hasBanner: Boolean(bannerBuf),
      });
      result.rules = await this.sendComponentsV2WithBanner(
        params.rulesChannelId.trim(),
        rulesPayload,
        bannerBuf
      );
    }

    if (params.openChannelId.trim()) {
      if (params.oldOpenMessageId.trim()) {
        await this.deleteMessage(params.openChannelId.trim(), params.oldOpenMessageId.trim()).catch(() => false);
      }
      const openPayload = buildTicketOpenPanelPayload({
        title: params.panelTitle,
        text: params.panelText,
        types: params.types,
        hasBanner: Boolean(bannerBuf),
      });
      result.open = await this.sendComponentsV2WithBanner(
        params.openChannelId.trim(),
        openPayload,
        bannerBuf
      );
    }

    return result;
  }
}

export const discordRest = new DiscordRestService();
