import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Calendar,
  CheckCircle2,
  DatabaseBackup,
  Eye,
  FileSearch,
  Film,
  Flame,
  Gift,
  Globe,
  Headphones,
  Home,
  Info,
  LayoutDashboard,
  Link2,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Ticket,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { GRAB_ASSETS } from '../lib/assets';
import { CinematicMeshBackground } from './CinematicMeshBackground';
import { GHRAB_EASE } from './MotionPrimitives';
import { bi, TRANSLATIONS } from '../i18n/translations';
import type {
  AuthUserClient,
  BootstrapStatus,
  ConfirmDialogState,
  Language,
  PageId,
  PreviewPersona,
  ToastMessage,
} from '../types/grab';

interface NavGroup {
  key: 'command' | 'community' | 'academy' | 'governance' | 'platform';
  items: Array<{ id: PageId; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'command',
    items: [
      { id: 'welcome', icon: Home },
      { id: 'welcome_studio', icon: Film },
      { id: 'overview', icon: LayoutDashboard },
      { id: 'analytics', icon: BarChart3 },
      { id: 'health', icon: Activity },
    ],
  },
  {
    key: 'community',
    items: [
      { id: 'members', icon: Users },
      { id: 'profiles', icon: UserCheck },
      { id: 'levels_xp', icon: TrendingUp },
      { id: 'invites', icon: Link2 },
      { id: 'giveaways', icon: Gift },
      { id: 'tickets', icon: Ticket },
      { id: 'voice', icon: Headphones },
      { id: 'announcements', icon: Megaphone },
      { id: 'events', icon: Calendar },
    ],
  },
  {
    key: 'academy',
    items: [
      { id: 'study', icon: BookOpen },
      { id: 'squads', icon: Flame },
      { id: 'ai_assistant', icon: Sparkles },
      { id: 'achievements', icon: Award },
      { id: 'leaderboards', icon: Trophy },
    ],
  },
  {
    key: 'governance',
    items: [
      { id: 'access_control', icon: SlidersHorizontal },
      { id: 'moderation', icon: Shield },
      { id: 'security', icon: ShieldAlert },
      { id: 'audit', icon: FileSearch },
    ],
  },
  {
    key: 'platform',
    items: [
      { id: 'custom_commands', icon: Terminal },
      { id: 'config', icon: Settings },
      { id: 'bot_settings', icon: Bot },
      { id: 'backups', icon: DatabaseBackup },
    ],
  },
];

interface LayoutProps {
  activePage: PageId;
  allowedPages: PageId[];
  previewPersona: PreviewPersona | null;
  language: Language;
  user: AuthUserClient | null;
  bootstrap: BootstrapStatus | null;
  toasts: ToastMessage[];
  confirmDialog: ConfirmDialogState | null;
  onSelectPage: (page: PageId) => void;
  onExitPreview: () => void;
  onToggleLanguage: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onDismissConfirm: () => void;
  onDismissToast?: (id: string) => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activePage,
  allowedPages,
  previewPersona,
  language,
  user,
  bootstrap,
  toasts,
  confirmDialog,
  onSelectPage,
  onExitPreview,
  onToggleLanguage,
  onOpenAuth,
  onLogout,
  onDismissConfirm,
  onDismissToast,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const t = TRANSLATIONS[language];
  const allowedSet = useMemo(() => new Set<PageId>(allowedPages), [allowedPages]);
  const isProfileOnlyMode = allowedPages.length === 1 && allowedPages[0] === 'profiles';

