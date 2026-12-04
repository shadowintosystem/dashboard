import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDb } from '../db/database';
import { isSafeExternalUrl, resolveConfinedPath } from '../core/security';
import {
  decodeAvatarImageBuffer,
  renderWelcomeGif,
  type DecodedAvatarBitmap,
  type WelcomeAnimationStyle,
} from '../core/welcomeGif';
import { realtimeHub } from './realtime';

const ALLOWED_REMOTE_AVATAR_HOSTS = new Set([
  'cdn.discordapp.com',
  'media.discordapp.net',
  'images.discordapp.net',
  'avatars.githubusercontent.com',
]);

const PUBLIC_AISTUDIO_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_FETCH_TIMEOUT_MS = 3000;
const CACHE_MAX_ENTRIES = 32;
const CACHE_TTL_MS = 5 * 60 * 1000;

export type ValidatedAvatarSource =
  | { kind: 'local'; filePath: string; normalizedUrl: string }
  | { kind: 'remote'; url: string }
  | { kind: 'invalid'; reason: string };

export interface WelcomeConfigState {
  enabled: boolean;
  animatedGif: boolean;
  channelName: string;
  headline: string;
  messageTemplate: string;
  dmEnabled: boolean;
  dmTitle: string;
  dmMessageTemplate: string;
  animationStyle: WelcomeAnimationStyle;
}

export interface RenderWelcomeCardInput {
  username: string;
  memberNumber: number;
  headline?: string;
  inviterName?: string | null;
  animationStyle?: WelcomeAnimationStyle;
  avatarUrl?: string | null;
  avatarDataUrl?: string | null;
  avatarBitmapOverride?: DecodedAvatarBitmap | null;
  staticMode?: boolean;
}

export interface RenderedWelcomeCard {
  buffer: Buffer;
  fileName: string;
  width: number;
  height: number;
  frameCount: number;
  bytes: number;
  renderMs: number;
  avatarLoaded: boolean;
  animationStyle: WelcomeAnimationStyle;
  cacheHit: boolean;
}

export interface WelcomeDispatchRecord {
  id: string;
  userId: string | null;
  discordUserId: string | null;
  username: string;
  memberNumber: number;
  inviterName: string | null;
  avatarUrl: string | null;
  avatarLoaded: boolean;
  animationStyle: WelcomeAnimationStyle;
  channelName: string;
  deliveryMode: 'discord_live' | 'simulated' | 'slash_preview';
  status: 'sent' | 'rendered' | 'skipped' | 'failed';
  gifBytes: number;
  frameCount: number;
  renderMs: number;
  errorMessage: string | null;
  createdAt: string;
}

export function validateWelcomeAvatarSource(rawUrl?: string | null): ValidatedAvatarSource {
  if (!rawUrl || !rawUrl.trim()) return { kind: 'invalid', reason: 'Empty avatar source' };
  const trimmed = rawUrl.trim();
  if (trimmed.length > 512) return { kind: 'invalid', reason: 'Avatar URL exceeds maximum length' };

  if (trimmed.startsWith('/assets/aistudio/')) {
    const relativeName = trimmed.slice('/assets/aistudio/'.length);
    if (!/\.(png|jpe?g)$/i.test(relativeName)) {
      return { kind: 'invalid', reason: 'Only PNG and JPEG local avatars are permitted' };
    }
    const confined = resolveConfinedPath(PUBLIC_AISTUDIO_DIR, relativeName);
    if (!confined) return { kind: 'invalid', reason: 'Invalid local asset path' };
    return { kind: 'local', filePath: confined, normalizedUrl: `/assets/aistudio/${path.basename(confined)}` };
  }

  if (!isSafeExternalUrl(trimmed)) return { kind: 'invalid', reason: 'Unsafe or non-public URL blocked' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return { kind: 'invalid', reason: 'Only HTTPS remote avatar URLs are allowed' };
    if (!ALLOWED_REMOTE_AVATAR_HOSTS.has(parsed.hostname.toLowerCase())) {
      return { kind: 'invalid', reason: `Host "${parsed.hostname}" is not on the trusted avatar allowlist` };
    }
    return { kind: 'remote', url: parsed.toString() };
  } catch {
    return { kind: 'invalid', reason: 'Malformed avatar URL' };
  }
}

