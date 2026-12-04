export type Language = 'en' | 'ar';

export type PageId =
  | 'welcome'
  | 'welcome_studio'
  | 'overview'
  | 'members'
  | 'profiles'
  | 'levels_xp'
  | 'moderation'
  | 'tickets'
  | 'voice'
  | 'study'
  | 'squads'
  | 'ai_assistant'
  | 'achievements'
  | 'leaderboards'
  | 'announcements'
  | 'events'
  | 'giveaways'
  | 'invites'
  | 'custom_commands'
  | 'security'
  | 'audit'
  | 'access_control'
  | 'analytics'
  | 'config'
  | 'bot_settings'
  | 'health'
  | 'backups';

export interface RoleSummary {
  id: string;
  name: string;
  colorHex: string;
  hierarchy: number;
  discordPermissions?: string[];
  dashboardPermissions?: string[];
  allowedPages?: PageId[];
}

export interface AuthUserClient {
  id: string;
  discordId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  language: Language;
  roles: RoleSummary[];
  permissions: string[];
  deniedPermissions: string[];
  permissionSources: Record<string, string>;
  allowedPages: PageId[];
  highestHierarchy: number;
}

export interface PreviewPersona {
  kind: 'role' | 'member';
  targetId: string;
  label: string;
  allowedPages: PageId[];
  permissions: string[];
}

export interface BootstrapStatus {
  claimed: boolean;
  envPasscodeSet: boolean;
  discordOAuthConfigured: boolean;
  callbackUrl: string;
}

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}
