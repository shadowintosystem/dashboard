import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Clock,
  Database,
  Film,
  LayoutDashboard,
  RefreshCw,
  Server,
  Settings,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import { Sculpture3DStage } from '../components/Sculpture3DStage';
import { FadeSlideIn, StaggerGroup, StaggerItem, TiltSpotlightCard } from '../components/MotionPrimitives';
import { Panel, SkeletonCards } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language, PageId } from '../types/grab';

export interface WelcomeSummaryResponse {
  server: {
    id: string | null;
    name: string;
    iconUrl: string | null;
    activeMembers: number;
    totalMembers: number;
    activeRatioPercent: number;
  };
  bot: {
    status: 'connected' | 'connecting' | 'standby_no_token' | 'error';
    botTag: string | null;
    guildCount: number;
    wsPingMs: number | null;
    lastError: string | null;
  };
  source: 'discord_rest_api' | 'database_fallback';
  cache: {
    hit: boolean;
    cachedAt: string;
    expiresAt: string;
    ttlSeconds: number;
    remainingSeconds: number;
  };
}

interface WelcomeDashboardPageProps {
  language: Language;
  userDisplayName: string;
  refreshSignal: number;
  allowedPages: PageId[];
  onNavigate: (page: PageId) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const WelcomeDashboardPage: React.FC<WelcomeDashboardPageProps> = ({
  language,
  userDisplayName,
  refreshSignal,
  allowedPages,
  onNavigate,
  onNotify,
}) => {
  const [data, setData] = useState<WelcomeSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);

