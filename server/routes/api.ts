import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import { getDb, createSnapshotBackup, previewBackupRestore, executeBackupRestore, DEFAULT_CONFIG } from '../db/database';
import {
  ACCESS_PRESETS,
  ALL_PERMISSIONS,
  canManageTargetHierarchy,
  canViewMemberProfile,
  DISCORD_CAPABILITY_KEYS,
  hasPermission,
  isAllowedLocalBannerUrl,
  OWNER_ONLY_PERMISSIONS,
  PAGE_ACCESS_RULES,
  resolveEffectivePermissions,
  resolveVisiblePages,
  type PermissionKey,
  type RoleRecord,
  type UserPermissionOverride,
} from '../core/permissions';
import {
  calculateLevelFromXp,
  calculateStudyXp,
  computeStudyDurationMinutes,
} from '../core/study';
import { evaluateAutoMod, type AutoModRuleConfig } from '../core/automod';
import {
  GRAB_ROLES_BLUEPRINT,
  GRAB_STRUCTURE_BLUEPRINT,
  planIdempotentSetup,
} from '../core/setupBlueprint';
import { assessSecurityThreat, resolveConfinedPath } from '../core/security';
import {
  calculateSquadContributionXp,
  evaluateSquadProgress,
  matchCustomCommand,
  renderCustomCommandResponse,
  type CustomCommandRecord,
  type PomodoroMode,
} from '../core/extensions';
import {
  applyProgressionAdjustment,
  BADGE_RARITIES,
  getBadgeRarityMeta,
  normalizeBadgeRarity,
} from '../core/progression';
import {
  DEFAULT_TICKET_SETTINGS,
  MAX_TICKET_TYPES,
  parseStaffRolesJson,
  TICKET_SETTING_KEYS,
  validateUnicodeEmoji,
  type TicketTypeRecord,
} from '../core/tickets';
import {
  computeGiveawayTimeRemaining,
  computeInviteStats,
  drawGiveawayWinners,
  type InviteJoinStatus,
} from '../core/giveaways';
import type { WelcomeAnimationStyle } from '../core/welcomeGif';
import {
  sanitizeWelcomeStyle,
  validateWelcomeAvatarSource,
  welcomeCardService,
} from '../services/welcomeCardService';
import { DEFAULT_GUILD_DM_SETTINGS, normalizeGuildId } from '../core/dmNotifications';
import { getGuildDmSettings, listAllGuildDmSettings, saveGuildDmSettings } from '../services/dmSettingsStore';
import {
  formatAuditLogEntry,
  validateQuickClearCount,
  validateSlowModeSeconds,
  type AuditCategory,
  type RawAuditLogRow,
} from '../core/auditFormatter';
import {
  buildDiscordAuthUrl,
  claimOrLoginOwner,
  clearSession,
  createSession,
  getOwnerBootstrapStatus,
  requireAnyPermission,
  requireAuth,
  requireOwner,
  requirePermission,
} from '../services/auth';
import { recordAudit } from '../services/audit';
import { realtimeHub } from '../services/realtime';
import { generateStudyPlan, getAiProviderStatus } from '../services/aiProvider';
import { discordRest, type BotRuntimeTelemetry } from '../services/discordRest';
import {
  normalizeWelcomeServerSummary,
  WelcomeSummaryTtlCache,
} from '../core/discordSummary';

export const apiRouter = express.Router();
const welcomeSummaryCache = new WelcomeSummaryTtlCache(45_000);

async function getConfigMap(): Promise<Record<string, unknown>> {
  const db = await getDb();
  const rows = await db.prepare('SELECT key, value_json FROM guild_config').all() as Array<{
    key: string;
    value_json: string;
  }>;
  const result: Record<string, unknown> = { ...DEFAULT_CONFIG };
  for (const r of rows) {
    try {
      result[r.key] = JSON.parse(r.value_json);
    } catch {
      result[r.key] = r.value_json;
    }
  }
  return result;
}


async function getLiveBotTelemetry(): Promise<BotRuntimeTelemetry> {
  try {
    const db = await getDb();
    const row = await db.get<{ value_json: string }>(
      "SELECT value_json FROM guild_config WHERE key = 'bot_runtime_telemetry'"
    );
    const heartbeat = row
      ? (JSON.parse(row.value_json) as Partial<BotRuntimeTelemetry> & { updatedAt?: string })
      : null;
    return await discordRest.getBotTelemetry(heartbeat);
  } catch {
    return await discordRest.getBotTelemetry(null);
  }
}

function serializeAuthUser(req: Request) {
  if (!req.authUser) return null;
  return {
    id: req.authUser.id,
    discordId: req.authUser.discordId,
    username: req.authUser.username,
    displayName: req.authUser.displayName,
    avatarUrl: req.authUser.avatarUrl,
    isOwner: req.authUser.isOwner,
    language: req.authUser.language,
    roles: req.authUser.roles,
    permissions: Array.from(req.authUser.effectivePermissions.granted),
    deniedPermissions: Array.from(req.authUser.effectivePermissions.denied),
    permissionSources: req.authUser.effectivePermissions.sources,
    allowedPages: resolveVisiblePages(req.authUser.effectivePermissions),
    highestHierarchy: req.authUser.effectivePermissions.highestRole?.hierarchy ?? (req.authUser.isOwner ? 100 : 10),
  };
}

// ============================================================================
// 1. HEALTH & REALTIME STREAM
// ============================================================================
apiRouter.get('/health', async (req: Request, res: Response) => {
  const start = performance.now();
  let dbHealthy = false;
  let migrationsCount = 0;
  try {
    const db = await getDb();
    migrationsCount = (await db.prepare('SELECT COUNT(*) as c FROM schema_migrations').get() as { c: number }).c;
    dbHealthy = true;
  } catch {
    dbHealthy = false;
  }
  const dbLatencyMs = Number((performance.now() - start).toFixed(2));
  const canSeeDiagnostics = Boolean(
    req.authUser && hasPermission(req.authUser.effectivePermissions, 'health.view')
  );

  if (!canSeeDiagnostics) {
    res.json({
      status: dbHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const mem = process.memoryUsage();
  res.json({
    status: dbHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      healthy: dbHealthy,
      engine: process.env.DATABASE_URL?.startsWith('libsql://') ? 'Turso / LibSQL' : 'SQLite (LibSQL)',
      latencyMs: dbLatencyMs,
      migrationsApplied: migrationsCount,
    },
    bot: await getLiveBotTelemetry(),
    ai: getAiProviderStatus(),
    realtime: {
      transport: 'SSE',
      connectedClients: realtimeHub.getClientCount(),
    },
    memory: {
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
    },
  });
});

apiRouter.get('/realtime/stream', requireAuth, async (_req: Request, res: Response) => {
  realtimeHub.addClient(res);
});

// ============================================================================
// 2. AUTHENTICATION (Discord OAuth2 + First-Run Owner Claim)
// ============================================================================
apiRouter.get('/auth/me', async (req: Request, res: Response) => {
  res.json({
    user: serializeAuthUser(req),
    bootstrap: await getOwnerBootstrapStatus(),
  });
});

apiRouter.get('/auth/discord/url', async (req: Request, res: Response) => {
  const bootstrap = await getOwnerBootstrapStatus();
  if (!bootstrap.discordOAuthConfigured) {
    res.status(400).json({
      error: 'Discord OAuth2 is not configured yet. Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in environment secrets.',
      callbackUrl: bootstrap.callbackUrl,
    });
    return;
  }
  const originParam = typeof req.query.origin === 'string' ? req.query.origin : undefined;
  const safeOrigin =
    originParam && (originParam.startsWith('https://') || originParam.startsWith('http://localhost'))
      ? originParam
      : undefined;
  const built = buildDiscordAuthUrl(safeOrigin);
  res.json({ url: built.url, redirectUri: built.redirectUri });
});

apiRouter.post('/auth/owner-access', async (req: Request, res: Response) => {
  const schema = z.object({
    password: z.string().min(4).max(128),
    displayName: z.string().min(2).max(60).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid passcode (minimum 8 characters for initial claim).' });
    return;
  }

  const result = await claimOrLoginOwner(parsed.data);
  if (!result.ok || !result.user) {
    res.status(401).json({ error: result.error || 'Authentication failed.' });
    return;
  }

  const token = await createSession(result.user.id, res);
  req.authUser = result.user;

  await recordAudit({
    actorId: result.user.id,
    actorName: result.user.displayName,
    action: result.mode === 'claimed' ? 'auth.owner_bootstrap' : 'auth.owner_signin',
    resourceType: 'session',
    resourceId: result.user.id,
    result: 'success',
  });

  res.json({
    token,
    mode: result.mode,
    user: serializeAuthUser(req),
    bootstrap: await getOwnerBootstrapStatus(),
  });
});

apiRouter.post('/auth/logout', async (req: Request, res: Response) => {
  if (req.authUser) {
    await recordAudit({
      actorId: req.authUser.id,
      actorName: req.authUser.displayName,
      action: 'auth.logout',
      resourceType: 'session',
      resourceId: req.authUser.id,
      result: 'success',
    });
  }
  await clearSession(req.sessionToken, res);
  res.json({ ok: true });
});

// ============================================================================
// 2B. DASHBOARD WELCOME PAGE (Discord REST API + TTL Cache)
// ============================================================================
apiRouter.get(
  '/welcome-summary',
  requireAnyPermission(['overview.view', 'dashboard.view']),
  async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cacheKey = `welcome:${(process.env.DISCORD_GUILD_ID || 'primary').trim()}`;

    try {
      if (forceRefresh) {
        discordRest.invalidateCache('discord:guild:');
        discordRest.invalidateCache('discord:bot_');
      }

      const summary = await welcomeSummaryCache.getOrFetch(
        cacheKey,
        async () => {
          const db = await getDb();
          const config = await getConfigMap();
          const serverCfg = (config.server as { name?: string } | undefined) ?? {};
          const memberStats = (await db
            .prepare(`
              SELECT
                SUM(CASE WHEN is_bot = 0 THEN 1 ELSE 0 END) as totalMembers,
                SUM(CASE WHEN is_bot = 0 AND status = 'online' THEN 1 ELSE 0 END) as onlineMembers
              FROM users
            `)
            .get()) as { totalMembers: number | null; onlineMembers: number | null };

          const [restGuild, botTelemetry] = await Promise.all([
            discordRest.getGuild(),
            getLiveBotTelemetry(),
          ]);

          return normalizeWelcomeServerSummary({
            restGuild,
            bot: {
              status: botTelemetry.status,
              botTag: botTelemetry.botTag,
              guildCount: botTelemetry.guildCount,
              wsPingMs: botTelemetry.wsPingMs,
              lastError: botTelemetry.lastError,
            },
            fallbackServerName: serverCfg.name || 'غراب | Ghrab',
            fallbackActiveMembers: memberStats?.onlineMembers ?? 0,
            fallbackTotalMembers: memberStats?.totalMembers ?? 0,
          });
        },
        { forceRefresh }
      );

      res.json(summary);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load server welcome summary.',
      });
    }
  }
);

// ============================================================================
// 3. GLOBAL CONTROL CENTER OVERVIEW
// ============================================================================
apiRouter.get('/overview', requirePermission('overview.view'), async (req: Request, res: Response) => {
  const db = await getDb();
  const config = await getConfigMap();
  const memberStats = await db
    .prepare(`
      SELECT
        SUM(CASE WHEN is_bot = 0 THEN 1 ELSE 0 END) as totalMembers,
        SUM(CASE WHEN is_bot = 0 AND status = 'online' THEN 1 ELSE 0 END) as onlineMembers,
        SUM(CASE WHEN is_bot = 1 THEN 1 ELSE 0 END) as botAccounts
      FROM users
    `)
    .get() as { totalMembers: number; onlineMembers: number; botAccounts: number };

  const activeStudySessions = (
    await db.prepare("SELECT COUNT(*) as c FROM study_sessions WHERE status IN ('active','paused')").get() as { c: number }
  ).c;
  const openTickets = (
    await db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status != 'closed'").get() as { c: number }
  ).c;
  const activeVoiceRooms = (
    await db.prepare("SELECT COUNT(*) as c FROM temp_voice_rooms WHERE status = 'active'").get() as { c: number }
  ).c;
  const voiceParticipants = (
    await db.prepare("SELECT COALESCE(SUM(active_members_count), 0) as s FROM temp_voice_rooms WHERE status = 'active'").get() as { s: number }
  ).s;
  const openSecurityAlerts = (
    await db.prepare("SELECT COUNT(*) as c FROM security_incidents WHERE status != 'resolved'").get() as { c: number }
  ).c;

  const recentSecurity = await db
    .prepare('SELECT * FROM security_incidents ORDER BY created_at DESC LIMIT 5')
    .all();
  // Audit logs are strictly Owner-Only — never leak audit entries to non-owners via overview
  const recentAudit = req.authUser?.isOwner
    ? await db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 8').all()
    : [];
  const dailyTrend = await db
    .prepare('SELECT * FROM daily_statistics ORDER BY date ASC LIMIT 14')
    .all();

  const systems = (config.systems as Record<string, boolean>) || {};
  const enabledSystems = Object.entries(systems).filter(([, v]) => v).map(([k]) => k);
  const disabledSystems = Object.entries(systems).filter(([, v]) => !v).map(([k]) => k);

  res.json({
    bot: await getLiveBotTelemetry(),
    ai: getAiProviderStatus(),
    maintenanceMode: Boolean(config.maintenanceMode),
    safeMode: Boolean(config.safeMode),
    metrics: {
      totalMembers: memberStats.totalMembers || 0,
      onlineMembers: memberStats.onlineMembers || 0,
      botAccounts: memberStats.botAccounts || 0,
      activeStudySessions,
      openTickets,
      activeVoiceRooms,
      voiceParticipants,
      openSecurityAlerts,
    },
    enabledSystems,
    disabledSystems,
    recentSecurity,
    recentAudit,
    dailyTrend,
  });
});

