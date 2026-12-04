import { createClient, type Client, type InValue, type Transaction } from '@libsql/client';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MIGRATIONS } from './schema';
import { GRAB_ROLES_BLUEPRINT } from '../core/setupBlueprint';
import type { PermissionKey } from '../core/permissions';
import { resolveConfinedPath } from '../core/security';
import { DEFAULT_TICKET_SETTINGS } from '../core/tickets';

export interface RunResult {
  changes: number;
  lastInsertRowid?: bigint;
}

export interface PreparedAsyncStatement {
  get<T = Record<string, unknown>>(...args: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(...args: unknown[]): Promise<T[]>;
  run(...args: unknown[]): Promise<RunResult>;
}

export interface DbClient {
  get<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T[]>;
  run(sql: string, ...args: unknown[]): Promise<RunResult>;
  prepare(sql: string): PreparedAsyncStatement;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
}

const IS_VERCEL = Boolean(process.env.VERCEL);

export const BACKUP_DIR = process.env.BACKUP_DIR
  ? path.resolve(process.cwd(), process.env.BACKUP_DIR)
  : IS_VERCEL
    ? path.join(os.tmpdir(), 'ghrab-backups')
    : path.resolve(process.cwd(), 'data', 'backups');

function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim();
  if (raw) {
    if (
      raw.startsWith('libsql://') ||
      raw.startsWith('https://') ||
      raw.startsWith('http://') ||
      raw.startsWith('ws://') ||
      raw.startsWith('wss://') ||
      raw.startsWith('file:') ||
      raw === ':memory:'
    ) {
      return raw;
    }
    const resolved = path.resolve(process.cwd(), raw);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return `file:${resolved}`;
  }

  if (IS_VERCEL) {
    console.warn('[Ghrab Dashboard] DATABASE_URL is not set on Vercel; falling back to ephemeral /tmp/grab.sqlite.');
    return `file:${path.join(os.tmpdir(), 'grab.sqlite')}`;
  }

  const fallbackPath = process.env.DATABASE_PATH
    ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
    : path.resolve(process.cwd(), 'data', 'grab.sqlite');
  fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
  return `file:${fallbackPath}`;
}