  const fetchSummary = useCallback(
    async (forceRefresh = false, showToast = false) => {
      if (forceRefresh) {
        setRefreshing(true);
      } else if (!data) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }

      try {
        setError(null);
        const endpoint = forceRefresh ? '/api/welcome-summary?refresh=1' : '/api/welcome-summary';
        const res = await apiRequest<WelcomeSummaryResponse>(endpoint);
        setData(res);
        setRemainingSec(res.cache.remainingSeconds);

        if (showToast) {
          onNotify(
            'success',
            forceRefresh
              ? bi(
                  language,
                  'تم تحديث بيانات السيرفر مباشرة وتجديد التخزين المؤقت.',
                  'Server summary refreshed live and cache updated.'
                )
              : res.cache.hit
                ? bi(
                    language,
                    'تم استرجاع البيانات من التخزين المؤقت (Cache HIT).',
                    'Loaded server summary from TTL cache (Cache HIT).'
                  )
                : bi(
                    language,
                    'تم جلب بيانات جديدة وتخزينها مؤقتاً.',
                    'Fetched fresh server summary and stored in cache.'
                  )
          );
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : bi(language, 'تعذر جلب تفاصيل السيرفر.', 'Failed to load server details.');
        setError(message);
        if (showToast) onNotify('error', message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [language, onNotify]
  );

  useEffect(() => {
    fetchSummary(false, false);
  }, [refreshSignal]);

  // Live countdown ticker for remaining TTL cache seconds
  useEffect(() => {
    if (!data?.cache.expiresAt) return;
    const updateTick = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(data.cache.expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSec(diff);
    };
    updateTick();
    const timer = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(timer);
  }, [data?.cache.expiresAt]);

  if (loading && !data) {
    return (
      <div className="space-y-6" data-testid="welcome-dashboard-loading">
        <div className="h-48 rounded-xl bg-[#121217] border border-white/[0.075] animate-pulse" />
        <SkeletonCards count={3} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div
        data-testid="welcome-dashboard-error"
        className="grab-surface p-6 border-[#DC2626]/40 text-sm text-[#FECACA] flex flex-wrap items-center justify-between gap-3"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={() => fetchSummary(true, true)}
          className="grab-btn-primary grab-btn-sm"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{bi(language, 'إعادة المحاولة', 'Retry')}</span>
        </button>
      </div>
    );
  }

  if (!data) return null;

  const botStatusConfig = {
    connected: {
      label: bi(language, 'متصل ونشط', 'Online & Active'),
      tone: 'emerald' as const,
      dotClass: 'bg-[#34D399]',
      textClass: 'text-[#34D399]',
      Icon: Wifi,
    },
    connecting: {
      label: bi(language, 'جارٍ الاتصال', 'Connecting'),
      tone: 'amber' as const,
      dotClass: 'bg-[#FBBF24]',
      textClass: 'text-[#FBBF24]',
      Icon: Activity,
    },
    standby_no_token: {
      label: bi(language, 'وضع الاستعداد', 'Standby Mode'),
      tone: 'amber' as const,
      dotClass: 'bg-[#FBBF24]',
      textClass: 'text-[#FBBF24]',
      Icon: Bot,
    },
    error: {
      label: bi(language, 'خطأ في الاتصال', 'Connection Error'),
      tone: 'crimson' as const,
      dotClass: 'bg-[#F87171]',
      textClass: 'text-[#F87171]',
      Icon: WifiOff,
    },
  }[data.bot.status];

  const BotIcon = botStatusConfig.Icon;
  const formattedCachedTime = new Date(data.cache.cachedAt).toLocaleTimeString(
    language === 'ar' ? 'ar-SA' : 'en-US',
    { hour: '2-digit', minute: '2-digit', second: '2-digit' }
  );
  const ttlProgress = Math.min(
    100,
    Math.max(0, Math.round((remainingSec / Math.max(1, data.cache.ttlSeconds)) * 100))
  );

  const canOpenOverview = allowedPages.includes('overview');
  const canOpenWelcomeStudio = allowedPages.includes('welcome_studio');
  const canOpenMembers = allowedPages.includes('members');
  const canOpenBotSettings = allowedPages.includes('bot_settings');

  return (
    <div className="space-y-6" data-testid="welcome-dashboard-page">
      {/* Hero Server Welcome Banner */}
      <FadeSlideIn>
        <section className="relative rounded-xl overflow-hidden border border-white/[0.09] bg-[#0B0B10] shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
          <img
            src={GRAB_ASSETS.welcomeBanner}
            alt={bi(language, 'واجهة السيرفر الترحيبية', 'Server Welcome Banner')}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-28 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08080A]/96 via-[#0B0B10]/88 to-[#08080A]/92 pointer-events-none" />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 items-center gap-6 p-6 sm:p-8">
            <div className="lg:col-span-8 space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <img
                  src={data.server.iconUrl || GRAB_ASSETS.logo}
                  alt={data.server.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-white/[0.14] bg-[#08080A] shrink-0"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="graffiti-badge">
                    {bi(language, `أهلاً بك، ${userDisplayName}`, `Welcome, ${userDisplayName}`)}
                  </span>
                  <span
                    className={`graffiti-badge ${
                      botStatusConfig.tone === 'emerald'
                        ? 'graffiti-badge-emerald'
                        : botStatusConfig.tone === 'amber'
                          ? 'graffiti-badge-amber'
                          : ''
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${botStatusConfig.dotClass}`}
                      aria-hidden="true"
                    />
                    <span>{botStatusConfig.label}</span>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[#8E8E98] tracking-wide">
                  {bi(language, 'السيرفر المتصل', 'CONNECTED SERVER')}
                </div>
                <h2
                  data-testid="welcome-server-name"
                  className="graffiti-title text-3xl sm:text-4xl"
                >
                  {data.server.name}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  data-testid="welcome-force-refresh-btn"
                  disabled={refreshing}
                  onClick={() => fetchSummary(true, true)}
                  className="graffiti-btn h-10 px-4 text-sm"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>
                    {refreshing
                      ? bi(language, 'جارٍ التحديث...', 'Refreshing...')
                      : bi(language, 'تحديث مباشر', 'Refresh Live')}
                  </span>
                </button>

                {canOpenWelcomeStudio && (
                  <button
                    type="button"
                    data-testid="welcome-open-studio-btn"
                    onClick={() => onNavigate('welcome_studio')}
                    className="grab-btn-secondary h-10"
                  >
                    <Film className="w-4 h-4 text-[#F87171]" />
                    <span>{bi(language, 'نظام الترحيب', 'Welcome System')}</span>
                  </button>
                )}

                {canOpenOverview && (
                  <button
                    type="button"
                    onClick={() => onNavigate('overview')}
                    className="grab-btn-secondary h-10"
                  >
                    <LayoutDashboard className="w-4 h-4 text-[#DC2626]" />
                    <span>{bi(language, 'مركز التحكم', 'Control Center')}</span>
                  </button>
                )}

                {canOpenMembers && (
                  <button
                    type="button"
                    onClick={() => onNavigate('members')}
                    className="grab-btn-secondary h-10"
                  >
                    <Users className="w-4 h-4 text-[#A1A1AA]" />
                    <span>{bi(language, 'الأعضاء', 'Members')}</span>
                  </button>
                )}

                {canOpenBotSettings && (
                  <button
                    type="button"
                    onClick={() => onNavigate('bot_settings')}
                    className="grab-btn-secondary h-10"
                  >
                    <Settings className="w-4 h-4 text-[#A1A1AA]" />
                    <span>{bi(language, 'إعدادات البوت', 'Bot Settings')}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-4 hidden sm:flex items-center justify-center">
              <Sculpture3DStage
                variant="citadel_crown"
                label="Ghrab Citadel Crown 3D"
                className="w-full max-w-[250px] h-[220px]"
              />
            </div>
          </div>
        </section>
      </FadeSlideIn>

      {/* 3 Core Server Detail Cards */}
      <StaggerGroup className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Server Name & Identity */}
        <StaggerItem>
          <TiltSpotlightCard
            as="div"
            maxTilt={6}
            spotlightColor="rgba(220, 38, 38, 0.18)"
            className="grab-surface p-5 h-full flex flex-col justify-between gap-4 hover:border-white/[0.13]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#8E8E98]">
                {bi(language, 'اسم السيرفر', 'Server Name')}
              </span>
              <span className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-[#F87171]">
                <Server className="w-4 h-4" />
              </span>
            </div>

            <div>
              <div
                data-testid="card-server-name"
                className="text-2xl font-bold text-[#FFFFFF] leading-snug truncate"
              >
                {data.server.name}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#8E8E98]">
                <span>{bi(language, 'إجمالي الأعضاء', 'Total Members')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#F4F4F6]" dir="ltr">
                  {data.server.totalMembers.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#71717A]">
              <span>{bi(language, 'معرّف السيرفر', 'Guild ID')}</span>
              <span className="font-mono text-[#A1A1AA]" dir="ltr">
                {data.server.id || bi(language, 'محلي', 'Local')}
              </span>
            </div>
          </TiltSpotlightCard>
        </StaggerItem>

        {/* Card 2: Active Members */}
        <StaggerItem>
          <TiltSpotlightCard
            as="div"
            maxTilt={6}
            spotlightColor="rgba(52, 211, 153, 0.16)"
            className="grab-surface p-5 h-full flex flex-col justify-between gap-4 hover:border-white/[0.13]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#8E8E98]">
                {bi(language, 'الأعضاء النشطون الآن', 'Active Members Now')}
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#34D399]/10 border border-[#34D399]/25 flex items-center justify-center text-[#34D399]">
                <Users className="w-4 h-4" />
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-2.5">
                <span
                  data-testid="card-active-members"
                  className="text-3xl font-bold font-mono tabular-nums text-[#34D399] leading-none"
                  dir="ltr"
                >
                  {data.server.activeMembers.toLocaleString()}
                </span>
                <span className="text-xs text-[#8E8E98] font-mono tabular-nums" dir="ltr">
                  / {data.server.totalMembers.toLocaleString()}
                </span>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
                  <span>{bi(language, 'نسبة النشاط', 'Activity Rate')}</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]" dir="ltr">
                    {data.server.activeRatioPercent}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#34D399] transition-all duration-500"
                    style={{ width: `${Math.max(4, data.server.activeRatioPercent)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#71717A]">
              <span>{bi(language, 'المصدر', 'Source')}</span>
              <span className="text-[#A1A1AA]">
                {data.source === 'discord_rest_api'
                  ? 'Discord REST API'
                  : bi(language, 'قاعدة البيانات', 'Database')}
              </span>
            </div>
          </TiltSpotlightCard>
        </StaggerItem>

        {/* Card 3: Current Bot Status */}
        <StaggerItem>
          <TiltSpotlightCard
            as="div"
            maxTilt={6}
            spotlightColor="rgba(220, 38, 38, 0.18)"
            className="grab-surface p-5 h-full flex flex-col justify-between gap-4 hover:border-white/[0.13]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#8E8E98]">
                {bi(language, 'حالة البوت الحالية', 'Current Bot Status')}
              </span>
              <span className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-[#F4F4F6]">
                <BotIcon className={`w-4 h-4 ${botStatusConfig.textClass}`} />
              </span>
            </div>

            <div>
              <div
                data-testid="card-bot-status"
                className={`text-2xl font-bold leading-snug flex items-center gap-2.5 ${botStatusConfig.textClass}`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${botStatusConfig.dotClass}`}
                  aria-hidden="true"
                />
                <span>{botStatusConfig.label}</span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#8E8E98]">
                <span>{bi(language, 'هوية البوت', 'Bot Tag')}</span>
                <span className="font-mono text-[#F4F4F6] truncate" dir="ltr">
                  {data.bot.botTag || 'Ghrab Bot'}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#71717A]">
              <span>
                {bi(language, 'السيرفرات', 'Guilds')}:{' '}
                <strong className="text-[#F4F4F6] font-mono tabular-nums">
                  {data.bot.guildCount}
                </strong>
              </span>
              <span className="font-mono tabular-nums text-[#A1A1AA]" dir="ltr">
                {data.bot.wsPingMs !== null ? `${data.bot.wsPingMs} ms` : 'REST v10'}
              </span>
            </div>
          </TiltSpotlightCard>
        </StaggerItem>
      </StaggerGroup>

      {/* Discord REST API Cache Status Panel */}
      <FadeSlideIn delay={0.08}>
        <Panel
          title={bi(language, 'التخزين المؤقت لـ Discord REST API', 'Discord REST API Cache')}
          icon={Database}
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="welcome-cached-reload-btn"
                disabled={refreshing}
                onClick={() => fetchSummary(false, true)}
                className="grab-btn-secondary grab-btn-sm"
              >
                <Zap className="w-3.5 h-3.5 text-[#FBBF24]" />
                <span>{bi(language, 'قراءة من الكاش', 'Read Cache')}</span>
              </button>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => fetchSummary(true, true)}
                className="grab-btn-primary grab-btn-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{bi(language, 'تحديث الكاش', 'Purge & Refresh')}</span>
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="grab-well p-3.5 flex flex-col gap-1">
              <span className="text-[11px] text-[#71717A]">
                {bi(language, 'حالة الاستجابة', 'Cache Status')}
              </span>
              <div data-testid="welcome-cache-status" className="flex items-center gap-2 mt-0.5">
                <span
                  className={`graffiti-badge ${data.cache.hit ? 'graffiti-badge-emerald' : ''}`}
                >
                  {data.cache.hit
                    ? bi(language, 'مخزّن مؤقتاً · HIT', 'Cached · HIT')
                    : bi(language, 'جلب جديد · MISS', 'Fresh · MISS')}
                </span>
              </div>
            </div>

            <div className="grab-well p-3.5 flex flex-col gap-1">
              <span className="text-[11px] text-[#71717A]">
                {bi(language, 'مصدر البيانات', 'Data Source')}
              </span>
              <span className="text-xs font-semibold text-[#F4F4F6] mt-1">
                {data.source === 'discord_rest_api'
                  ? 'Discord REST API v10'
                  : bi(language, 'بيانات السيرفر المحلية', 'Local Server Fallback')}
              </span>
            </div>

            <div className="grab-well p-3.5 flex flex-col gap-1">
              <span className="text-[11px] text-[#71717A] flex items-center gap-1.5">
                <Clock className="w-3 h-3" />
                <span>{bi(language, 'آخر مزامنة', 'Last Synced')}</span>
              </span>
              <span
                data-testid="welcome-last-synced"
                className="text-xs font-mono tabular-nums font-semibold text-[#F4F4F6] mt-1"
                dir="ltr"
              >
                {formattedCachedTime}
              </span>
            </div>

            <div className="grab-well p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                <span>{bi(language, 'صلاحية الكاش', 'Cache TTL')}</span>
                <span className="font-mono tabular-nums text-[#F4F4F6]" dir="ltr">
                  {remainingSec}s / {data.cache.ttlSeconds}s
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden mt-1">
                <div
                  className="h-full rounded-full bg-[#DC2626] transition-all duration-700"
                  style={{ width: `${ttlProgress}%` }}
                />
              </div>
            </div>
          </div>
        </Panel>
      </FadeSlideIn>
    </div>
  );
};