// ============================================================================
// 4. MEMBERS, PROFILES & HYBRID PERMISSIONS
// ============================================================================
apiRouter.get('/members', requireAuth, async (req: Request, res: Response) => {
  const db = await getDb();
  const canBrowseDirectory = hasPermission(req.authUser!.effectivePermissions, 'members.view');
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const roleFilter = typeof req.query.roleId === 'string' ? req.query.roleId : '';

  const users = await db
    .prepare(`
      SELECT u.id, u.discord_id, u.username, u.display_name, u.avatar_url, u.is_owner, u.is_bot,
             u.status, u.joined_at, u.last_active_at, u.staff_notes,
             p.xp, p.level, COALESCE(p.points, 0) as points, p.message_count, p.voice_minutes, p.study_minutes,
             p.sessions_completed, p.streak_days,
             p.coding_contributions, p.events_attended, p.bio
      FROM users u
      LEFT JOIN member_profiles p ON p.user_id = u.id
      ORDER BY u.is_owner DESC, p.xp DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const userRolesRows = await db
    .prepare(`
      SELECT ur.user_id, r.id as role_id, r.name, r.color_hex, r.hierarchy
      FROM user_roles ur
      INNER JOIN roles r ON r.id = ur.role_id
      ORDER BY r.hierarchy DESC
    `)
    .all() as Array<{ user_id: string; role_id: string; name: string; color_hex: string; hierarchy: number }>;

  const rolesByUser = new Map<string, Array<{ id: string; name: string; colorHex: string; hierarchy: number }>>();
  for (const row of userRolesRows) {
    const arr = rolesByUser.get(row.user_id) ?? [];
    arr.push({ id: row.role_id, name: row.name, colorHex: row.color_hex, hierarchy: row.hierarchy });
    rolesByUser.set(row.user_id, arr);
  }

  const achCounts = await db
    .prepare('SELECT user_id, COUNT(*) as c FROM member_achievements GROUP BY user_id')
    .all() as Array<{ user_id: string; c: number }>;
  const achMap = new Map(achCounts.map((a) => [a.user_id, a.c]));

  const inviteJoinRows = await db
    .prepare('SELECT inviter_user_id, status FROM invite_joins')
    .all() as Array<{ inviter_user_id: string; status: InviteJoinStatus }>;
  const inviteJoinsByInviter = new Map<string, Array<{ status: InviteJoinStatus }>>();
  for (const row of inviteJoinRows) {
    const arr = inviteJoinsByInviter.get(row.inviter_user_id) ?? [];
    arr.push({ status: row.status });
    inviteJoinsByInviter.set(row.inviter_user_id, arr);
  }

  const inviteCodeUsesRows = await db
    .prepare('SELECT inviter_user_id, COALESCE(SUM(uses_count), 0) as uses FROM invite_codes GROUP BY inviter_user_id')
    .all() as Array<{ inviter_user_id: string; uses: number }>;
  const codeUsesMap = new Map(inviteCodeUsesRows.map((r) => [r.inviter_user_id, Number(r.uses || 0)]));

  const canSeeStaffNotes = Boolean(
    req.authUser && hasPermission(req.authUser.effectivePermissions, 'members.manage_roles')
  );

  let enriched = users.map((u) => {
    const lvl = calculateLevelFromXp(Number(u.xp || 0));
    const roles = rolesByUser.get(String(u.id)) ?? [];
    const invStats = computeInviteStats(inviteJoinsByInviter.get(String(u.id)) ?? []);
    const codeUses = codeUsesMap.get(String(u.id)) ?? 0;
    return {
      id: u.id,
      discordId: u.discord_id,
      username: u.username,
      displayName: u.display_name,
      avatarUrl: u.avatar_url,
      isOwner: Boolean(u.is_owner),
      isBot: Boolean(u.is_bot),
      status: u.status,
      joinedAt: u.joined_at,
      lastActiveAt: u.last_active_at,
      staffNotes: canSeeStaffNotes ? u.staff_notes : undefined,
      xp: Number(u.xp || 0),
      level: lvl.level,
      points: Number(u.points || 0),
      levelProgressPercent: lvl.progressPercent,
      messageCount: Number(u.message_count || 0),
      voiceMinutes: Number(u.voice_minutes || 0),
      studyMinutes: Number(u.study_minutes || 0),
      sessionsCompleted: Number(u.sessions_completed || 0),
      streakDays: Number(u.streak_days || 0),
      codingContributions: Number(u.coding_contributions || 0),
      eventsAttended: Number(u.events_attended || 0),
      achievementsCount: achMap.get(String(u.id)) ?? 0,
      invitesCount: Math.max(invStats.effective, codeUses),
      inviteStats: { ...invStats, totalCodeUses: codeUses },
      bio: u.bio || '',
      roles,
    };
  });

  if (!canBrowseDirectory) {
    enriched = enriched.filter((m) => String(m.id) === req.authUser!.id);
  }
  if (search) {
    enriched = enriched.filter(
      (m) =>
        String(m.displayName).toLowerCase().includes(search) ||
        String(m.username).toLowerCase().includes(search)
    );
  }
  if (roleFilter) {
    enriched = enriched.filter((m) => m.roles.some((r) => r.id === roleFilter));
  }

  res.json({ members: enriched, scopedToSelf: !canBrowseDirectory });
});

apiRouter.get('/members/:id', requireAuth, async (req: Request, res: Response) => {
  const db = await getDb();
  const memberId = req.params.id;
  if (
    !canViewMemberProfile({
      viewerId: req.authUser!.id,
      targetMemberId: memberId,
      effective: req.authUser!.effectivePermissions,
    })
  ) {
    res.status(403).json({
      error: 'يمكنك عرض ملفك الشخصي فقط. لا تملك صلاحية استعراض ملفات الأعضاء الآخرين.',
    });
    return;
  }
  const user = await db
    .prepare(`
      SELECT u.*, p.xp, p.level, COALESCE(p.points, 0) as points, p.message_count, p.voice_minutes, p.study_minutes,
             p.sessions_completed, p.streak_days,
             p.coding_contributions, p.events_attended, p.bio
      FROM users u
      LEFT JOIN member_profiles p ON p.user_id = u.id
      WHERE u.id = ?
    `)
    .get(memberId) as Record<string, unknown> | undefined;

  if (!user) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const roles = await db
    .prepare(`
      SELECT r.id, r.name, r.color_hex as colorHex, r.hierarchy
      FROM user_roles ur INNER JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ? ORDER BY r.hierarchy DESC
    `)
    .all(memberId);

  const rawAchievements = (await db
    .prepare(`
      SELECT a.*, ma.unlocked_at as unlockedAt
      FROM member_achievements ma
      INNER JOIN achievements a ON a.id = ma.achievement_id
      WHERE ma.user_id = ?
      ORDER BY ma.unlocked_at DESC
    `)
    .all(memberId)) as Array<Record<string, unknown>>;

  const achievements = rawAchievements.map((a) => {
    const rarity = normalizeBadgeRarity(typeof a.rarity === 'string' ? a.rarity : null);
    return {
      ...a,
      rarity,
      rarityMeta: getBadgeRarityMeta(rarity),
    };
  });

  const recentSessions = await db
    .prepare('SELECT * FROM study_sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT 8')
    .all(memberId);

  const canSeeMod = Boolean(req.authUser && hasPermission(req.authUser.effectivePermissions, 'moderation.view'));
  const moderationHistory = canSeeMod
    ? await db
        .prepare('SELECT * FROM moderation_actions WHERE target_user_id = ? ORDER BY created_at DESC LIMIT 10')
        .all(memberId)
    : [];

  const lvl = calculateLevelFromXp(Number(user.xp || 0));
  const memberJoins = await db
    .prepare('SELECT status FROM invite_joins WHERE inviter_user_id = ?')
    .all(memberId) as Array<{ status: InviteJoinStatus }>;
  const invStats = computeInviteStats(memberJoins);
  const codeUses = (
    await db.prepare('SELECT COALESCE(SUM(uses_count), 0) as s FROM invite_codes WHERE inviter_user_id = ?').get(memberId) as { s: number }
  ).s;
  const invitedByRow = await db
    .prepare(`
      SELECT u.display_name as inviterName, ij.invite_code as inviteCode
      FROM invite_joins ij
      INNER JOIN users u ON u.id = ij.inviter_user_id
      WHERE ij.invited_user_id = ?
      ORDER BY ij.joined_at DESC
      LIMIT 1
    `)
    .get(memberId) as { inviterName: string; inviteCode: string } | undefined;

  res.json({
    profile: {
      id: user.id,
      discordId: user.discord_id,
      username: user.username,
      displayName: user.display_name,
      isOwner: Boolean(user.is_owner),
      isBot: Boolean(user.is_bot),
      status: user.status,
      joinedAt: user.joined_at,
      lastActiveAt: user.last_active_at,
      bio: user.bio || '',
      xp: Number(user.xp || 0),
      level: lvl.level,
      points: Number(user.points || 0),
      currentLevelXp: lvl.currentLevelXp,
      nextLevelXp: lvl.nextLevelXp,
      levelProgressPercent: lvl.progressPercent,
      messageCount: Number(user.message_count || 0),
      voiceMinutes: Number(user.voice_minutes || 0),
      studyMinutes: Number(user.study_minutes || 0),
      sessionsCompleted: Number(user.sessions_completed || 0),
      streakDays: Number(user.streak_days || 0),
      codingContributions: Number(user.coding_contributions || 0),
      eventsAttended: Number(user.events_attended || 0),
      invitesCount: Math.max(invStats.effective, codeUses),
      inviteStats: { ...invStats, totalCodeUses: codeUses },
      invitedBy: invitedByRow ?? null,
      roles,
      achievements,
      recentSessions,
      moderationHistory,
    },
  });
});

apiRouter.post('/members/:id/roles', requirePermission('members.manage_roles'), async (req: Request, res: Response) => {
  const schema = z.object({
    roleId: z.string().min(1),
    mode: z.enum(['assign', 'remove']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid role assignment payload.' });
    return;
  }

  const db = await getDb();
  const targetUser = await db.prepare('SELECT id, display_name, is_owner FROM users WHERE id = ?').get(req.params.id) as
    | { id: string; display_name: string; is_owner: number }
    | undefined;
  const role = await db.prepare('SELECT id, name, hierarchy FROM roles WHERE id = ?').get(parsed.data.roleId) as
    | { id: string; name: string; hierarchy: number }
    | undefined;

  if (!targetUser || !role) {
    res.status(404).json({ error: 'Member or role not found.' });
    return;
  }

  const actorHighest = req.authUser!.effectivePermissions.highestRole?.hierarchy ?? (req.authUser!.isOwner ? 100 : 10);
  const check = canManageTargetHierarchy({
    actorIsOwner: req.authUser!.isOwner,
    actorHighestHierarchy: actorHighest,
    targetHighestHierarchy: role.hierarchy,
  });

  if (!check.allowed) {
    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'role.escalation_blocked',
      resourceType: 'member',
      resourceId: targetUser.id,
      newValue: { roleName: role.name, mode: parsed.data.mode },
      result: 'denied',
    });
    res.status(403).json({ error: check.reason });
    return;
  }

  if (parsed.data.mode === 'assign') {
    await db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, ?)').run(
      targetUser.id,
      role.id,
      new Date().toISOString()
    );
  } else {
    if (targetUser.is_owner && role.id === 'role_owner') {
      res.status(403).json({ error: 'Cannot remove OWNER role from the server owner.' });
      return;
    }
    await db.prepare('DELETE FROM user_roles WHERE user_id = ? AND role_id = ?').run(targetUser.id, role.id);
  }

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: `role.${parsed.data.mode}`,
    resourceType: 'member',
    resourceId: targetUser.id,
    newValue: { roleId: role.id, roleName: role.name, member: targetUser.display_name },
    result: 'success',
  });

  res.json({ ok: true });
});

apiRouter.get('/permissions', requireAnyPermission(['permissions.manage', 'members.view']), async (_req: Request, res: Response) => {
  const db = await getDb();
  const roles = (await db.prepare('SELECT * FROM roles ORDER BY hierarchy DESC').all() as Array<Record<string, unknown>>).map(
    (r) => ({
      id: String(r.id),
      name: String(r.name),
      colorHex: String(r.color_hex),
      hierarchy: Number(r.hierarchy),
      hoist: Boolean(r.hoist),
      mentionable: Boolean(r.mentionable),
      discordPermissions: JSON.parse(String(r.discord_permissions_json || '[]')) as string[],
      dashboardPermissions: JSON.parse(String(r.dashboard_permissions_json || '[]')) as PermissionKey[],
    })
  );

  const rolesById = new Map<string, RoleRecord>(
    roles.map((r) => [
      r.id,
      {
        id: r.id,
        name: r.name,
        hierarchy: r.hierarchy,
        discordPermissions: r.discordPermissions,
        dashboardPermissions: r.dashboardPermissions,
      },
    ])
  );

  const overrides = await db
    .prepare(`
      SELECT up.*, u.display_name as displayName, u.username
      FROM user_permissions up
      INNER JOIN users u ON u.id = up.user_id
      ORDER BY up.updated_at DESC
    `)
    .all() as Array<{
    user_id: string;
    permission: PermissionKey;
    effect: 'allow' | 'deny';
    displayName: string;
    username: string;
  }>;

  const userRows = await db
    .prepare('SELECT id, username, display_name as displayName, is_owner as isOwner, status FROM users WHERE is_bot = 0 ORDER BY is_owner DESC, display_name ASC')
    .all() as Array<{ id: string; username: string; displayName: string; isOwner: number; status: string }>;

  const userRoleRows = await db
    .prepare('SELECT user_id, role_id FROM user_roles')
    .all() as Array<{ user_id: string; role_id: string }>;

  const memberRolesMap = new Map<string, RoleRecord[]>();
  for (const ur of userRoleRows) {
    const rec = rolesById.get(ur.role_id);
    if (!rec) continue;
    const arr = memberRolesMap.get(ur.user_id) ?? [];
    arr.push(rec);
    memberRolesMap.set(ur.user_id, arr);
  }

  const overridesByUser = new Map<string, UserPermissionOverride[]>();
  for (const ov of overrides) {
    const arr = overridesByUser.get(ov.user_id) ?? [];
    arr.push({ permission: ov.permission, effect: ov.effect });
    overridesByUser.set(ov.user_id, arr);
  }

  const membersAccess = userRows.map((u) => {
    const mRoles = memberRolesMap.get(u.id) ?? [];
    const mOverrides = overridesByUser.get(u.id) ?? [];
    const eff = resolveEffectivePermissions({
      isOwner: Boolean(u.isOwner),
      roles: mRoles,
      overrides: mOverrides,
    });
    return {
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      isOwner: Boolean(u.isOwner),
      status: u.status,
      roles: mRoles.map((r) => ({ id: r.id, name: r.name, hierarchy: r.hierarchy })),
      overrides: mOverrides,
      effectivePermissions: Array.from(eff.granted),
      deniedPermissions: Array.from(eff.denied),
      allowedPages: resolveVisiblePages(eff),
    };
  });

  const rolesWithVisibility = roles.map((r) => {
    const eff = resolveEffectivePermissions({
      isOwner: r.id === 'role_owner',
      roles: [rolesById.get(r.id)!],
      overrides: [],
    });
    return {
      ...r,
      allowedPages: resolveVisiblePages(eff),
    };
  });

  res.json({
    allPermissions: ALL_PERMISSIONS,
    ownerOnlyPermissions: Array.from(OWNER_ONLY_PERMISSIONS),
    discordCapabilities: DISCORD_CAPABILITY_KEYS,
    pageRules: PAGE_ACCESS_RULES,
    accessPresets: ACCESS_PRESETS,
    roles: rolesWithVisibility,
    overrides,
    members: membersAccess,
  });
});

apiRouter.put('/permissions/roles/:roleId', requirePermission('permissions.manage'), async (req: Request, res: Response) => {
  const schema = z
    .object({
      dashboardPermissions: z.array(z.string()).optional(),
      discordPermissions: z.array(z.string()).optional(),
    })
    .refine((d) => d.dashboardPermissions !== undefined || d.discordPermissions !== undefined, {
      message: 'Provide dashboardPermissions or discordPermissions.',
    });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid permissions list.' });
    return;
  }

  const db = await getDb();
  const role = await db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.roleId) as
    | {
        id: string;
        name: string;
        hierarchy: number;
        dashboard_permissions_json: string;
        discord_permissions_json: string;
      }
    | undefined;
  if (!role) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }

  const actorHighest = req.authUser!.effectivePermissions.highestRole?.hierarchy ?? (req.authUser!.isOwner ? 100 : 10);
  const check = canManageTargetHierarchy({
    actorIsOwner: req.authUser!.isOwner,
    actorHighestHierarchy: actorHighest,
    targetHighestHierarchy: role.hierarchy,
  });
  if (!check.allowed) {
    res.status(403).json({ error: check.reason });
    return;
  }

  const prevDash = JSON.parse(role.dashboard_permissions_json || '[]') as string[];
  const prevDiscord = JSON.parse(role.discord_permissions_json || '[]') as string[];

  const sanitizedDash =
    parsed.data.dashboardPermissions !== undefined
      ? Array.from(
          new Set(
            parsed.data.dashboardPermissions.filter(
              (p): p is PermissionKey =>
                (ALL_PERMISSIONS as readonly string[]).includes(p) &&
                (!OWNER_ONLY_PERMISSIONS.has(p as PermissionKey) || role.id === 'role_owner')
            )
          )
        )
      : prevDash;

  const sanitizedDiscord =
    parsed.data.discordPermissions !== undefined
      ? Array.from(
          new Set(
            parsed.data.discordPermissions.filter(
              (dp) =>
                (DISCORD_CAPABILITY_KEYS as readonly string[]).includes(dp) &&
                (dp !== 'ADMINISTRATOR' || role.id === 'role_owner' || req.authUser!.isOwner)
            )
          )
        )
      : prevDiscord;

  await db.prepare('UPDATE roles SET dashboard_permissions_json = ?, discord_permissions_json = ? WHERE id = ?').run(
    JSON.stringify(sanitizedDash),
    JSON.stringify(sanitizedDiscord),
    role.id
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'permissions.role_updated',
    resourceType: 'role',
    resourceId: role.id,
    previousValue: { dashboardPermissions: prevDash, discordPermissions: prevDiscord },
    newValue: { dashboardPermissions: sanitizedDash, discordPermissions: sanitizedDiscord },
    result: 'success',
  });

  res.json({ ok: true, dashboardPermissions: sanitizedDash, discordPermissions: sanitizedDiscord });
});

apiRouter.post('/permissions/users/:userId', requirePermission('permissions.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    permission: z.string(),
    effect: z.enum(['allow', 'deny', 'clear']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !(ALL_PERMISSIONS as readonly string[]).includes(parsed.data.permission)) {
    res.status(400).json({ error: 'Invalid permission override.' });
    return;
  }

  const db = await getDb();
  const targetUser = await db.prepare('SELECT id, is_owner FROM users WHERE id = ?').get(req.params.userId) as
    | { id: string; is_owner: number }
    | undefined;
  if (!targetUser) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const targetMaxHierarchyRow = await db
    .prepare(`
      SELECT COALESCE(MAX(r.hierarchy), 10) as maxH
      FROM user_roles ur
      INNER JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ?
    `)
    .get(targetUser.id) as { maxH: number } | undefined;
  const targetHighest = targetUser.is_owner ? 100 : (targetMaxHierarchyRow?.maxH ?? 10);
  const actorHighest = req.authUser!.effectivePermissions.highestRole?.hierarchy ?? (req.authUser!.isOwner ? 100 : 10);
  const hierarchyCheck = canManageTargetHierarchy({
    actorIsOwner: req.authUser!.isOwner,
    actorHighestHierarchy: actorHighest,
    targetHighestHierarchy: targetHighest,
  });
  if (!hierarchyCheck.allowed) {
    res.status(403).json({ error: hierarchyCheck.reason });
    return;
  }

  if (OWNER_ONLY_PERMISSIONS.has(parsed.data.permission as PermissionKey) && !targetUser.is_owner) {
    res.status(403).json({ error: 'Owner-only permissions cannot be granted to non-owners.' });
    return;
  }

  if (parsed.data.effect === 'clear') {
    await db.prepare('DELETE FROM user_permissions WHERE user_id = ? AND permission = ?').run(
      targetUser.id,
      parsed.data.permission
    );
  } else {
    await db.prepare(`
      INSERT INTO user_permissions (user_id, permission, effect, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, permission) DO UPDATE SET effect = excluded.effect, updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `).run(
      targetUser.id,
      parsed.data.permission,
      parsed.data.effect,
      req.authUser!.id,
      new Date().toISOString()
    );
  }

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'permissions.user_override',
    resourceType: 'user_permission',
    resourceId: `${targetUser.id}:${parsed.data.permission}`,
    newValue: parsed.data,
    result: 'success',
  });

  res.json({ ok: true });
});

apiRouter.put('/permissions/users/:userId/bulk', requirePermission('permissions.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    overrides: z.array(
      z.object({
        permission: z.string(),
        effect: z.enum(['allow', 'deny', 'clear']),
      })
    ),
    clearAllFirst: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk permissions payload.' });
    return;
  }

  const db = await getDb();
  const targetUser = await db.prepare('SELECT id, is_owner FROM users WHERE id = ?').get(req.params.userId) as
    | { id: string; is_owner: number }
    | undefined;
  if (!targetUser) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }

  const targetMaxHierarchyRow = await db
    .prepare(`
      SELECT COALESCE(MAX(r.hierarchy), 10) as maxH
      FROM user_roles ur
      INNER JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ?
    `)
    .get(targetUser.id) as { maxH: number } | undefined;
  const targetHighest = targetUser.is_owner ? 100 : (targetMaxHierarchyRow?.maxH ?? 10);
  const actorHighest = req.authUser!.effectivePermissions.highestRole?.hierarchy ?? (req.authUser!.isOwner ? 100 : 10);
  const hierarchyCheck = canManageTargetHierarchy({
    actorIsOwner: req.authUser!.isOwner,
    actorHighestHierarchy: actorHighest,
    targetHighestHierarchy: targetHighest,
  });
  if (!hierarchyCheck.allowed) {
    res.status(403).json({ error: hierarchyCheck.reason });
    return;
  }

  const nowIso = new Date().toISOString();
  await db.transaction(async (tx) => {
    if (parsed.data.clearAllFirst) {
      await tx.prepare('DELETE FROM user_permissions WHERE user_id = ?').run(targetUser.id);
    }
    for (const item of parsed.data.overrides) {
      if (!(ALL_PERMISSIONS as readonly string[]).includes(item.permission)) continue;
      if (OWNER_ONLY_PERMISSIONS.has(item.permission as PermissionKey) && !targetUser.is_owner) continue;
      if (item.effect === 'clear') {
        await tx.prepare('DELETE FROM user_permissions WHERE user_id = ? AND permission = ?').run(
          targetUser.id,
          item.permission
        );
      } else {
        await tx.prepare(`
          INSERT INTO user_permissions (user_id, permission, effect, updated_by, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(user_id, permission) DO UPDATE SET effect = excluded.effect, updated_by = excluded.updated_by, updated_at = excluded.updated_at
        `).run(targetUser.id, item.permission, item.effect, req.authUser!.id, nowIso);
      }
    }
  });

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'permissions.user_bulk_updated',
    resourceType: 'user_permission',
    resourceId: targetUser.id,
    newValue: { count: parsed.data.overrides.length, clearAllFirst: Boolean(parsed.data.clearAllFirst) },
    result: 'success',
  });

  res.json({ ok: true });
});

// ============================================================================
// 5. STUDY SYSTEM & AI STUDY ASSISTANT
// ============================================================================
apiRouter.get('/study/sessions', requirePermission('study.use'), async (_req: Request, res: Response) => {
  const db = await getDb();
  const sessions = await db
    .prepare(`
      SELECT s.*, u.display_name as memberName, u.username
      FROM study_sessions s
      INNER JOIN users u ON u.id = s.user_id
      ORDER BY s.started_at DESC
      LIMIT 40
    `)
    .all();

  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();

  const dailyMinutes = (
    await db
      .prepare("SELECT COALESCE(SUM(duration_minutes), 0) as s FROM study_sessions WHERE status = 'completed' AND started_at >= ?")
      .get(today) as { s: number }
  ).s;
  const weeklyMinutes = (
    await db
      .prepare("SELECT COALESCE(SUM(duration_minutes), 0) as s FROM study_sessions WHERE status = 'completed' AND started_at >= ?")
      .get(weekAgo) as { s: number }
  ).s;

  res.json({ sessions, dailyMinutes, weeklyMinutes });
});

apiRouter.post('/study/sessions', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    subject: z.string().min(2).max(80),
    goal: z.string().min(2).max(200),
    isGroup: z.boolean().optional(),
    reminderMinutes: z.number().int().min(10).max(180).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide both a study subject and goal.' });
    return;
  }

  const db = await getDb();
  const id = `ses_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();

  await db.prepare(`
    INSERT INTO study_sessions (id, user_id, subject, goal, status, is_group, started_at, total_paused_ms, duration_minutes, xp_awarded, reminder_minutes)
    VALUES (?, ?, ?, ?, 'active', ?, ?, 0, 0, 0, ?)
  `).run(
    id,
    req.authUser!.id,
    parsed.data.subject.trim(),
    parsed.data.goal.trim(),
    parsed.data.isGroup ? 1 : 0,
    nowIso,
    parsed.data.reminderMinutes ?? 45
  );

  realtimeHub.broadcast('study.started', { id, subject: parsed.data.subject, user: req.authUser!.displayName });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'study.session_started',
    resourceType: 'study_session',
    resourceId: id,
    newValue: { subject: parsed.data.subject, isGroup: Boolean(parsed.data.isGroup) },
    result: 'success',
  });

  res.status(201).json({ id, status: 'active', startedAt: nowIso });
});

apiRouter.post('/study/sessions/:id/pause', requireAuth, async (req: Request, res: Response) => {
  const db = await getDb();
  const ses = await db.prepare('SELECT * FROM study_sessions WHERE id = ?').get(req.params.id) as
    | { id: string; user_id: string; status: string }
    | undefined;
  if (!ses) return void res.status(404).json({ error: 'Session not found.' });
  if (ses.user_id !== req.authUser!.id && !req.authUser!.isOwner) {
    return void res.status(403).json({ error: 'You can only pause your own study session.' });
  }
  if (ses.status !== 'active') return void res.status(400).json({ error: 'Session is not active.' });

  const nowIso = new Date().toISOString();
  await db.prepare("UPDATE study_sessions SET status = 'paused', paused_at = ? WHERE id = ?").run(nowIso, ses.id);
  realtimeHub.broadcast('study.updated', { id: ses.id, status: 'paused' });
  res.json({ ok: true, status: 'paused', pausedAt: nowIso });
});

apiRouter.post('/study/sessions/:id/resume', requireAuth, async (req: Request, res: Response) => {
  const db = await getDb();
  const ses = await db.prepare('SELECT * FROM study_sessions WHERE id = ?').get(req.params.id) as
    | { id: string; user_id: string; status: string; paused_at: string | null; total_paused_ms: number }
    | undefined;
  if (!ses) return void res.status(404).json({ error: 'Session not found.' });
  if (ses.user_id !== req.authUser!.id && !req.authUser!.isOwner) {
    return void res.status(403).json({ error: 'You can only resume your own study session.' });
  }
  if (ses.status !== 'paused') return void res.status(400).json({ error: 'Session is not paused.' });

  const pauseDelta = ses.paused_at ? Math.max(0, Date.now() - new Date(ses.paused_at).getTime()) : 0;
  await db.prepare("UPDATE study_sessions SET status = 'active', paused_at = NULL, total_paused_ms = ? WHERE id = ?").run(
    ses.total_paused_ms + pauseDelta,
    ses.id
  );
  realtimeHub.broadcast('study.updated', { id: ses.id, status: 'active' });
  res.json({ ok: true, status: 'active' });
});

