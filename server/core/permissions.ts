export const ALL_PERMISSIONS = [
  'dashboard.view',
  'overview.view',
  'health.view',
  'profile.view',
  'invites.view',
  'giveaways.view',
  'giveaways.enter',
  'giveaways.manage',
  'achievements.view',
  'xp.manage',
  'study.use',
  'squads.create',
  'ai.use',
  'leaderboard.view',
  'members.view',
  'members.manage_roles',
  'moderation.view',
  'moderation.warn',
  'moderation.timeout',
  'moderation.restrict',
  'moderation.kick',
  'moderation.ban',
  'automod.manage',
  'tickets.view',
  'tickets.create',
  'tickets.reply',
  'tickets.manage',
  'tickets.configure',
  'voice.manage_own',
  'voice.manage_all',
  'announcements.view',
  'announcements.send',
  'events.view',
  'events.manage',
  'achievements.manage',
  'commands.manage',
  'media.upload',
  'security.view',
  'security.contain',
  'security.owner_confirm',
  'audit.view',
  'analytics.view',
  'config.manage',
  'permissions.manage',
  'bot.setup',
  'backup.create',
  'backup.restore',
] as const;

export type PermissionKey = (typeof ALL_PERMISSIONS)[number];

/**
 * Granular Discord-side write, media, voice, and moderation capabilities controllable per role.
 */
export const DISCORD_CAPABILITY_KEYS = [
  'SEND_MESSAGES',
  'SEND_MESSAGES_IN_THREADS',
  'CREATE_PUBLIC_THREADS',
  'EMBED_LINKS',
  'ATTACH_FILES',
  'ADD_REACTIONS',
  'USE_EXTERNAL_EMOJIS',
  'MENTION_EVERYONE',
  'CONNECT',
  'SPEAK',
  'MANAGE_MESSAGES',
  'MODERATE_MEMBERS',
  'MUTE_MEMBERS',
  'MOVE_MEMBERS',
  'KICK_MEMBERS',
  'BAN_MEMBERS',
  'MANAGE_CHANNELS',
  'MANAGE_ROLES',
  'MANAGE_EVENTS',
  'VIEW_AUDIT_LOG',
  'ADMINISTRATOR',
] as const;

export type DiscordCapabilityKey = (typeof DISCORD_CAPABILITY_KEYS)[number];

/**
 * Enforces zero external internet images for banners: only GRAB Brand Kit local assets
 * or authenticated local uploads are permitted.
 */
export function isAllowedLocalBannerUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || !rawUrl.trim()) return true;
  const trimmed = rawUrl.trim();
  if (trimmed.length > 260) return false;
  if (trimmed.includes('..') || trimmed.includes('\\') || /^[a-z]+:/i.test(trimmed)) return false;
  return (
    /^\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|gif)$/i.test(trimmed) ||
    /^\/assets\/aistudio\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|gif)$/i.test(trimmed) ||
    /^\/assets\/uploads\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|gif)$/i.test(trimmed)
  );
}

export type DashboardPageId =
  | 'welcome'
  | 'welcome_studio'
  | 'overview'
  | 'analytics'
  | 'health'
  | 'members'
  | 'profiles'
  | 'levels_xp'
  | 'invites'
  | 'giveaways'
  | 'tickets'
  | 'voice'
  | 'announcements'
  | 'events'
  | 'study'
  | 'squads'
  | 'ai_assistant'
  | 'achievements'
  | 'leaderboards'
  | 'moderation'
  | 'security'
  | 'audit'
  | 'access_control'
  | 'custom_commands'
  | 'config'
  | 'bot_settings'
  | 'backups';

export const OWNER_ONLY_PERMISSIONS: ReadonlySet<PermissionKey> = new Set([
  'audit.view',
  'security.owner_confirm',
  'backup.restore',
  'bot.setup',
]);