function wrapExecutor(execObj: Client | Transaction, rootClient: Client): DbClient {
  const client: DbClient = {
    async get<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T | undefined> {
      const res = await execObj.execute({ sql, args: args as InValue[] });
      if (!res.rows.length) return undefined;
      return Object.fromEntries(Object.entries(res.rows[0])) as T;
    },
    async all<T = Record<string, unknown>>(sql: string, ...args: unknown[]): Promise<T[]> {
      const res = await execObj.execute({ sql, args: args as InValue[] });
      return res.rows.map((row) => Object.fromEntries(Object.entries(row)) as T);
    },
    async run(sql: string, ...args: unknown[]): Promise<RunResult> {
      const res = await execObj.execute({ sql, args: args as InValue[] });
      return {
        changes: res.rowsAffected ?? 0,
        lastInsertRowid: res.lastInsertRowid,
      };
    },
    prepare(sql: string): PreparedAsyncStatement {
      return {
        get: <T = Record<string, unknown>>(...args: unknown[]) => client.get<T>(sql, ...args),
        all: <T = Record<string, unknown>>(...args: unknown[]) => client.all<T>(sql, ...args),
        run: (...args: unknown[]) => client.run(sql, ...args),
      };
    },
    async exec(sql: string): Promise<void> {
      await execObj.executeMultiple(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const tx = await rootClient.transaction('write');
      try {
        const result = await fn(wrapExecutor(tx, rootClient));
        await tx.commit();
        return result;
      } catch (err) {
        await tx.rollback().catch(() => undefined);
        throw err;
      } finally {
        tx.close();
      }
    },
  };
  return client;
}

let dbPromise: Promise<DbClient> | null = null;

export async function getDb(): Promise<DbClient> {
  if (dbPromise) return dbPromise;

  dbPromise = (async () => {
    const url = resolveDatabaseUrl();
    const authToken = process.env.DATABASE_AUTH_TOKEN?.trim() || undefined;
    const rawClient = createClient({ url, authToken });
    const db = wrapExecutor(rawClient, rawClient);

    if (url.startsWith('file:')) {
      await db.run('PRAGMA journal_mode = WAL').catch(() => undefined);
      await db.run('PRAGMA busy_timeout = 5000').catch(() => undefined);
    }
    await db.run('PRAGMA foreign_keys = ON').catch(() => undefined);

    await runMigrations(db);
    await seedStructuralData(db);
    await syncRoleVisibilityDefaults(db);
    await ensureUpgradedConfigDefaults(db);
    await purgeLegacyDemoDataOnce(db);
    return db;
  })();

  try {
    return await dbPromise;
  } catch (err) {
    dbPromise = null;
    throw err;
  }
}

export async function runMigrations(db: DbClient): Promise<string[]> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = await db.all<{ id: string }>('SELECT id FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => r.id));
  const newlyApplied: string[] = [];

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    if (migration.disableForeignKeys) {
      await db.run('PRAGMA foreign_keys = OFF').catch(() => undefined);
    }
    try {
      await db.exec(migration.sql);
      await db.run(
        'INSERT OR IGNORE INTO schema_migrations (id, description, applied_at) VALUES (?, ?, ?)',
        migration.id,
        migration.description,
        new Date().toISOString()
      );
    } finally {
      if (migration.disableForeignKeys) {
        await db.run('PRAGMA foreign_keys = ON').catch(() => undefined);
      }
    }
    newlyApplied.push(migration.id);
  }
  return newlyApplied;
}

const DEFAULT_ROLE_DASHBOARD_PERMS: Record<string, PermissionKey[]> = {
  owner: [],
  executive: [
    'overview.view', 'health.view', 'profile.view', 'invites.view', 'giveaways.view', 'giveaways.enter', 'giveaways.manage',
    'achievements.view', 'study.use', 'squads.create', 'ai.use', 'leaderboard.view',
    'announcements.view', 'announcements.send', 'events.view', 'events.manage', 'commands.manage', 'media.upload',
    'members.view', 'members.manage_roles', 'moderation.view', 'moderation.warn', 'moderation.timeout',
    'moderation.restrict', 'moderation.kick', 'moderation.ban', 'automod.manage', 'tickets.view',
    'tickets.create', 'tickets.reply', 'tickets.manage', 'tickets.configure', 'voice.manage_own', 'voice.manage_all',
    'achievements.manage', 'security.view', 'security.contain',
    'analytics.view', 'config.manage', 'permissions.manage', 'backup.create',
  ],
  admin: [
    'overview.view', 'health.view', 'profile.view', 'invites.view', 'giveaways.view', 'giveaways.enter', 'giveaways.manage',
    'achievements.view', 'study.use', 'squads.create', 'ai.use', 'leaderboard.view',
    'announcements.view', 'announcements.send', 'events.view', 'events.manage', 'commands.manage', 'media.upload',
    'members.view', 'members.manage_roles', 'moderation.view', 'moderation.warn', 'moderation.timeout',
    'moderation.restrict', 'moderation.kick', 'moderation.ban', 'automod.manage', 'tickets.view',
    'tickets.create', 'tickets.reply', 'tickets.manage', 'tickets.configure', 'voice.manage_own', 'voice.manage_all',
    'achievements.manage', 'security.view', 'security.contain',
    'analytics.view', 'config.manage', 'permissions.manage',
  ],
  moderator: [
    'overview.view', 'profile.view', 'members.view', 'invites.view', 'giveaways.view', 'giveaways.enter', 'giveaways.manage',
    'media.upload', 'moderation.view', 'moderation.warn', 'moderation.timeout',
    'moderation.restrict', 'moderation.kick', 'tickets.view', 'tickets.reply', 'tickets.manage',
    'voice.manage_all', 'announcements.view', 'announcements.send', 'events.view', 'events.manage',
    'security.view',
  ],
  support: [
    'profile.view', 'members.view', 'tickets.view', 'tickets.create', 'tickets.reply', 'tickets.manage',
    'announcements.view',
  ],
  developer: [
    'overview.view', 'health.view', 'profile.view', 'members.view', 'analytics.view',
    'commands.manage', 'media.upload', 'config.manage', 'events.view',
  ],
  event_host: [
    'profile.view', 'members.view', 'giveaways.view', 'giveaways.enter', 'giveaways.manage', 'media.upload',
    'events.view', 'events.manage', 'announcements.view', 'announcements.send',
  ],
  member: ['profile.view'],
  newcomer: ['profile.view'],
  bots: [],
};