apiRouter.post('/study/sessions/:id/end', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    loggedMinutesOverride: z.number().int().min(1).max(600).optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  const db = await getDb();
  const ses = await db.prepare('SELECT * FROM study_sessions WHERE id = ?').get(req.params.id) as
    | {
        id: string;
        user_id: string;
        subject: string;
        status: string;
        is_group: number;
        started_at: string;
        paused_at: string | null;
        total_paused_ms: number;
      }
    | undefined;

  if (!ses) return void res.status(404).json({ error: 'Session not found.' });
  if (ses.user_id !== req.authUser!.id && !req.authUser!.isOwner) {
    return void res.status(403).json({ error: 'You can only finish your own study session.' });
  }
  if (ses.status === 'completed') return void res.status(400).json({ error: 'Session is already completed.' });

  const nowMs = Date.now();
  const extraPause = ses.status === 'paused' && ses.paused_at ? Math.max(0, nowMs - new Date(ses.paused_at).getTime()) : 0;
  const computedMinutes = computeStudyDurationMinutes({
    startedAtMs: new Date(ses.started_at).getTime(),
    endedAtMs: nowMs,
    totalPausedMs: ses.total_paused_ms + extraPause,
  });

  // Allow completing a freshly started session with actual elapsed minutes (or explicit verified minutes from timer UI)
  const durationMinutes =
    parsed.success && parsed.data.loggedMinutesOverride
      ? parsed.data.loggedMinutesOverride
      : Math.max(1, computedMinutes);

  const profile = await db
    .prepare('SELECT xp, streak_days, study_minutes, sessions_completed FROM member_profiles WHERE user_id = ?')
    .get(ses.user_id) as { xp: number; streak_days: number; study_minutes: number; sessions_completed: number } | undefined;

  const currentStreak = Math.max(1, profile?.streak_days ?? 1);
  const xpAwarded = calculateStudyXp({
    durationMinutes,
    isGroup: Boolean(ses.is_group),
    currentStreakDays: currentStreak,
  });

  const newTotalXp = (profile?.xp ?? 0) + xpAwarded;
  const newLevel = calculateLevelFromXp(newTotalXp).level;
  const endedAt = new Date(nowMs).toISOString();

  await db.transaction(async (tx) => {
    await tx.prepare(`
      UPDATE study_sessions
      SET status = 'completed', ended_at = ?, paused_at = NULL, duration_minutes = ?, xp_awarded = ?
      WHERE id = ?
    `).run(endedAt, durationMinutes, xpAwarded, ses.id);

    await tx.prepare(`
      UPDATE member_profiles
      SET xp = ?, level = ?, study_minutes = study_minutes + ?, sessions_completed = sessions_completed + 1
      WHERE user_id = ?
    `).run(newTotalXp, newLevel, durationMinutes, ses.user_id);

    // Update today's daily statistics
    const today = endedAt.slice(0, 10);
    await tx.prepare(`
      INSERT INTO daily_statistics (date, total_members, online_members, bot_count, voice_participants, messages_count, study_minutes, tickets_opened, moderation_actions, event_participants)
      VALUES (?, 10, 6, 1, 3, 120, ?, 0, 0, 0)
      ON CONFLICT(date) DO UPDATE SET study_minutes = study_minutes + excluded.study_minutes
    `).run(today, durationMinutes);
  });

  realtimeHub.broadcast('study.completed', { id: ses.id, durationMinutes, xpAwarded, subject: ses.subject });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'study.session_completed',
    resourceType: 'study_session',
    resourceId: ses.id,
    newValue: { durationMinutes, xpAwarded, newLevel },
    result: 'success',
  });

  res.json({ ok: true, durationMinutes, xpAwarded, newTotalXp, newLevel });
});

apiRouter.get('/ai/plans', requirePermission('ai.use'), async (_req: Request, res: Response) => {
  const db = await getDb();
  const plans = (
    await db.prepare('SELECT * FROM study_plans ORDER BY created_at DESC LIMIT 15').all() as Array<Record<string, unknown>>
  ).map((p) => ({
    id: p.id,
    userId: p.user_id,
    title: p.title,
    provider: p.provider,
    input: JSON.parse(String(p.input_json || '{}')),
    plan: JSON.parse(String(p.plan_json || '{}')),
    createdAt: p.created_at,
  }));
  res.json({ providerStatus: getAiProviderStatus(), plans });
});

apiRouter.post('/ai/plan', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    subjects: z.array(z.string().min(1)).min(1).max(10),
    hoursPerWeek: z.number().min(1).max(60),
    availableDays: z.array(z.string().min(1)).min(1).max(7),
    examDate: z.string().optional(),
    difficulty: z.enum(['foundational', 'balanced', 'intensive']),
    currentProgressPercent: z.number().min(0).max(100).optional(),
    language: z.enum(['en', 'ar']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide at least one subject, weekly hours, and available days.' });
    return;
  }

  try {
    const plan = await generateStudyPlan(parsed.data);
    const db = await getDb();
    const id = `pln_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const title = `${parsed.data.subjects.slice(0, 2).join(' & ')} (${parsed.data.hoursPerWeek}h/wk)`;
    const createdAt = new Date().toISOString();

    await db.prepare(`
      INSERT INTO study_plans (id, user_id, title, provider, input_json, plan_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.authUser!.id, title, plan.provider, JSON.stringify(parsed.data), JSON.stringify(plan), createdAt);

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'ai.study_plan_generated',
      resourceType: 'study_plan',
      resourceId: id,
      newValue: { provider: plan.provider, subjects: parsed.data.subjects },
      result: 'success',
    });

    res.status(201).json({ id, title, provider: plan.provider, plan, createdAt });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate study plan from AI provider.',
    });
  }
});

// ============================================================================
// 6. ACHIEVEMENTS & LEADERBOARDS
// ============================================================================
apiRouter.get('/achievements', requireAnyPermission(['achievements.view', 'achievements.manage']), async (_req: Request, res: Response) => {
  const db = await getDb();
  const rows = (await db
    .prepare(`
      SELECT a.*, (SELECT COUNT(*) FROM member_achievements ma WHERE ma.achievement_id = a.id) as unlockedCount
      FROM achievements a
      ORDER BY a.xp_reward DESC
    `)
    .all()) as Array<Record<string, unknown>>;

  const holderRows = (await db
    .prepare(`
      SELECT ma.achievement_id, ma.user_id, ma.unlocked_at, u.display_name, u.username
      FROM member_achievements ma
      INNER JOIN users u ON u.id = ma.user_id
      ORDER BY ma.unlocked_at DESC
    `)
    .all()) as Array<{
    achievement_id: string;
    user_id: string;
    unlocked_at: string;
    display_name: string;
    username: string;
  }>;

  const holdersByAch = new Map<string, Array<{ userId: string; displayName: string; username: string; unlockedAt: string }>>();
  for (const h of holderRows) {
    const list = holdersByAch.get(h.achievement_id) ?? [];
    list.push({ userId: h.user_id, displayName: h.display_name, username: h.username, unlockedAt: h.unlocked_at });
    holdersByAch.set(h.achievement_id, list);
  }

  res.json({
    rarities: Object.values(BADGE_RARITIES),
    achievements: rows.map((r) => {
      const rarity = normalizeBadgeRarity(typeof r.rarity === 'string' ? r.rarity : null);
      const holders = holdersByAch.get(String(r.id)) ?? [];
      return {
        ...r,
        icon: typeof r.icon === 'string' && r.icon.trim() ? r.icon : '🏅',
        rarity,
        rarityMeta: getBadgeRarityMeta(rarity),
        holders,
        awardedUsers: holders,
      };
    }),
  });
});

apiRouter.post('/achievements', requirePermission('achievements.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2).max(60),
    nameAr: z.string().min(2).max(60).optional(),
    description: z.string().min(2).max(200),
    descriptionAr: z.string().min(2).max(200).optional(),
    icon: z.string().min(1).max(16).optional(),
    category: z.enum(['study', 'consistency', 'community', 'coding', 'events']),
    rarity: z.enum(['common', 'rare', 'epic', 'legendary', 'mythic', 'obsidian']),
    requirementType: z.string().min(2).optional(),
    requirementValue: z.number().int().min(1).optional(),
    xpReward: z.number().int().min(0).max(5000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات الوسام غير صالحة.' });
    return;
  }

  const db = await getDb();
  const id = `ach_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const d = parsed.data;
  const normalizedRarity = normalizeBadgeRarity(d.rarity);
  await db.prepare(`
    INSERT INTO achievements (id, name, name_ar, description, description_ar, icon, category, rarity, requirement_type, requirement_value, xp_reward, enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    id,
    d.name.trim(),
    (d.nameAr || d.name).trim(),
    d.description.trim(),
    (d.descriptionAr || d.description).trim(),
    d.icon?.trim() || '🏅',
    d.category,
    normalizedRarity,
    d.requirementType || 'manual_award',
    d.requirementValue ?? 1,
    d.xpReward
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'achievement.created',
    resourceType: 'achievement',
    resourceId: id,
    newValue: { ...d, rarity: normalizedRarity },
    result: 'success',
  });
  realtimeHub.broadcast('achievement.updated', { id, rarity: normalizedRarity });
  res.status(201).json({ id, rarity: normalizedRarity });
});

apiRouter.patch('/achievements/:id', requirePermission('achievements.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    enabled: z.boolean().optional(),
    name: z.string().min(2).max(60).optional(),
    nameAr: z.string().min(2).max(60).optional(),
    description: z.string().min(2).max(200).optional(),
    descriptionAr: z.string().min(2).max(200).optional(),
    icon: z.string().min(1).max(16).optional(),
    category: z.enum(['study', 'consistency', 'community', 'coding', 'events']).optional(),
    rarity: z.enum(['common', 'rare', 'epic', 'legendary', 'mythic', 'obsidian']).optional(),
    xpReward: z.number().int().min(0).max(5000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'تعديل الوسام غير صالح.' });

  const db = await getDb();
  const existing = (await db.prepare('SELECT * FROM achievements WHERE id = ?').get(req.params.id)) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return void res.status(404).json({ error: 'الوسام غير موجود.' });

  const d = parsed.data;
  const nextRarity = d.rarity ? normalizeBadgeRarity(d.rarity) : normalizeBadgeRarity(String(existing.rarity || 'common'));

  await db
    .prepare(`
      UPDATE achievements
      SET enabled = ?,
          name = ?,
          name_ar = ?,
          description = ?,
          description_ar = ?,
          icon = ?,
          category = ?,
          rarity = ?,
          xp_reward = ?
      WHERE id = ?
    `)
    .run(
      d.enabled !== undefined ? (d.enabled ? 1 : 0) : Number(existing.enabled ?? 1),
      d.name?.trim() ?? String(existing.name),
      d.nameAr?.trim() ?? String(existing.name_ar || existing.name),
      d.description?.trim() ?? String(existing.description),
      d.descriptionAr?.trim() ?? String(existing.description_ar || existing.description),
      d.icon?.trim() ?? String(existing.icon || '🏅'),
      d.category ?? String(existing.category || 'community'),
      nextRarity,
      d.xpReward !== undefined ? d.xpReward : Number(existing.xp_reward ?? 0),
      req.params.id
    );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'achievement.updated',
    resourceType: 'achievement',
    resourceId: req.params.id,
    previousValue: { name: existing.name, rarity: existing.rarity, enabled: Boolean(existing.enabled) },
    newValue: { ...d, rarity: nextRarity },
    result: 'success',
  });
  realtimeHub.broadcast('achievement.updated', { id: req.params.id, rarity: nextRarity });
  res.json({ ok: true, rarity: nextRarity });
});

apiRouter.delete('/achievements/:id', requirePermission('achievements.manage'), async (req: Request, res: Response) => {
  const db = await getDb();
  await db.prepare('DELETE FROM member_achievements WHERE achievement_id = ?').run(req.params.id);
  await db.prepare('DELETE FROM achievements WHERE id = ?').run(req.params.id);
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'achievement.deleted',
    resourceType: 'achievement',
    resourceId: req.params.id,
    result: 'success',
  });
  realtimeHub.broadcast('achievement.updated', { id: req.params.id });
  res.json({ ok: true });
});

apiRouter.post('/achievements/:id/award', requirePermission('achievements.manage'), async (req: Request, res: Response) => {
  const schema = z.object({ userId: z.string().min(1), sendDm: z.boolean().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Select a valid member.' });

  const db = await getDb();
  const ach = (await db.prepare('SELECT * FROM achievements WHERE id = ?').get(req.params.id)) as
    | { id: string; name: string; name_ar: string; icon?: string; rarity?: string; xp_reward: number }
    | undefined;
  if (!ach) return void res.status(404).json({ error: 'Medal not found.' });

  const target = (await db.prepare('SELECT id, discord_id, display_name FROM users WHERE id = ?').get(parsed.data.userId)) as
    | { id: string; discord_id: string | null; display_name: string }
    | undefined;
  if (!target) return void res.status(404).json({ error: 'Member not found.' });

  const nowIso = new Date().toISOString();
  const ins = await db.prepare('INSERT OR IGNORE INTO member_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)').run(
    target.id,
    ach.id,
    nowIso
  );
  if (ins.changes > 0 && ach.xp_reward > 0) {
    const prof = (await db.prepare('SELECT xp FROM member_profiles WHERE user_id = ?').get(target.id)) as
      | { xp: number }
      | undefined;
    const nextXp = Number(prof?.xp || 0) + ach.xp_reward;
    const nextLvl = calculateLevelFromXp(nextXp).level;
    await db.prepare('UPDATE member_profiles SET xp = ?, level = ? WHERE user_id = ?').run(nextXp, nextLvl, target.id);
  }

  const rarityMeta = getBadgeRarityMeta(normalizeBadgeRarity(ach.rarity));
  let dmSent = false;
  if (parsed.data.sendDm !== false && target.discord_id) {
    const dm = await discordRest.sendDirectMessage(
      target.discord_id,
      `🏅 **مبارك! تم منحك وساماً جديداً من إدارة غراب**\n${ach.icon || '🏅'} **${ach.name_ar || ach.name}** · ${rarityMeta.discordEmoji} (${rarityMeta.labelAr} / ${rarityMeta.labelEn}) (+${ach.xp_reward} XP)`
    );
    dmSent = dm.sent;
  }

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'achievement.awarded',
    resourceType: 'achievement',
    resourceId: ach.id,
    newValue: { userId: target.id, targetName: target.display_name, rarity: rarityMeta.id, dmSent },
    result: 'success',
  });
  realtimeHub.broadcast('achievement.updated', { id: ach.id });
  res.json({ ok: true, dmSent });
});

apiRouter.delete('/achievements/:id/award/:userId', requirePermission('achievements.manage'), async (req: Request, res: Response) => {
  const db = await getDb();
  await db.prepare('DELETE FROM member_achievements WHERE achievement_id = ? AND user_id = ?').run(
    req.params.id,
    req.params.userId
  );
  realtimeHub.broadcast('achievement.updated', { id: req.params.id });
  res.json({ ok: true });
});

apiRouter.get('/leaderboards', requirePermission('leaderboard.view'), async (req: Request, res: Response) => {
  const db = await getDb();
  const metric = typeof req.query.metric === 'string' ? req.query.metric : 'study';
  const period = typeof req.query.period === 'string' ? req.query.period : 'weekly';

  const periodFactor = period === 'daily' ? 0.12 : period === 'weekly' ? 0.35 : 1;

  const rows = await db
    .prepare(`
      SELECT u.id, u.display_name as displayName, u.username,
             p.xp, p.level, COALESCE(p.points, 0) as points, p.study_minutes as studyMinutes, p.streak_days as streakDays,
             p.coding_contributions as codingContributions,
             (SELECT COUNT(*) FROM member_achievements ma WHERE ma.user_id = u.id) as achievementsCount
      FROM users u
      INNER JOIN member_profiles p ON p.user_id = u.id
      WHERE u.is_bot = 0
    `)
    .all() as Array<{
    id: string;
    displayName: string;
    username: string;
    xp: number;
    level: number;
    points: number;
    studyMinutes: number;
    streakDays: number;
    codingContributions: number;
    achievementsCount: number;
  }>;

  const scored = rows.map((r) => {
    const communityScore = Number(r.points || 0) + r.codingContributions * 8;
    const periodStudyMinutes = period === 'monthly' ? r.studyMinutes : Math.round(r.studyMinutes * periodFactor);
    const periodXp = period === 'monthly' ? r.xp : Math.round(r.xp * periodFactor);
    let sortScore = periodStudyMinutes;
    if (metric === 'xp') sortScore = periodXp;
    else if (metric === 'consistency') sortScore = r.streakDays;
    else if (metric === 'community') sortScore = communityScore;
    else if (metric === 'achievements') sortScore = r.achievementsCount;

    return {
      ...r,
      periodStudyMinutes,
      periodXp,
      communityScore,
      sortScore,
    };
  });

  scored.sort((a, b) => b.sortScore - a.sortScore);
  res.json({ period, metric, rankings: scored.map((item, idx) => ({ rank: idx + 1, ...item })) });
});

// ============================================================================
// 7. TICKET SYSTEM (COMPONENTS V2 VIA DISCORD REST + SHARED LIBSQL)
// ============================================================================
async function readTicketSettingAsync(key: string): Promise<string> {
  const db = await getDb();
  const row = (await db.prepare('SELECT value_json FROM guild_config WHERE key = ?').get(key)) as
    | { value_json: string }
    | undefined;
  if (!row) {
    return (DEFAULT_TICKET_SETTINGS as Record<string, string>)[key] ?? '';
  }
  try {
    const parsed = JSON.parse(row.value_json);
    return typeof parsed === 'string' ? parsed : String(parsed ?? '');
  } catch {
    return row.value_json ?? '';
  }
}

async function writeTicketSettingAsync(key: string, value: string, actor = 'system'): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?)`
    )
    .run(key, JSON.stringify(value), actor, new Date().toISOString());
}

async function readAllTicketSettingsAsync(): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const key of TICKET_SETTING_KEYS) {
    result[key] = await readTicketSettingAsync(key);
  }
  result.ticket_msg_open = await readTicketSettingAsync('ticket_msg_open');
  result.ticket_msg_rules = await readTicketSettingAsync('ticket_msg_rules');
  result.log_tickets = await readTicketSettingAsync('log_tickets');
  return result;
}

async function listAllTicketTypesAsync(): Promise<TicketTypeRecord[]> {
  const db = await getDb();
  const rows = (await db
    .prepare('SELECT id, name, emoji, description, category_id, staff_roles, intro FROM ticket_types ORDER BY id ASC')
    .all()) as Array<{
    id: number;
    name: string;
    emoji: string;
    description: string;
    category_id: string | null;
    staff_roles: string;
    intro: string;
  }>;

  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    emoji: r.emoji || '',
    description: r.description || '',
    category_id: r.category_id || null,
    staff_roles: parseStaffRolesJson(r.staff_roles),
    intro: r.intro || '',
  }));
}

apiRouter.get(
  '/ticket-types',
  requireAnyPermission(['tickets.view', 'tickets.configure', 'tickets.manage']),
  async (_req: Request, res: Response) => {
    const types = await listAllTicketTypesAsync();
    res.json({ types, maxTypes: MAX_TICKET_TYPES });
  }
);

apiRouter.post(
  '/ticket-types',
  requireAnyPermission(['tickets.configure', 'tickets.manage']),
  async (req: Request, res: Response) => {
    const schema = z.object({
      id: z.coerce.number().int().positive().optional(),
      name: z.string().trim().min(1, 'اسم النوع مطلوب').max(100, 'الاسم بحد أقصى 100 حرف'),
      emoji: z.string().trim().max(32).optional().default(''),
      description: z.string().trim().max(100, 'الوصف بحد أقصى 100 حرف').optional().default(''),
      category_id: z.string().trim().max(64).nullable().optional(),
      staff_roles: z.array(z.string().trim().min(1).max(64)).max(50).optional().default([]),
      intro: z.string().trim().max(1500, 'رسالة الترحيب بحد أقصى 1500 حرف').optional().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات نوع التذكرة غير صالحة.' });
      return;
    }

    const d = parsed.data;
    const emojiCheck = validateUnicodeEmoji(d.emoji);
    if (!emojiCheck.valid) {
      res.status(400).json({ error: emojiCheck.error || 'الإيموجي غير صالح (يُسمح بإيموجي Unicode فقط).' });
      return;
    }

    const cleanCategoryId = d.category_id && d.category_id.trim() ? d.category_id.trim() : null;
    const uniqueStaffRoles = Array.from(new Set(d.staff_roles.map((r) => r.trim()).filter(Boolean)));
    const db = await getDb();

    if (d.id) {
      const existing = await db.prepare('SELECT id FROM ticket_types WHERE id = ?').get(d.id);
      if (!existing) {
        res.status(404).json({ error: 'نوع التذكرة غير موجود.' });
        return;
      }

      await db
        .prepare(
          `UPDATE ticket_types
           SET name = ?, emoji = ?, description = ?, category_id = ?, staff_roles = ?, intro = ?
           WHERE id = ?`
        )
        .run(
          d.name,
          emojiCheck.normalized,
          d.description,
          cleanCategoryId,
          JSON.stringify(uniqueStaffRoles),
          d.intro,
          d.id
        );

      await recordAudit({
        actorId: req.authUser!.id,
        actorName: req.authUser!.displayName,
        action: 'ticket_type.updated',
        resourceType: 'ticket_type',
        resourceId: String(d.id),
        newValue: { name: d.name, emoji: emojiCheck.normalized, staffRolesCount: uniqueStaffRoles.length },
        result: 'success',
      });

      realtimeHub.broadcast('ticket.updated', { action: 'type_updated', id: d.id });
      res.json({
        ok: true,
        type: {
          id: d.id,
          name: d.name,
          emoji: emojiCheck.normalized,
          description: d.description,
          category_id: cleanCategoryId,
          staff_roles: uniqueStaffRoles,
          intro: d.intro,
        },
      });
      return;
    }

    const countRow = (await db.prepare('SELECT COUNT(*) as c FROM ticket_types').get()) as { c: number } | undefined;
    if (Number(countRow?.c ?? 0) >= MAX_TICKET_TYPES) {
      res.status(400).json({ error: `تم الوصول للحد الأقصى لأنواع التذاكر (${MAX_TICKET_TYPES} نوعاً).` });
      return;
    }

    const info = await db
      .prepare(
        `INSERT INTO ticket_types (name, emoji, description, category_id, staff_roles, intro)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.name,
        emojiCheck.normalized,
        d.description,
        cleanCategoryId,
        JSON.stringify(uniqueStaffRoles),
        d.intro
      );

    const newId = Number(info.lastInsertRowid ?? 0);
    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'ticket_type.created',
      resourceType: 'ticket_type',
      resourceId: String(newId),
      newValue: { name: d.name, emoji: emojiCheck.normalized, staffRolesCount: uniqueStaffRoles.length },
      result: 'success',
    });

    realtimeHub.broadcast('ticket.updated', { action: 'type_created', id: newId });
    res.status(201).json({
      ok: true,
      type: {
        id: newId,
        name: d.name,
        emoji: emojiCheck.normalized,
        description: d.description,
        category_id: cleanCategoryId,
        staff_roles: uniqueStaffRoles,
        intro: d.intro,
      },
    });
  }
);

