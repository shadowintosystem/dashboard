import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ArrowLeft, ArrowRight, Globe, Lock } from 'lucide-react';
import { Layout } from './components/Layout';
import { AuthModal } from './components/AuthModal';
import { Hero3DEmblem } from './components/Hero3DEmblem';
import { CinematicMeshBackground } from './components/CinematicMeshBackground';
import { FadeSlideIn } from './components/MotionPrimitives';
import { WelcomeDashboardPage } from './pages/WelcomeDashboardPage';
import { WelcomeSystemPage } from './pages/WelcomeSystemPage';
import { LevelsXpPage } from './pages/LevelsXpPage';
import { OverviewPage } from './pages/OverviewPage';
import { MembersPage } from './pages/MembersPage';
import { StudyPage } from './pages/StudyPage';
import { StudySquadsPage } from './pages/StudySquadsPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { AchievementsLeaderboardPage } from './pages/AchievementsLeaderboardPage';
import { TicketsPage } from './pages/TicketsPage';
import { TempVoicePage } from './pages/TempVoicePage';
import { ModerationPage } from './pages/ModerationPage';
import { AnnouncementsEventsPage } from './pages/AnnouncementsEventsPage';
import { GiveawaysPage } from './pages/GiveawaysPage';
import { InvitesActivityPage } from './pages/InvitesActivityPage';
import { SecurityAuditPage } from './pages/SecurityAuditPage';
import { AuditLogPage } from './pages/AuditLogPage';
import { AccessControlPage } from './pages/AccessControlPage';
import { CustomCommandsPage } from './pages/CustomCommandsPage';
import { ConfigBotPage } from './pages/ConfigBotPage';
import { AnalyticsHealthBackupPage } from './pages/AnalyticsHealthBackupPage';
import { apiRequest, setSessionToken, subscribeRealtime } from './lib/api';
import { GRAB_ASSETS } from './lib/assets';
import { bi } from './i18n/translations';
import type {
  AuthUserClient,
  BootstrapStatus,
  ConfirmDialogState,
  Language,
  PageId,
  PreviewPersona,
  ToastMessage,
} from './types/grab';