/**
 * Maps every dashboard page to the permission(s) that grant visibility (OR semantics).
 * Regular members only receive 'profile.view' by default, so they see ONLY 'profiles' (their own profile).
 */
export const PAGE_ACCESS_RULES: Record<DashboardPageId, readonly PermissionKey[]> = {
  welcome: ['overview.view', 'dashboard.view'],
  welcome_studio: ['config.manage', 'bot.setup'],
  overview: ['overview.view'],
  analytics: ['analytics.view'],
  health: ['health.view'],
  members: ['members.view'],
  profiles: ['profile.view', 'members.view'],
  levels_xp: ['xp.manage'],
  invites: ['invites.view'],
  giveaways: ['giveaways.view', 'giveaways.manage', 'events.manage'],
  tickets: ['tickets.view', 'tickets.create', 'tickets.reply', 'tickets.manage'],
  voice: ['voice.manage_own', 'voice.manage_all'],
  announcements: ['announcements.view', 'announcements.send'],
  events: ['events.view', 'events.manage'],
  study: ['study.use'],
  squads: ['study.use', 'squads.create'],
  ai_assistant: ['ai.use'],
  achievements: ['achievements.view', 'achievements.manage'],
  leaderboards: ['leaderboard.view'],
  moderation: ['moderation.view'],
  security: ['security.view'],
  audit: ['audit.view'],
  access_control: ['permissions.manage'],
  custom_commands: ['commands.manage', 'config.manage'],
  config: ['config.manage', 'permissions.manage'],
  bot_settings: ['bot.setup', 'config.manage'],
  backups: ['backup.create', 'backup.restore'],
};

export const DASHBOARD_PAGE_ORDER: readonly DashboardPageId[] = [
  'welcome',
  'welcome_studio',
  'overview',
  'analytics',
  'health',
  'members',
  'profiles',
  'levels_xp',
  'invites',
  'giveaways',
  'tickets',
  'voice',
  'announcements',
  'events',
  'study',
  'squads',
  'ai_assistant',
  'achievements',
  'leaderboards',
  'moderation',
  'security',
  'audit',
  'access_control',
  'custom_commands',
  'config',
  'bot_settings',
  'backups',
];

export interface AccessPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  permissions: PermissionKey[];
}