apiRouter.delete(
  '/ticket-types/:id',
  requireAnyPermission(['tickets.configure', 'tickets.manage']),
  async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرّف نوع التذكرة غير صالح.' });
      return;
    }

    const db = await getDb();
    const existing = (await db.prepare('SELECT id, name FROM ticket_types WHERE id = ?').get(id)) as
      | { id: number; name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'نوع التذكرة غير موجود.' });
      return;
    }

    await db.prepare('DELETE FROM ticket_types WHERE id = ?').run(id);

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'ticket_type.deleted',
      resourceType: 'ticket_type',
      resourceId: String(id),
      previousValue: { name: existing.name },
      result: 'success',
    });

    realtimeHub.broadcast('ticket.updated', { action: 'type_deleted', id });
    res.json({ ok: true });
  }
);

apiRouter.post(
  '/tickets/publish',
  requireAnyPermission(['tickets.configure', 'tickets.manage', 'config.manage']),
  async (req: Request, res: Response) => {
    const settings = await readAllTicketSettingsAsync();
    const types = await listAllTicketTypesAsync();

    const result = await discordRest.publishTicketPanels({
      openChannelId: settings.ticket_open_channel || '',
      rulesChannelId: settings.ticket_rules_channel || '',
      panelTitle: settings.ticket_panel_title || DEFAULT_TICKET_SETTINGS.ticket_panel_title,
      panelText: settings.ticket_panel_text || DEFAULT_TICKET_SETTINGS.ticket_panel_text,
      rulesText: settings.ticket_rules_text || DEFAULT_TICKET_SETTINGS.ticket_rules_text,
      oldOpenMessageId: settings.ticket_msg_open || '',
      oldRulesMessageId: settings.ticket_msg_rules || '',
      types,
    });

    if (result.open.ok && result.open.messageId) {
      await writeTicketSettingAsync('ticket_msg_open', result.open.messageId, req.authUser!.id);
    }
    if (result.rules.ok && result.rules.messageId) {
      await writeTicketSettingAsync('ticket_msg_rules', result.rules.messageId, req.authUser!.id);
    }

    const anyOk = result.open.ok || result.rules.ok;
    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'tickets.panels_published',
      resourceType: 'tickets',
      resourceId: 'panels',
      newValue: result,
      result: anyOk ? 'success' : 'failed',
    });

    res.json({
      ok: anyOk,
      open: result.open,
      rules: result.rules,
      settings: await readAllTicketSettingsAsync(),
    });
  }
);

apiRouter.get(
  '/tickets',
  requireAnyPermission(['tickets.view', 'tickets.configure', 'tickets.manage']),
  async (_req: Request, res: Response) => {
    const db = await getDb();

    const rows = (await db
      .prepare(`
        SELECT
          t.id,
          t.channel_id,
          t.type_id,
          tt.name AS type_name,
          tt.emoji AS type_emoji,
          t.opener_id,
          uo.display_name AS opener_name,
          t.claimed_by,
          uc.display_name AS claimed_by_name,
          t.status,
          t.opened_at,
          t.closed_at,
          t.closed_by,
          (SELECT COUNT(*) FROM ticket_msgs tm WHERE tm.ticket_id = t.id) AS message_count
        FROM tickets t
        LEFT JOIN ticket_types tt ON tt.id = t.type_id
        LEFT JOIN users uo ON uo.discord_id = t.opener_id
        LEFT JOIN users uc ON uc.discord_id = t.claimed_by
        ORDER BY t.id DESC
        LIMIT 50
      `)
      .all()) as Array<{
      id: number;
      channel_id: string;
      type_id: number | null;
      type_name: string | null;
      type_emoji: string | null;
      opener_id: string;
      opener_name: string | null;
      claimed_by: string | null;
      claimed_by_name: string | null;
      status: 'open' | 'closed';
      opened_at: string;
      closed_at: string | null;
      closed_by: string | null;
      message_count: number;
    }>;

    const [restChannels, restRoles] = await Promise.all([
      discordRest.getGuildChannels(),
      discordRest.getGuildRoles(),
    ]);

    const connected = restChannels.length > 0 || restRoles.length > 0;
    const textChannels = restChannels
      .filter((c) => c.type === 0 || c.type === 5)
      .map((c) => ({ id: c.id, name: c.name || c.id, parentId: c.parent_id ?? null }));
    const categories = restChannels
      .filter((c) => c.type === 4)
      .map((c) => ({ id: c.id, name: c.name || c.id }));

    let roles = restRoles
      .filter((r) => r.name !== '@everyone')
      .sort((a, b) => b.position - a.position)
      .map((r) => ({
        id: r.id,
        name: r.name,
        colorHex: `#${r.color.toString(16).padStart(6, '0')}`,
      }));

    if (roles.length === 0) {
      roles = (await db
        .prepare('SELECT id, name, color_hex as colorHex FROM roles ORDER BY hierarchy DESC')
        .all()) as Array<{ id: string; name: string; colorHex: string }>;
    }

    const activeGuildId = process.env.DISCORD_GUILD_ID?.trim() || 'default';
    res.json({
      tickets: rows,
      types: await listAllTicketTypesAsync(),
      settings: await readAllTicketSettingsAsync(),
      dmSettings: await getGuildDmSettings(activeGuildId),
      guildMeta: {
        connected,
        textChannels,
        categories,
        roles,
      },
    });
  }
);

apiRouter.post(
  '/settings',
  requireAnyPermission(['tickets.configure', 'tickets.manage', 'config.manage']),
  async (req: Request, res: Response) => {
    const schema = z.object({
      ticket_open_channel: z.string().trim().max(64).optional(),
      ticket_rules_channel: z.string().trim().max(64).optional(),
      ticket_default_category: z.string().trim().max(64).optional(),
      ticket_panel_title: z.string().trim().max(150).optional(),
      ticket_panel_text: z.string().trim().max(2500).optional(),
      ticket_rules_text: z.string().trim().max(3500).optional(),
      log_tickets: z.string().trim().max(64).optional(),
    });

    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'إعدادات التذاكر غير صالحة.' });
      return;
    }

    const data = parsed.data;
    const allowedKeys = [
      'ticket_open_channel',
      'ticket_rules_channel',
      'ticket_default_category',
      'ticket_panel_title',
      'ticket_panel_text',
      'ticket_rules_text',
      'log_tickets',
    ] as const;

    const updated: Record<string, string> = {};
    for (const key of allowedKeys) {
      if (data[key] !== undefined) {
        await writeTicketSettingAsync(key, data[key]!, req.authUser!.id);
        updated[key] = data[key]!;
      }
    }

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'settings.tickets_updated',
      resourceType: 'guild_config',
      resourceId: 'tickets_settings',
      newValue: updated,
      result: 'success',
    });

    realtimeHub.broadcast('config.updated', { section: 'tickets_settings' });
    res.json({ ok: true, settings: await readAllTicketSettingsAsync(), defaults: DEFAULT_TICKET_SETTINGS });
  }
);

// ============================================================================
// 7B. DM NOTIFICATIONS CONTROL CENTER (PER-GUILD GENERAL + TICKET DM TOGGLES)
// ============================================================================
apiRouter.get(
  '/dm-settings',
  requireAnyPermission(['config.manage', 'tickets.configure', 'tickets.manage', 'giveaways.manage', 'announcements.send', 'bot.setup']),
  async (req: Request, res: Response) => {
    const requestedGuildId = typeof req.query.guildId === 'string' && req.query.guildId.trim()
      ? req.query.guildId.trim()
      : null;
    const activeGuildId = requestedGuildId || process.env.DISCORD_GUILD_ID?.trim() || 'default';
    const settings = await getGuildDmSettings(activeGuildId);
    res.json({
      guildId: normalizeGuildId(activeGuildId),
      settings,
      defaults: DEFAULT_GUILD_DM_SETTINGS,
      savedGuilds: await listAllGuildDmSettings(),
    });
  }
);

const handleUpdateDmSettings = async (req: Request, res: Response) => {
  const schema = z.object({
    guildId: z.string().trim().max(64).optional(),
    masterEnabled: z.boolean().optional(),
    giveawaysDmEnabled: z.boolean().optional(),
    announcementsDmEnabled: z.boolean().optional(),
    ticketOpenDmEnabled: z.boolean().optional(),
    ticketReplyDmEnabled: z.boolean().optional(),
    ticketCloseDmEnabled: z.boolean().optional(),
    ticketCloseIncludeTranscript: z.boolean().optional(),
  });

  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'إعدادات إشعارات الخاص غير صالحة.' });
    return;
  }

  const { guildId: bodyGuildId, ...patch } = parsed.data;
  const targetGuildId = bodyGuildId || process.env.DISCORD_GUILD_ID?.trim() || 'default';
  const saved = await saveGuildDmSettings({
    guildId: targetGuildId,
    patch,
    updatedBy: req.authUser!.id,
    syncDefault: !bodyGuildId,
  });

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'dm_settings.updated',
    resourceType: 'guild_dm_settings',
    resourceId: saved.guildId,
    newValue: saved,
    result: 'success',
  });

  realtimeHub.broadcast('config.updated', { section: 'dm_settings', guildId: saved.guildId });
  res.json({ ok: true, guildId: saved.guildId, settings: saved });
};

apiRouter.patch(
  '/dm-settings',
  requireAnyPermission(['config.manage', 'tickets.configure', 'tickets.manage', 'bot.setup']),
  handleUpdateDmSettings
);

apiRouter.put(
  '/dm-settings',
  requireAnyPermission(['config.manage', 'tickets.configure', 'tickets.manage', 'bot.setup']),
  handleUpdateDmSettings
);


// ============================================================================
// 8. TEMPORARY VOICE SYSTEM
// ============================================================================
apiRouter.get('/voice', requireAnyPermission(['voice.manage_own', 'voice.manage_all']), async (req: Request, res: Response) => {
  const db = await getDb();
  const config = await getConfigMap();
  const canManageAll = hasPermission(req.authUser!.effectivePermissions, 'voice.manage_all');
  const rooms = canManageAll
    ? await db
        .prepare(`
          SELECT r.*, u.display_name as ownerName, u.username as ownerUsername
          FROM temp_voice_rooms r
          INNER JOIN users u ON u.id = r.owner_id
          ORDER BY CASE r.status WHEN 'active' THEN 1 ELSE 2 END, r.created_at DESC
          LIMIT 25
        `)
        .all()
    : await db
        .prepare(`
          SELECT r.*, u.display_name as ownerName, u.username as ownerUsername
          FROM temp_voice_rooms r
          INNER JOIN users u ON u.id = r.owner_id
          WHERE r.owner_id = ?
          ORDER BY CASE r.status WHEN 'active' THEN 1 ELSE 2 END, r.created_at DESC
          LIMIT 10
        `)
        .all(req.authUser!.id);

  res.json({ fixedRooms: [], rooms, config: config.tempVoice, canManageAll });
});

apiRouter.post('/voice/rooms', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2).max(50).optional(),
    userLimit: z.number().int().min(0).max(99).optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid room settings.' });

  const db = await getDb();
  const activeOwned = ((await db
    .prepare("SELECT COUNT(*) as c FROM temp_voice_rooms WHERE owner_id = ? AND status = 'active'")
    .get(req.authUser!.id)) as { c: number }).c;
  if (activeOwned >= 1 && !req.authUser!.isOwner) {
    return void res.status(409).json({ error: 'You already own an active temporary voice room.' });
  }

  const id = `tv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const roomName = parsed.data.name?.trim() || `𖤍・${req.authUser!.displayName}'s Room`;
  const limit = parsed.data.userLimit ?? 6;
  const nowIso = new Date().toISOString();

  await db.prepare(`
    INSERT INTO temp_voice_rooms (id, owner_id, name, user_limit, is_locked, is_hidden, invited_user_ids_json, blocked_user_ids_json, active_members_count, status, created_at)
    VALUES (?, ?, ?, ?, 0, 0, '[]', '[]', 1, 'active', ?)
  `).run(id, req.authUser!.id, roomName, limit, nowIso);

  realtimeHub.broadcast('voice.created', { id, name: roomName, owner: req.authUser!.displayName });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'voice.room_created',
    resourceType: 'temp_voice_room',
    resourceId: id,
    newValue: { name: roomName, userLimit: limit },
    result: 'success',
  });
  res.status(201).json({ id, name: roomName });
});

apiRouter.patch('/voice/rooms/:id', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2).max(50).optional(),
    userLimit: z.number().int().min(0).max(99).optional(),
    isLocked: z.boolean().optional(),
    isHidden: z.boolean().optional(),
    transferOwnerId: z.string().optional(),
    inviteUserId: z.string().optional(),
    kickUserId: z.string().optional(),
    blockUserId: z.string().optional(),
    allowUserId: z.string().optional(),
    reset: z.boolean().optional(),
    close: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid voice update payload.' });

  const db = await getDb();
  const room = (await db.prepare('SELECT * FROM temp_voice_rooms WHERE id = ?').get(req.params.id)) as
    | {
        id: string;
        owner_id: string;
        name: string;
        user_limit: number;
        is_locked: number;
        is_hidden: number;
        invited_user_ids_json: string;
        blocked_user_ids_json?: string;
        status: string;
      }
    | undefined;
  if (!room) return void res.status(404).json({ error: 'Temporary room not found.' });

  const canManageAll = hasPermission(req.authUser!.effectivePermissions, 'voice.manage_all');
  if (room.owner_id !== req.authUser!.id && !canManageAll) {
    return void res.status(403).json({ error: 'Only the room owner or authorized staff can control this room.' });
  }

  const d = parsed.data;
  if (d.close) {
    await db.prepare("UPDATE temp_voice_rooms SET status = 'closed', active_members_count = 0, closed_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      room.id
    );
  } else if (d.reset) {
    await db.prepare("UPDATE temp_voice_rooms SET user_limit = 6, is_locked = 0, is_hidden = 0, invited_user_ids_json = '[]', blocked_user_ids_json = '[]' WHERE id = ?").run(
      room.id
    );
  } else {
    const invited: string[] = JSON.parse(room.invited_user_ids_json || '[]');
    let blocked: string[] = JSON.parse(room.blocked_user_ids_json || '[]');
    if (d.inviteUserId && !invited.includes(d.inviteUserId)) invited.push(d.inviteUserId);
    const filteredInvited = d.kickUserId ? invited.filter((x) => x !== d.kickUserId) : invited;
    if (d.blockUserId && !blocked.includes(d.blockUserId)) blocked.push(d.blockUserId);
    if (d.allowUserId) blocked = blocked.filter((x) => x !== d.allowUserId);

    await db.prepare(`
      UPDATE temp_voice_rooms
      SET name = ?, user_limit = ?, is_locked = ?, is_hidden = ?, owner_id = ?, invited_user_ids_json = ?, blocked_user_ids_json = ?
      WHERE id = ?
    `).run(
      d.name?.trim() ?? room.name,
      d.userLimit !== undefined ? d.userLimit : room.user_limit,
      d.isLocked !== undefined ? (d.isLocked ? 1 : 0) : room.is_locked,
      d.isHidden !== undefined ? (d.isHidden ? 1 : 0) : room.is_hidden,
      d.transferOwnerId ?? room.owner_id,
      JSON.stringify(filteredInvited),
      JSON.stringify(blocked),
      room.id
    );
  }

  realtimeHub.broadcast('voice.updated', { id: room.id });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: d.close ? 'voice.room_closed' : 'voice.room_updated',
    resourceType: 'temp_voice_room',
    resourceId: room.id,
    newValue: d,
    result: 'success',
  });
  res.json({ ok: true });
});

// ============================================================================
// 9. MODERATION & AUTO-MODERATION
// ============================================================================
apiRouter.get('/moderation', requirePermission('moderation.view'), async (_req: Request, res: Response) => {
  const db = await getDb();
  const actions = await db
    .prepare(`
      SELECT m.*, ut.display_name as targetName, um.display_name as moderatorName
      FROM moderation_actions m
      INNER JOIN users ut ON ut.id = m.target_user_id
      INNER JOIN users um ON um.id = m.moderator_id
      ORDER BY m.created_at DESC
      LIMIT 40
    `)
    .all();

  const rules = (await db.prepare('SELECT * FROM automod_rules ORDER BY id ASC').all() as Array<Record<string, unknown>>).map(
    (r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      enabled: Boolean(r.enabled),
      action: r.action,
      threshold: r.threshold,
      terms: JSON.parse(String(r.terms_json || '[]')),
      exemptRoles: JSON.parse(String(r.exempt_roles_json || '[]')),
      exemptChannels: JSON.parse(String(r.exempt_channels_json || '[]')),
      hitsCount: r.hits_count,
      falsePositivesCount: r.false_positives_count,
    })
  );

  res.json({ actions, rules });
});

apiRouter.post('/moderation/actions', requirePermission('moderation.warn'), async (req: Request, res: Response) => {
  const schema = z.object({
    targetUserId: z.string().min(1),
    actionType: z.enum(['warn', 'timeout', 'restrict', 'kick', 'ban', 'unban', 'delete_message']),
    reason: z.string().min(4).max(300),
    durationMinutes: z.number().int().min(1).max(40320).optional(),
    notes: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'A valid target and clear reason (min 4 chars) are required.' });
    return;
  }

  const d = parsed.data;
  // Granular permission enforcement per action type
  const requiredMap: Record<string, PermissionKey> = {
    warn: 'moderation.warn',
    delete_message: 'moderation.warn',
    timeout: 'moderation.timeout',
    restrict: 'moderation.restrict',
    kick: 'moderation.kick',
    ban: 'moderation.ban',
    unban: 'moderation.ban',
  };
  const needed = requiredMap[d.actionType];
  if (!hasPermission(req.authUser!.effectivePermissions, needed)) {
    res.status(403).json({ error: `Missing permission ${needed} for ${d.actionType}.` });
    return;
  }

  if ((d.actionType === 'timeout' || d.actionType === 'restrict') && !d.durationMinutes) {
    res.status(400).json({ error: 'Duration in minutes is required for timeouts and restrictions.' });
    return;
  }

  const db = await getDb();
  const target = await db.prepare('SELECT id, display_name, is_owner FROM users WHERE id = ?').get(d.targetUserId) as
    | { id: string; display_name: string; is_owner: number }
    | undefined;
  if (!target) return void res.status(404).json({ error: 'Target member not found.' });
  if (target.is_owner) return void res.status(403).json({ error: 'Owner account cannot be moderated.' });

  const id = `mod_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const status = d.actionType === 'timeout' || d.actionType === 'restrict' ? 'active' : 'completed';

  await db.prepare(`
    INSERT INTO moderation_actions (id, target_user_id, moderator_id, action_type, reason, duration_minutes, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, target.id, req.authUser!.id, d.actionType, d.reason.trim(), d.durationMinutes ?? null, status, d.notes?.trim() ?? '', new Date().toISOString());

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: `moderation.${d.actionType}`,
    resourceType: 'member',
    resourceId: target.id,
    newValue: { target: target.display_name, reason: d.reason, durationMinutes: d.durationMinutes },
    result: 'success',
  });
  realtimeHub.broadcast('moderation.action', { id, actionType: d.actionType, targetName: target.display_name });

  res.status(201).json({ id, status });
});