async function syncRoleVisibilityDefaults(db: DbClient): Promise<void> {
  const marker = await db.get("SELECT key FROM guild_config WHERE key = 'rbacVisibilityV3Synced'");
  if (!marker) {
    await db.transaction(async (tx) => {
      for (const [key, perms] of Object.entries(DEFAULT_ROLE_DASHBOARD_PERMS)) {
        if (key === 'owner') continue;
        await tx.run('UPDATE roles SET dashboard_permissions_json = ? WHERE id = ?', JSON.stringify(perms), `role_${key}`);
      }
      await tx.run(
        `INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at)
         VALUES ('rbacVisibilityV3Synced', 'true', 'system', ?)`,
        new Date().toISOString()
      );
    });
  }

  const auditMarker = await db.get("SELECT key FROM guild_config WHERE key = 'rbacAuditOwnerOnlyV4Synced'");
  if (!auditMarker) {
    const roles = await db.all<{ id: string; dashboard_permissions_json: string }>(
      "SELECT id, dashboard_permissions_json FROM roles WHERE id != 'role_owner'"
    );
    await db.transaction(async (tx) => {
      for (const r of roles) {
        try {
          const parsed = JSON.parse(r.dashboard_permissions_json || '[]') as string[];
          const filtered = parsed.filter((p) => p !== 'audit.view' && p !== 'automation.manage');
          await tx.run('UPDATE roles SET dashboard_permissions_json = ? WHERE id = ?', JSON.stringify(filtered), r.id);
        } catch {
          // Ignore malformed JSON
        }
      }
      await tx.run("DELETE FROM user_permissions WHERE permission IN ('audit.view', 'automation.manage')");
      await tx.run(
        `INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at)
         VALUES ('rbacAuditOwnerOnlyV4Synced', 'true', 'system', ?)`,
        new Date().toISOString()
      );
    });
  }

  const repMarker = await db.get("SELECT key FROM guild_config WHERE key = 'rbacCleanupReputationV5Synced'");
  if (!repMarker) {
    const roles = await db.all<{ id: string; dashboard_permissions_json: string }>(
      'SELECT id, dashboard_permissions_json FROM roles'
    );
    await db.transaction(async (tx) => {
      for (const r of roles) {
        try {
          const parsed = JSON.parse(r.dashboard_permissions_json || '[]') as string[];
          const filtered = parsed.filter((p) => p !== 'reputation.view' && p !== 'reputation.give');
          await tx.run('UPDATE roles SET dashboard_permissions_json = ? WHERE id = ?', JSON.stringify(filtered), r.id);
        } catch {
          // Ignore malformed JSON
        }
      }
      await tx.run("DELETE FROM user_permissions WHERE permission IN ('reputation.view', 'reputation.give')");
      await tx.run(
        `INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at)
         VALUES ('rbacCleanupReputationV5Synced', 'true', 'system', ?)`,
        new Date().toISOString()
      );
    });
  }
}