export function App() {
  const [activePage, setActivePage] = useState<PageId>('welcome');
  const [language, setLanguage] = useState<Language>('ar');
  const [user, setUser] = useState<AuthUserClient | null>(null);
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [previewPersona, setPreviewPersona] = useState<PreviewPersona | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Keep HTML lang, dir, and document title synchronized (Arabic RTL default, English LTR toggle)
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.title =
      language === 'ar'
        ? 'غراب | Ghrab — منظومة مجتمع ديسكورد المتكاملة'
        : 'Ghrab | غراب — Discord Community Ecosystem';
  }, [language]);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: AuthUserClient | null; bootstrap: BootstrapStatus }>('/api/auth/me');
      setUser(res.user);
      setBootstrap(res.bootstrap);
    } catch {
      // Ignore transient startup error
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  // Live SSE updates only when authenticated
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeRealtime((eventType) => {
      if (eventType !== 'connection.ready') {
        setRefreshSignal((s) => s + 1);
      }
    });
    return unsubscribe;
  }, [user]);

  const effectiveIsOwner = Boolean(!previewPersona && user?.isOwner);

  const effectiveAllowedPages = useMemo<PageId[]>(() => {
    const rawPages = previewPersona
      ? previewPersona.allowedPages.length > 0
        ? previewPersona.allowedPages
        : (['profiles'] as PageId[])
      : !user
        ? []
        : user.allowedPages && user.allowedPages.length > 0
          ? user.allowedPages
          : (['profiles'] as PageId[]);

    // Audit Log is strictly Owner-Only
    return effectiveIsOwner ? rawPages : rawPages.filter((p) => p !== 'audit');
  }, [user, previewPersona, effectiveIsOwner]);

  const effectivePermissions = useMemo<Set<string>>(() => {
    if (previewPersona) return new Set(previewPersona.permissions);
    if (!user) return new Set();
    return new Set(user.permissions);
  }, [user, previewPersona]);

  // Automatically keep activePage strictly inside effectiveAllowedPages
  useEffect(() => {
    if (!user || effectiveAllowedPages.length === 0) return;
    if (!effectiveAllowedPages.includes(activePage)) {
      setActivePage(effectiveAllowedPages[0]);
    }
  }, [user, effectiveAllowedPages, activePage]);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    setSessionToken(null);
    setPreviewPersona(null);
    setUser(null);
    notify('info', language === 'ar' ? 'تم تسجيل الخروج من جلسة غراب.' : 'Signed out of Ghrab session.');
  };

  const handleStartPreview = (persona: PreviewPersona) => {
    setPreviewPersona(persona);
    const nextLanding = persona.allowedPages[0] ?? 'profiles';
    setActivePage(nextLanding);
    notify(
      'info',
      bi(
        language,
        `تم تفعيل وضع المعاينة كما يراها "${persona.label}".`,
        `Live preview active as "${persona.label}".`
      )
    );
  };

  const handleExitPreview = () => {
    setPreviewPersona(null);
    setActivePage('access_control');
  };

  // Hold initial render until session check completes so protected pages never fire unauthenticated API calls
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#08080A] text-[#F4F4F6] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4">
          <img
            src={GRAB_ASSETS.logo}
            alt="Ghrab Emblem"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-xl object-cover border border-white/[0.1] bg-[#0B0B0F]"
          />
          <div className="text-xs text-[#8E8E98]">
            {bi(language, 'جارٍ التحقق من الجلسة والصلاحيات...', 'Verifying session & permissions...')}
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Private Access Gate (zero server statistics leaked)
  if (!user) {
    const isFirstRunClaim = Boolean(bootstrap && !bootstrap.claimed && !bootstrap.envPasscodeSet);
    const DirectionArrow = language === 'ar' ? ArrowLeft : ArrowRight;

    return (
      <MotionConfig reducedMotion="user">
        <div className="relative min-h-screen bg-[#08080A] text-[#F4F4F6] flex flex-col overflow-x-clip">
          {/* Cinematic Animated Canvas Mesh & Mouse-Tracking Spotlight */}
          <CinematicMeshBackground
            variant="portal"
            className="fixed inset-0 w-full h-full z-0"
          />

          <header className="relative z-20 h-14 border-b border-white/[0.07] bg-[#0B0B0F]/85 px-5 sm:px-8 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img
                src={GRAB_ASSETS.logo}
                alt="Ghrab Emblem"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover border border-white/[0.1] bg-[#08080A]"
              />
              <div className="flex items-center gap-2">
                <span className="graffiti-brand text-xl whitespace-nowrap shrink-0">
                  {language === 'ar' ? 'غراب' : 'Ghrab'}
                </span>
                <span className="w-1 h-1 rounded-full bg-[#DC2626]" aria-hidden="true" />
                <span className="font-graffiti text-sm text-[#A1A1AA] whitespace-nowrap shrink-0">
                  {language === 'ar' ? 'Ghrab' : 'غراب'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setLanguage((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="grab-btn-secondary grab-btn-sm"
            >
              <Globe className="w-3.5 h-3.5 text-[#8E8E98]" />
              <span>{language === 'ar' ? 'English' : 'العربية'}</span>
            </button>
          </header>

          <main className="relative z-10 flex-1 flex items-center justify-center p-5 sm:p-8 lg:p-10">
            <div className="w-full max-w-5xl space-y-6">
              {/* Cinematic 2-Column 3D Hero Portal */}
              <FadeSlideIn>
                <div className="grab-surface overflow-hidden border-white/[0.09] bg-[#0E0E14]/90 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
                  <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                    {/* Text & Auth Action Column */}
                    <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-7">
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <img
                            src={GRAB_ASSETS.logo}
                            alt="Ghrab Raven Crest"
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-xl object-cover border border-white/[0.14] bg-[#08080A] shrink-0"
                          />
                          <span className="graffiti-badge">
                            {bi(language, 'منظومة مجتمع غراب المحمية', 'Ghrab Protected Community Suite')}
                          </span>
                        </div>

                        <h1 className="graffiti-title text-3xl sm:text-4xl lg:text-[2.75rem]">
                          {bi(language, 'بوابة الوصول والتحكم', 'Private Access Portal')}
                        </h1>
                      </div>

                      {/* Primary Action Footer */}
                      <div className="pt-5 border-t border-white/[0.075] flex items-center justify-start">
                        <button
                          type="button"
                          data-testid="gate-signin-btn"
                          onClick={() => setAuthModalOpen(true)}
                          className="graffiti-btn h-11 px-6 text-base"
                        >
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>
                            {isFirstRunClaim
                              ? bi(language, 'تفعيل صلاحية المالك والدخول', 'Claim Owner Access & Sign In')
                              : bi(language, 'تسجيل الدخول إلى حسابك', 'Sign In to Your Account')}
                          </span>
                          <DirectionArrow className="w-4 h-4 opacity-90 shrink-0" />
                        </button>
                      </div>
                    </div>

                    {/* Interactive 3D WebGL Sculpture Stage (unobstructed, zero backdrop-blur over WebGL) */}
                    <div className="lg:col-span-5 relative min-h-[270px] sm:min-h-[320px] lg:min-h-[360px] border-t lg:border-t-0 lg:border-s border-white/[0.075] bg-[#09090D] overflow-hidden flex items-center justify-center">
                      <img
                        src={GRAB_ASSETS.overviewBanner}
                        alt={bi(language, 'بانر قلعة مجتمع غراب', 'Ghrab Command Citadel Banner')}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover object-center opacity-30 pointer-events-none"
                      />
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(220,38,38,0.16),rgba(8,8,10,0.88)_72%)] pointer-events-none" />
                      <Hero3DEmblem size="hero" className="relative z-10 w-full h-[270px] sm:h-[320px] lg:h-[360px]" />
                    </div>
                  </div>
                </div>
              </FadeSlideIn>
            </div>
          </main>

          <AuthModal
            open={authModalOpen}
            language={language}
            bootstrap={bootstrap}
            onClose={() => setAuthModalOpen(false)}
            onAuthenticated={(u, b) => {
              setUser(u);
              setBootstrap(b);
              setActivePage(u.allowedPages?.[0] ?? 'profiles');
              notify(
                'success',
                language === 'ar'
                  ? `تم تسجيل الدخول باسم ${u.displayName}.`
                  : `Authenticated as ${u.displayName}.`
              );
            }}
          />
        </div>
      </MotionConfig>
    );
  }

  const canBrowseAllMembers = Boolean(
    (!previewPersona && user?.isOwner) || effectivePermissions.has('members.view')
  );
  const profileTargetUserId =
    previewPersona && previewPersona.kind === 'member'
      ? previewPersona.targetId
      : user?.id;

  const renderPage = () => {
    if (!effectiveAllowedPages.includes(activePage)) {
      return (
        <MembersPage
          mode="profiles"
          language={language}
          currentUserId={profileTargetUserId}
          canBrowseAllMembers={false}
          onNotify={notify}
        />
      );
    }

    switch (activePage) {
      case 'welcome':
        return (
          <WelcomeDashboardPage
            language={language}
            userDisplayName={user.displayName}
            refreshSignal={refreshSignal}
            allowedPages={effectiveAllowedPages}
            onNavigate={setActivePage}
            onNotify={notify}
          />
        );
      case 'welcome_studio':
        return <WelcomeSystemPage language={language} onNotify={notify} />;
      case 'levels_xp':
        return <LevelsXpPage language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'overview':
        return (
          <OverviewPage
            language={language}
            refreshSignal={refreshSignal}
            isOwner={effectiveIsOwner}
            canKick={Boolean(effectiveIsOwner || effectivePermissions.has('moderation.kick'))}
            canClearChat={Boolean(
              effectiveIsOwner ||
                effectivePermissions.has('moderation.warn') ||
                effectivePermissions.has('moderation.restrict')
            )}
            canSlowMode={Boolean(
              effectiveIsOwner ||
                effectivePermissions.has('moderation.restrict') ||
                effectivePermissions.has('moderation.timeout') ||
                effectivePermissions.has('moderation.warn')
            )}
            onNavigate={setActivePage}
            onNotify={notify}
          />
        );
      case 'members':
        return (
          <MembersPage
            mode="members"
            language={language}
            currentUserId={profileTargetUserId}
            canBrowseAllMembers={canBrowseAllMembers}
            onNotify={notify}
          />
        );
      case 'profiles':
        return (
          <MembersPage
            mode="profiles"
            language={language}
            currentUserId={profileTargetUserId}
            canBrowseAllMembers={canBrowseAllMembers}
            onNotify={notify}
          />
        );
      case 'study':
        return <StudyPage language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'squads':
        return <StudySquadsPage language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'ai_assistant':
        return <AiAssistantPage language={language} onNotify={notify} />;
      case 'achievements':
        return <AchievementsLeaderboardPage mode="achievements" language={language} onNotify={notify} />;
      case 'leaderboards':
        return <AchievementsLeaderboardPage mode="leaderboards" language={language} onNotify={notify} />;
      case 'tickets':
        return <TicketsPage language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'voice':
        return <TempVoicePage language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'moderation':
        return <ModerationPage language={language} onNotify={notify} />;
      case 'announcements':
        return (
          <AnnouncementsEventsPage
            mode="announcements"
            language={language}
            canWrite={Boolean(
              (!previewPersona && user?.isOwner) || effectivePermissions.has('announcements.send')
            )}
            onNotify={notify}
          />
        );
      case 'events':
        return (
          <AnnouncementsEventsPage
            mode="events"
            language={language}
            canWrite={Boolean(
              (!previewPersona && user?.isOwner) || effectivePermissions.has('events.manage')
            )}
            onNotify={notify}
          />
        );
      case 'giveaways':
        return (
          <GiveawaysPage
            language={language}
            refreshSignal={refreshSignal}
            canManage={Boolean(
              (!previewPersona && user?.isOwner) ||
                effectivePermissions.has('giveaways.manage') ||
                effectivePermissions.has('events.manage')
            )}
            canEnter={Boolean(
              (!previewPersona && user?.isOwner) ||
                effectivePermissions.has('giveaways.enter') ||
                effectivePermissions.has('giveaways.manage') ||
                effectivePermissions.has('events.manage')
            )}
            onNotify={notify}
          />
        );
      case 'invites':
        return <InvitesActivityPage language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'security':
        return <SecurityAuditPage mode="security" language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'audit':
        return (
          <AuditLogPage
            language={language}
            isOwner={effectiveIsOwner}
            refreshSignal={refreshSignal}
            onNotify={notify}
          />
        );
      case 'access_control':
        return (
          <AccessControlPage
            language={language}
            onNotify={notify}
            onStartPreview={handleStartPreview}
            onPermissionsChanged={refreshAuth}
          />
        );
      case 'custom_commands':
        return <CustomCommandsPage language={language} refreshSignal={refreshSignal} onNotify={notify} />;
      case 'config':
        return (
          <ConfigBotPage
            mode="config"
            language={language}
            onNotify={notify}
            onStartPreview={handleStartPreview}
            onPermissionsChanged={refreshAuth}
          />
        );
      case 'bot_settings':
        return <ConfigBotPage mode="bot_settings" language={language} onNotify={notify} />;
      case 'analytics':
        return <AnalyticsHealthBackupPage mode="analytics" language={language} onNotify={notify} onConfirm={setConfirmDialog} />;
      case 'health':
        return <AnalyticsHealthBackupPage mode="health" language={language} onNotify={notify} onConfirm={setConfirmDialog} />;
      case 'backups':
        return <AnalyticsHealthBackupPage mode="backups" language={language} onNotify={notify} onConfirm={setConfirmDialog} />;
      default:
        return (
          <MembersPage
            mode="profiles"
            language={language}
            currentUserId={profileTargetUserId}
            canBrowseAllMembers={canBrowseAllMembers}
            onNotify={notify}
          />
        );
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <Layout
        activePage={activePage}
        allowedPages={effectiveAllowedPages}
        previewPersona={previewPersona}
        language={language}
        user={user}
        bootstrap={bootstrap}
        toasts={toasts}
        confirmDialog={confirmDialog}
        onSelectPage={setActivePage}
        onExitPreview={handleExitPreview}
        onToggleLanguage={() => setLanguage((l) => (l === 'ar' ? 'en' : 'ar'))}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onDismissConfirm={() => setConfirmDialog(null)}
        onDismissToast={dismissToast}
      >
        {renderPage()}
      </Layout>

      <AuthModal
        open={authModalOpen}
        language={language}
        bootstrap={bootstrap}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(u, b) => {
          setUser(u);
          setBootstrap(b);
          setActivePage(u.allowedPages?.[0] ?? 'profiles');
          notify(
            'success',
            language === 'ar'
              ? `تم تسجيل الدخول باسم ${u.displayName}.`
              : `Authenticated as ${u.displayName}.`
          );
        }}
      />
    </MotionConfig>
  );
}

export default App;