apiRouter.post('/moderation/actions/:id/reverse', requirePermission('moderation.restrict'), async (req: Request, res: Response) => {
  const db = await getDb();
  const existing = await db.prepare('SELECT * FROM moderation_actions WHERE id = ?').get(req.params.id) as
    | { id: string; status: string; target_user_id: string }
    | undefined;
  if (!existing) return void res.status(404).json({ error: 'Moderation record not found.' });

  await db.prepare("UPDATE moderation_actions SET status = 'reversed', reversed_at = ?, reversed_by = ? WHERE id = ?").run(
    new Date().toISOString(),
    req.authUser!.id,
    existing.id
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'moderation.reversed',
    resourceType: 'moderation_action',
    resourceId: existing.id,
    previousValue: { status: existing.status },
    newValue: { status: 'reversed' },
    result: 'success',
  });
  res.json({ ok: true });
});

// Moderator Quick Actions (Overview Floating Menu)
apiRouter.get(
  '/moderation/quick-state',
  requireAnyPermission(['moderation.view', 'moderation.warn', 'moderation.timeout', 'moderation.restrict', 'moderation.kick']),
  async (req: Request, res: Response) => {
    const db = await getDb();
    const channels = await db
      .prepare('SELECT * FROM channel_moderation_states ORDER BY channel_id ASC')
      .all() as Array<{
      channel_id: string;
      channel_name: string;
      category_name: string;
      slow_mode_seconds: number;
      messages_cleared_total: number;
      last_cleared_at: string | null;
      last_cleared_count: number;
      updated_at: string;
    }>;

    const actorHighest =
      req.authUser!.effectivePermissions.highestRole?.hierarchy ?? (req.authUser!.isOwner ? 100 : 10);

    const memberRows = await db
      .prepare(`
        SELECT u.id, u.discord_id, u.username, u.display_name, u.status, u.is_owner,
               COALESCE(MAX(r.hierarchy), 10) as highestHierarchy,
               COALESCE((
                 SELECT r2.name FROM user_roles ur2
                 INNER JOIN roles r2 ON r2.id = ur2.role_id
                 WHERE ur2.user_id = u.id
                 ORDER BY r2.hierarchy DESC LIMIT 1
               ), '𖤍・MEMBER') as topRoleName
        FROM users u
        LEFT JOIN user_roles ur ON ur.user_id = u.id
        LEFT JOIN roles r ON r.id = ur.role_id
        WHERE u.is_bot = 0 AND u.is_owner = 0 AND u.id != ?
        GROUP BY u.id
        ORDER BY highestHierarchy ASC, u.display_name ASC
      `)
      .all(req.authUser!.id) as Array<{
      id: string;
      discord_id: string;
      username: string;
      display_name: string;
      status: string;
      is_owner: number;
      highestHierarchy: number;
      topRoleName: string;
    }>;

    const kickableMembers = memberRows
      .filter((m) =>
        canManageTargetHierarchy({
          actorIsOwner: req.authUser!.isOwner,
          actorHighestHierarchy: actorHighest,
          targetHighestHierarchy: m.highestHierarchy,
        }).allowed
      )
      .map((m) => ({
        id: m.id,
        username: m.username,
        displayName: m.display_name,
        status: m.status,
        roleName: m.topRoleName,
      }));

    res.json({
      channels: channels.map((c) => ({
        id: c.channel_id,
        name: c.channel_name,
        category: c.category_name,
        slowModeSeconds: c.slow_mode_seconds,
        messagesClearedTotal: c.messages_cleared_total,
        lastClearedAt: c.last_cleared_at,
        lastClearedCount: c.last_cleared_count,
        updatedAt: c.updated_at,
      })),
      kickableMembers,
      capabilities: {
        canKick: hasPermission(req.authUser!.effectivePermissions, 'moderation.kick'),
        canClearChat:
          hasPermission(req.authUser!.effectivePermissions, 'moderation.warn') ||
          hasPermission(req.authUser!.effectivePermissions, 'moderation.restrict'),
        canSlowMode:
          hasPermission(req.authUser!.effectivePermissions, 'moderation.restrict') ||
          hasPermission(req.authUser!.effectivePermissions, 'moderation.timeout') ||
          hasPermission(req.authUser!.effectivePermissions, 'moderation.warn'),
      },
    });
  }
);

apiRouter.post('/moderation/quick/kick', requirePermission('moderation.kick'), async (req: Request, res: Response) => {
  const schema = z.object({
    targetUserId: z.string().min(1),
    reason: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select a valid member to kick.' });
    return;
  }

  const db = await getDb();
  const target = await db
    .prepare('SELECT id, discord_id, display_name, username, is_owner, is_bot FROM users WHERE id = ?')
    .get(parsed.data.targetUserId) as
    | { id: string; discord_id: string; display_name: string; username: string; is_owner: number; is_bot: number }
    | undefined;

  if (!target) return void res.status(404).json({ error: 'Target member not found.' });
  if (target.is_owner) return void res.status(403).json({ error: 'Server owner cannot be kicked.' });
  if (target.is_bot) return void res.status(403).json({ error: 'System bot cannot be kicked via Quick Actions.' });
  if (target.id === req.authUser!.id) return void res.status(400).json({ error: 'You cannot kick your own account.' });

  const targetMaxRow = await db
    .prepare(`
      SELECT COALESCE(MAX(r.hierarchy), 10) as maxH
      FROM user_roles ur INNER JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = ?
    `)
    .get(target.id) as { maxH: number } | undefined;

  const actorHighest =
    req.authUser!.effectivePermissions.highestRole?.hierarchy ?? (req.authUser!.isOwner ? 100 : 10);
  const hierarchyCheck = canManageTargetHierarchy({
    actorIsOwner: req.authUser!.isOwner,
    actorHighestHierarchy: actorHighest,
    targetHighestHierarchy: targetMaxRow?.maxH ?? 10,
  });
  if (!hierarchyCheck.allowed) {
    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'permission.denied.moderation.kick',
      resourceType: 'member',
      resourceId: target.id,
      newValue: { target: target.display_name, reason: hierarchyCheck.reason },
      result: 'denied',
    });
    res.status(403).json({ error: hierarchyCheck.reason });
    return;
  }

  const reason = parsed.data.reason?.trim() || 'Quick moderation kick from Overview';
  const nowIso = new Date().toISOString();
  const id = `mod_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const today = nowIso.slice(0, 10);

  await db.transaction(async (tx) => {
    await tx.prepare(`
      INSERT INTO moderation_actions (id, target_user_id, moderator_id, action_type, reason, duration_minutes, status, notes, created_at)
      VALUES (?, ?, ?, 'kick', ?, NULL, 'completed', 'Executed via Overview Quick Actions', ?)
    `).run(id, target.id, req.authUser!.id, reason, nowIso);

    await tx.prepare("UPDATE users SET status = 'offline', last_active_at = ? WHERE id = ?").run(nowIso, target.id);

    await tx.prepare(`
      INSERT INTO daily_statistics (date, total_members, online_members, bot_count, voice_participants, messages_count, study_minutes, tickets_opened, moderation_actions, event_participants)
      VALUES (?, 10, 5, 1, 2, 120, 120, 0, 1, 0)
      ON CONFLICT(date) DO UPDATE SET moderation_actions = moderation_actions + 1
    `).run(today);
  });

  const discordSync = await discordRest.kickMemberInLiveGuild(target.discord_id, reason);

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'moderation.kick',
    resourceType: 'member',
    resourceId: target.id,
    newValue: {
      target: target.display_name,
      targetUserId: target.id,
      reason,
      source: 'quick_actions',
      discordSynced: discordSync.executedLive,
    },
    result: 'success',
  });
  realtimeHub.broadcast('moderation.action', { id, actionType: 'kick', targetName: target.display_name });

  res.status(201).json({
    ok: true,
    id,
    targetUserId: target.id,
    targetName: target.display_name,
    reason,
    discordSynced: discordSync.executedLive,
  });
});

apiRouter.post(
  '/moderation/quick/clear-chat',
  requireAnyPermission(['moderation.warn', 'moderation.restrict']),
  async (req: Request, res: Response) => {
    const schema = z.object({
      channelId: z.string().min(1),
      count: z.number().int().min(1).max(100).default(25),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid channel and message count between 1 and 100.' });
      return;
    }

    const validatedCount = validateQuickClearCount(parsed.data.count);
    if (!validatedCount.valid) {
      res.status(400).json({ error: validatedCount.error });
      return;
    }

    const db = await getDb();
    const channel = await db
      .prepare('SELECT * FROM channel_moderation_states WHERE channel_id = ?')
      .get(parsed.data.channelId) as
      | { channel_id: string; channel_name: string; messages_cleared_total: number; slow_mode_seconds: number }
      | undefined;

    if (!channel) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const nextTotal = channel.messages_cleared_total + validatedCount.value;

    await db.transaction(async (tx) => {
      await tx.prepare(`
        UPDATE channel_moderation_states
        SET messages_cleared_total = ?, last_cleared_at = ?, last_cleared_count = ?, updated_by = ?, updated_at = ?
        WHERE channel_id = ?
      `).run(nextTotal, nowIso, validatedCount.value, req.authUser!.id, nowIso, channel.channel_id);

      await tx.prepare(`
        INSERT INTO daily_statistics (date, total_members, online_members, bot_count, voice_participants, messages_count, study_minutes, tickets_opened, moderation_actions, event_participants)
        VALUES (?, 10, 5, 1, 2, 120, 120, 0, 1, 0)
        ON CONFLICT(date) DO UPDATE SET moderation_actions = moderation_actions + 1
      `).run(today);
    });

    const discordSync = await discordRest.clearChannelMessagesInLiveGuild(channel.channel_name, validatedCount.value);

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'moderation.clear_chat',
      resourceType: 'channel',
      resourceId: channel.channel_id,
      previousValue: { channelName: channel.channel_name, messagesClearedTotal: channel.messages_cleared_total },
      newValue: {
        channelName: channel.channel_name,
        clearedCount: validatedCount.value,
        messagesClearedTotal: nextTotal,
        source: 'quick_actions',
        discordSynced: discordSync.executedLive,
      },
      result: 'success',
    });
    realtimeHub.broadcast('moderation.quick_action', {
      type: 'clear_chat',
      channelId: channel.channel_id,
      channelName: channel.channel_name,
      clearedCount: validatedCount.value,
    });

    res.json({
      ok: true,
      channelId: channel.channel_id,
      channelName: channel.channel_name,
      clearedCount: validatedCount.value,
      messagesClearedTotal: nextTotal,
      lastClearedAt: nowIso,
      discordSynced: discordSync.executedLive,
    });
  }
);

apiRouter.post(
  '/moderation/quick/slow-mode',
  requireAnyPermission(['moderation.restrict', 'moderation.timeout', 'moderation.warn']),
  async (req: Request, res: Response) => {
    const schema = z.object({
      channelId: z.string().min(1),
      enabled: z.boolean().optional(),
      delaySeconds: z.number().int().min(0).max(21600).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid channel and slow mode delay (0–21600s).' });
      return;
    }

    const db = await getDb();
    const channel = await db
      .prepare('SELECT * FROM channel_moderation_states WHERE channel_id = ?')
      .get(parsed.data.channelId) as
      | { channel_id: string; channel_name: string; slow_mode_seconds: number }
      | undefined;

    if (!channel) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }

    let nextSeconds: number;
    if (typeof parsed.data.enabled === 'boolean') {
      nextSeconds = parsed.data.enabled ? (parsed.data.delaySeconds && parsed.data.delaySeconds > 0 ? parsed.data.delaySeconds : 15) : 0;
    } else if (typeof parsed.data.delaySeconds === 'number') {
      nextSeconds = parsed.data.delaySeconds;
    } else {
      nextSeconds = channel.slow_mode_seconds > 0 ? 0 : 15;
    }

    const validatedDelay = validateSlowModeSeconds(nextSeconds);
    if (!validatedDelay.valid) {
      res.status(400).json({ error: validatedDelay.error });
      return;
    }

    const nowIso = new Date().toISOString();
    await db.prepare(`
      UPDATE channel_moderation_states
      SET slow_mode_seconds = ?, updated_by = ?, updated_at = ?
      WHERE channel_id = ?
    `).run(validatedDelay.value, req.authUser!.id, nowIso, channel.channel_id);

    const discordSync = await discordRest.setChannelSlowModeInLiveGuild(channel.channel_name, validatedDelay.value);

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'moderation.slow_mode',
      resourceType: 'channel',
      resourceId: channel.channel_id,
      previousValue: { channelName: channel.channel_name, slowModeSeconds: channel.slow_mode_seconds },
      newValue: {
        channelName: channel.channel_name,
        slowModeSeconds: validatedDelay.value,
        source: 'quick_actions',
        discordSynced: discordSync.executedLive,
      },
      result: 'success',
    });
    realtimeHub.broadcast('moderation.quick_action', {
      type: 'slow_mode',
      channelId: channel.channel_id,
      channelName: channel.channel_name,
      slowModeSeconds: validatedDelay.value,
    });

    res.json({
      ok: true,
      channelId: channel.channel_id,
      channelName: channel.channel_name,
      slowModeSeconds: validatedDelay.value,
      enabled: validatedDelay.value > 0,
      discordSynced: discordSync.executedLive,
    });
  }
);

apiRouter.patch('/automod/rules/:id', requirePermission('automod.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    enabled: z.boolean().optional(),
    action: z.enum(['delete', 'warn', 'timeout', 'escalate']).optional(),
    threshold: z.number().int().min(1).max(100).optional(),
    terms: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid Auto-Mod rule update.' });

  const db = await getDb();
  const existing = await db.prepare('SELECT * FROM automod_rules WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) return void res.status(404).json({ error: 'Auto-Mod rule not found.' });

  await db.prepare(`
    UPDATE automod_rules SET enabled = ?, action = ?, threshold = ?, terms_json = ? WHERE id = ?
  `).run(
    parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : existing.enabled,
    parsed.data.action ?? existing.action,
    parsed.data.threshold ?? existing.threshold,
    parsed.data.terms ? JSON.stringify(parsed.data.terms) : existing.terms_json,
    req.params.id
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'automod.rule_updated',
    resourceType: 'automod_rule',
    resourceId: req.params.id,
    newValue: parsed.data,
    result: 'success',
  });
  res.json({ ok: true });
});

apiRouter.post('/automod/test', async (req: Request, res: Response) => {
  const schema = z.object({
    content: z.string(),
    mentionCount: z.number().int().min(0).max(50).optional(),
    recentMessageCountIn10s: z.number().int().min(1).max(50).optional(),
    recentIdenticalCount: z.number().int().min(1).max(20).optional(),
    authorRoleId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid test payload.' });

  const db = await getDb();
  const rows = await db.prepare('SELECT * FROM automod_rules').all() as Array<Record<string, unknown>>;
  const rules: AutoModRuleConfig[] = rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    type: r.type as AutoModRuleConfig['type'],
    enabled: Boolean(r.enabled),
    action: r.action as AutoModRuleConfig['action'],
    threshold: Number(r.threshold),
    terms: JSON.parse(String(r.terms_json || '[]')),
    exemptRoleIds: JSON.parse(String(r.exempt_roles_json || '[]')),
    exemptChannelIds: JSON.parse(String(r.exempt_channels_json || '[]')),
  }));

  const matches = evaluateAutoMod(rules, {
    content: parsed.data.content,
    authorId: 'tester',
    authorRoleIds: parsed.data.authorRoleId ? [parsed.data.authorRoleId] : ['role_member'],
    channelId: '𖤍・general',
    mentionCount: parsed.data.mentionCount ?? 0,
    recentMessageCountIn10s: parsed.data.recentMessageCountIn10s ?? 1,
    recentIdenticalCount: parsed.data.recentIdenticalCount ?? 1,
  });

  res.json({ matches });
});

// ============================================================================
// ============================================================================
// 9B. LOCAL BRAND MEDIA UPLOAD (ZERO EXTERNAL INTERNET IMAGES)
// ============================================================================
const UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'uploads');
const MAX_MEDIA_BYTES = 4 * 1024 * 1024;

function detectImageMagic(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

apiRouter.post(
  '/media/upload',
  requireAnyPermission(['media.upload', 'giveaways.manage', 'announcements.send', 'events.manage', 'config.manage']),
  async (req: Request, res: Response) => {
    const schema = z.object({
      dataUrl: z.string().min(32).max(6_200_000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'صيغة الصورة غير صالحة أو الحجم يتجاوز الحد المسموح (4MB).' });
      return;
    }

    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(parsed.data.dataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'يدعم النظام صور PNG و JPEG و WebP و GIF فقط.' });
      return;
    }

    const buf = Buffer.from(match[2], 'base64');
    if (buf.length < 32 || buf.length > MAX_MEDIA_BYTES) {
      res.status(400).json({ error: 'حجم الصورة يجب أن يكون أقل من 4 ميجابايت.' });
      return;
    }

    const magic = detectImageMagic(buf);
    if (!magic) {
      res.status(400).json({ error: 'محتوى الملف لا يطابق صورة حقيقية صالحة.' });
      return;
    }

    const fileName = `grab_media_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${magic.ext}`;
    let publicUrl = `/assets/uploads/${fileName}`;

    if (process.env.VERCEL) {
      const db = await getDb();
      await db.run(
        `INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?)`,
        `uploaded_media_${fileName}`,
        JSON.stringify({ mime: magic.mime, base64: buf.toString('base64') }),
        req.authUser!.id,
        new Date().toISOString()
      );
      publicUrl = `/api/media/uploads/${fileName}`;
    } else {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const confinedPath = resolveConfinedPath(UPLOADS_DIR, fileName);
      if (!confinedPath) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }
      fs.writeFileSync(confinedPath, buf);
    }

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'media.uploaded',
      resourceType: 'media',
      resourceId: fileName,
      newValue: { url: publicUrl, bytes: buf.length, mime: magic.mime },
      result: 'success',
    });

    res.status(201).json({ url: publicUrl, bytes: buf.length, mime: magic.mime });
  }
);

// 10. ANNOUNCEMENTS & EVENTS
// ============================================================================
apiRouter.get('/announcements', requireAnyPermission(['announcements.view', 'announcements.send']), async (_req: Request, res: Response) => {
  const db = await getDb();
  const rows = await db
    .prepare(`
      SELECT a.*, u.display_name as authorName
      FROM announcements a
      INNER JOIN users u ON u.id = a.author_id
      ORDER BY a.created_at DESC
    `)
    .all();
  res.json({ announcements: rows });
});

apiRouter.post('/announcements', requirePermission('announcements.send'), async (req: Request, res: Response) => {
  const schema = z.object({
    channelName: z.string().min(2).max(60),
    title: z.string().min(2).max(120),
    body: z.string().min(4).max(2000),
    status: z.enum(['sent', 'scheduled', 'template', 'draft']),
    scheduledFor: z.string().optional(),
    bannerUrl: z.string().max(260).nullable().optional(),
    bannerPosition: z.enum(['top', 'center', 'bottom']).optional(),
    buttons: z.array(z.object({ label: z.string().min(1).max(40), style: z.enum(['primary', 'secondary']) })).max(3).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Please complete title, channel, and content.' });

  const d = parsed.data;
  if (!isAllowedLocalBannerUrl(d.bannerUrl)) {
    res.status(400).json({ error: 'يُسمح فقط باستخدام بانرات غراب المحلية أو الصور المرفوعة من جهازك.' });
    return;
  }

  const db = await getDb();
  const id = `ann_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const cleanBanner = d.bannerUrl?.trim() || null;
  const cleanPos = d.bannerPosition ?? 'center';

  await db.prepare(`
    INSERT INTO announcements (id, channel_name, title, body, buttons_json, banner_url, banner_position, status, scheduled_for, sent_at, author_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    d.channelName,
    d.title.trim(),
    d.body.trim(),
    JSON.stringify(d.buttons ?? []),
    cleanBanner,
    cleanPos,
    d.status,
    d.scheduledFor ?? null,
    d.status === 'sent' ? nowIso : null,
    req.authUser!.id,
    nowIso
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: `announcement.${d.status}`,
    resourceType: 'announcement',
    resourceId: id,
    newValue: { channel: d.channelName, title: d.title, bannerUrl: cleanBanner, bannerPosition: cleanPos },
    result: 'success',
  });
  res.status(201).json({ id, bannerUrl: cleanBanner, bannerPosition: cleanPos });
});

apiRouter.patch('/announcements/:id/banner', requirePermission('announcements.send'), async (req: Request, res: Response) => {
  const schema = z.object({
    bannerUrl: z.string().max(260).nullable(),
    bannerPosition: z.enum(['top', 'center', 'bottom']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid banner update payload.' });
  if (!isAllowedLocalBannerUrl(parsed.data.bannerUrl)) {
    return void res.status(400).json({ error: 'يُسمح فقط باستخدام بانرات غراب المحلية أو الصور المرفوعة من جهازك.' });
  }

  const db = await getDb();
  const existing = await db.prepare('SELECT id FROM announcements WHERE id = ?').get(req.params.id);
  if (!existing) return void res.status(404).json({ error: 'Announcement not found.' });

  const cleanBanner = parsed.data.bannerUrl?.trim() || null;
  const cleanPos = parsed.data.bannerPosition ?? 'center';
  await db.prepare('UPDATE announcements SET banner_url = ?, banner_position = ? WHERE id = ?').run(
    cleanBanner,
    cleanPos,
    req.params.id
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'announcement.banner_updated',
    resourceType: 'announcement',
    resourceId: req.params.id,
    newValue: { bannerUrl: cleanBanner, bannerPosition: cleanPos },
    result: 'success',
  });
  res.json({ ok: true, bannerUrl: cleanBanner, bannerPosition: cleanPos });
});

apiRouter.delete('/announcements/:id', requirePermission('announcements.send'), async (req: Request, res: Response) => {
  const db = await getDb();
  await db.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id);
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'announcement.deleted',
    resourceType: 'announcement',
    resourceId: req.params.id,
    result: 'success',
  });
  res.json({ ok: true });
});

apiRouter.get('/events', requireAnyPermission(['events.view', 'events.manage']), async (req: Request, res: Response) => {
  const db = await getDb();
  const events = await db
    .prepare(`
      SELECT e.*, u.display_name as hostName,
             (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id) as participantCount,
             (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.attended = 1) as attendedCount
      FROM events e
      INNER JOIN users u ON u.id = e.host_id
      ORDER BY e.starts_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const myRegs = req.authUser
    ? new Set(
        (
          await db.prepare('SELECT event_id FROM event_registrations WHERE user_id = ?').all(req.authUser.id) as Array<{
            event_id: string;
          }>
        ).map((r) => r.event_id)
      )
    : new Set<string>();

  res.json({
    events: events.map((e) => ({
      ...e,
      registeredByMe: myRegs.has(String(e.id)),
    })),
  });
});

