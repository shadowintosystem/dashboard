export interface BlueprintRole {
  key: string;
  name: string;
  colorHex: string;
  hierarchy: number;
  hoist: boolean;
  mentionable: boolean;
  discordPermissions: string[];
}

export interface BlueprintChannel {
  key: string;
  name: string;
  type: 'text' | 'voice';
  topic?: string;
  staffOnly?: boolean;
  readOnlyForMembers?: boolean;
  isTempVoiceTrigger?: boolean;
}

export interface BlueprintCategory {
  key: string;
  name: string;
  staffOnly?: boolean;
  channels: BlueprintChannel[];
}

export const GRAB_ROLES_BLUEPRINT: BlueprintRole[] = [
  { key: 'owner', name: '𖤍・OWNER', colorHex: '#B91C1C', hierarchy: 100, hoist: true, mentionable: false, discordPermissions: ['ADMINISTRATOR'] },
  { key: 'executive', name: '𖤍・EXECUTIVE', colorHex: '#991B1B', hierarchy: 90, hoist: true, mentionable: false, discordPermissions: ['ADMINISTRATOR'] },
  { key: 'admin', name: '𖤍・ADMIN', colorHex: '#DC2626', hierarchy: 80, hoist: true, mentionable: false, discordPermissions: ['MANAGE_GUILD', 'MANAGE_ROLES', 'MANAGE_CHANNELS', 'BAN_MEMBERS', 'KICK_MEMBERS', 'MODERATE_MEMBERS', 'VIEW_AUDIT_LOG'] },
  { key: 'moderator', name: '𖤍・MODERATOR', colorHex: '#D97706', hierarchy: 70, hoist: true, mentionable: true, discordPermissions: ['KICK_MEMBERS', 'MODERATE_MEMBERS', 'MANAGE_MESSAGES', 'VIEW_AUDIT_LOG'] },
  { key: 'support', name: '𖤍・SUPPORT', colorHex: '#0EA5E9', hierarchy: 60, hoist: true, mentionable: true, discordPermissions: ['MANAGE_MESSAGES', 'MODERATE_MEMBERS'] },
  { key: 'developer', name: '𖤍・DEVELOPER', colorHex: '#A1A1AA', hierarchy: 55, hoist: true, mentionable: true, discordPermissions: ['MANAGE_THREADS'] },
  { key: 'event_host', name: '𖤍・EVENT HOST', colorHex: '#E11D48', hierarchy: 50, hoist: true, mentionable: true, discordPermissions: ['MANAGE_EVENTS', 'PRIORITY_SPEAKER'] },
  { key: 'member', name: '𖤍・MEMBER', colorHex: '#EFEFF2', hierarchy: 30, hoist: false, mentionable: false, discordPermissions: ['SEND_MESSAGES', 'CONNECT', 'SPEAK'] },
  { key: 'newcomer', name: '𖤍・NEWCOMER', colorHex: '#71717A', hierarchy: 20, hoist: false, mentionable: false, discordPermissions: ['VIEW_CHANNEL', 'READ_MESSAGE_HISTORY'] },
  { key: 'bots', name: '𖤍・BOTS', colorHex: '#3F3F46', hierarchy: 15, hoist: true, mentionable: false, discordPermissions: [] },
];

