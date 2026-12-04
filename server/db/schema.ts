export interface Migration {
  id: string;
  description: string;
  disableForeignKeys?: boolean;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    id: '001_initial_ecosystem_schema',
    description: 'Create core relational tables for GRAB Discord Community Ecosystem',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        description TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        discord_id TEXT UNIQUE NOT NULL,
        username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar_url TEXT,
        is_owner INTEGER NOT NULL DEFAULT 0,
        is_bot INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'online',
        language TEXT NOT NULL DEFAULT 'en',
        password_hash TEXT,
        staff_notes TEXT NOT NULL DEFAULT '',
        joined_at TEXT NOT NULL,
        last_active_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS guild_config (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_by TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        discord_role_id TEXT,
        name TEXT UNIQUE NOT NULL,
        color_hex TEXT NOT NULL,
        hierarchy INTEGER NOT NULL,
        hoist INTEGER NOT NULL DEFAULT 1,
        mentionable INTEGER NOT NULL DEFAULT 0,
        discord_permissions_json TEXT NOT NULL DEFAULT '[]',
        dashboard_permissions_json TEXT NOT NULL DEFAULT '[]'
      );

      CREATE TABLE IF NOT EXISTS user_roles (
        user_id TEXT NOT NULL,
        role_id TEXT NOT NULL,
        assigned_at TEXT NOT NULL,
        PRIMARY KEY (user_id, role_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_permissions (
        user_id TEXT NOT NULL,
        permission TEXT NOT NULL,
        effect TEXT NOT NULL CHECK (effect IN ('allow', 'deny')),
        updated_by TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, permission),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS member_profiles (
        user_id TEXT PRIMARY KEY,
        xp INTEGER NOT NULL DEFAULT 0,
        level INTEGER NOT NULL DEFAULT 1,
        message_count INTEGER NOT NULL DEFAULT 0,
        voice_minutes INTEGER NOT NULL DEFAULT 0,
        study_minutes INTEGER NOT NULL DEFAULT 0,
        sessions_completed INTEGER NOT NULL DEFAULT 0,
        streak_days INTEGER NOT NULL DEFAULT 0,
        helpful_contributions INTEGER NOT NULL DEFAULT 0,
        coding_contributions INTEGER NOT NULL DEFAULT 0,
        events_attended INTEGER NOT NULL DEFAULT 0,
        bio TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS daily_statistics (
        date TEXT PRIMARY KEY,
        total_members INTEGER NOT NULL DEFAULT 0,
        online_members INTEGER NOT NULL DEFAULT 0,
        bot_count INTEGER NOT NULL DEFAULT 0,
        voice_participants INTEGER NOT NULL DEFAULT 0,
        messages_count INTEGER NOT NULL DEFAULT 0,
        study_minutes INTEGER NOT NULL DEFAULT 0,
        tickets_opened INTEGER NOT NULL DEFAULT 0,
        moderation_actions INTEGER NOT NULL DEFAULT 0,
        event_participants INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS achievements (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        description TEXT NOT NULL,
        description_ar TEXT NOT NULL,
        category TEXT NOT NULL,
        rarity TEXT NOT NULL CHECK (rarity IN ('common', 'rare', 'epic', 'obsidian')),
        requirement_type TEXT NOT NULL,
        requirement_value INTEGER NOT NULL,
        xp_reward INTEGER NOT NULL DEFAULT 100,
        enabled INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS member_achievements (
        user_id TEXT NOT NULL,
        achievement_id TEXT NOT NULL,
        unlocked_at TEXT NOT NULL,
        PRIMARY KEY (user_id, achievement_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (achievement_id) REFERENCES achievements(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS study_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        subject TEXT NOT NULL,
        goal TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed')),
        is_group INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        paused_at TEXT,
        total_paused_ms INTEGER NOT NULL DEFAULT 0,
        ended_at TEXT,
        duration_minutes INTEGER NOT NULL DEFAULT 0,
        xp_awarded INTEGER NOT NULL DEFAULT 0,
        reminder_minutes INTEGER NOT NULL DEFAULT 45,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS study_plans (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        provider TEXT NOT NULL,
        input_json TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ticket_types (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        button_label TEXT NOT NULL,
        category_name TEXT NOT NULL DEFAULT '𖤍・THE GATE',
        staff_role_id TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tickets (
        id TEXT PRIMARY KEY,
        ticket_number INTEGER NOT NULL,
        type_id TEXT NOT NULL,
        creator_id TEXT NOT NULL,
        claimed_by_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('open', 'claimed', 'closed')),
        subject TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'normal',
        first_response_seconds INTEGER,
        support_rating INTEGER,
        created_at TEXT NOT NULL,
        closed_at TEXT,
        FOREIGN KEY (type_id) REFERENCES ticket_types(id),
        FOREIGN KEY (creator_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS ticket_messages (
        id TEXT PRIMARY KEY,
        ticket_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        content TEXT NOT NULL,
        is_internal_note INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
        FOREIGN KEY (author_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS temp_voice_rooms (
        id TEXT PRIMARY KEY,
        discord_channel_id TEXT,
        owner_id TEXT NOT NULL,
        name TEXT NOT NULL,
        user_limit INTEGER NOT NULL DEFAULT 6,
        is_locked INTEGER NOT NULL DEFAULT 0,
        is_hidden INTEGER NOT NULL DEFAULT 0,
        invited_user_ids_json TEXT NOT NULL DEFAULT '[]',
        active_members_count INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL CHECK (status IN ('active', 'closed')),
        created_at TEXT NOT NULL,
        closed_at TEXT,
        FOREIGN KEY (owner_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS moderation_actions (
        id TEXT PRIMARY KEY,
        target_user_id TEXT NOT NULL,
        moderator_id TEXT NOT NULL,
        action_type TEXT NOT NULL CHECK (action_type IN ('warn', 'timeout', 'restrict', 'kick', 'ban', 'unban', 'delete_message')),
        reason TEXT NOT NULL,
        duration_minutes INTEGER,
        status TEXT NOT NULL CHECK (status IN ('active', 'reversed', 'expired', 'completed')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        reversed_at TEXT,
        reversed_by TEXT,
        FOREIGN KEY (target_user_id) REFERENCES users(id),
        FOREIGN KEY (moderator_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS automod_rules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        action TEXT NOT NULL,
        threshold INTEGER NOT NULL DEFAULT 5,
        terms_json TEXT NOT NULL DEFAULT '[]',
        exempt_roles_json TEXT NOT NULL DEFAULT '[]',
        exempt_channels_json TEXT NOT NULL DEFAULT '[]',
        hits_count INTEGER NOT NULL DEFAULT 0,
        false_positives_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS automation_rules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        trigger_event TEXT NOT NULL,
        condition_key TEXT,
        condition_value TEXT,
        action_type TEXT NOT NULL,
        action_config_json TEXT NOT NULL DEFAULT '{}',
        delay_seconds INTEGER NOT NULL DEFAULT 0,
        schedule_cron TEXT,
        max_runs_per_minute INTEGER NOT NULL DEFAULT 10,
        enabled INTEGER NOT NULL DEFAULT 1,
        runs_count INTEGER NOT NULL DEFAULT 0,
        last_run_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_runs (
        id TEXT PRIMARY KEY,
        rule_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('success', 'skipped', 'rate_limited', 'failed')),
        summary TEXT NOT NULL,
        executed_at TEXT NOT NULL,
        FOREIGN KEY (rule_id) REFERENCES automation_rules(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS security_incidents (
        id TEXT PRIMARY KEY,
        threat_type TEXT NOT NULL,
        risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
        status TEXT NOT NULL CHECK (status IN ('open', 'contained', 'resolved')),
        title TEXT NOT NULL,
        details TEXT NOT NULL,
        containment_action TEXT NOT NULL,
        requires_owner_confirmation INTEGER NOT NULL DEFAULT 0,
        owner_confirmed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        previous_value_json TEXT,
        new_value_json TEXT,
        result TEXT NOT NULL CHECK (result IN ('success', 'denied', 'failed')),
        context_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS announcements (
        id TEXT PRIMARY KEY,
        channel_name TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        image_url TEXT,
        buttons_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'sent', 'template')),
        scheduled_for TEXT,
        sent_at TEXT,
        author_id TEXT NOT NULL,
        discord_message_id TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (author_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        image_url TEXT,
        starts_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('upcoming', 'live', 'completed', 'cancelled')),
        host_id TEXT NOT NULL,
        max_participants INTEGER NOT NULL DEFAULT 50,
        reminder_sent INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (host_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS event_registrations (
        event_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        attended INTEGER NOT NULL DEFAULT 0,
        registered_at TEXT NOT NULL,
        PRIMARY KEY (event_id, user_id),
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS scheduled_jobs (
        id TEXT PRIMARY KEY,
        job_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        run_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS backups (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        scope TEXT NOT NULL CHECK (scope IN ('full', 'config')),
        file_name TEXT NOT NULL,
        checksum TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_study_sessions_user ON study_sessions(user_id, started_at);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
      CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_mod_actions_target ON moderation_actions(target_user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_security_status ON security_incidents(status, created_at DESC);
    `,
  },
  {
    id: '002_community_extensions',
    description: 'Add Study Squads & Pomodoro Challenges, Custom Bot Commands, and Community Reputation & Thanks tables',
    sql: `
      CREATE TABLE IF NOT EXISTS study_squads (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        subject TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        pomodoro_mode TEXT NOT NULL CHECK (pomodoro_mode IN ('25/5', '50/10', '90/15')) DEFAULT '50/10',
        weekly_goal_minutes INTEGER NOT NULL DEFAULT 600,
        logged_minutes INTEGER NOT NULL DEFAULT 0,
        leader_id TEXT NOT NULL,
        max_members INTEGER NOT NULL DEFAULT 8,
        status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'archived')) DEFAULT 'active',
        created_at TEXT NOT NULL,
        FOREIGN KEY (leader_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS study_squad_members (
        squad_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        contributed_minutes INTEGER NOT NULL DEFAULT 0,
        joined_at TEXT NOT NULL,
        PRIMARY KEY (squad_id, user_id),
        FOREIGN KEY (squad_id) REFERENCES study_squads(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS custom_commands (
        id TEXT PRIMARY KEY,
        trigger_text TEXT UNIQUE NOT NULL,
        match_type TEXT NOT NULL CHECK (match_type IN ('exact', 'starts_with', 'contains')) DEFAULT 'exact',
        title TEXT NOT NULL,
        response_body TEXT NOT NULL,
        use_components_v2 INTEGER NOT NULL DEFAULT 1,
        cooldown_seconds INTEGER NOT NULL DEFAULT 10,
        enabled INTEGER NOT NULL DEFAULT 1,
        uses_count INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reputation_logs (
        id TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL,
        to_user_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('coding_help', 'study_guide', 'community_support', 'project_review')) DEFAULT 'community_support',
        reason TEXT NOT NULL,
        xp_awarded INTEGER NOT NULL DEFAULT 15,
        created_at TEXT NOT NULL,
        FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_squad_members_user ON study_squad_members(user_id);
      CREATE INDEX IF NOT EXISTS idx_custom_commands_enabled ON custom_commands(enabled, trigger_text);
      CREATE INDEX IF NOT EXISTS idx_reputation_to_user ON reputation_logs(to_user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_reputation_pair ON reputation_logs(from_user_id, to_user_id, created_at DESC);
    `,
  },
  {
    id: '003_giveaways_and_invites',
    description: 'Add Discord reaction-based giveaways and invite tracking tables',
    sql: `
      CREATE TABLE IF NOT EXISTS giveaways (
        id TEXT PRIMARY KEY,
        prize TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        channel_name TEXT NOT NULL DEFAULT '𖤍・announcements',
        discord_channel_id TEXT,
        discord_message_id TEXT,
        reaction_emoji TEXT NOT NULL DEFAULT '🎉',
        winners_count INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL CHECK (status IN ('active', 'ended', 'cancelled')) DEFAULT 'active',
        ends_at TEXT NOT NULL,
        host_id TEXT NOT NULL,
        winner_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        ended_at TEXT,
        FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS giveaway_entries (
        giveaway_id TEXT NOT NULL,
        user_id TEXT,
        discord_user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        entered_at TEXT NOT NULL,
        PRIMARY KEY (giveaway_id, discord_user_id),
        FOREIGN KEY (giveaway_id) REFERENCES giveaways(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS invite_codes (
        code TEXT PRIMARY KEY,
        inviter_user_id TEXT NOT NULL,
        channel_name TEXT NOT NULL DEFAULT '𖤍・welcome',
        uses_count INTEGER NOT NULL DEFAULT 0,
        max_uses INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (inviter_user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS invite_joins (
        id TEXT PRIMARY KEY,
        inviter_user_id TEXT NOT NULL,
        invited_user_id TEXT NOT NULL,
        invite_code TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('valid', 'left', 'fake')) DEFAULT 'valid',
        joined_at TEXT NOT NULL,
        FOREIGN KEY (inviter_user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (invited_user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_giveaways_status ON giveaways(status, ends_at);
      CREATE INDEX IF NOT EXISTS idx_giveaway_entries_gw ON giveaway_entries(giveaway_id);
      CREATE INDEX IF NOT EXISTS idx_invite_joins_inviter ON invite_joins(inviter_user_id, status);
      CREATE INDEX IF NOT EXISTS idx_invite_joins_invited ON invite_joins(invited_user_id);
    `,
  },
  {
    id: '004_welcome_card_dispatches',
    description: 'Track automated personalized animated GIF welcome card generations and bot deliveries',
    sql: `
      CREATE TABLE IF NOT EXISTS welcome_dispatches (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        discord_user_id TEXT,
        username TEXT NOT NULL,
        member_number INTEGER NOT NULL,
        inviter_name TEXT,
        avatar_url TEXT,
        avatar_loaded INTEGER NOT NULL DEFAULT 0,
        animation_style TEXT NOT NULL DEFAULT 'crimson_pulse',
        channel_name TEXT NOT NULL DEFAULT '𖤍・welcome',
        delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('discord_live', 'simulated', 'slash_preview')) DEFAULT 'discord_live',
        status TEXT NOT NULL CHECK (status IN ('sent', 'rendered', 'skipped', 'failed')) DEFAULT 'rendered',
        gif_bytes INTEGER NOT NULL DEFAULT 0,
        frame_count INTEGER NOT NULL DEFAULT 18,
        render_ms INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_welcome_dispatches_created ON welcome_dispatches(created_at DESC);
    `,
  },
  {
    id: '005_brand_banners_and_media',
    description: 'Add customizable local banner URL and focal framing columns to giveaways, announcements, and events',
    sql: `
      ALTER TABLE giveaways ADD COLUMN banner_url TEXT;
      ALTER TABLE giveaways ADD COLUMN banner_position TEXT NOT NULL DEFAULT 'center';
      ALTER TABLE announcements ADD COLUMN banner_url TEXT;
      ALTER TABLE announcements ADD COLUMN banner_position TEXT NOT NULL DEFAULT 'center';
      ALTER TABLE events ADD COLUMN banner_url TEXT;
      ALTER TABLE events ADD COLUMN banner_position TEXT NOT NULL DEFAULT 'center';
    `,
  },
  {
    id: '006_channel_moderation_state',
    description: 'Persist per-channel slow-mode intervals and message clear counters for Moderator Quick Actions',
    sql: `
      CREATE TABLE IF NOT EXISTS channel_moderation_states (
        channel_id TEXT PRIMARY KEY,
        channel_name TEXT NOT NULL,
        category_name TEXT NOT NULL DEFAULT '𖤍・THE LOUNGE',
        slow_mode_seconds INTEGER NOT NULL DEFAULT 0,
        messages_cleared_total INTEGER NOT NULL DEFAULT 0,
        last_cleared_at TEXT,
        last_cleared_count INTEGER NOT NULL DEFAULT 0,
        updated_by TEXT,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '007_badges_voice_tickets_upgrades',
    description: 'Add icon column to achievements/medals and blocked_user_ids_json to temp_voice_rooms',
    sql: `
      ALTER TABLE achievements ADD COLUMN icon TEXT NOT NULL DEFAULT '🏅';
      ALTER TABLE temp_voice_rooms ADD COLUMN blocked_user_ids_json TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    id: '008_rebuild_tickets_system',
    description: 'Remove legacy ticket tables and build new Arabic RTL ticket_types, tickets, and ticket_msgs schema',
    sql: `
      DROP TABLE IF EXISTS ticket_messages;
      DROP TABLE IF EXISTS ticket_msgs;
      DROP TABLE IF EXISTS tickets;
      DROP TABLE IF EXISTS ticket_types;

      CREATE TABLE ticket_types (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        emoji TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        category_id TEXT,
        staff_roles TEXT NOT NULL DEFAULT '[]',
        intro TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_id TEXT NOT NULL UNIQUE,
        type_id INTEGER,
        opener_id TEXT NOT NULL,
        claimed_by TEXT,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
        opened_at TEXT NOT NULL,
        closed_at TEXT,
        closed_by TEXT,
        FOREIGN KEY (type_id) REFERENCES ticket_types(id) ON DELETE SET NULL
      );

      CREATE TABLE ticket_msgs (
        id TEXT PRIMARY KEY,
        ticket_id INTEGER NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        extra TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        edited INTEGER NOT NULL DEFAULT 0,
        deleted INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_ticket_msgs_ticket_created ON ticket_msgs(ticket_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_tickets_opener_status ON tickets(opener_id, status);
    `,
  },
  {
    id: '009_xp_points_and_badge_rarities',
    description: 'Add points column to member_profiles, create xp_adjustment_logs, and upgrade achievements rarity to 5 tiers',
    disableForeignKeys: true,
    sql: `
      ALTER TABLE member_profiles ADD COLUMN points INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS xp_adjustment_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        target_name TEXT NOT NULL,
        metric TEXT NOT NULL CHECK (metric IN ('xp', 'points', 'level')),
        operation TEXT NOT NULL CHECK (operation IN ('add', 'deduct', 'set')),
        amount INTEGER NOT NULL,
        before_value INTEGER NOT NULL,
        after_value INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_xp_adjustment_logs_created ON xp_adjustment_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_xp_adjustment_logs_target ON xp_adjustment_logs(target_user_id, created_at DESC);

      CREATE TABLE achievements_v2 (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_ar TEXT NOT NULL,
        icon TEXT NOT NULL DEFAULT '🏅',
        description TEXT NOT NULL,
        description_ar TEXT NOT NULL,
        category TEXT NOT NULL,
        rarity TEXT NOT NULL CHECK (rarity IN ('common', 'rare', 'epic', 'legendary', 'mythic')),
        requirement_type TEXT NOT NULL,
        requirement_value INTEGER NOT NULL,
        xp_reward INTEGER NOT NULL DEFAULT 100,
        enabled INTEGER NOT NULL DEFAULT 1
      );

      INSERT INTO achievements_v2 (
        id, name, name_ar, icon, description, description_ar, category, rarity,
        requirement_type, requirement_value, xp_reward, enabled
      )
      SELECT
        id, name, name_ar, COALESCE(icon, '🏅'), description, description_ar, category,
        CASE
          WHEN rarity = 'obsidian' THEN 'mythic'
          WHEN rarity IN ('common', 'rare', 'epic', 'legendary', 'mythic') THEN rarity
          ELSE 'common'
        END,
        requirement_type, requirement_value, xp_reward, enabled
      FROM achievements;

      DROP TABLE achievements;
      ALTER TABLE achievements_v2 RENAME TO achievements;
    `,
  },
  {
    id: '010_guild_dm_settings',
    description: 'Add per-guild DM notification controls table for general and ticket DMs',
    sql: `
      CREATE TABLE IF NOT EXISTS guild_dm_settings (
        guild_id TEXT PRIMARY KEY,
        master_enabled INTEGER NOT NULL DEFAULT 1,
        giveaways_dm_enabled INTEGER NOT NULL DEFAULT 1,
        announcements_dm_enabled INTEGER NOT NULL DEFAULT 1,
        ticket_open_dm_enabled INTEGER NOT NULL DEFAULT 1,
        ticket_reply_dm_enabled INTEGER NOT NULL DEFAULT 1,
        ticket_close_dm_enabled INTEGER NOT NULL DEFAULT 1,
        ticket_close_include_transcript INTEGER NOT NULL DEFAULT 1,
        updated_by TEXT,
        updated_at TEXT NOT NULL
      );
    `,
  },
];