  // Keyboard shortcut Cmd/Ctrl+K to focus quick jump search
  useEffect(() => {
    if (isProfileOnlyMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isProfileOnlyMode]);

  const getPageTitle = (id: PageId) => {
    if (id === 'profiles' && !allowedSet.has('members')) {
      return bi(language, 'ملفي الشخصي', 'My Profile');
    }
    return t.pages[id].title;
  };

  const getPageSubtitle = (id: PageId) => {
    if (id === 'profiles' && !allowedSet.has('members')) {
      return bi(
        language,
        'بطاقتك التعريفية في غراب، مستواك، رسائلك، دعواتك، وإنجازاتك الشخصية.',
        'Your personal Ghrab scholar card, XP level, messages, invites, and achievements.'
      );
    }
    return t.pages[id].subtitle;
  };

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((it) => allowedSet.has(it.id)),
      })).filter((g) => g.items.length > 0),
    [allowedSet]
  );

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allowedPages
      .filter(
        (id) =>
          getPageTitle(id).toLowerCase().includes(q) ||
          getPageSubtitle(id).toLowerCase().includes(q) ||
          id.includes(q)
      )
      .slice(0, 7);
  }, [searchQuery, allowedPages, language, allowedSet]);

  const handleSelectNav = (id: PageId) => {
    onSelectPage(id);
    setMobileMenuOpen(false);
    setSearchQuery('');
  };

  const userInitials = useMemo(() => {
    if (!user?.displayName) return 'GR';
    return (
      user.displayName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'GR'
    );
  }, [user]);

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0B0B0F] border-e border-white/[0.07]">
      {/* Brand Lockup */}
      <div className="h-14 px-4 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={GRAB_ASSETS.logo}
            alt="Ghrab Emblem"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover border border-white/[0.1] bg-[#08080A] shrink-0"
          />
          <div className="min-w-0 flex items-center gap-2">
            <span className="graffiti-brand text-xl whitespace-nowrap">
              {t.brand}
            </span>
            <span className="w-1 h-1 rounded-full bg-[#DC2626] shrink-0" aria-hidden="true" />
            <span className="font-graffiti text-xs text-[#A1A1AA] whitespace-nowrap">
              {t.brandArSub}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={bi(language, 'إغلاق القائمة', 'Close menu')}
          className="lg:hidden p-1.5 rounded-md text-[#8E8E98] hover:text-white hover:bg-white/[0.06]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Primary dashboard navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {visibleGroups.map((group) => (
          <div key={group.key}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#6B6B76] tracking-wide">
              {isProfileOnlyMode
                ? bi(language, 'مساحتي الشخصية', 'My Space')
                : t.groups[group.key]}
            </div>
            <ul className="space-y-0.5">
              {group.items.map(({ id, icon: Icon }) => {
                const isActive = activePage === id;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => handleSelectNav(id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-all duration-150 text-start cursor-pointer ${
                        isActive
                          ? 'bg-white/[0.075] text-[#F4F4F6] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'text-[#9A9AA6] hover:text-[#F4F4F6] hover:bg-white/[0.035]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            isActive ? 'text-[#DC2626]' : 'text-[#6B6B76]'
                          }`}
                        />
                        <span className="truncate">{getPageTitle(id)}</span>
                      </span>
                      {isActive && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#DC2626] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-white/[0.07] shrink-0">
        {user ? (
          <div className="flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-lg bg-white/[0.025] border border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#18181F] border border-white/[0.1] flex items-center justify-center text-[11px] font-bold font-display text-[#F4F4F6] shrink-0">
                {userInitials}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F4F4F6] truncate">{user.displayName}</div>
                <div className="mt-0.5 inline-block font-graffiti text-[11px] tracking-wide text-[#FCA5A5] truncate">
                  {user.isOwner ? '𖤍・OWNER' : user.roles[0]?.name || '𖤍・MEMBER'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label={t.common.signOut}
              title={t.common.signOut}
              className="p-1.5 rounded-md text-[#8E8E98] hover:text-[#F87171] hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="grab-btn-secondary w-full grab-btn-sm"
          >
            <LogIn className="w-3.5 h-3.5 text-[#DC2626]" />
            <span>
              {bootstrap && !bootstrap.claimed && !bootstrap.envPasscodeSet
                ? t.common.claimOwner
                : t.common.signIn}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen bg-[#08080A] text-[#F4F4F6] flex overflow-x-clip">
      {/* Subtle Cinematic Mesh & Cursor-Tracking Spotlight across Workspace */}
      <CinematicMeshBackground
        variant="workspace"
        className="fixed inset-0 w-full h-full z-0"
      />

      {/* Desktop Sidebar */}
      <aside className="relative z-20 hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[84vw] h-full shadow-2xl">{renderSidebarContent()}</div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/75"
          />
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col bg-[#0D0D12]/80">
        {/* Top Bar (Compact 56px, clean 3-zone SaaS header) */}
        <header className="h-14 sticky top-0 z-30 bg-[#0D0D12]/92 border-b border-white/[0.07] px-4 lg:px-8 flex items-center justify-between gap-4">
          {/* Zone 1: Mobile Menu + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg bg-[#121217] border border-white/[0.09] text-[#F4F4F6] hover:bg-[#18181F] transition-colors"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-[13px] min-w-0">
              <span className="text-[#71717A] whitespace-nowrap shrink-0 hidden sm:inline">
                {t.brand}
              </span>
              <span className="text-white/[0.16] hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-[#F4F4F6] truncate">{getPageTitle(activePage)}</span>
            </div>
          </div>

          {/* Zone 2: Global Search Jump (Desktop, hidden in Profile-Only mode) */}
          {!isProfileOnlyMode && (
            <div className="relative hidden md:block w-64 lg:w-80">
              <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.common.searchJump}
                aria-label={t.common.searchJump}
                className="w-full h-8 ps-9 pe-12 text-xs rounded-lg bg-[#121217] border border-white/[0.08] text-[#F4F4F6] placeholder:text-[#6B6B76] hover:border-white/[0.14] focus:outline-none focus:border-[#DC2626]/70 focus:ring-2 focus:ring-[#DC2626]/15 transition-all"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={bi(language, 'مسح البحث', 'Clear search')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <kbd
                  dir="ltr"
                  className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#6B6B76] border border-white/[0.08] rounded px-1.5 py-0.5 bg-[#0B0B0F]"
                >
                  ⌘K
                </kbd>
              )}

              {searchMatches.length > 0 && (
                <div className="absolute top-full mt-1.5 inset-x-0 bg-[#121217] border border-white/[0.1] rounded-xl shadow-2xl py-1.5 z-40 overflow-hidden">
                  {searchMatches.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectNav(id)}
                      className="w-full px-3.5 py-2 text-start hover:bg-white/[0.05] flex flex-col gap-0.5 transition-colors cursor-pointer"
                    >
                      <span className="text-xs font-medium text-[#F4F4F6]">{getPageTitle(id)}</span>
                      <span className="text-[11px] text-[#71717A] truncate">{getPageSubtitle(id)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Zone 3: Language Switch + Auth Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleLanguage}
              aria-label="Switch dashboard language"
              className="grab-btn-secondary grab-btn-sm"
            >
              <Globe className="w-3.5 h-3.5 text-[#8E8E98]" />
              <span>{language === 'en' ? 'العربية' : 'English'}</span>
            </button>

            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="grab-btn-primary grab-btn-sm"
              >
                {bootstrap && !bootstrap.claimed && !bootstrap.envPasscodeSet
                  ? t.common.claimOwner
                  : t.common.signIn}
              </button>
            )}
          </div>
        </header>

        {/* Live Role / Member Preview Banner */}
        {previewPersona && (
          <div
            data-testid="preview-mode-banner"
            className="bg-[#7F1D1D]/95 border-b border-[#DC2626]/70 px-4 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-white"
          >
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                {bi(
                  language,
                  `وضع المعاينة الحية: تشاهد اللوحة الآن تماماً كما يراها "${previewPersona.label}" (${previewPersona.allowedPages.length} صفحة ظاهرة).`,
                  `Live Preview Mode: Viewing the dashboard exactly as "${previewPersona.label}" sees it (${previewPersona.allowedPages.length} visible page(s)).`
                )}
              </span>
            </div>
            <button
              type="button"
              data-testid="exit-preview-btn"
              onClick={onExitPreview}
              className="px-3 py-1 rounded-md bg-[#08080A] hover:bg-[#121217] border border-white/25 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
            >
              {bi(language, 'العودة لوضع المالك', 'Exit Preview Mode')}
            </button>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-20 sm:pb-20 lg:pb-24 max-w-[1360px] w-full mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-white/[0.07]">
            <div>
              <h1 className="graffiti-title text-2xl sm:text-3xl">
                {getPageTitle(activePage)}
              </h1>
            </div>
            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="text-xs text-[#FCA5A5] hover:text-white underline underline-offset-4 text-start sm:text-end whitespace-nowrap shrink-0"
              >
                {t.common.signInRequired}
              </button>
            )}
          </div>

          <motion.div
            key={activePage}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: GHRAB_EASE }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Confirmation Dialog */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md grab-surface overflow-hidden shadow-2xl">
            <div className={`h-[2px] w-full ${confirmDialog.danger ? 'bg-[#DC2626]' : 'bg-white/20'}`} />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-semibold text-[#F4F4F6] font-display">
                  {confirmDialog.title}
                </h3>
                <button
                  type="button"
                  onClick={onDismissConfirm}
                  aria-label="Close confirmation dialog"
                  className="p-1 rounded-md text-[#8E8E98] hover:text-white hover:bg-white/[0.06]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">{confirmDialog.message}</p>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onDismissConfirm}
                  className="grab-btn-secondary grab-btn-sm"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={async () => {
                    setConfirmBusy(true);
                    try {
                      await confirmDialog.onConfirm();
                      onDismissConfirm();
                    } finally {
                      setConfirmBusy(false);
                    }
                  }}
                  className={
                    confirmDialog.danger
                      ? 'grab-btn-primary grab-btn-sm'
                      : 'grab-btn-secondary grab-btn-sm'
                  }
                >
                  {confirmBusy ? '...' : confirmDialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed top-16 end-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.2, ease: GHRAB_EASE }}
              className={`pointer-events-auto px-3.5 py-3 rounded-xl border text-xs font-medium shadow-2xl flex items-start gap-2.5 ${
                toast.tone === 'error'
                  ? 'bg-[#1D1215]/95 border-[#DC2626]/50 text-[#FECACA]'
                  : toast.tone === 'success'
                    ? 'bg-[#121715]/95 border-[#34D399]/35 text-[#D1FAE5]'
                    : 'bg-[#121217]/95 border-white/[0.12] text-[#F4F4F6]'
              }`}
            >
              {toast.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 text-[#F87171] mt-0.5" />
              ) : toast.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#34D399] mt-0.5" />
              ) : (
                <Info className="w-4 h-4 shrink-0 text-[#A1A1AA] mt-0.5" />
              )}
              <span className="flex-1 leading-relaxed">{toast.text}</span>
              {onDismissToast && (
                <button
                  type="button"
                  onClick={() => onDismissToast(toast.id)}
                  aria-label={bi(language, 'إغلاق الإشعار', 'Dismiss notification')}
                  className="p-0.5 text-current/60 hover:text-current shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};