export const GRAB_STRUCTURE_BLUEPRINT: BlueprintCategory[] = [
  {
    key: 'gate',
    name: '𖤍・THE GATE',
    channels: [
      { key: 'welcome', name: '𖤍・welcome', type: 'text', topic: 'Arrivals and dynamic member welcomes.', readOnlyForMembers: true },
      { key: 'announcements', name: '𖤍・announcements', type: 'text', topic: 'Official Ghrab community announcements.', readOnlyForMembers: true },
      { key: 'server-guide', name: '𖤍・server-guide', type: 'text', topic: 'Rules, navigation, and ticket support panel.', readOnlyForMembers: true },
    ],
  },
  {
    key: 'commons',
    name: '𖤍・THE COMMONS',
    channels: [
      { key: 'general', name: '𖤍・general', type: 'text', topic: 'Primary community discussion.' },
      { key: 'media', name: '𖤍・media', type: 'text', topic: 'Design showcases, screenshots, and media.' },
      { key: 'suggestions', name: '𖤍・suggestions', type: 'text', topic: 'Community proposals and feedback.' },
    ],
  },
  {
    key: 'academy',
    name: '𖤍・THE ACADEMY',
    channels: [
      { key: 'study-chat', name: '𖤍・study-chat', type: 'text', topic: 'Study discussion, accountability, and focus check-ins.' },
      { key: 'study-resources', name: '𖤍・study-resources', type: 'text', topic: 'Curated guides, papers, and learning materials.' },
      { key: 'study-together', name: '𖤍・study-together', type: 'text', topic: 'Organize group study sessions and timers.' },
    ],
  },
  {
    key: 'lab',
    name: '𖤍・THE LAB',
    channels: [
      { key: 'coding', name: '𖤍・coding', type: 'text', topic: 'Software engineering, tooling, and architecture.' },
      { key: 'programming-help', name: '𖤍・programming-help', type: 'text', topic: 'Debugging assistance and code review.' },
      { key: 'projects', name: '𖤍・projects', type: 'text', topic: 'Member builds, repositories, and launches.' },
    ],
  },
  {
    key: 'voice_lounges',
    name: '𖤍・VOICE LOUNGES',
    channels: [
      { key: 'study-room', name: '𖤍・Study Room', type: 'voice' },
      { key: 'coding-room', name: '𖤍・Coding Room', type: 'voice' },
      { key: 'community-room', name: '𖤍・Community Room', type: 'voice' },
      { key: 'create-room', name: '𖤍・Create Room', type: 'voice', isTempVoiceTrigger: true },
    ],
  },
  {
    key: 'staff',
    name: '𖤍・STAFF',
    staffOnly: true,
    channels: [
      { key: 'staff-chat', name: '𖤍・staff-chat', type: 'text', topic: 'Internal moderation and operations.', staffOnly: true },
      { key: 'staff-logs', name: '𖤍・staff-logs', type: 'text', topic: 'Automated Ghrab audit and security logs.', staffOnly: true },
    ],
  },
];

export interface ExistingGuildSnapshot {
  roles: string[];
  categories: string[];
  channels: Array<{ name: string; categoryName?: string; type: 'text' | 'voice' }>;
  botHasManageRoles: boolean;
  botHasManageChannels: boolean;
}

export interface SetupDiffPlan {
  canExecute: boolean;
  blockingErrors: string[];
  rolesToCreate: BlueprintRole[];
  rolesExisting: string[];
  categoriesToCreate: BlueprintCategory[];
  categoriesExisting: string[];
  channelsToCreate: Array<{ categoryName: string; channel: BlueprintChannel }>;
  channelsExisting: string[];
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/^𖤍・/, '').replace(/\s+/g, '-');
}

/**
 * Computes an idempotent !setup plan:
 * - Detects existing matching roles, categories, and channels
 * - Schedules creation ONLY for missing items
 * - Never deletes or duplicates existing resources
 * - Verifies required Discord bot permissions upfront
 */
export function planIdempotentSetup(existing: ExistingGuildSnapshot): SetupDiffPlan {
  const blockingErrors: string[] = [];
  if (!existing.botHasManageRoles) {
    blockingErrors.push('Bot lacks MANAGE_ROLES permission in this server.');
  }
  if (!existing.botHasManageChannels) {
    blockingErrors.push('Bot lacks MANAGE_CHANNELS permission in this server.');
  }

  const existingRoleSet = new Set(existing.roles.map(normalizeName));
  const existingCatSet = new Set(existing.categories.map(normalizeName));
  const existingChanSet = new Set(existing.channels.map((c) => `${c.type}:${normalizeName(c.name)}`));

  const rolesToCreate: BlueprintRole[] = [];
  const rolesExisting: string[] = [];
  for (const role of GRAB_ROLES_BLUEPRINT) {
    if (existingRoleSet.has(normalizeName(role.name))) {
      rolesExisting.push(role.name);
    } else {
      rolesToCreate.push(role);
    }
  }

  const categoriesToCreate: BlueprintCategory[] = [];
  const categoriesExisting: string[] = [];
  const channelsToCreate: Array<{ categoryName: string; channel: BlueprintChannel }> = [];
  const channelsExisting: string[] = [];

  for (const category of GRAB_STRUCTURE_BLUEPRINT) {
    if (existingCatSet.has(normalizeName(category.name))) {
      categoriesExisting.push(category.name);
    } else {
      categoriesToCreate.push(category);
    }
    for (const ch of category.channels) {
      const key = `${ch.type}:${normalizeName(ch.name)}`;
      if (existingChanSet.has(key)) {
        channelsExisting.push(ch.name);
      } else {
        channelsToCreate.push({ categoryName: category.name, channel: ch });
      }
    }
  }

  return {
    canExecute: blockingErrors.length === 0,
    blockingErrors,
    rolesToCreate,
    rolesExisting,
    categoriesToCreate,
    categoriesExisting,
    channelsToCreate,
    channelsExisting,
  };
}
