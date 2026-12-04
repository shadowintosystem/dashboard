import crypto from 'crypto';

export interface GiveawayEntrant {
  discordUserId: string;
  userId?: string | null;
  username: string;
}

export function drawGiveawayWinners(
  entries: GiveawayEntrant[],
  winnersCount: number,
  excludeDiscordIds: string[] = []
): GiveawayEntrant[] {
  const safeCount = Math.max(1, Math.floor(winnersCount));
  if (entries.length === 0) return [];

  const excludeSet = new Set(excludeDiscordIds);
  const uniqueMap = new Map<string, GiveawayEntrant>();
  for (const e of entries) {
    if (!uniqueMap.has(e.discordUserId)) {
      uniqueMap.set(e.discordUserId, e);
    }
  }

  const allUnique = Array.from(uniqueMap.values());
  const preferredPool = allUnique.filter((e) => !excludeSet.has(e.discordUserId));
  const pool = preferredPool.length >= safeCount ? [...preferredPool] : [...allUnique];

  // Cryptographically unbiased Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, Math.min(safeCount, pool.length));
}

export function computeGiveawayTimeRemaining(
  endsAtIso: string,
  nowMs: number = Date.now()
): {
  expired: boolean;
  totalSeconds: number;
  labelAr: string;
  labelEn: string;
} {
  const diffMs = new Date(endsAtIso).getTime() - nowMs;
  if (diffMs <= 0) {
    return { expired: true, totalSeconds: 0, labelAr: 'انتهى السحب', labelEn: 'Ended' };
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) {
    return {
      expired: false,
      totalSeconds,
      labelAr: `${days}ي ${hours}س`,
      labelEn: `${days}d ${hours}h`,
    };
  }
  if (hours > 0) {
    return {
      expired: false,
      totalSeconds,
      labelAr: `${hours}س ${minutes}د`,
      labelEn: `${hours}h ${minutes}m`,
    };
  }
  return {
    expired: false,
    totalSeconds,
    labelAr: `${Math.max(1, minutes)} دقيقة`,
    labelEn: `${Math.max(1, minutes)}m`,
  };
}

export type InviteJoinStatus = 'valid' | 'left' | 'fake';

export function computeInviteStats(joins: Array<{ status: InviteJoinStatus }>): {
  total: number;
  valid: number;
  left: number;
  fake: number;
  effective: number;
} {
  let valid = 0;
  let left = 0;
  let fake = 0;
  for (const j of joins) {
    if (j.status === 'valid') valid++;
    else if (j.status === 'left') left++;
    else if (j.status === 'fake') fake++;
  }
  return {
    total: joins.length,
    valid,
    left,
    fake,
    effective: valid,
  };
}

export function detectUsedInviteCode(
  previousUses: Map<string, number>,
  currentInvites: Array<{ code: string; uses: number; inviterDiscordId?: string | null }>
): { code: string; inviterDiscordId?: string | null } | null {
  for (const inv of currentInvites) {
    const prev = previousUses.get(inv.code) ?? 0;
    if (inv.uses > prev) {
      return { code: inv.code, inviterDiscordId: inv.inviterDiscordId };
    }
  }
  return null;
}
