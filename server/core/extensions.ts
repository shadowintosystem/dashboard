import { getBadgeRarityMeta } from './progression';

export type CustomCommandMatchType = 'exact' | 'starts_with' | 'contains';

export interface CustomCommandRecord {
  id: string;
  triggerText: string;
  matchType: CustomCommandMatchType;
  title: string;
  responseBody: string;
  useComponentsV2: boolean;
  cooldownSeconds: number;
  enabled: boolean;
}

export interface CustomCommandMatchResult {
  matched: boolean;
  command?: CustomCommandRecord;
  cooldownBlocked?: boolean;
  retryAfterSeconds?: number;
}

const MATCH_PRIORITY: Record<CustomCommandMatchType, number> = {
  exact: 3,
  starts_with: 2,
  contains: 1,
};

export function matchCustomCommand(
  commands: CustomCommandRecord[],
  rawContent: string,
  lastTriggeredByCommandId: Map<string, number>,
  nowMs: number = Date.now()
): CustomCommandMatchResult {
  const normalized = rawContent.trim().toLowerCase();
  if (!normalized) return { matched: false };

  const candidates = commands
    .filter((cmd) => cmd.enabled && cmd.triggerText.trim().length > 0)
    .sort((a, b) => MATCH_PRIORITY[b.matchType] - MATCH_PRIORITY[a.matchType]);

  for (const cmd of candidates) {
    const trigger = cmd.triggerText.trim().toLowerCase();
    let isMatch = false;
    if (cmd.matchType === 'exact') {
      isMatch = normalized === trigger;
    } else if (cmd.matchType === 'starts_with') {
      isMatch = normalized === trigger || normalized.startsWith(`${trigger} `);
    } else if (cmd.matchType === 'contains') {
      isMatch = normalized.includes(trigger);
    }

    if (!isMatch) continue;

    const cooldownMs = Math.max(0, cmd.cooldownSeconds) * 1000;
    const lastTs = lastTriggeredByCommandId.get(cmd.id);
    if (cooldownMs > 0 && lastTs !== undefined && nowMs - lastTs < cooldownMs) {
      const retryAfterSeconds = Math.ceil((cooldownMs - (nowMs - lastTs)) / 1000);
      return {
        matched: true,
        command: cmd,
        cooldownBlocked: true,
        retryAfterSeconds,
      };
    }

    return {
      matched: true,
      command: cmd,
      cooldownBlocked: false,
    };
  }

  return { matched: false };
}

export function renderCustomCommandResponse(
  template: string,
  vars: { user: string; server: string; channel: string }
): string {
  return template
    .replace(/\{user\}/gi, vars.user)
    .replace(/\{server\}/gi, vars.server)
    .replace(/\{channel\}/gi, vars.channel);
}

// ============================================================================
// STUDY SQUADS & POMODORO CHALLENGES
// ============================================================================
export type PomodoroMode = '25/5' | '50/10' | '90/15';

export const POMODORO_PRESETS: Record<
  PomodoroMode,
  { focusMinutes: number; breakMinutes: number; xpMultiplier: number }
> = {
  '25/5': { focusMinutes: 25, breakMinutes: 5, xpMultiplier: 1.0 },
  '50/10': { focusMinutes: 50, breakMinutes: 10, xpMultiplier: 1.15 },
  '90/15': { focusMinutes: 90, breakMinutes: 15, xpMultiplier: 1.25 },
};

export function evaluateSquadProgress(loggedMinutes: number, weeklyGoalMinutes: number): {
  percent: number;
  remainingMinutes: number;
  goalReached: boolean;
} {
  const safeGoal = Math.max(60, weeklyGoalMinutes);
  const safeLogged = Math.max(0, loggedMinutes);
  const percent = Math.min(100, Math.round((safeLogged / safeGoal) * 100));
  return {
    percent,
    remainingMinutes: Math.max(0, safeGoal - safeLogged),
    goalReached: safeLogged >= safeGoal,
  };
}

export function calculateSquadContributionXp(minutes: number, mode: PomodoroMode): number {
  if (minutes < 5) return 0; // Anti-spam floor
  const clamped = Math.min(360, Math.floor(minutes));
  const preset = POMODORO_PRESETS[mode] ?? POMODORO_PRESETS['25/5'];
  return Math.round(clamped * 4 * preset.xpMultiplier);
}

// ============================================================================
// AUTO MEMBER NICKNAME PREFIX ON JOIN (𖤍)
// ============================================================================
export const MEMBER_NICKNAME_PREFIX = '𖤍 ';
export const DISCORD_MAX_NICKNAME_LENGTH = 32;