export const ACCESS_PRESETS: readonly AccessPreset[] = [
  {
    id: 'profile_only',
    nameAr: 'البروفايل الشخصي فقط',
    nameEn: 'My Profile Only',
    descriptionAr: 'يرى العضو ملفه الشخصي فقط بدون أي إحصائيات أو كتابة أو صفحات للسيرفر.',
    descriptionEn: 'Member sees only their own profile card with zero server statistics or write modules.',
    permissions: ['profile.view'],
  },
  {
    id: 'active_member',
    nameAr: 'عضو مجتمع متفاعل',
    nameEn: 'Active Community Member',
    descriptionAr: 'البروفايل + الدراسة + المشاركة بالجيفاوي + التذاكر + الفعاليات + الإعلانات (قراءة).',
    descriptionEn: 'Profile + Study & Squads + Enter Giveaways + Open Tickets + Events + Read Announcements.',
    permissions: [
      'profile.view',
      'study.use',
      'squads.create',
      'ai.use',
      'giveaways.view',
      'giveaways.enter',
      'tickets.view',
      'tickets.create',
      'events.view',
      'announcements.view',
      'voice.manage_own',
      'achievements.view',
      'leaderboard.view',
    ],
  },
  {
    id: 'support_staff',
    nameAr: 'فريق الدعم والتذاكر',
    nameEn: 'Support & Tickets Staff',
    descriptionAr: 'البروفايل + دليل الأعضاء + الرد على التذاكر وإغلاقها + قراءة الإعلانات.',
    descriptionEn: 'Profile + Member directory + Reply/Manage Tickets + Announcements.',
    permissions: [
      'profile.view',
      'members.view',
      'tickets.view',
      'tickets.create',
      'tickets.reply',
      'tickets.manage',
      'announcements.view',
    ],
  },
  {
    id: 'moderator',
    nameAr: 'مشرف السيرفر',
    nameEn: 'Server Moderator',
    descriptionAr: 'مركز التحكم + الأعضاء + الجيفاوي + الإعلانات + الإشراف + التذاكر + الصوت + الأمان.',
    descriptionEn: 'Overview + Members + Giveaways + Announcements + Moderation + Tickets + Voice + Security.',
    permissions: [
      'overview.view',
      'profile.view',
      'members.view',
      'invites.view',
      'giveaways.view',
      'giveaways.enter',
      'giveaways.manage',
      'media.upload',
      'moderation.view',
      'moderation.warn',
      'moderation.timeout',
      'moderation.restrict',
      'moderation.kick',
      'tickets.view',
      'tickets.reply',
      'tickets.manage',
      'voice.manage_all',
      'announcements.view',
      'announcements.send',
      'events.view',
      'events.manage',
      'security.view',
    ],
  },
  {
    id: 'full_admin',
    nameAr: 'إدارة شاملة (بدون الحصري للمالك)',
    nameEn: 'Full Admin (Non-Owner)',
    descriptionAr: 'كافة إحصائيات السيرفر والكتابة والنشر وإدارة الليفلات والنقاط والإعدادات والصلاحيات باستثناء إجراءات المالك الحصرية.',
    descriptionEn: 'All server views, publishing, XP/Levels management, media uploads, and controls except owner-only safeguards.',
    permissions: ALL_PERMISSIONS.filter((p) => !OWNER_ONLY_PERMISSIONS.has(p)),
  },
];

export interface RoleRecord {
  id: string;
  name: string;
  hierarchy: number; // Higher = more authority (OWNER = 100, NEWCOMER = 10)
  discordPermissions: string[];
  dashboardPermissions: PermissionKey[];
}

export interface UserPermissionOverride {
  permission: PermissionKey;
  effect: 'allow' | 'deny';
}

export interface EffectivePermissionResult {
  isOwner: boolean;
  highestRole: RoleRecord | null;
  granted: Set<PermissionKey>;
  denied: Set<PermissionKey>;
  sources: Record<string, string>;
}

const DISCORD_PERM_IMPLIED_DASHBOARD: Record<string, PermissionKey[]> = {
  ADMINISTRATOR: ALL_PERMISSIONS.filter((p) => !OWNER_ONLY_PERMISSIONS.has(p)),
  MODERATE_MEMBERS: ['moderation.view', 'moderation.warn', 'moderation.timeout', 'moderation.restrict'],
  KICK_MEMBERS: ['moderation.view', 'moderation.kick'],
  BAN_MEMBERS: ['moderation.view', 'moderation.ban'],
  MANAGE_MESSAGES: ['moderation.view', 'tickets.view'],
  MANAGE_CHANNELS: ['voice.manage_all'],
  MANAGE_ROLES: ['members.view', 'members.manage_roles'],
};

/**
 * Strict least-privilege baseline: regular members ONLY receive 'profile.view'
 * so they cannot view server statistics, analytics, member directories, or admin pages
 * unless explicitly granted via their Role or an individual user override.
 */
const BASE_MEMBER_PERMISSIONS: PermissionKey[] = ['profile.view'];