export function decodeSafeAvatarDataUrl(dataUrl?: string | null): DecodedAvatarBitmap | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const b64 = match[2];
  const approxBytes = Math.floor((b64.length * 3) / 4);
  if (approxBytes <= 0 || approxBytes > MAX_AVATAR_BYTES) return null;
  try {
    const raw = Buffer.from(b64, 'base64');
    if (raw.length > MAX_AVATAR_BYTES) return null;
    return decodeAvatarImageBuffer(raw);
  } catch {
    return null;
  }
}

async function readStreamCapped(response: globalThis.Response, maxBytes: number): Promise<Buffer | null> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return null;
        }
        chunks.push(value);
      }
    }
  } catch {
    return null;
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
}

export async function fetchValidatedAvatarBitmap(avatarUrl?: string | null): Promise<DecodedAvatarBitmap | null> {
  const validated = validateWelcomeAvatarSource(avatarUrl);
  if (validated.kind === 'invalid') return null;

  if (validated.kind === 'local') {
    try {
      const stat = await fs.promises.stat(validated.filePath);
      if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_AVATAR_BYTES) return null;
      const buf = await fs.promises.readFile(validated.filePath);
      return decodeAvatarImageBuffer(buf);
    } catch {
      return null;
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AVATAR_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(validated.url, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: { Accept: 'image/png,image/jpeg;q=0.9', 'User-Agent': 'Ghrab-Dashboard/1.0' },
      });
      if (!res.ok) return null;
      const buf = await readStreamCapped(res, MAX_AVATAR_BYTES);
      if (!buf) return null;
      return decodeAvatarImageBuffer(buf);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

export function sanitizeWelcomeStyle(style?: string | null): WelcomeAnimationStyle {
  if (style === 'obsidian_scan' || style === 'raven_embers' || style === 'crimson_pulse') return style;
  return 'crimson_pulse';
}

export function formatWelcomeMessage(
  template: string,
  vars: {
    mention: string;
    username: string;
    memberNumber: number;
    serverName?: string;
    inviterName?: string | null;
  }
): string {
  const base = (template || 'مرحباً {user} في مجتمع غراب!')
    .replace(/\{user\}/gi, vars.mention)
    .replace(/\{username\}/gi, vars.username)
    .replace(/\{memberNumber\}|\{count\}/gi, `#${vars.memberNumber}`)
    .replace(/\{server\}/gi, vars.serverName || 'غراب | Ghrab')
    .replace(/\{inviter\}/gi, vars.inviterName || '');

  const countLine = `العضو رقم **#${vars.memberNumber}**`;
  const inviteLine = vars.inviterName ? `\nتمت دعوته بواسطة: **${vars.inviterName}**` : '';
  return `${base}\n${countLine}${inviteLine}`;
}

class DashboardWelcomeCardService {
  private cache = new Map<string, { result: RenderedWelcomeCard; expiresAt: number }>();

  public async getConfig(): Promise<WelcomeConfigState> {
    const db = await getDb();
    const systemsRow = await db.get<{ value_json: string }>("SELECT value_json FROM guild_config WHERE key = 'systems'");
    const welcomeRow = await db.get<{ value_json: string }>("SELECT value_json FROM guild_config WHERE key = 'welcome'");

    const systems = systemsRow ? (JSON.parse(systemsRow.value_json) as Record<string, boolean>) : {};
    const raw = welcomeRow ? (JSON.parse(welcomeRow.value_json) as Record<string, unknown>) : {};

    return {
      enabled: systems.welcome !== false && raw.enabled !== false,
      animatedGif: raw.animatedGif !== false,
      channelName: typeof raw.channelName === 'string' && raw.channelName.trim() ? raw.channelName.trim() : '𖤍・welcome',
      headline: typeof raw.headline === 'string' && raw.headline.trim() ? raw.headline.trim() : 'WELCOME TO GHRAB',
      messageTemplate:
        typeof raw.messageTemplate === 'string' && raw.messageTemplate.trim()
          ? raw.messageTemplate.trim()
          : 'أهلاً {user} في مجتمع غراب! نتمنى لك وقتاً ممتعاً معنا.',
      dmEnabled: raw.dmEnabled !== false,
      dmTitle: typeof raw.dmTitle === 'string' && raw.dmTitle.trim() ? raw.dmTitle.trim() : 'أهلاً بك في غراب | Ghrab',
      dmMessageTemplate:
        typeof raw.dmMessageTemplate === 'string' && raw.dmMessageTemplate.trim()
          ? raw.dmMessageTemplate.trim()
          : 'مرحباً {user} في {server}! رقم عضويتك #{memberNumber}. يسعدنا انضمامك إلينا.',
      animationStyle: sanitizeWelcomeStyle(typeof raw.animationStyle === 'string' ? raw.animationStyle : null),
    };
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public async renderCard(input: RenderWelcomeCardInput): Promise<RenderedWelcomeCard> {
    const cfg = await this.getConfig();
    const style = sanitizeWelcomeStyle(input.animationStyle ?? cfg.animationStyle);
    const staticMode = Boolean(input.staticMode);
    const cacheKey =
      input.avatarDataUrl || input.avatarBitmapOverride
        ? null
        : JSON.stringify([
            input.username.trim().slice(0, 48),
            Math.max(1, Math.round(input.memberNumber || 1)),
            (input.headline || '').trim().slice(0, 48),
            (input.inviterName || '').trim().slice(0, 40),
            style,
            staticMode ? 'static' : 'animated',
            (input.avatarUrl || '').trim().slice(0, 512),
          ]);

    if (cacheKey) {
      const hit = this.cache.get(cacheKey);
      if (hit && hit.expiresAt >= Date.now()) {
        return { ...hit.result, cacheHit: true };
      }
    }

    const started = Date.now();
    let avatarBitmap: DecodedAvatarBitmap | null = input.avatarBitmapOverride ?? null;
    if (!avatarBitmap && input.avatarDataUrl) avatarBitmap = decodeSafeAvatarDataUrl(input.avatarDataUrl);
    if (!avatarBitmap && input.avatarUrl) avatarBitmap = await fetchValidatedAvatarBitmap(input.avatarUrl);

    const rendered = renderWelcomeGif({
      username: input.username || 'Ghrab Member',
      memberNumber: Math.max(1, Math.min(9_999_999, Math.round(input.memberNumber || 1))),
      headline: input.headline || cfg.headline,
      inviterName: input.inviterName ?? null,
      animationStyle: style,
      avatarBitmap,
      staticMode,
    });

    const slug =
      (input.username || 'member')
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24) || 'member';

    const result: RenderedWelcomeCard = {
      buffer: rendered.buffer,
      fileName: `ghrab-welcome-${slug}-${Math.max(1, Math.round(input.memberNumber || 1))}.gif`,
      width: rendered.width,
      height: rendered.height,
      frameCount: rendered.frameCount,
      bytes: rendered.buffer.length,
      renderMs: Math.max(1, Date.now() - started),
      avatarLoaded: rendered.avatarComposited,
      animationStyle: style,
      cacheHit: false,
    };

    if (cacheKey) {
      if (this.cache.size >= CACHE_MAX_ENTRIES) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      this.cache.set(cacheKey, { result, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return result;
  }

  private async persistDispatch(row: Omit<WelcomeDispatchRecord, 'id' | 'createdAt'>): Promise<WelcomeDispatchRecord> {
    const db = await getDb();
    const id = `wd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const createdAt = new Date().toISOString();
    await db.run(
      `INSERT INTO welcome_dispatches (
        id, user_id, discord_user_id, username, member_number, inviter_name,
        avatar_url, avatar_loaded, animation_style, channel_name, delivery_mode,
        status, gif_bytes, frame_count, render_ms, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      row.userId,
      row.discordUserId,
      row.username,
      row.memberNumber,
      row.inviterName,
      row.avatarUrl,
      row.avatarLoaded ? 1 : 0,
      row.animationStyle,
      row.channelName,
      row.deliveryMode,
      row.status,
      row.gifBytes,
      row.frameCount,
      row.renderMs,
      row.errorMessage,
      createdAt
    );

    const record: WelcomeDispatchRecord = { ...row, id, createdAt };
    realtimeHub.broadcast('welcome.dispatched', record);
    return record;
  }

  public async triggerAutomatedDispatch(
    params: {
      userId?: string | null;
      discordUserId?: string | null;
      username: string;
      memberNumber: number;
      headline?: string;
      inviterName?: string | null;
      animationStyle?: WelcomeAnimationStyle;
      avatarUrl?: string | null;
      avatarDataUrl?: string | null;
      deliveryMode?: 'discord_live' | 'simulated' | 'slash_preview';
    },
    liveSender?: (payload: {
      channelName: string;
      content: string;
      buffer: Buffer;
      fileName: string;
    }) => Promise<{ delivered: boolean; channelName?: string; error?: string }>
  ): Promise<{ card: RenderedWelcomeCard; dispatch: WelcomeDispatchRecord; formattedContent: string }> {
    const cfg = await this.getConfig();
    const card = await this.renderCard({
      username: params.username,
      memberNumber: params.memberNumber,
      headline: params.headline || cfg.headline,
      inviterName: params.inviterName ?? null,
      animationStyle: params.animationStyle ?? cfg.animationStyle,
      avatarUrl: params.avatarUrl ?? null,
      avatarDataUrl: params.avatarDataUrl ?? null,
    });

    const formattedContent = formatWelcomeMessage(cfg.messageTemplate, {
      mention: params.discordUserId ? `<@${params.discordUserId}>` : `**${params.username}**`,
      username: params.username,
      memberNumber: params.memberNumber,
      inviterName: params.inviterName ?? null,
    });

    let status: WelcomeDispatchRecord['status'] = 'rendered';
    let deliveryMode: WelcomeDispatchRecord['deliveryMode'] = params.deliveryMode ?? 'simulated';
    let channelName = cfg.channelName;
    let errorMessage: string | null = null;

    if (liveSender) {
      const sent = await liveSender({
        channelName: cfg.channelName,
        content: formattedContent,
        buffer: card.buffer,
        fileName: card.fileName,
      });
      if (sent.delivered) {
        status = 'sent';
        deliveryMode = 'discord_live';
        if (sent.channelName) channelName = sent.channelName;
      } else if (sent.error) {
        errorMessage = sent.error;
      }
    }

    const storedAvatarUrl =
      params.avatarUrl && validateWelcomeAvatarSource(params.avatarUrl).kind !== 'invalid'
        ? params.avatarUrl.trim()
        : null;

    const dispatch = await this.persistDispatch({
      userId: params.userId ?? null,
      discordUserId: params.discordUserId ?? null,
      username: params.username,
      memberNumber: Math.max(1, Math.round(params.memberNumber || 1)),
      inviterName: params.inviterName ?? null,
      avatarUrl: storedAvatarUrl,
      avatarLoaded: card.avatarLoaded,
      animationStyle: card.animationStyle,
      channelName,
      deliveryMode,
      status,
      gifBytes: card.bytes,
      frameCount: card.frameCount,
      renderMs: card.renderMs,
      errorMessage,
    });

    return { card, dispatch, formattedContent };
  }

  public async getDispatchHistory(limit = 20): Promise<WelcomeDispatchRecord[]> {
    const db = await getDb();
    const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));
    const rows = await db.all<Omit<WelcomeDispatchRecord, 'avatarLoaded'> & { avatarLoaded: number }>(
      `SELECT
        id, user_id as userId, discord_user_id as discordUserId,
        username, member_number as memberNumber, inviter_name as inviterName,
        avatar_url as avatarUrl, avatar_loaded as avatarLoaded,
        animation_style as animationStyle, channel_name as channelName,
        delivery_mode as deliveryMode, status, gif_bytes as gifBytes,
        frame_count as frameCount, render_ms as renderMs,
        error_message as errorMessage, created_at as createdAt
      FROM welcome_dispatches
      ORDER BY created_at DESC
      LIMIT ?`,
      safeLimit
    );

    return rows.map((r) => ({ ...r, avatarLoaded: Boolean(r.avatarLoaded) }));
  }

  public async getServiceStats(): Promise<{
    totalDispatches: number;
    liveDiscordSent: number;
    avatarCompositedCount: number;
    avgRenderMs: number;
    cacheEntries: number;
  }> {
    const db = await getDb();
    const row = await db.get<{
      totalDispatches: number;
      liveDiscordSent: number | null;
      avatarCompositedCount: number | null;
      avgRenderMs: number | null;
    }>(`
      SELECT
        COUNT(*) as totalDispatches,
        SUM(CASE WHEN delivery_mode = 'discord_live' AND status = 'sent' THEN 1 ELSE 0 END) as liveDiscordSent,
        SUM(CASE WHEN avatar_loaded = 1 THEN 1 ELSE 0 END) as avatarCompositedCount,
        COALESCE(AVG(NULLIF(render_ms, 0)), 0) as avgRenderMs
      FROM welcome_dispatches
    `);

    return {
      totalDispatches: Number(row?.totalDispatches ?? 0),
      liveDiscordSent: Number(row?.liveDiscordSent ?? 0),
      avatarCompositedCount: Number(row?.avatarCompositedCount ?? 0),
      avgRenderMs: Math.round(Number(row?.avgRenderMs ?? 0)),
      cacheEntries: this.cache.size,
    };
  }
}

export const welcomeCardService = new DashboardWelcomeCardService();