apiRouter.post('/events', requirePermission('events.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    title: z.string().min(3).max(120),
    description: z.string().min(5).max(1000),
    category: z.enum(['study', 'coding', 'community', 'competition']),
    startsAt: z.string().min(8),
    maxParticipants: z.number().int().min(2).max(500).optional(),
    bannerUrl: z.string().max(260).nullable().optional(),
    bannerPosition: z.enum(['top', 'center', 'bottom']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Please complete event details.' });

  const d = parsed.data;
  if (!isAllowedLocalBannerUrl(d.bannerUrl)) {
    res.status(400).json({ error: 'يُسمح فقط باستخدام بانرات غراب المحلية أو الصور المرفوعة من جهازك.' });
    return;
  }

  const db = await getDb();
  const id = `evt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const cleanBanner = d.bannerUrl?.trim() || null;
  const cleanPos = d.bannerPosition ?? 'center';
  await db.prepare(`
    INSERT INTO events (id, title, description, category, starts_at, status, host_id, max_participants, banner_url, banner_position, created_at)
    VALUES (?, ?, ?, ?, ?, 'upcoming', ?, ?, ?, ?, ?)
  `).run(
    id,
    d.title.trim(),
    d.description.trim(),
    d.category,
    d.startsAt,
    req.authUser!.id,
    d.maxParticipants ?? 50,
    cleanBanner,
    cleanPos,
    new Date().toISOString()
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'event.created',
    resourceType: 'event',
    resourceId: id,
    newValue: { title: d.title, startsAt: d.startsAt, bannerUrl: cleanBanner },
    result: 'success',
  });
  res.status(201).json({ id, bannerUrl: cleanBanner, bannerPosition: cleanPos });
});

apiRouter.post('/events/:id/register', requireAuth, async (req: Request, res: Response) => {
  const db = await getDb();
  const existing = await db
    .prepare('SELECT * FROM event_registrations WHERE event_id = ? AND user_id = ?')
    .get(req.params.id, req.authUser!.id);
  if (existing) {
    await db.prepare('DELETE FROM event_registrations WHERE event_id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
    res.json({ registered: false });
  } else {
    await db.prepare('INSERT INTO event_registrations (event_id, user_id, attended, registered_at) VALUES (?, ?, 0, ?)').run(
      req.params.id,
      req.authUser!.id,
      new Date().toISOString()
    );
    res.json({ registered: true });
  }
});

// ============================================================================
// 11. SECURITY CENTER & IMMUTABLE AUDIT LOGS
// ============================================================================
apiRouter.get('/security/incidents', requirePermission('security.view'), async (_req: Request, res: Response) => {
  const db = await getDb();
  const incidents = await db.prepare('SELECT * FROM security_incidents ORDER BY created_at DESC LIMIT 30').all();
  const config = await getConfigMap();
  res.json({ incidents, config: config.security });
});

apiRouter.post('/security/incidents', requirePermission('security.contain'), async (req: Request, res: Response) => {
  const schema = z.object({
    threatType: z.enum([
      'suspicious_joins',
      'raid_pattern',
      'spam_attack',
      'unusual_role_change',
      'channel_perm_change',
      'suspicious_admin_action',
      'unauthorized_access',
      'webhook_misuse',
    ]),
    title: z.string().min(4).max(120),
    details: z.string().min(5).max(500),
    eventCount: z.number().int().min(1).max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid security incident report.' });

  const assessment = assessSecurityThreat({
    threatType: parsed.data.threatType,
    eventCount: parsed.data.eventCount ?? 1,
  });

  const db = await getDb();
  const id = `sec_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();

  await db.prepare(`
    INSERT INTO security_incidents (id, threat_type, risk_level, status, title, details, containment_action, requires_owner_confirmation, owner_confirmed, created_at)
    VALUES (?, ?, ?, 'open', ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    parsed.data.threatType,
    assessment.riskLevel,
    parsed.data.title.trim(),
    parsed.data.details.trim(),
    assessment.recommendedContainment,
    assessment.requiresOwnerConfirmation ? 1 : 0,
    nowIso
  );

  realtimeHub.broadcast('security.alert', { id, riskLevel: assessment.riskLevel, title: parsed.data.title });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'security.incident_recorded',
    resourceType: 'security_incident',
    resourceId: id,
    newValue: { riskLevel: assessment.riskLevel, threatType: parsed.data.threatType },
    result: 'success',
  });
  res.status(201).json({ id, assessment });
});

apiRouter.patch('/security/incidents/:id', requirePermission('security.contain'), async (req: Request, res: Response) => {
  const schema = z.object({
    action: z.enum(['contain', 'resolve', 'owner_confirm']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid security action.' });

  const db = await getDb();
  const inc = await db.prepare('SELECT * FROM security_incidents WHERE id = ?').get(req.params.id) as
    | { id: string; requires_owner_confirmation: number; owner_confirmed: number; status: string }
    | undefined;
  if (!inc) return void res.status(404).json({ error: 'Security incident not found.' });

  if (parsed.data.action === 'owner_confirm') {
    if (!req.authUser!.isOwner) {
      return void res.status(403).json({ error: 'Only the Server Owner may confirm destructive or critical containment actions.' });
    }
    await db.prepare("UPDATE security_incidents SET owner_confirmed = 1, status = 'contained' WHERE id = ?").run(inc.id);
  } else if (parsed.data.action === 'contain') {
    if (inc.requires_owner_confirmation && !inc.owner_confirmed && !req.authUser!.isOwner) {
      return void res.status(403).json({ error: 'This incident requires Owner confirmation before containment.' });
    }
    await db.prepare("UPDATE security_incidents SET status = 'contained' WHERE id = ?").run(inc.id);
  } else if (parsed.data.action === 'resolve') {
    await db.prepare("UPDATE security_incidents SET status = 'resolved', resolved_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      inc.id
    );
  }

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: `security.${parsed.data.action}`,
    resourceType: 'security_incident',
    resourceId: inc.id,
    newValue: { action: parsed.data.action },
    result: 'success',
  });
  res.json({ ok: true });
});

apiRouter.get('/audit', requireOwner, async (req: Request, res: Response) => {
  const db = await getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const resultFilter = typeof req.query.result === 'string' ? req.query.result : '';
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category : 'all';
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));

  let query = 'SELECT * FROM audit_logs WHERE 1=1';
  const params: unknown[] = [];

  if (resultFilter && ['success', 'denied', 'failed'].includes(resultFilter)) {
    query += ' AND result = ?';
    params.push(resultFilter);
  }

  query += ' ORDER BY created_at DESC LIMIT 300';
  const rawLogs = await db.prepare(query).all(...params) as RawAuditLogRow[];

  const userRows = await db
    .prepare('SELECT id, display_name as displayName, username FROM users')
    .all() as Array<{ id: string; displayName: string; username: string }>;
  const usersById = new Map(userRows.map((u) => [u.id, u]));

  const roleRows = await db
    .prepare('SELECT id, name FROM roles')
    .all() as Array<{ id: string; name: string }>;
  const rolesById = new Map(roleRows.map((r) => [r.id, r]));

  const formattedAll = rawLogs.map((row) => formatAuditLogEntry(row, usersById, rolesById));

  const summary = {
    total: formattedAll.length,
    roles: formattedAll.filter((e) => e.category === 'roles').length,
    config: formattedAll.filter((e) => e.category === 'config').length,
    moderation: formattedAll.filter((e) => e.category === 'moderation').length,
    security: formattedAll.filter((e) => e.category === 'security').length,
  };

  let filtered = formattedAll;
  if (categoryFilter && categoryFilter !== 'all') {
    const validCategories: AuditCategory[] = ['roles', 'config', 'moderation', 'security', 'other'];
    if (validCategories.includes(categoryFilter as AuditCategory)) {
      filtered = filtered.filter((e) => e.category === categoryFilter);
    }
  }
  if (search) {
    filtered = filtered.filter(
      (e) =>
        e.actorName.toLowerCase().includes(search) ||
        (e.targetUserName?.toLowerCase().includes(search) ?? false) ||
        e.targetLabel.toLowerCase().includes(search) ||
        e.action.toLowerCase().includes(search) ||
        e.descriptionAr.toLowerCase().includes(search) ||
        e.descriptionEn.toLowerCase().includes(search) ||
        e.resourceId.toLowerCase().includes(search)
    );
  }

  res.json({
    logs: filtered.slice(0, limit),
    summary,
  });
});

// ============================================================================
// 12. CONFIGURATION CENTER, BOT CONTROLS & PANEL DEPLOYMENT (Discord REST v10)
// ============================================================================
apiRouter.get(
  '/config',
  requireAnyPermission(['config.manage', 'permissions.manage', 'tickets.configure', 'voice.manage_all', 'bot.setup']),
  async (_req: Request, res: Response) => {
    res.json({
      config: await getConfigMap(),
      presets: [
        { id: 'balanced_academy', name: 'Balanced Academy', description: 'Standard study XP, active Auto-Mod, and 30s temporary voice cleanup.' },
        { id: 'exam_focus', name: 'Exam Focus Mode', description: 'Boosted study reminders, stricter spam thresholds, and quiet room limits.' },
        { id: 'lockdown_safe', name: 'Safe Containment Preset', description: 'Enables Safe Mode, raises raid sensitivity, and restricts newcomer permissions.' },
      ],
    });
  }
);

apiRouter.put(
  '/config/:section',
  requireAnyPermission(['config.manage', 'tickets.configure', 'voice.manage_all', 'bot.setup']),
  async (req: Request, res: Response) => {
    const section = req.params.section;
    const allowedSections = [
      'systems',
      'maintenanceMode',
      'safeMode',
      'activePreset',
      'guildName',
      'welcome',
      'tempVoice',
      'study',
      'ai',
      'security',
      'moderation',
      'botControls',
    ];
    if (!allowedSections.includes(section)) {
      res.status(400).json({ error: `Unknown configuration section: ${section}` });
      return;
    }

    const db = await getDb();
    const prevRow = (await db.prepare('SELECT value_json FROM guild_config WHERE key = ?').get(section)) as { value_json: string } | undefined;
    const prevValue = prevRow ? JSON.parse(prevRow.value_json) : null;
    const nextValue = req.body.value;

    await db.prepare(`
      INSERT INTO guild_config (key, value_json, updated_by, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `).run(section, JSON.stringify(nextValue), req.authUser!.id, new Date().toISOString());

    if (section === 'welcome' || section === 'systems') {
      welcomeCardService.clearCache();
    }

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: `config.updated.${section}`,
      resourceType: 'guild_config',
      resourceId: section,
      previousValue: prevValue,
      newValue: nextValue,
      result: 'success',
    });
    realtimeHub.broadcast('config.updated', { section });
    res.json({ ok: true, section, value: nextValue });
  }
);

apiRouter.get('/bot/blueprint', requireAnyPermission(['bot.setup', 'config.manage']), async (_req: Request, res: Response) => {
  const db = await getDb();
  const cfg = await getConfigMap();
  const existingRoles = ((await db.prepare('SELECT name FROM roles').all()) as Array<{ name: string }>).map((r) => r.name);
  const dryRunPlan = planIdempotentSetup({
    roles: existingRoles,
    categories: [],
    channels: [],
    botHasManageRoles: true,
    botHasManageChannels: true,
  });

  res.json({
    telemetry: await getLiveBotTelemetry(),
    rolesBlueprint: GRAB_ROLES_BLUEPRINT,
    structureBlueprint: GRAB_STRUCTURE_BLUEPRINT,
    commands: [],
    botControls: cfg.botControls ?? {},
    tempVoice: cfg.tempVoice ?? {},
    tickets: cfg.tickets ?? {},
    dryRunPlan,
    discordRequirements: {
      intents: ['Guilds', 'GuildMembers', 'GuildMessages', 'MessageContent', 'GuildVoiceStates', 'GuildModeration'],
      permissions: [
        { name: 'Manage Roles', reason: 'Required to synchronize 𖤍・ roles and awards.' },
        { name: 'Manage Channels', reason: 'Required for multi-hub Temporary Voice Room creation/cleanup.' },
        { name: 'Manage Nicknames', reason: 'Required to automatically apply the (𖤍) prefix when new members join.' },
        { name: 'Moderate Members', reason: 'Required for audited timeouts and reversible restrictions.' },
        { name: 'Manage Messages', reason: 'Required for Auto-Moderation and interactive panel maintenance.' },
        { name: 'Move Members', reason: 'Required to move members automatically from Voice Hubs into their private room.' },
      ],
    },
  });
});

apiRouter.post(
  '/bot/deploy-panel',
  requireAnyPermission(['bot.setup', 'config.manage', 'voice.manage_all', 'tickets.configure']),
  async (req: Request, res: Response) => {
    const schema = z.object({
      panelType: z.enum(['profile_panel', 'voice_control_panel', 'ticket_panel']),
      channelIdOrName: z.string().min(1).max(100),
      title: z.string().max(120).optional(),
      body: z.string().max(1200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'يرجى تحديد نوع اللوحة واسم أو معرّف القناة.' });
      return;
    }

    if (parsed.data.panelType === 'ticket_panel') {
      const settings = await readAllTicketSettingsAsync();
      const types = await listAllTicketTypesAsync();
      const pub = await discordRest.publishTicketPanels({
        openChannelId: settings.ticket_open_channel || parsed.data.channelIdOrName.trim(),
        rulesChannelId: settings.ticket_rules_channel || '',
        panelTitle: settings.ticket_panel_title || DEFAULT_TICKET_SETTINGS.ticket_panel_title,
        panelText: settings.ticket_panel_text || DEFAULT_TICKET_SETTINGS.ticket_panel_text,
        rulesText: settings.ticket_rules_text || DEFAULT_TICKET_SETTINGS.ticket_rules_text,
        oldOpenMessageId: settings.ticket_msg_open || '',
        oldRulesMessageId: settings.ticket_msg_rules || '',
        types,
      });
      if (pub.open.ok && pub.open.messageId) {
        await writeTicketSettingAsync('ticket_msg_open', pub.open.messageId, req.authUser!.id);
      }
      if (pub.rules.ok && pub.rules.messageId) {
        await writeTicketSettingAsync('ticket_msg_rules', pub.rules.messageId, req.authUser!.id);
      }
      const sent = pub.open.ok || pub.rules.ok;
      await recordAudit({
        actorId: req.authUser!.id,
        actorName: req.authUser!.displayName,
        action: 'bot.panel_deployed.ticket_panel',
        resourceType: 'discord_panel',
        resourceId: parsed.data.channelIdOrName,
        newValue: pub,
        result: sent ? 'success' : 'failed',
      });
      if (!sent) {
        res.status(503).json({ ok: false, error: pub.open.error || pub.rules.error || 'Discord REST delivery failed.' });
        return;
      }
      res.json({ ok: true, sent: true, open: pub.open, rules: pub.rules });
      return;
    }

    const result = await discordRest.deployDiscordPanel({
      panelType: parsed.data.panelType,
      channelIdOrName: parsed.data.channelIdOrName.trim(),
      title: parsed.data.title,
      body: parsed.data.body,
    });

    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: `bot.panel_deployed.${parsed.data.panelType}`,
      resourceType: 'discord_panel',
      resourceId: parsed.data.channelIdOrName,
      newValue: result,
      result: result.sent ? 'success' : 'failed',
    });

    if (!result.sent) {
      res.status(503).json({ ok: false, error: result.error || 'Discord REST delivery failed.' });
      return;
    }
    res.json({ ok: true, ...result });
  }
);

apiRouter.post('/bot/clear-commands', requireAnyPermission(['bot.setup', 'config.manage']), async (req: Request, res: Response) => {
  const result = await discordRest.clearAllSlashCommands();
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'bot.slash_commands_cleared',
    resourceType: 'discord_bot',
    resourceId: 'slash_commands',
    newValue: result,
    result: result.cleared ? 'success' : 'failed',
  });
  res.json({ ok: true, ...result });
});

apiRouter.get('/analytics', requirePermission('analytics.view'), async (req: Request, res: Response) => {
  const db = await getDb();
  const range = typeof req.query.range === 'string' ? req.query.range : 'weekly';
  const days = range === 'daily' ? 3 : range === 'weekly' ? 7 : 14;
  const rows = (
    await db
      .prepare('SELECT * FROM daily_statistics ORDER BY date DESC LIMIT ?')
      .all(days)
  ).reverse();
  res.json({ range, data: rows });
});

apiRouter.get('/backups', requireAnyPermission(['backup.create', 'backup.restore']), async (_req: Request, res: Response) => {
  const db = await getDb();
  const backups = await db.prepare('SELECT * FROM backups ORDER BY created_at DESC LIMIT 20').all();
  res.json({ backups });
});

apiRouter.post('/backups', requirePermission('backup.create'), async (req: Request, res: Response) => {
  const schema = z.object({
    label: z.string().min(2).max(80),
    scope: z.enum(['full', 'config']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Provide a backup label and scope.' });

  const created = await createSnapshotBackup({
    label: parsed.data.label.trim(),
    scope: parsed.data.scope,
    createdBy: req.authUser!.displayName,
  });

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'backup.created',
    resourceType: 'backup',
    resourceId: created.id,
    newValue: { label: created.label, scope: created.scope, sizeBytes: created.sizeBytes },
    result: 'success',
  });
  res.status(201).json({ backup: created });
});

apiRouter.get('/backups/:id/preview', requirePermission('backup.restore'), async (req: Request, res: Response) => {
  const preview = await previewBackupRestore(req.params.id);
  res.json(preview);
});

apiRouter.post('/backups/:id/restore', requirePermission('backup.restore'), async (req: Request, res: Response) => {
  if (req.body?.confirm !== true) {
    res.status(400).json({ error: 'Explicit confirmation (confirm: true) is required before restoring a backup.' });
    return;
  }

  try {
    const result = await executeBackupRestore(req.params.id);
    await recordAudit({
      actorId: req.authUser!.id,
      actorName: req.authUser!.displayName,
      action: 'backup.restored',
      resourceType: 'backup',
      resourceId: req.params.id,
      newValue: result,
      result: 'success',
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed.' });
  }
});

// ============================================================================
// 13. STUDY SQUADS & POMODORO CHALLENGES
// ============================================================================
apiRouter.get('/squads', requireAnyPermission(['study.use', 'squads.create']), async (req: Request, res: Response) => {
  const db = await getDb();
  const squadRows = await db
    .prepare(`
      SELECT s.*, u.display_name as leaderName, u.username as leaderUsername
      FROM study_squads s
      INNER JOIN users u ON u.id = s.leader_id
      ORDER BY s.logged_minutes DESC, s.created_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const memberRows = await db
    .prepare(`
      SELECT m.squad_id, m.user_id, m.contributed_minutes, m.joined_at, u.display_name, u.username
      FROM study_squad_members m
      INNER JOIN users u ON u.id = m.user_id
      ORDER BY m.contributed_minutes DESC
    `)
    .all() as Array<{
    squad_id: string;
    user_id: string;
    contributed_minutes: number;
    joined_at: string;
    display_name: string;
    username: string;
  }>;

  const membersBySquad = new Map<string, typeof memberRows>();
  for (const m of memberRows) {
    const list = membersBySquad.get(m.squad_id) ?? [];
    list.push(m);
    membersBySquad.set(m.squad_id, list);
  }

  const squads = squadRows.map((s) => {
    const members = membersBySquad.get(String(s.id)) ?? [];
    const loggedMinutes = Number(s.logged_minutes || 0);
    const weeklyGoalMinutes = Number(s.weekly_goal_minutes || 600);
    const progress = evaluateSquadProgress(loggedMinutes, weeklyGoalMinutes);
    return {
      id: s.id,
      name: s.name,
      subject: s.subject,
      description: s.description,
      pomodoroMode: s.pomodoro_mode,
      weeklyGoalMinutes,
      loggedMinutes,
      leaderId: s.leader_id,
      leaderName: s.leaderName,
      maxMembers: Number(s.max_members || 8),
      status: s.status,
      createdAt: s.created_at,
      progress,
      isMember: Boolean(req.authUser && members.some((m) => m.user_id === req.authUser!.id)),
      members: members.map((m) => ({
        userId: m.user_id,
        displayName: m.display_name,
        username: m.username,
        contributedMinutes: m.contributed_minutes,
        joinedAt: m.joined_at,
      })),
    };
  });

  res.json({ squads });
});

apiRouter.post('/squads', requireAnyPermission(['squads.create', 'study.use']), async (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(3).max(80),
    subject: z.string().min(2).max(80),
    description: z.string().max(240).optional(),
    pomodoroMode: z.enum(['25/5', '50/10', '90/15']),
    weeklyGoalMinutes: z.number().int().min(120).max(6000),
    maxMembers: z.number().int().min(2).max(20).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'يرجى إدخال اسم الفرقة والموضوع والهدف الأسبوعي بشكل صحيح.' });
    return;
  }

  const db = await getDb();
  const id = `sq_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const d = parsed.data;

  await db.transaction(async (tx) => {
    await tx.prepare(`
      INSERT INTO study_squads (id, name, subject, description, pomodoro_mode, weekly_goal_minutes, logged_minutes, leader_id, max_members, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'active', ?)
    `).run(id, d.name.trim(), d.subject.trim(), (d.description || '').trim(), d.pomodoroMode, d.weeklyGoalMinutes, req.authUser!.id, d.maxMembers ?? 8, nowIso);

    await tx.prepare(`
      INSERT INTO study_squad_members (squad_id, user_id, contributed_minutes, joined_at)
      VALUES (?, ?, 0, ?)
    `).run(id, req.authUser!.id, nowIso);
  });

  realtimeHub.broadcast('squad.created', { id, name: d.name.trim() });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'squad.created',
    resourceType: 'study_squad',
    resourceId: id,
    newValue: d,
    result: 'success',
  });
  res.status(201).json({ id });
});

apiRouter.post('/squads/:id/membership', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({ action: z.enum(['join', 'leave']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid squad membership action.' });

  const db = await getDb();
  const squad = await db.prepare('SELECT id, name, max_members FROM study_squads WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; max_members: number }
    | undefined;
  if (!squad) return void res.status(404).json({ error: 'Study squad not found.' });

  if (parsed.data.action === 'join') {
    const count = (await db.prepare('SELECT COUNT(*) as c FROM study_squad_members WHERE squad_id = ?').get(squad.id) as { c: number }).c;
    const already = await db
      .prepare('SELECT 1 FROM study_squad_members WHERE squad_id = ? AND user_id = ?')
      .get(squad.id, req.authUser!.id);
    if (!already && count >= squad.max_members) {
      return void res.status(400).json({ error: 'هذه الفرقة وصلت للحد الأقصى من الأعضاء.' });
    }
    await db.prepare('INSERT OR IGNORE INTO study_squad_members (squad_id, user_id, contributed_minutes, joined_at) VALUES (?, ?, 0, ?)').run(
      squad.id,
      req.authUser!.id,
      new Date().toISOString()
    );
  } else {
    await db.prepare('DELETE FROM study_squad_members WHERE squad_id = ? AND user_id = ?').run(squad.id, req.authUser!.id);
  }

  realtimeHub.broadcast('squad.membership', { squadId: squad.id, action: parsed.data.action });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: `squad.${parsed.data.action}`,
    resourceType: 'study_squad',
    resourceId: squad.id,
    newValue: { squadName: squad.name },
    result: 'success',
  });
  res.json({ ok: true });
});

apiRouter.post('/squads/:id/log', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({ minutes: z.number().int().min(5).max(360) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'أدخل مدة تركيز بين 5 و 360 دقيقة.' });

  const db = await getDb();
  const squad = await db.prepare('SELECT id, name, pomodoro_mode FROM study_squads WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; pomodoro_mode: PomodoroMode }
    | undefined;
  if (!squad) return void res.status(404).json({ error: 'Study squad not found.' });

  const minutes = parsed.data.minutes;
  const xpEarned = calculateSquadContributionXp(minutes, squad.pomodoro_mode);
  const nowIso = new Date().toISOString();

  const profile = await db.prepare('SELECT xp FROM member_profiles WHERE user_id = ?').get(req.authUser!.id) as
    | { xp: number }
    | undefined;
  const newXp = (profile?.xp ?? 0) + xpEarned;
  const newLevel = calculateLevelFromXp(newXp).level;

  await db.transaction(async (tx) => {
    await tx.prepare('INSERT OR IGNORE INTO study_squad_members (squad_id, user_id, contributed_minutes, joined_at) VALUES (?, ?, 0, ?)').run(
      squad.id,
      req.authUser!.id,
      nowIso
    );
    await tx.prepare('UPDATE study_squads SET logged_minutes = logged_minutes + ? WHERE id = ?').run(minutes, squad.id);
    await tx.prepare('UPDATE study_squad_members SET contributed_minutes = contributed_minutes + ? WHERE squad_id = ? AND user_id = ?').run(
      minutes,
      squad.id,
      req.authUser!.id
    );
    await tx.prepare('UPDATE member_profiles SET study_minutes = study_minutes + ?, xp = ?, level = ? WHERE user_id = ?').run(
      minutes,
      newXp,
      newLevel,
      req.authUser!.id
    );
  });

  realtimeHub.broadcast('squad.logged', { squadId: squad.id, minutes, xpEarned });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'squad.minutes_logged',
    resourceType: 'study_squad',
    resourceId: squad.id,
    newValue: { minutes, xpEarned, squadName: squad.name },
    result: 'success',
  });
  res.json({ ok: true, minutes, xpEarned, newLevel });
});

// ============================================================================
// 14. CUSTOM BOT COMMANDS & AUTO-RESPONDERS
// ============================================================================
apiRouter.get('/custom-commands', requireAnyPermission(['commands.manage', 'config.manage']), async (_req: Request, res: Response) => {
  const db = await getDb();
  const rows = await db
    .prepare('SELECT * FROM custom_commands ORDER BY uses_count DESC, created_at DESC')
    .all() as Array<Record<string, unknown>>;

  res.json({
    commands: rows.map((r) => ({
      id: r.id,
      triggerText: r.trigger_text,
      matchType: r.match_type,
      title: r.title,
      responseBody: r.response_body,
      useComponentsV2: Boolean(r.use_components_v2),
      cooldownSeconds: Number(r.cooldown_seconds || 0),
      enabled: Boolean(r.enabled),
      usesCount: Number(r.uses_count || 0),
      createdBy: r.created_by,
      createdAt: r.created_at,
    })),
  });
});

apiRouter.post('/custom-commands', requireAnyPermission(['commands.manage', 'config.manage']), async (req: Request, res: Response) => {
  const schema = z.object({
    triggerText: z.string().min(2).max(40),
    matchType: z.enum(['exact', 'starts_with', 'contains']),
    title: z.string().min(2).max(90),
    responseBody: z.string().min(4).max(1200),
    useComponentsV2: z.boolean().optional(),
    cooldownSeconds: z.number().int().min(0).max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'يرجى التحقق من نص الأمر المخصص والعنوان والرد.' });
    return;
  }

  const db = await getDb();
  const triggerClean = parsed.data.triggerText.trim();
  const existing = await db.prepare('SELECT id FROM custom_commands WHERE LOWER(trigger_text) = LOWER(?)').get(triggerClean);
  if (existing) {
    res.status(409).json({ error: 'هذا المحفّز موجود مسبقاً. اختر نصاً مختلفاً.' });
    return;
  }

  const id = `cc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();
  await db.prepare(`
    INSERT INTO custom_commands (id, trigger_text, match_type, title, response_body, use_components_v2, cooldown_seconds, enabled, uses_count, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
  `).run(
    id,
    triggerClean,
    parsed.data.matchType,
    parsed.data.title.trim(),
    parsed.data.responseBody.trim(),
    parsed.data.useComponentsV2 === false ? 0 : 1,
    parsed.data.cooldownSeconds ?? 10,
    req.authUser!.displayName,
    nowIso
  );

  realtimeHub.broadcast('custom_command.created', { id, triggerText: triggerClean });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'custom_command.created',
    resourceType: 'custom_command',
    resourceId: id,
    newValue: { triggerText: triggerClean, matchType: parsed.data.matchType },
    result: 'success',
  });
  res.status(201).json({ id });
});