function clampDiscordNickname(value: string, maxUnits: number = DISCORD_MAX_NICKNAME_LENGTH): string {
  let out = '';
  for (const ch of Array.from(value)) {
    if (out.length + ch.length > maxUnits) break;
    out += ch;
  }
  return out.trimEnd();
}

export function formatPrefixedNickname(
  rawName: string,
  prefix: string = MEMBER_NICKNAME_PREFIX
): string {
  const trimmed = (rawName || '').trim().replace(/\s+/g, ' ');
  const base = trimmed || 'Member';
  const symbol = prefix.trim();

  if (
    symbol &&
    (base.startsWith(symbol) ||
      base.startsWith(`(${symbol})`) ||
      base.startsWith(`${symbol}・`))
  ) {
    return clampDiscordNickname(base);
  }

  return clampDiscordNickname(`${prefix}${base}`);
}

// ============================================================================
// WELCOME DM, MULTI-HUB TEMP VOICE, TICKET LIFECYCLE & DISCORD PROFILE SUMMARY
// ============================================================================
export interface TempVoiceCreatorChannelConfig {
  name: string;
  channelId?: string;
  defaultLimit: number;
  categoryName?: string;
}

export function findMatchingCreatorChannel(
  creatorChannels: TempVoiceCreatorChannelConfig[],
  channelName: string,
  channelId?: string | null
): TempVoiceCreatorChannelConfig | null {
  const cleanName = (channelName || '').trim().toLowerCase();
  const strippedName = cleanName.replace(/^𖤍[・\s-]*/, '').trim();

  for (const hub of creatorChannels) {
    if (channelId && hub.channelId && hub.channelId.trim() === channelId.trim()) {
      return hub;
    }
    const hubName = (hub.name || '').trim().toLowerCase();
    const hubStripped = hubName.replace(/^𖤍[・\s-]*/, '').trim();
    if (!hubName) continue;
    if (cleanName === hubName || (hubStripped && strippedName === hubStripped)) {
      return hub;
    }
  }
  return null;
}

export function formatWelcomeDmMessage(
  template: string,
  vars: {
    username: string;
    serverName: string;
    memberNumber: number;
  }
): string {
  const base = (template || 'مرحباً {user} في {server}! رقم عضويتك #{memberNumber}.').trim();
  return base
    .replace(/\{user\}|\{username\}/gi, vars.username)
    .replace(/\{server\}/gi, vars.serverName || 'غراب | Ghrab')
    .replace(/\{memberNumber\}|\{count\}/gi, String(vars.memberNumber));
}

export function formatTicketTemplate(
  template: string,
  vars: {
    user: string;
    ticketId: string | number;
    category: string;
    subject: string;
    staff?: string;
  }
): string {
  const base = (
    template ||
    'أهلاً بك {user} في تذكرتك #{ticketId} ({category}). يرجى توضيح طلبك وسيرد عليك الفريق قريباً.'
  ).trim();
  return base
    .replace(/\{user\}/gi, vars.user)
    .replace(/\{ticketId\}|\{number\}/gi, String(vars.ticketId))
    .replace(/\{category\}/gi, vars.category)
    .replace(/\{subject\}/gi, vars.subject)
    .replace(/\{staff\}/gi, vars.staff || 'فريق الدعم');
}

export interface DiscordProfileSummaryInput {
  displayName: string;
  level: number;
  xp: number;
  points?: number;
  messageCount: number;
  studyMinutes: number;
  streakDays: number;
  invitesCount: number;
  medals: Array<{ nameAr: string; name: string; icon?: string; rarity?: string }>;
}

export function buildGeneralProfileSummaryText(p: DiscordProfileSummaryInput): string {
  const hours = (Math.max(0, p.studyMinutes) / 60).toFixed(1);
  const pointsVal = Math.max(0, Math.floor(p.points ?? 0));
  const medalsLine =
    p.medals.length > 0
      ? p.medals
          .slice(0, 8)
          .map((m) => {
            const rarity = getBadgeRarityMeta(m.rarity);
            return `${m.icon || '🏅'} **${m.nameAr || m.name}** ${rarity.discordEmoji} \`${rarity.labelAr}\``;
          })
          .join('\n')
      : 'لا توجد أوسمة بعد';

  return [
    `**العضو:** ${p.displayName}`,
    `**المستوى:** \`Lv.${p.level}\` (${p.xp.toLocaleString()} XP)  •  **النقاط:** \`${pointsVal.toLocaleString()}\``,
    `**الرسائل:** ${p.messageCount}  •  **الدعوات:** ${p.invitesCount}`,
    `**ساعات الدراسة:** ${hours} ساعة (${p.streakDays} يوم متواصل)`,
    `**الأوسمة (${p.medals.length}):**\n${medalsLine}`,
  ].join('\n');
}


