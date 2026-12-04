export interface CommandCatalogItem {
  name: string;
  description: string;
  category: 'member' | 'study' | 'community' | 'staff' | 'voice';
  usage: string;
  requiredPermission: string;
}

export const SLASH_COMMAND_CATALOG: CommandCatalogItem[] = [
  { name: '/profile', description: 'View your Ghrab member profile card, XP level, and study stats.', category: 'member', usage: '/profile [member]', requiredPermission: 'profile.view' },
  { name: '/stats', description: 'View detailed personal message, voice, and study statistics.', category: 'member', usage: '/stats', requiredPermission: 'profile.view' },
  { name: '/leaderboard', description: 'Browse daily, weekly, or monthly rankings by study hours, XP, or achievements.', category: 'study', usage: '/leaderboard [metric] [period]', requiredPermission: 'leaderboard.view' },
  { name: '/study', description: 'Start, pause, resume, or finish a tracked study session.', category: 'study', usage: '/study <start|pause|resume|end> [subject]', requiredPermission: 'study.use' },
  { name: '/squad', description: 'List active Pomodoro study squads, join a squad, or log group focus minutes.', category: 'study', usage: '/squad <list|log> [minutes]', requiredPermission: 'study.use' },
  { name: '/giveaway', description: 'Start a reaction-based giveaway (🎉), draw winners, or reroll.', category: 'community', usage: '/giveaway <start|end|reroll|list> [prize] [duration]', requiredPermission: 'events.manage' },
  { name: '/invites', description: 'Inspect how many members joined through a user invite link and message stats.', category: 'community', usage: '/invites [member]', requiredPermission: 'profile.view' },
  { name: '/commands', description: 'Display all active custom bot triggers and auto-responder shortcuts.', category: 'community', usage: '/commands', requiredPermission: 'dashboard.view' },
  { name: '/ticket', description: 'Post the central Ghrab Ticket Panel or manage an open ticket.', category: 'community', usage: '/ticket <panel|close|claim>', requiredPermission: 'tickets.view' },
  { name: '/moderation', description: 'Issue audited warnings, timeouts, or reversible member restrictions.', category: 'staff', usage: '/moderation <warn|timeout|restrict> <member> <reason>', requiredPermission: 'moderation.warn' },
  { name: '/voice', description: 'Control your active temporary voice channel (rename, lock, limit, transfer).', category: 'voice', usage: '/voice <panel|lock|unlock|limit>', requiredPermission: 'voice.manage_own' },
  { name: '/help', description: 'Display Ghrab command overview and dashboard link.', category: 'member', usage: '/help', requiredPermission: 'dashboard.view' },
  { name: '/serverinfo', description: 'Show live server summary, roles, and enabled Ghrab systems.', category: 'community', usage: '/serverinfo', requiredPermission: 'dashboard.view' },
  { name: '/memberinfo', description: 'Inspect member join date, roles, and activity standing.', category: 'member', usage: '/memberinfo [member]', requiredPermission: 'profile.view' },
  { name: '/welcome', description: 'Generate & preview a personalized animated GIF welcome card with member avatar and join count.', category: 'community', usage: '/welcome [member] [style]', requiredPermission: 'profile.view' },
  { name: '/setup', description: 'Inspect !setup status and preview missing baseline server resources.', category: 'staff', usage: '!setup (prefix command) or /setup status', requiredPermission: 'bot.setup' },
];