export function resolveEffectivePermissions(params: {
  isOwner: boolean;
  roles: RoleRecord[];
  overrides: UserPermissionOverride[];
}): EffectivePermissionResult {
  const granted = new Set<PermissionKey>(BASE_MEMBER_PERMISSIONS);
  const denied = new Set<PermissionKey>();
  const sources: Record<string, string> = {};

  for (const p of BASE_MEMBER_PERMISSIONS) {
    sources[p] = 'base:member';
  }

  const sortedRoles = [...params.roles].sort((a, b) => b.hierarchy - a.hierarchy);
  const highestRole = sortedRoles[0] ?? null;

  if (params.isOwner) {
    for (const perm of ALL_PERMISSIONS) {
      granted.add(perm);
      sources[perm] = 'owner:full';
    }
    return { isOwner: true, highestRole, granted, denied, sources };
  }

  for (const role of sortedRoles) {
    for (const dp of role.discordPermissions) {
      const implied = DISCORD_PERM_IMPLIED_DASHBOARD[dp] ?? [];
      for (const perm of implied) {
        if (!OWNER_ONLY_PERMISSIONS.has(perm)) {
          granted.add(perm);
          if (!sources[perm]) sources[perm] = `discord:${role.name}`;
        }
      }
    }
    for (const perm of role.dashboardPermissions) {
      if (!OWNER_ONLY_PERMISSIONS.has(perm)) {
        granted.add(perm);
        sources[perm] = `role:${role.name}`;
      }
    }
  }

  // Individual user overrides (deny always overrides allow; owner-only cannot be granted to non-owners)
  for (const ov of params.overrides) {
    if (ov.effect === 'allow') {
      if (!OWNER_ONLY_PERMISSIONS.has(ov.permission) && !denied.has(ov.permission)) {
        granted.add(ov.permission);
        sources[ov.permission] = 'user:allow';
      }
    } else if (ov.effect === 'deny') {
      denied.add(ov.permission);
      granted.delete(ov.permission);
      sources[ov.permission] = 'user:deny';
    }
  }

  return { isOwner: false, highestRole, granted, denied, sources };
}

export function hasPermission(
  effective: EffectivePermissionResult,
  permission: PermissionKey
): boolean {
  if (effective.isOwner) return true;
  if (OWNER_ONLY_PERMISSIONS.has(permission)) return false;
  if (effective.denied.has(permission)) return false;
  return effective.granted.has(permission);
}

export function hasAnyPermission(
  effective: EffectivePermissionResult,
  permissions: readonly PermissionKey[]
): boolean {
  return permissions.some((p) => hasPermission(effective, p));
}

export function canViewPage(
  effective: EffectivePermissionResult,
  pageId: DashboardPageId
): boolean {
  if (effective.isOwner) return true;
  const reqs = PAGE_ACCESS_RULES[pageId];
  if (!reqs || reqs.length === 0) return false;
  return hasAnyPermission(effective, reqs);
}

export function resolveVisiblePages(effective: EffectivePermissionResult): DashboardPageId[] {
  return DASHBOARD_PAGE_ORDER.filter((pageId) => canViewPage(effective, pageId));
}

/**
 * Resource-ownership guard for member profiles:
 * - Users with 'members.view' (or Owner) can inspect any member's profile.
 * - Regular members with only 'profile.view' can ONLY view their own profile.
 */
export function canViewMemberProfile(params: {
  viewerId: string;
  targetMemberId: string;
  effective: EffectivePermissionResult;
}): boolean {
  if (params.effective.isOwner) return true;
  if (hasPermission(params.effective, 'members.view')) return true;
  return params.viewerId === params.targetMemberId && hasPermission(params.effective, 'profile.view');
}

/**
 * Prevents privilege escalation: an actor may only modify/assign a target role
 * or target user whose highest role hierarchy is strictly lower than the actor's
 * highest role hierarchy (unless the actor is the Owner).
 */
export function canManageTargetHierarchy(params: {
  actorIsOwner: boolean;
  actorHighestHierarchy: number;
  targetHighestHierarchy: number;
}): { allowed: boolean; reason?: string } {
  if (params.actorIsOwner) {
    return { allowed: true };
  }
  if (params.targetHighestHierarchy >= params.actorHighestHierarchy) {
    return {
      allowed: false,
      reason: 'Target hierarchy is equal to or higher than your highest role.',
    };
  }
  return { allowed: true };
}
