import { getDb } from '../db/database';
import {
  DEFAULT_GUILD_DM_SETTINGS,
  DEFAULT_GUILD_ID,
  normalizeGuildDmSettings,
  normalizeGuildId,
  type GuildDmSettings,
} from '../core/dmNotifications';

interface GuildDmSettingsRow {
  guild_id: string;
  master_enabled: number;
  giveaways_dm_enabled: number;
  announcements_dm_enabled: number;
  ticket_open_dm_enabled: number;
  ticket_reply_dm_enabled: number;
  ticket_close_dm_enabled: number;
  ticket_close_include_transcript: number;
  updated_by: string | null;
  updated_at: string | null;
}

export async function getGuildDmSettings(guildId?: string | null): Promise<GuildDmSettings> {
  const db = await getDb();
  const normalizedId = normalizeGuildId(guildId);

  const row = (await db
    .prepare('SELECT * FROM guild_dm_settings WHERE guild_id = ?')
    .get(normalizedId)) as GuildDmSettingsRow | undefined;

  if (row) {
    return normalizeGuildDmSettings(row as unknown as Record<string, unknown>, normalizedId);
  }

  if (normalizedId !== DEFAULT_GUILD_ID) {
    const defaultRow = (await db
      .prepare('SELECT * FROM guild_dm_settings WHERE guild_id = ?')
      .get(DEFAULT_GUILD_ID)) as GuildDmSettingsRow | undefined;
    if (defaultRow) {
      return normalizeGuildDmSettings(defaultRow as unknown as Record<string, unknown>, normalizedId);
    }
  }

  return {
    guildId: normalizedId,
    ...DEFAULT_GUILD_DM_SETTINGS,
  };
}

export async function saveGuildDmSettings(params: {
  guildId?: string | null;
  patch: Partial<Omit<GuildDmSettings, 'guildId' | 'updatedBy' | 'updatedAt'>>;
  updatedBy?: string | null;
  syncDefault?: boolean;
}): Promise<GuildDmSettings> {
  const db = await getDb();
  const normalizedId = normalizeGuildId(params.guildId);
  const current = await getGuildDmSettings(normalizedId);
  const nowIso = new Date().toISOString();

  const merged = normalizeGuildDmSettings(
    {
      ...current,
      ...params.patch,
      updatedBy: params.updatedBy ?? current.updatedBy ?? 'system',
      updatedAt: nowIso,
    },
    normalizedId
  );

  const sql = `
    INSERT INTO guild_dm_settings (
      guild_id,
      master_enabled,
      giveaways_dm_enabled,
      announcements_dm_enabled,
      ticket_open_dm_enabled,
      ticket_reply_dm_enabled,
      ticket_close_dm_enabled,
      ticket_close_include_transcript,
      updated_by,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      master_enabled = excluded.master_enabled,
      giveaways_dm_enabled = excluded.giveaways_dm_enabled,
      announcements_dm_enabled = excluded.announcements_dm_enabled,
      ticket_open_dm_enabled = excluded.ticket_open_dm_enabled,
      ticket_reply_dm_enabled = excluded.ticket_reply_dm_enabled,
      ticket_close_dm_enabled = excluded.ticket_close_dm_enabled,
      ticket_close_include_transcript = excluded.ticket_close_include_transcript,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `;

  await db
    .prepare(sql)
    .run(
      merged.guildId,
      merged.masterEnabled ? 1 : 0,
      merged.giveawaysDmEnabled ? 1 : 0,
      merged.announcementsDmEnabled ? 1 : 0,
      merged.ticketOpenDmEnabled ? 1 : 0,
      merged.ticketReplyDmEnabled ? 1 : 0,
      merged.ticketCloseDmEnabled ? 1 : 0,
      merged.ticketCloseIncludeTranscript ? 1 : 0,
      merged.updatedBy ?? 'system',
      nowIso
    );

  if (params.syncDefault && merged.guildId !== DEFAULT_GUILD_ID) {
    await db
      .prepare(sql)
      .run(
        DEFAULT_GUILD_ID,
        merged.masterEnabled ? 1 : 0,
        merged.giveawaysDmEnabled ? 1 : 0,
        merged.announcementsDmEnabled ? 1 : 0,
        merged.ticketOpenDmEnabled ? 1 : 0,
        merged.ticketReplyDmEnabled ? 1 : 0,
        merged.ticketCloseDmEnabled ? 1 : 0,
        merged.ticketCloseIncludeTranscript ? 1 : 0,
        merged.updatedBy ?? 'system',
        nowIso
      );
  }

  return merged;
}

export async function listAllGuildDmSettings(): Promise<GuildDmSettings[]> {
  const db = await getDb();
  const rows = (await db
    .prepare('SELECT * FROM guild_dm_settings ORDER BY updated_at DESC')
    .all()) as GuildDmSettingsRow[];
  return rows.map((r) => normalizeGuildDmSettings(r as unknown as Record<string, unknown>, r.guild_id));
}
