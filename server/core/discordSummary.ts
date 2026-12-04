/**
 * Pure TTL cache & Discord REST API v10 guild/bot summary normalizer.
 * Decoupled from Express and database drivers so it can be shared between
 * the root server, /dashboard Vercel serverless backend, and unit tests.
 */

export type WelcomeBotStatus = 'connected' | 'connecting' | 'standby_no_token' | 'error';

export interface DiscordRestGuildSnapshot {
  id: string;
  name: string;
  icon: string | null;
  approximate_member_count?: number;
  approximate_presence_count?: number;
}

export interface DiscordRestBotSnapshot {
  status: WelcomeBotStatus;
  botTag: string | null;
  guildCount: number;
  wsPingMs: number | null;
  lastError: string | null;
}

export interface WelcomeServerSummaryPayload {
  server: {
    id: string | null;
    name: string;
    iconUrl: string | null;
    activeMembers: number;
    totalMembers: number;
    activeRatioPercent: number;
  };
  bot: {
    status: WelcomeBotStatus;
    botTag: string | null;
    guildCount: number;
    wsPingMs: number | null;
    lastError: string | null;
  };
  source: 'discord_rest_api' | 'database_fallback';
}

export interface CachedWelcomeServerSummary extends WelcomeServerSummaryPayload {
  cache: {
    hit: boolean;
    cachedAt: string;
    expiresAt: string;
    ttlSeconds: number;
    remainingSeconds: number;
  };
}

export function buildDiscordGuildIconUrl(guildId?: string | null, iconHash?: string | null): string | null {
  if (!guildId || !iconHash) return null;
  const cleanId = guildId.trim();
  const cleanHash = iconHash.trim();
  if (!/^\d{5,32}$/.test(cleanId) || !/^[a-zA-Z0-9_-]{4,128}$/.test(cleanHash)) {
    return null;
  }
  const ext = cleanHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/icons/${cleanId}/${cleanHash}.${ext}?size=256`;
}

export function normalizeWelcomeServerSummary(params: {
  restGuild: DiscordRestGuildSnapshot | null;
  bot: DiscordRestBotSnapshot;
  fallbackServerName: string;
  fallbackActiveMembers: number;
  fallbackTotalMembers: number;
}): WelcomeServerSummaryPayload {
  const fromRest = Boolean(params.restGuild && params.restGuild.name);

  const serverName = fromRest
    ? params.restGuild!.name.trim()
    : (params.fallbackServerName || 'غراب | Ghrab').trim();

  const totalMembers = Math.max(
    0,
    Math.round(
      fromRest && typeof params.restGuild!.approximate_member_count === 'number'
        ? params.restGuild!.approximate_member_count
        : params.fallbackTotalMembers
    )
  );

  const rawActive = Math.max(
    0,
    Math.round(
      fromRest && typeof params.restGuild!.approximate_presence_count === 'number'
        ? params.restGuild!.approximate_presence_count
        : params.fallbackActiveMembers
    )
  );

  const activeMembers = totalMembers > 0 ? Math.min(rawActive, totalMembers) : rawActive;
  const activeRatioPercent =
    totalMembers > 0 ? Math.min(100, Math.round((activeMembers / totalMembers) * 100)) : 0;

  return {
    server: {
      id: fromRest ? params.restGuild!.id : null,
      name: serverName,
      iconUrl: fromRest ? buildDiscordGuildIconUrl(params.restGuild!.id, params.restGuild!.icon) : null,
      activeMembers,
      totalMembers,
      activeRatioPercent,
    },
    bot: {
      status: params.bot.status,
      botTag: params.bot.botTag ?? null,
      guildCount: Math.max(0, Math.round(params.bot.guildCount || 0)),
      wsPingMs: typeof params.bot.wsPingMs === 'number' ? Math.round(params.bot.wsPingMs) : null,
      lastError: params.bot.lastError ?? null,
    },
    source: fromRest ? 'discord_rest_api' : 'database_fallback',
  };
}

interface TtlCacheSlot<T> {
  value: T;
  cachedAtMs: number;
  expiresAtMs: number;
}

export class WelcomeSummaryTtlCache {
  private entries = new Map<string, TtlCacheSlot<WelcomeServerSummaryPayload>>();
  private readonly ttlMs: number;

  constructor(ttlMs: number = 45_000) {
    this.ttlMs = Math.max(1_000, ttlMs);
  }

  public async getOrFetch(
    key: string,
    fetcher: () => Promise<WelcomeServerSummaryPayload>,
    options: { forceRefresh?: boolean; nowMs?: number } = {}
  ): Promise<CachedWelcomeServerSummary> {
    const now = options.nowMs ?? Date.now();
    const ttlSeconds = Math.round(this.ttlMs / 1000);

    if (!options.forceRefresh) {
      const existing = this.entries.get(key);
      if (existing && existing.expiresAtMs > now) {
        return {
          ...existing.value,
          cache: {
            hit: true,
            cachedAt: new Date(existing.cachedAtMs).toISOString(),
            expiresAt: new Date(existing.expiresAtMs).toISOString(),
            ttlSeconds,
            remainingSeconds: Math.max(1, Math.ceil((existing.expiresAtMs - now) / 1000)),
          },
        };
      }
    }

    const fresh = await fetcher();
    const cachedAtMs = options.nowMs ?? Date.now();
    const expiresAtMs = cachedAtMs + this.ttlMs;
    this.entries.set(key, { value: fresh, cachedAtMs, expiresAtMs });

    return {
      ...fresh,
      cache: {
        hit: false,
        cachedAt: new Date(cachedAtMs).toISOString(),
        expiresAt: new Date(expiresAtMs).toISOString(),
        ttlSeconds,
        remainingSeconds: ttlSeconds,
      },
    };
  }

  public invalidate(key?: string): void {
    if (key) {
      this.entries.delete(key);
    } else {
      this.entries.clear();
    }
  }
}