apiRouter.patch('/custom-commands/:id', requireAnyPermission(['commands.manage', 'config.manage']), async (req: Request, res: Response) => {
  const schema = z.object({
    enabled: z.boolean().optional(),
    title: z.string().min(2).max(90).optional(),
    responseBody: z.string().min(4).max(1200).optional(),
    cooldownSeconds: z.number().int().min(0).max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid custom command update.' });

  const db = await getDb();
  const existing = await db.prepare('SELECT * FROM custom_commands WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) return void res.status(404).json({ error: 'Custom command not found.' });

  await db.prepare(`
    UPDATE custom_commands
    SET enabled = ?, title = ?, response_body = ?, cooldown_seconds = ?
    WHERE id = ?
  `).run(
    parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : existing.enabled,
    parsed.data.title ?? existing.title,
    parsed.data.responseBody ?? existing.response_body,
    parsed.data.cooldownSeconds ?? existing.cooldown_seconds,
    req.params.id
  );

  realtimeHub.broadcast('custom_command.updated', { id: req.params.id });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'custom_command.updated',
    resourceType: 'custom_command',
    resourceId: req.params.id,
    newValue: parsed.data,
    result: 'success',
  });
  res.json({ ok: true });
});

apiRouter.delete('/custom-commands/:id', requireAnyPermission(['commands.manage', 'config.manage']), async (req: Request, res: Response) => {
  const db = await getDb();
  const existing = await db.prepare('SELECT id, trigger_text FROM custom_commands WHERE id = ?').get(req.params.id) as
    | { id: string; trigger_text: string }
    | undefined;
  if (!existing) return void res.status(404).json({ error: 'Custom command not found.' });

  await db.prepare('DELETE FROM custom_commands WHERE id = ?').run(existing.id);
  realtimeHub.broadcast('custom_command.deleted', { id: existing.id });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'custom_command.deleted',
    resourceType: 'custom_command',
    resourceId: existing.id,
    previousValue: existing,
    result: 'success',
  });
  res.json({ ok: true });
});

apiRouter.post('/custom-commands/test', async (req: Request, res: Response) => {
  const schema = z.object({
    message: z.string().min(1).max(300),
    sampleUser: z.string().max(60).optional(),
    sampleChannel: z.string().max(60).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'أدخل رسالة تجريبية لاختبار المحفّزات.' });

  const db = await getDb();
  const rows = await db
    .prepare('SELECT id, trigger_text, match_type, title, response_body, use_components_v2, cooldown_seconds, enabled FROM custom_commands WHERE enabled = 1')
    .all() as Array<{
    id: string;
    trigger_text: string;
    match_type: CustomCommandRecord['matchType'];
    title: string;
    response_body: string;
    use_components_v2: number;
    cooldown_seconds: number;
    enabled: number;
  }>;

  const commands: CustomCommandRecord[] = rows.map((r) => ({
    id: r.id,
    triggerText: r.trigger_text,
    matchType: r.match_type,
    title: r.title,
    responseBody: r.response_body,
    useComponentsV2: Boolean(r.use_components_v2),
    cooldownSeconds: r.cooldown_seconds,
    enabled: Boolean(r.enabled),
  }));

  const match = matchCustomCommand(commands, parsed.data.message, new Map(), Date.now());
  if (!match.matched || !match.command) {
    res.json({ matched: false });
    return;
  }

  const renderedBody = renderCustomCommandResponse(match.command.responseBody, {
    user: parsed.data.sampleUser?.trim() || '@Tariq',
    server: 'مجتمع غراب | Ghrab',
    channel: parsed.data.sampleChannel?.trim() || '#𖤍・general',
  });

  res.json({
    matched: true,
    command: match.command,
    renderedBody,
  });
});

// ============================================================================
// 15. LEVELS, POINTS & XP MANAGEMENT (OWNER + AUTHORIZED ADMINS + AUDIT LOGS)
// ============================================================================
apiRouter.get('/progression/members', requirePermission('xp.manage'), async (req: Request, res: Response) => {
  const db = await getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const logLimit = Math.min(200, Math.max(10, Number(req.query.logLimit) || 80));

  const rows = (await db
    .prepare(`
      SELECT u.id, u.discord_id as discordId, u.username, u.display_name as displayName,
             u.avatar_url as avatarUrl, u.is_owner as isOwner, u.status,
             COALESCE(p.xp, 0) as xp,
             COALESCE(p.level, 1) as level,
             COALESCE(p.points, 0) as points,
             COALESCE(p.message_count, 0) as messageCount,
             COALESCE(p.study_minutes, 0) as studyMinutes
      FROM users u
      LEFT JOIN member_profiles p ON p.user_id = u.id
      WHERE u.is_bot = 0
      ORDER BY COALESCE(p.xp, 0) DESC, COALESCE(p.points, 0) DESC
    `)
    .all()) as Array<{
    id: string;
    discordId: string | null;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    isOwner: number;
    status: string;
    xp: number;
    level: number;
    points: number;
    messageCount: number;
    studyMinutes: number;
  }>;

  let members = rows.map((r) => {
    const lvl = calculateLevelFromXp(Number(r.xp || 0));
    return {
      id: r.id,
      discordId: r.discordId,
      username: r.username,
      displayName: r.displayName,
      avatarUrl: r.avatarUrl,
      isOwner: Boolean(r.isOwner),
      status: r.status,
      xp: Number(r.xp || 0),
      level: lvl.level,
      points: Number(r.points || 0),
      currentLevelXp: lvl.currentLevelXp,
      nextLevelXp: lvl.nextLevelXp,
      levelProgressPercent: lvl.progressPercent,
      messageCount: Number(r.messageCount || 0),
      studyMinutes: Number(r.studyMinutes || 0),
    };
  });

  if (search) {
    members = members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(search) ||
        m.username.toLowerCase().includes(search) ||
        (m.discordId && m.discordId.includes(search))
    );
  }

  const logs = await db
    .prepare(`
      SELECT id, actor_id as actorId, actor_name as actorName,
             target_user_id as targetUserId, target_name as targetName,
             metric, operation, amount,
             before_value as beforeValue, after_value as afterValue,
             before_level as beforeLevel, after_level as afterLevel,
             reason, created_at as createdAt
      FROM xp_adjustment_logs
      ORDER BY created_at DESC
      LIMIT ?
    `)
    .all(logLimit);

  res.json({
    members,
    logs,
    stats: {
      totalMembers: rows.length,
      totalXp: rows.reduce((sum, r) => sum + Number(r.xp || 0), 0),
      totalPoints: rows.reduce((sum, r) => sum + Number(r.points || 0), 0),
      totalAdjustments: Number(
        ((await db.prepare('SELECT COUNT(*) as c FROM xp_adjustment_logs').get()) as { c: number } | undefined)?.c ?? 0
      ),
    },
  });
});

apiRouter.post('/progression/adjust', requirePermission('xp.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    targetUserId: z.string().min(1),
    metric: z.enum(['xp', 'points', 'level']),
    operation: z.enum(['add', 'deduct', 'set']),
    amount: z.number().int().min(0).max(10_000_000),
    reason: z.string().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات التعديل غير صالحة. تأكد من اختيار العضو والقيمة.' });
    return;
  }

  const db = await getDb();
  const target = (await db
    .prepare('SELECT id, display_name, username, is_bot FROM users WHERE id = ?')
    .get(parsed.data.targetUserId)) as
    | { id: string; display_name: string; username: string; is_bot: number }
    | undefined;
  if (!target || target.is_bot) {
    res.status(404).json({ error: 'العضو غير موجود أو حساب بوت.' });
    return;
  }

  await db
    .prepare('INSERT OR IGNORE INTO member_profiles (user_id, xp, level, points) VALUES (?, 0, 1, 0)')
    .run(target.id);

  const prof = (await db
    .prepare('SELECT xp, level, COALESCE(points, 0) as points FROM member_profiles WHERE user_id = ?')
    .get(target.id)) as { xp: number; level: number; points: number };

  const beforeXp = Number(prof.xp || 0);
  const beforePoints = Number(prof.points || 0);
  const beforeLevel = calculateLevelFromXp(beforeXp).level;
  const computed = applyProgressionAdjustment({
    currentXp: beforeXp,
    currentPoints: beforePoints,
    currentLevel: beforeLevel,
    metric: parsed.data.metric,
    operation: parsed.data.operation,
    amount: parsed.data.amount,
  });

  const logId = `xpl_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const cleanReason = (parsed.data.reason || '').trim() || 'تعديل إداري من لوحة التحكم';

  await db.transaction(async (tx) => {
    await tx
      .prepare('UPDATE member_profiles SET xp = ?, level = ?, points = ? WHERE user_id = ?')
      .run(computed.nextXp, computed.nextLevel, computed.nextPoints, target.id);

    await tx
      .prepare(`
        INSERT INTO xp_adjustment_logs (
          id, actor_id, actor_name, target_user_id, target_name,
          metric, operation, amount, before_value, after_value,
          before_level, after_level, reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        logId,
        req.authUser!.id,
        req.authUser!.displayName,
        target.id,
        target.display_name,
        parsed.data.metric,
        parsed.data.operation,
        parsed.data.amount,
        computed.beforeValue,
        computed.afterValue,
        beforeLevel,
        computed.nextLevel,
        cleanReason,
        nowIso
      );
  });

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: `progression.${parsed.data.metric}.${parsed.data.operation}`,
    resourceType: 'member',
    resourceId: target.id,
    previousValue: {
      xp: beforeXp,
      level: beforeLevel,
      points: beforePoints,
    },
    newValue: {
      targetName: target.display_name,
      metric: parsed.data.metric,
      operation: parsed.data.operation,
      amount: parsed.data.amount,
      xp: computed.nextXp,
      level: computed.nextLevel,
      points: computed.nextPoints,
      reason: cleanReason,
    },
    result: 'success',
  });

  realtimeHub.broadcast('progression.adjusted', {
    logId,
    targetUserId: target.id,
    targetName: target.display_name,
    metric: parsed.data.metric,
    operation: parsed.data.operation,
    xp: computed.nextXp,
    level: computed.nextLevel,
    points: computed.nextPoints,
  });

  res.status(201).json({
    ok: true,
    logId,
    before: { xp: beforeXp, level: beforeLevel, points: beforePoints },
    after: { xp: computed.nextXp, level: computed.nextLevel, points: computed.nextPoints },
  });
});