export const DEFAULT_CONFIG: Record<string, unknown> = {
  systems: {
    welcome: true,
    tickets: true,
    moderation: true,
    automod: true,
    tempVoice: true,
    study: true,
    aiAssistant: true,
    achievements: true,
    leaderboards: true,
    announcements: true,
    events: true,
    security: true,
    notifications: true,
    auditLogs: true,
  },
  maintenanceMode: false,
  safeMode: false,
  defaultLanguage: 'ar',
  activePreset: 'balanced_academy',
  guildName: 'غراب | Ghrab',
  welcome: {
    enabled: true,
    animatedGif: true,
    animationStyle: 'crimson_pulse',
    channelName: '𖤍・welcome',
    headline: 'أهلاً بك في غراب · Ghrab',
    messageTemplate: 'مرحباً {user} في مجتمع غراب! نتمنى لك وقتاً ممتعاً معنا.',
    onboardingTip: '',
    dmEnabled: true,
    dmTitle: 'أهلاً بك في غراب | Ghrab',
    dmMessageTemplate: 'مرحباً {user} في {server}! رقم عضويتك #{memberNumber}. يسعدنا انضمامك إلينا.',
    showJoinDate: true,
    showMemberNumber: true,
    buttons: [],
  },
  tempVoice: {
    enabled: true,
    triggerChannelName: '𖤍・Create Room',
    creatorChannels: [
      { name: '𖤍・Create Room', defaultLimit: 6, categoryName: '𖤍・VOICE LOUNGES' },
    ],
    controlChannelName: '𖤍・voice-control',
    emptyCleanupDelaySeconds: 30,
    maxRoomsPerUser: 1,
    defaultUserLimit: 6,
    allowAutoTransferOwnership: true,
  },
  botControls: {
    status: 'online',
    activityType: 'watching',
    activityText: 'غراب | Ghrab',
    autoJoinPrefixEnabled: true,
    autoJoinPrefix: '𖤍 ',
    profilePanelChannelName: '𖤍・profile',
    profilePanelTitle: 'بطاقة البروفايل | Member Profile',
    profilePanelBody: 'اضغط على الزر بالأسفل لعرض ملخص بروفايلك ومستواك وأوسمتك داخل الديسكورد مباشرة.',
  },
  study: {
    enabled: true,
    minSessionMinutesForXp: 5,
    xpPerMinute: 4,
    groupBonusPercent: 15,
    streakBonusPercent: 20,
    defaultReminderMinutes: 45,
  },
  ai: {
    enabled: true,
    preferredProvider: process.env.AI_PROVIDER || 'gemini',
    model: process.env.AI_MODEL || 'gemini-2.5-flash',
    allowFallback: true,
  },
  security: {
    raidJoinThresholdPerMinute: 8,
    autoSafeContainment: true,
    requireOwnerConfirmForDestructive: true,
    alertChannelName: '𖤍・staff-logs',
  },
  moderation: {
    requireReason: true,
    defaultRestrictionMinutes: 60,
    logChannelName: '𖤍・staff-logs',
  },
};