// ============================================================================
// 16. AUTOMATED PERSONALIZED ANIMATED WELCOME GIF SERVICE ENDPOINTS
// ============================================================================
apiRouter.get('/welcome/gif', async (req: Request, res: Response) => {
  try {
    const username = typeof req.query.username === 'string' && req.query.username.trim()
      ? req.query.username.trim().slice(0, 40)
      : 'Zaid Al-Khatib';
    const memberNumber = Math.max(1, Math.min(9_999_999, Number(req.query.memberNumber) || 148));
    const headline = typeof req.query.headline === 'string' && req.query.headline.trim()
      ? req.query.headline.trim().slice(0, 48)
      : undefined;
    const inviter = typeof req.query.inviter === 'string' && req.query.inviter.trim()
      ? req.query.inviter.trim().slice(0, 32)
      : null;
    const styleParam = typeof req.query.style === 'string' ? req.query.style : null;
    const animationStyle: WelcomeAnimationStyle = sanitizeWelcomeStyle(styleParam);
    const staticMode = req.query.static === '1' || req.query.static === 'true';
    const rawAvatarUrl = typeof req.query.avatarUrl === 'string' ? req.query.avatarUrl.trim() : '';
    const avatarUrl =
      rawAvatarUrl && validateWelcomeAvatarSource(rawAvatarUrl).kind !== 'invalid'
        ? rawAvatarUrl
        : null;

    const card = await welcomeCardService.renderCard({
      username,
      memberNumber,
      headline,
      inviterName: inviter,
      animationStyle,
      avatarUrl,
      staticMode,
    });

    res.setHeader('Content-Type', 'image/gif');
    res.setHeader('Content-Disposition', `inline; filename="${card.fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-GRAB-Avatar-Loaded', card.avatarLoaded ? '1' : '0');
    res.setHeader('X-GRAB-Render-Ms', String(card.renderMs));
    res.setHeader('X-GRAB-Cache-Hit', card.cacheHit ? '1' : '0');
    res.send(card.buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to render animated welcome GIF.',
    });
  }
});

apiRouter.get('/welcome/history', requirePermission('config.manage'), async (_req: Request, res: Response) => {
  const telemetry = await getLiveBotTelemetry();
  res.json({
    config: await welcomeCardService.getConfig(),
    stats: await welcomeCardService.getServiceStats(),
    botConnected: telemetry.status === 'connected',
    botTag: telemetry.botTag,
    dispatches: await welcomeCardService.getDispatchHistory(20),
  });
});

apiRouter.post('/welcome/dispatch', requirePermission('config.manage'), async (req: Request, res: Response) => {
  const schema = z.object({
    username: z.string().trim().min(1).max(48),
    memberNumber: z.number().int().min(1).max(9_999_999),
    headline: z.string().trim().max(48).optional(),
    inviterName: z.string().trim().max(40).nullable().optional(),
    animationStyle: z.enum(['crimson_pulse', 'obsidian_scan', 'raven_embers']).optional(),
    avatarUrl: z.string().trim().max(512).nullable().optional(),
    avatarDataUrl: z.string().max(2_400_000).nullable().optional(),
    userId: z.string().trim().max(64).nullable().optional(),
    sendToDiscord: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid welcome dispatch parameters.' });
    return;
  }

  const d = parsed.data;
  const botConnected = (await getLiveBotTelemetry()).status === 'connected';
  const liveSender =
    d.sendToDiscord && botConnected
      ? discordRest.sendWelcomeCardToLiveGuild.bind(discordRest)
      : undefined;

  const { card, dispatch, formattedContent } = await welcomeCardService.triggerAutomatedDispatch(
    {
      userId: d.userId ?? null,
      username: d.username,
      memberNumber: d.memberNumber,
      headline: d.headline,
      inviterName: d.inviterName ?? null,
      animationStyle: d.animationStyle,
      avatarUrl: d.avatarUrl ?? null,
      avatarDataUrl: d.avatarDataUrl ?? null,
      deliveryMode: d.sendToDiscord && botConnected ? 'discord_live' : 'simulated',
    },
    liveSender
  );

  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'welcome.automated_dispatch',
    resourceType: 'welcome_dispatch',
    resourceId: dispatch.id,
    newValue: {
      username: dispatch.username,
      memberNumber: dispatch.memberNumber,
      avatarLoaded: dispatch.avatarLoaded,
      deliveryMode: dispatch.deliveryMode,
      status: dispatch.status,
      bytes: dispatch.gifBytes,
    },
    result: 'success',
  });

  const q = new URLSearchParams({
    username: dispatch.username,
    memberNumber: String(dispatch.memberNumber),
    style: dispatch.animationStyle,
  });
  if (dispatch.inviterName) q.set('inviter', dispatch.inviterName);
  if (dispatch.avatarUrl) q.set('avatarUrl', dispatch.avatarUrl);

  res.status(201).json({
    dispatch,
    formattedContent,
    previewUrl: `/api/welcome/gif?${q.toString()}`,
    meta: {
      width: card.width,
      height: card.height,
      frameCount: card.frameCount,
      bytes: card.bytes,
      renderMs: card.renderMs,
      avatarLoaded: card.avatarLoaded,
      fileName: card.fileName,
    },
  });
});

// ============================================================================
// 17. DISCORD REACTION GIVEAWAYS SYSTEM
// ============================================================================
apiRouter.get('/giveaways', requireAnyPermission(['giveaways.view', 'giveaways.manage', 'events.manage']), async (req: Request, res: Response) => {
  const db = await getDb();
  const rows = await db
    .prepare(`
      SELECT g.*, u.display_name as hostName
      FROM giveaways g
      INNER JOIN users u ON u.id = g.host_id
      ORDER BY CASE g.status WHEN 'active' THEN 0 ELSE 1 END, g.created_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const entries = await db
    .prepare('SELECT giveaway_id, user_id, discord_user_id, username, entered_at FROM giveaway_entries ORDER BY entered_at DESC')
    .all() as Array<{
    giveaway_id: string;
    user_id: string | null;
    discord_user_id: string;
    username: string;
    entered_at: string;
  }>;

  const entriesByGw = new Map<string, typeof entries>();
  for (const e of entries) {
    const arr = entriesByGw.get(e.giveaway_id) ?? [];
    arr.push(e);
    entriesByGw.set(e.giveaway_id, arr);
  }

  const giveaways = rows.map((g) => {
    const gwEntries = entriesByGw.get(String(g.id)) ?? [];
    const winners = JSON.parse(String(g.winner_ids_json || '[]')) as Array<{ discordUserId: string; username: string }>;
    const remaining = computeGiveawayTimeRemaining(String(g.ends_at));
    return {
      id: g.id,
      prize: g.prize,
      description: g.description,
      channelName: g.channel_name,
      reactionEmoji: g.reaction_emoji,
      winnersCount: Number(g.winners_count || 1),
      bannerUrl: (g.banner_url as string | null) ?? null,
      bannerPosition: ((g.banner_position as string | null) || 'center') as 'top' | 'center' | 'bottom',
      status: g.status,
      endsAt: g.ends_at,
      hostId: g.host_id,
      hostName: g.hostName,
      winners,
      createdAt: g.created_at,
      endedAt: g.ended_at,
      remaining,
      entriesCount: gwEntries.length,
      hasReacted: Boolean(req.authUser && gwEntries.some((e) => e.discord_user_id === req.authUser!.discordId)),
      entries: gwEntries.map((e) => ({
        userId: e.user_id,
        discordUserId: e.discord_user_id,
        username: e.username,
        enteredAt: e.entered_at,
      })),
    };
  });

  res.json({ giveaways });
});

apiRouter.post('/giveaways', requireAnyPermission(['giveaways.manage', 'events.manage']), async (req: Request, res: Response) => {
  const schema = z.object({
    prize: z.string().min(3).max(120),
    description: z.string().max(400).optional(),
    channelName: z.string().min(2).max(60).optional(),
    reactionEmoji: z.string().min(1).max(12).optional(),
    winnersCount: z.number().int().min(1).max(10),
    durationMinutes: z.number().int().min(5).max(10080),
    bannerUrl: z.string().max(260).nullable().optional(),
    bannerPosition: z.enum(['top', 'center', 'bottom']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'يرجى إدخال اسم الجائزة وعدد الفائزين والمدة بشكل صحيح.' });
    return;
  }

  if (!isAllowedLocalBannerUrl(parsed.data.bannerUrl)) {
    res.status(400).json({ error: 'يُسمح فقط باستخدام بانرات غراب المحلية أو الصور المرفوعة من جهازك.' });
    return;
  }

  const db = await getDb();
  const id = `gw_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const endsAt = new Date(Date.now() + parsed.data.durationMinutes * 60_000).toISOString();
  const emoji = parsed.data.reactionEmoji?.trim() || '🎉';
  const cleanBanner = parsed.data.bannerUrl?.trim() || null;
  const cleanPos = parsed.data.bannerPosition ?? 'center';

  await db.prepare(`
    INSERT INTO giveaways (id, prize, description, channel_name, reaction_emoji, winners_count, banner_url, banner_position, status, ends_at, host_id, winner_ids_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, '[]', ?)
  `).run(
    id,
    parsed.data.prize.trim(),
    (parsed.data.description || `تفاعل بالرمز ${emoji} للدخول في السحب التلقائي!`).trim(),
    parsed.data.channelName?.trim() || '𖤍・announcements',
    emoji,
    parsed.data.winnersCount,
    cleanBanner,
    cleanPos,
    endsAt,
    req.authUser!.id,
    nowIso
  );

  realtimeHub.broadcast('giveaway.created', { id, prize: parsed.data.prize.trim() });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'giveaway.created',
    resourceType: 'giveaway',
    resourceId: id,
    newValue: { ...parsed.data, bannerUrl: cleanBanner, bannerPosition: cleanPos },
    result: 'success',
  });
  res.status(201).json({ id, endsAt, bannerUrl: cleanBanner, bannerPosition: cleanPos });
});

apiRouter.patch('/giveaways/:id/banner', requireAnyPermission(['giveaways.manage', 'events.manage']), async (req: Request, res: Response) => {
  const schema = z.object({
    bannerUrl: z.string().max(260).nullable(),
    bannerPosition: z.enum(['top', 'center', 'bottom']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات الصورة غير صالحة.' });
    return;
  }
  if (!isAllowedLocalBannerUrl(parsed.data.bannerUrl)) {
    res.status(400).json({ error: 'يُسمح فقط باستخدام بانرات غراب المحلية أو الصور المرفوعة من جهازك.' });
    return;
  }

  const db = await getDb();
  const gw = await db.prepare('SELECT id FROM giveaways WHERE id = ?').get(req.params.id);
  if (!gw) return void res.status(404).json({ error: 'Giveaway not found.' });

  const cleanBanner = parsed.data.bannerUrl?.trim() || null;
  const cleanPos = parsed.data.bannerPosition ?? 'center';
  await db.prepare('UPDATE giveaways SET banner_url = ?, banner_position = ? WHERE id = ?').run(
    cleanBanner,
    cleanPos,
    req.params.id
  );

  realtimeHub.broadcast('giveaway.updated', { id: req.params.id, bannerUrl: cleanBanner });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'giveaway.banner_updated',
    resourceType: 'giveaway',
    resourceId: req.params.id,
    newValue: { bannerUrl: cleanBanner, bannerPosition: cleanPos },
    result: 'success',
  });
  res.json({ ok: true, bannerUrl: cleanBanner, bannerPosition: cleanPos });
});

apiRouter.post('/giveaways/:id/react', requireAnyPermission(['giveaways.enter', 'giveaways.manage', 'events.manage']), async (req: Request, res: Response) => {
  const db = await getDb();
  const gw = await db.prepare("SELECT id, status FROM giveaways WHERE id = ?").get(req.params.id) as
    | { id: string; status: string }
    | undefined;
  if (!gw) return void res.status(404).json({ error: 'Giveaway not found.' });
  if (gw.status !== 'active') return void res.status(400).json({ error: 'انتهى هذا السحب ولم يعد متاحاً للتفاعل.' });

  const existing = await db
    .prepare('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND discord_user_id = ?')
    .get(gw.id, req.authUser!.discordId);

  let entered = false;
  if (existing) {
    await db.prepare('DELETE FROM giveaway_entries WHERE giveaway_id = ? AND discord_user_id = ?').run(gw.id, req.authUser!.discordId);
    entered = false;
  } else {
    await db.prepare(`
      INSERT INTO giveaway_entries (giveaway_id, user_id, discord_user_id, username, entered_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(gw.id, req.authUser!.id, req.authUser!.discordId, req.authUser!.displayName, new Date().toISOString());
    entered = true;
  }

  realtimeHub.broadcast('giveaway.entry', { giveawayId: gw.id, entered });
  res.json({ ok: true, entered });
});

apiRouter.post('/giveaways/:id/draw', requireAnyPermission(['giveaways.manage', 'events.manage']), async (req: Request, res: Response) => {
  const schema = z.object({ mode: z.enum(['end', 'reroll']).optional() });
  const parsed = schema.safeParse(req.body ?? {});
  const mode = parsed.success && parsed.data.mode ? parsed.data.mode : 'end';

  const db = await getDb();
  const gw = await db.prepare('SELECT * FROM giveaways WHERE id = ?').get(req.params.id) as
    | { id: string; prize: string; winners_count: number; winner_ids_json: string }
    | undefined;
  if (!gw) return void res.status(404).json({ error: 'Giveaway not found.' });

  const entries = await db
    .prepare('SELECT discord_user_id as discordUserId, user_id as userId, username FROM giveaway_entries WHERE giveaway_id = ?')
    .all(gw.id) as Array<{ discordUserId: string; userId: string | null; username: string }>;

  if (entries.length === 0) {
    res.status(400).json({ error: 'لا يوجد مشاركون في هذا السحب بعد.' });
    return;
  }

  const prevWinners: Array<{ discordUserId: string }> = JSON.parse(gw.winner_ids_json || '[]');
  const winners = drawGiveawayWinners(
    entries,
    gw.winners_count,
    mode === 'reroll' ? prevWinners.map((w) => w.discordUserId) : []
  );

  const nowIso = new Date().toISOString();
  await db.prepare("UPDATE giveaways SET status = 'ended', winner_ids_json = ?, ended_at = ? WHERE id = ?").run(
    JSON.stringify(winners),
    nowIso,
    gw.id
  );

  realtimeHub.broadcast('giveaway.ended', { id: gw.id, winners, mode });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: mode === 'reroll' ? 'giveaway.rerolled' : 'giveaway.ended',
    resourceType: 'giveaway',
    resourceId: gw.id,
    newValue: { prize: gw.prize, winners },
    result: 'success',
  });
  res.json({ ok: true, winners });
});

// ============================================================================
// 18. MEMBER MESSAGES & INVITE TRACKING ANALYTICS
// ============================================================================
apiRouter.get('/invites', requirePermission('invites.view'), async (_req: Request, res: Response) => {
  const db = await getDb();
  const users = await db
    .prepare(`
      SELECT u.id, u.discord_id as discordId, u.username, u.display_name as displayName, u.status, u.joined_at as joinedAt,
             p.message_count as messageCount, p.voice_minutes as voiceMinutes, p.study_minutes as studyMinutes, p.xp, p.level
      FROM users u
      INNER JOIN member_profiles p ON p.user_id = u.id
      WHERE u.is_bot = 0
      ORDER BY p.message_count DESC
    `)
    .all() as Array<{
    id: string;
    discordId: string;
    username: string;
    displayName: string;
    status: string;
    joinedAt: string;
    messageCount: number;
    voiceMinutes: number;
    studyMinutes: number;
    xp: number;
    level: number;
  }>;

  const allJoins = await db
    .prepare(`
      SELECT ij.id, ij.inviter_user_id as inviterUserId, ij.invited_user_id as invitedUserId,
             ij.invite_code as inviteCode, ij.status, ij.joined_at as joinedAt,
             ui.display_name as inviterName, um.display_name as invitedName, um.username as invitedUsername
      FROM invite_joins ij
      INNER JOIN users ui ON ui.id = ij.inviter_user_id
      INNER JOIN users um ON um.id = ij.invited_user_id
      ORDER BY ij.joined_at DESC
    `)
    .all() as Array<{
    id: string;
    inviterUserId: string;
    invitedUserId: string;
    inviteCode: string;
    status: InviteJoinStatus;
    joinedAt: string;
    inviterName: string;
    invitedName: string;
    invitedUsername: string;
  }>;

  const codes = await db
    .prepare(`
      SELECT ic.code, ic.inviter_user_id as inviterUserId, ic.channel_name as channelName,
             ic.uses_count as usesCount, ic.max_uses as maxUses, ic.created_at as createdAt,
             u.display_name as inviterName, u.username as inviterUsername
      FROM invite_codes ic
      INNER JOIN users u ON u.id = ic.inviter_user_id
      ORDER BY ic.uses_count DESC
    `)
    .all() as Array<{
    code: string;
    inviterUserId: string;
    channelName: string;
    usesCount: number;
    maxUses: number | null;
    createdAt: string;
    inviterName: string;
    inviterUsername: string;
  }>;

  const joinsByInviter = new Map<string, Array<{ status: InviteJoinStatus }>>();
  const invitedByMap = new Map<string, { inviterName: string; inviteCode: string }>();
  for (const j of allJoins) {
    const arr = joinsByInviter.get(j.inviterUserId) ?? [];
    arr.push({ status: j.status });
    joinsByInviter.set(j.inviterUserId, arr);
    if (!invitedByMap.has(j.invitedUserId)) {
      invitedByMap.set(j.invitedUserId, { inviterName: j.inviterName, inviteCode: j.inviteCode });
    }
  }

  const codesByInviter = new Map<string, { count: number; totalUses: number }>();
  for (const c of codes) {
    const cur = codesByInviter.get(c.inviterUserId) ?? { count: 0, totalUses: 0 };
    cur.count += 1;
    cur.totalUses += c.usesCount;
    codesByInviter.set(c.inviterUserId, cur);
  }

  const memberActivity = users.map((u) => {
    const invStats = computeInviteStats(joinsByInviter.get(u.id) ?? []);
    const codeAgg = codesByInviter.get(u.id) ?? { count: 0, totalUses: 0 };
    const totalInvited = Math.max(invStats.total, codeAgg.totalUses);
    const effectiveInvited = Math.max(invStats.effective, codeAgg.totalUses - invStats.left - invStats.fake);
    return {
      ...u,
      invitesEffective: Math.max(0, effectiveInvited),
      invitesTotal: totalInvited,
      invitesValid: invStats.valid,
      invitesLeft: invStats.left,
      inviteCodesCount: codeAgg.count,
      invitedBy: invitedByMap.get(u.id) ?? null,
    };
  });

  const totalMessages = memberActivity.reduce((s, m) => s + m.messageCount, 0);
  const totalInvites = memberActivity.reduce((s, m) => s + m.invitesEffective, 0);
  const topInviter = [...memberActivity].sort((a, b) => b.invitesEffective - a.invitesEffective)[0] ?? null;

  res.json({
    stats: {
      totalMessages,
      totalInvites,
      activeInviteCodes: codes.length,
      trackedJoins: allJoins.length,
      topInviterName: topInviter?.displayName ?? null,
      topInviterCount: topInviter?.invitesEffective ?? 0,
    },
    memberActivity,
    inviteCodes: codes,
    recentJoins: allJoins.slice(0, 20),
  });
});

apiRouter.post('/invites/codes', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    code: z.string().min(3).max(24).regex(/^[a-zA-Z0-9_-]+$/),
    channelName: z.string().min(2).max(60).optional(),
    maxUses: z.number().int().min(1).max(10000).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'أدخل كود دعوة صالح (أحرف إنجليزية وأرقام وشرطات فقط).' });
    return;
  }

  const db = await getDb();
  const codeClean = parsed.data.code.trim().toLowerCase();
  const exists = await db.prepare('SELECT code FROM invite_codes WHERE LOWER(code) = ?').get(codeClean);
  if (exists) {
    res.status(409).json({ error: 'كود الدعوة هذا مستخدم مسبقاً.' });
    return;
  }

  await db.prepare(`
    INSERT INTO invite_codes (code, inviter_user_id, channel_name, uses_count, max_uses, created_at)
    VALUES (?, ?, ?, 0, ?, ?)
  `).run(codeClean, req.authUser!.id, parsed.data.channelName?.trim() || '𖤍・welcome', parsed.data.maxUses ?? null, new Date().toISOString());

  realtimeHub.broadcast('invite.code_created', { code: codeClean });
  await recordAudit({
    actorId: req.authUser!.id,
    actorName: req.authUser!.displayName,
    action: 'invite_code.created',
    resourceType: 'invite_code',
    resourceId: codeClean,
    newValue: parsed.data,
    result: 'success',
  });
  res.status(201).json({ code: codeClean });
});




// ============================================================================
// 20. VERCEL-SAFE MEDIA SERVING & LIVE DISCORD REST DATA (CACHED)
// ============================================================================
apiRouter.get('/media/uploads/:fileName', async (req: Request, res: Response) => {
  const fileName = String(req.params.fileName || '').trim();
  if (!/^grab_media_[a-zA-Z0-9_]+.(png|jpg|gif|webp)$/i.test(fileName)) {
    res.status(400).json({ error: 'Invalid media file name.' });
    return;
  }
  const db = await getDb();
  const row = await db.get<{ value_json: string }>(
    'SELECT value_json FROM guild_config WHERE key = ?',
    `uploaded_media_${fileName}`
  );
  if (!row) {
    res.status(404).json({ error: 'Uploaded media not found.' });
    return;
  }
  const parsed = JSON.parse(row.value_json) as { mime: string; base64: string };
  const buf = Buffer.from(parsed.base64, 'base64');
  res.setHeader('Content-Type', parsed.mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(buf);
});

apiRouter.get(
  '/discord/live',
  requireAnyPermission(['overview.view', 'config.manage', 'members.view']),
  async (req: Request, res: Response) => {
    const guildIdOverride = typeof req.query.guildId === 'string' ? req.query.guildId : undefined;
    const [telemetry, guild, channels, roles] = await Promise.all([
      getLiveBotTelemetry(),
      discordRest.getGuild(guildIdOverride),
      discordRest.getGuildChannels(guildIdOverride),
      discordRest.getGuildRoles(guildIdOverride),
    ]);

    res.json({
      telemetry,
      guild,
      channels: channels.map((c) => ({
        id: c.id,
        name: c.name || '',
        type: c.type,
        parentId: c.parent_id ?? null,
        slowModeSeconds: c.rate_limit_per_user ?? 0,
      })),
      roles: roles
        .sort((a, b) => b.position - a.position)
        .map((r) => ({
          id: r.id,
          name: r.name,
          colorHex: '#' + r.color.toString(16).padStart(6, '0'),
          position: r.position,
          hoist: r.hoist,
          mentionable: r.mentionable,
        })),
    });
  }
);