async function seedStructuralData(db: DbClient): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.transaction(async (tx) => {
    const roleCount = Number((await tx.get<{ c: number }>('SELECT COUNT(*) as c FROM roles'))?.c ?? 0);
    if (roleCount === 0) {
      for (const r of GRAB_ROLES_BLUEPRINT) {
        await tx.run(
          `INSERT OR IGNORE INTO roles (id, name, color_hex, hierarchy, hoist, mentionable, discord_permissions_json, dashboard_permissions_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          `role_${r.key}`,
          r.name,
          r.colorHex,
          r.hierarchy,
          r.hoist ? 1 : 0,
          r.mentionable ? 1 : 0,
          JSON.stringify(r.discordPermissions),
          JSON.stringify(DEFAULT_ROLE_DASHBOARD_PERMS[r.key] ?? [])
        );
      }
    }

    for (const [k, v] of Object.entries(DEFAULT_CONFIG)) {
      await tx.run(
        'INSERT OR IGNORE INTO guild_config (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)',
        k,
        JSON.stringify(v),
        'system',
        nowIso
      );
    }

    const ownerExists = await tx.get("SELECT id FROM users WHERE id = 'usr_owner'");
    if (!ownerExists) {
      await tx.run(
        `INSERT INTO users (id, discord_id, username, display_name, is_owner, is_bot, status, language, joined_at, last_active_at)
         VALUES ('usr_owner', ?, 'owner', 'Ghrab Owner', 1, 0, 'online', 'ar', ?, ?)`,
        process.env.DISCORD_OWNER_ID || '100000000000000001',
        nowIso,
        nowIso
      );
      await tx.run(
        "INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_at) VALUES ('usr_owner', 'role_owner', ?)",
        nowIso
      );
      await tx.run(
        `INSERT OR IGNORE INTO member_profiles (user_id, xp, level, message_count, voice_minutes, study_minutes, sessions_completed, streak_days, helpful_contributions, coding_contributions, events_attended, bio)
         VALUES ('usr_owner', 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, '')`
      );
    }

    for (const [k, v] of Object.entries(DEFAULT_TICKET_SETTINGS)) {
      await tx.run(
        'INSERT OR IGNORE INTO guild_config (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)',
        k,
        JSON.stringify(v),
        'system',
        nowIso
      );
    }
  });
}

async function ensureUpgradedConfigDefaults(db: DbClient): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.transaction(async (tx) => {
    const sysRow = await tx.get<{ value_json: string }>("SELECT value_json FROM guild_config WHERE key = 'systems'");
    if (sysRow) {
      try {
        const sys = JSON.parse(sysRow.value_json) as Record<string, unknown>;
        if ('automation' in sys) {
          delete sys.automation;
          await tx.run("UPDATE guild_config SET value_json = ?, updated_at = ? WHERE key = 'systems'", JSON.stringify(sys), nowIso);
        }
      } catch {
        // ignore
      }
    }

    const wRow = await tx.get<{ value_json: string }>("SELECT value_json FROM guild_config WHERE key = 'welcome'");
    if (wRow) {
      try {
        const cur = JSON.parse(wRow.value_json) as Record<string, unknown>;
        const defW = DEFAULT_CONFIG.welcome as Record<string, unknown>;
        if (cur.dmEnabled === undefined || cur.dmMessageTemplate === undefined) {
          const merged = {
            ...defW,
            ...cur,
            dmEnabled: cur.dmEnabled ?? true,
            dmTitle: cur.dmTitle ?? defW.dmTitle,
            dmMessageTemplate: cur.dmMessageTemplate ?? defW.dmMessageTemplate,
          };
          await tx.run("UPDATE guild_config SET value_json = ?, updated_at = ? WHERE key = 'welcome'", JSON.stringify(merged), nowIso);
        }
      } catch {
        // ignore
      }
    }

    const tvRow = await tx.get<{ value_json: string }>("SELECT value_json FROM guild_config WHERE key = 'tempVoice'");
    if (tvRow) {
      try {
        const cur = JSON.parse(tvRow.value_json) as Record<string, unknown>;
        const defTv = DEFAULT_CONFIG.tempVoice as Record<string, unknown>;
        if (!Array.isArray(cur.creatorChannels) || !cur.controlChannelName) {
          const fallbackName =
            typeof cur.triggerChannelName === 'string' && cur.triggerChannelName.trim()
              ? cur.triggerChannelName.trim()
              : '𖤍・Create Room';
          const merged = {
            ...defTv,
            ...cur,
            creatorChannels: Array.isArray(cur.creatorChannels)
              ? cur.creatorChannels
              : [{ name: fallbackName, defaultLimit: Number(cur.defaultUserLimit ?? 6), categoryName: '𖤍・VOICE LOUNGES' }],
            controlChannelName: cur.controlChannelName ?? defTv.controlChannelName,
          };
          await tx.run("UPDATE guild_config SET value_json = ?, updated_at = ? WHERE key = 'tempVoice'", JSON.stringify(merged), nowIso);
        }
      } catch {
        // ignore
      }
    }

    for (const [k, v] of Object.entries(DEFAULT_TICKET_SETTINGS)) {
      await tx.run(
        'INSERT OR IGNORE INTO guild_config (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)',
        k,
        JSON.stringify(v),
        'system',
        nowIso
      );
    }
    await tx.run(
      "INSERT OR IGNORE INTO guild_config (key, value_json, updated_by, updated_at) VALUES ('botControls', ?, 'system', ?)",
      JSON.stringify(DEFAULT_CONFIG.botControls),
      nowIso
    );
  });
}

async function purgeLegacyDemoDataOnce(db: DbClient): Promise<void> {
  const marker = await db.get("SELECT key FROM guild_config WHERE key = 'demoDataPurgedV5'");
  if (marker) return;

  const nowIso = new Date().toISOString();
  await db.transaction(async (tx) => {
    const fakeUserIds = ['usr_admin', 'usr_mod', 'usr_dev', 'usr_sup', 'usr_host', 'usr_mem1', 'usr_mem2', 'usr_new1', 'usr_bot'];
    const placeholders = fakeUserIds.map(() => '?').join(',');

    await tx.run('DELETE FROM tickets');
    await tx.run('DELETE FROM temp_voice_rooms');
    await tx.run('DELETE FROM study_sessions');
    await tx.run('DELETE FROM study_plans');
    await tx.run('DELETE FROM study_squad_members');
    await tx.run('DELETE FROM study_squads');
    await tx.run('DELETE FROM member_achievements');
    await tx.run('DELETE FROM achievements');
    await tx.run('DELETE FROM moderation_actions');
    await tx.run('DELETE FROM automod_rules');
    await tx.run('DELETE FROM automation_runs');
    await tx.run('DELETE FROM automation_rules');
    await tx.run('DELETE FROM security_incidents');
    await tx.run('DELETE FROM announcements');
    await tx.run('DELETE FROM event_registrations');
    await tx.run('DELETE FROM events');
    await tx.run('DELETE FROM daily_statistics');
    await tx.run('DELETE FROM audit_logs');
    await tx.run('DELETE FROM custom_commands');
    await tx.run('DELETE FROM reputation_logs');
    await tx.run('DELETE FROM giveaway_entries');
    await tx.run('DELETE FROM giveaways');
    await tx.run('DELETE FROM invite_joins');
    await tx.run('DELETE FROM invite_codes');
    await tx.run('DELETE FROM welcome_dispatches');
    await tx.run('DELETE FROM channel_moderation_states');

    await tx.run(`DELETE FROM user_roles WHERE user_id IN (${placeholders})`, ...fakeUserIds);
    await tx.run(`DELETE FROM user_permissions WHERE user_id IN (${placeholders})`, ...fakeUserIds);
    await tx.run(`DELETE FROM member_profiles WHERE user_id IN (${placeholders})`, ...fakeUserIds);
    await tx.run(`DELETE FROM sessions WHERE user_id IN (${placeholders})`, ...fakeUserIds);
    await tx.run(`DELETE FROM users WHERE id IN (${placeholders})`, ...fakeUserIds);

    await tx.run(`
      UPDATE member_profiles
      SET xp = 0, level = 1, message_count = 0, voice_minutes = 0, study_minutes = 0,
          sessions_completed = 0, streak_days = 0, helpful_contributions = 0,
          coding_contributions = 0, events_attended = 0, bio = ''
      WHERE user_id = 'usr_owner'
    `);

    const roles = await tx.all<{ id: string; dashboard_permissions_json: string }>(
      'SELECT id, dashboard_permissions_json FROM roles'
    );
    for (const r of roles) {
      try {
        const parsed = JSON.parse(r.dashboard_permissions_json || '[]') as string[];
        await tx.run(
          'UPDATE roles SET dashboard_permissions_json = ? WHERE id = ?',
          JSON.stringify(parsed.filter((p) => p !== 'automation.manage')),
          r.id
        );
      } catch {
        // ignore
      }
    }
    await tx.run("DELETE FROM user_permissions WHERE permission = 'automation.manage'");

    await tx.run(
      `INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at)
       VALUES ('demoDataPurgedV5', 'true', 'system', ?)`,
      nowIso
    );
  });
}

export interface BackupPayload {
  schemaVersion: string;
  createdAt: string;
  scope: 'full' | 'config';
  tables: Record<string, unknown[]>;
}

const FULL_BACKUP_TABLES = [
  'guild_config',
  'roles',
  'user_permissions',
  'achievements',
  'ticket_types',
  'automod_rules',
  'announcements',
  'events',
  'custom_commands',
  'study_squads',
];

const CONFIG_BACKUP_TABLES = ['guild_config', 'roles', 'user_permissions', 'ticket_types', 'automod_rules', 'custom_commands'];

export async function createSnapshotBackup(params: {
  label: string;
  scope: 'full' | 'config';
  createdBy: string;
}) {
  const db = await getDb();
  const tableList = params.scope === 'full' ? FULL_BACKUP_TABLES : CONFIG_BACKUP_TABLES;
  const tables: Record<string, unknown[]> = {};
  for (const t of tableList) {
    tables[t] = await db.all(`SELECT * FROM ${t}`);
  }

  const payload: BackupPayload = {
    schemaVersion: '001_initial_ecosystem_schema',
    createdAt: new Date().toISOString(),
    scope: params.scope,
    tables,
  };

  const json = JSON.stringify(payload, null, 2);
  const checksum = crypto.createHash('sha256').update(json).digest('hex');
  const id = `bkp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${id}.json`;
  const sizeBytes = Buffer.byteLength(json, 'utf8');

  // Persist backup snapshot directly in shared DB (Vercel Serverless safe) + optional local file
  await db.run(
    `INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?)`,
    `backup_blob_${id}`,
    json,
    params.createdBy,
    payload.createdAt
  );

  try {
    const targetPath = resolveConfinedPath(BACKUP_DIR, fileName);
    if (targetPath) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
      fs.writeFileSync(targetPath, json, 'utf8');
    }
  } catch {
    // Non-fatal on read-only serverless filesystem
  }

  await db.run(
    `INSERT INTO backups (id, label, scope, file_name, checksum, size_bytes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id, params.label, params.scope, fileName, checksum, sizeBytes, params.createdBy, payload.createdAt
  );

  return { id, label: params.label, scope: params.scope, fileName, checksum, sizeBytes, createdAt: payload.createdAt };
}

async function readBackupRawJson(db: DbClient, backupId: string, fileName: string): Promise<string | null> {
  const blobRow = await db.get<{ value_json: string }>('SELECT value_json FROM guild_config WHERE key = ?', `backup_blob_${backupId}`);
  if (blobRow?.value_json) return blobRow.value_json;

  const filePath = resolveConfinedPath(BACKUP_DIR, fileName);
  if (filePath && fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8');
  }
  return null;
}

export async function previewBackupRestore(backupId: string): Promise<{
  valid: boolean;
  checksumMatch: boolean;
  error?: string;
  summary: Array<{ table: string; backupRows: number; currentRows: number }>;
}> {
  const db = await getDb();
  const row = await db.get<{ id: string; file_name: string; checksum: string; scope: string }>(
    'SELECT * FROM backups WHERE id = ?',
    backupId
  );
  if (!row) {
    return { valid: false, checksumMatch: false, error: 'Backup record not found.', summary: [] };
  }

  const raw = await readBackupRawJson(db, row.id, row.file_name);
  if (!raw) {
    return { valid: false, checksumMatch: false, error: 'Backup snapshot missing from storage.', summary: [] };
  }

  const computed = crypto.createHash('sha256').update(raw).digest('hex');
  const checksumMatch = computed === row.checksum;
  if (!checksumMatch) {
    return { valid: false, checksumMatch: false, error: 'Backup checksum mismatch.', summary: [] };
  }

  const parsed = JSON.parse(raw) as BackupPayload;
  const summary: Array<{ table: string; backupRows: number; currentRows: number }> = [];
  for (const [table, rows] of Object.entries(parsed.tables)) {
    if (!FULL_BACKUP_TABLES.includes(table)) continue;
    const current = Number((await db.get<{ c: number }>(`SELECT COUNT(*) as c FROM ${table}`))?.c ?? 0);
    summary.push({ table, backupRows: Array.isArray(rows) ? rows.length : 0, currentRows: current });
  }
  return { valid: true, checksumMatch: true, summary };
}

export async function executeBackupRestore(backupId: string): Promise<{ restoredTables: string[] }> {
  const db = await getDb();
  const preview = await previewBackupRestore(backupId);
  if (!preview.valid || !preview.checksumMatch) {
    throw new Error(preview.error || 'Backup validation failed.');
  }

  const row = (await db.get<{ file_name: string }>('SELECT file_name FROM backups WHERE id = ?', backupId))!;
  const raw = (await readBackupRawJson(db, backupId, row.file_name))!;
  const parsed = JSON.parse(raw) as BackupPayload;
  const restoredTables: string[] = [];

  await db.transaction(async (tx) => {
    if (Array.isArray(parsed.tables.guild_config)) {
      await tx.run("DELETE FROM guild_config WHERE key NOT LIKE 'backup_blob_%'");
      for (const item of parsed.tables.guild_config as Array<{ key: string; value_json: string; updated_by: string; updated_at: string }>) {
        if (item.key.startsWith('backup_blob_')) continue;
        await tx.run(
          'INSERT OR REPLACE INTO guild_config (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)',
          item.key, item.value_json, item.updated_by, item.updated_at
        );
      }
      restoredTables.push('guild_config');
    }
    if (Array.isArray(parsed.tables.automod_rules)) {
      await tx.run('DELETE FROM automod_rules');
      for (const r of parsed.tables.automod_rules as Array<Record<string, unknown>>) {
        await tx.run(
          `INSERT INTO automod_rules (id, name, type, enabled, action, threshold, terms_json, exempt_roles_json, exempt_channels_json, hits_count, false_positives_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          r.id as InValue, r.name as InValue, r.type as InValue, r.enabled as InValue, r.action as InValue,
          r.threshold as InValue, r.terms_json as InValue, r.exempt_roles_json as InValue, r.exempt_channels_json as InValue,
          r.hits_count as InValue, r.false_positives_count as InValue
        );
      }
      restoredTables.push('automod_rules');
    }
    if (Array.isArray(parsed.tables.automation_rules)) {
      await tx.run('DELETE FROM automation_rules');
      for (const r of parsed.tables.automation_rules as Array<Record<string, unknown>>) {
        await tx.run(
          `INSERT INTO automation_rules (id, name, trigger_event, condition_key, condition_value, action_type, action_config_json, delay_seconds, schedule_cron, max_runs_per_minute, enabled, runs_count, last_run_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          r.id as InValue, r.name as InValue, r.trigger_event as InValue, r.condition_key as InValue, r.condition_value as InValue,
          r.action_type as InValue, r.action_config_json as InValue, r.delay_seconds as InValue, r.schedule_cron as InValue,
          r.max_runs_per_minute as InValue, r.enabled as InValue, r.runs_count as InValue, r.last_run_at as InValue, r.created_at as InValue
        );
      }
      restoredTables.push('automation_rules');
    }
  });

  return { restoredTables };
}
