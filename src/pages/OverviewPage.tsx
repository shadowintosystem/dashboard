import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Cpu,
  Headphones,
  RefreshCw,
  ShieldAlert,
  Ticket,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import { QuickActionsMenu } from '../components/QuickActionsMenu';
import { Hero3DEmblem } from '../components/Hero3DEmblem';
import { FadeSlideIn, StaggerGroup, StaggerItem } from '../components/MotionPrimitives';
import { EmptyState, KpiCard, Panel, SkeletonCards } from '../components/ui';
import { bi, TRANSLATIONS } from '../i18n/translations';
import type { Language, PageId } from '../types/grab';

interface OverviewData {
  bot: {
    status: 'connected' | 'connecting' | 'standby_no_token' | 'error';
    botTag: string | null;
    guildCount: number;
    wsPingMs: number | null;
    lastError: string | null;
  };
  ai: { activeProvider: string; model: string; configured: boolean };
  maintenanceMode: boolean;
  safeMode: boolean;
  metrics: {
    totalMembers: number;
    onlineMembers: number;
    botAccounts: number;
    activeStudySessions: number;
    openTickets: number;
    activeVoiceRooms: number;
    voiceParticipants: number;
    openSecurityAlerts: number;
  };
  enabledSystems: string[];
  disabledSystems: string[];
  recentSecurity: Array<{
    id: string;
    title: string;
    risk_level: string;
    status: string;
    created_at: string;
  }>;
  recentAudit: Array<{
    id: string;
    actor_name: string;
    action: string;
    resource_type: string;
    result: string;
    created_at: string;
  }>;
  dailyTrend: Array<{
    date: string;
    messages_count: number;
    study_minutes: number;
    voice_participants: number;
  }>;
}

interface OverviewPageProps {
  language: Language;
  refreshSignal: number;
  isOwner: boolean;
  canKick: boolean;
  canClearChat: boolean;
  canSlowMode: boolean;
  onNavigate: (page: PageId) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  language,
  refreshSignal,
  isOwner,
  canKick,
  canClearChat,
  canSlowMode,
  onNavigate,
  onNotify,
}) => {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const t = TRANSLATIONS[language];
  const ov = t.overview;

  const load = async () => {
    try {
      setError(null);
      const res = await apiRequest<OverviewData>('/api/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Global Control Center.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-40 rounded-xl bg-[#121217] border border-white/[0.075]" />
        <SkeletonCards count={4} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grab-surface p-6 border-[#DC2626]/40 text-sm text-[#FECACA] flex flex-wrap items-center justify-between gap-3">
        <span>{error || 'Unable to load control center data.'}</span>
        <button type="button" onClick={load} className="grab-btn-primary grab-btn-sm">
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t.common.refresh}</span>
        </button>
      </div>
    );
  }

  const botLabel =
    data.bot.status === 'connected'
      ? `${ov.connected} (${data.bot.botTag || 'Ghrab'})`
      : data.bot.status === 'standby_no_token'
        ? ov.standbyToken
        : data.bot.status === 'connecting'
          ? ov.connectingGateway
          : `Error: ${data.bot.lastError || 'Check token'}`;

  const formatSystemName = (sys: string) =>
    ov.systemNames[sys] ?? sys.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

  return (
    <div className="space-y-6">
      {/* Interactive 3D Ghrab Command Citadel Hero */}
      <FadeSlideIn>
        <section className="relative rounded-xl overflow-hidden border border-white/[0.09] bg-[#0B0B10] shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
          <img
            src={GRAB_ASSETS.overviewBanner}
            alt={bi(language, 'بانر مركز قيادة غراب', 'Ghrab Command Citadel Banner')}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40 pointer-events-none"
          />
          <div
            className={`absolute inset-0 pointer-events-none ${
              language === 'ar'
                ? 'bg-gradient-to-l from-[#08080A]/95 via-[#0B0B10]/82 to-[#08080A]/45'
                : 'bg-gradient-to-r from-[#08080A]/95 via-[#0B0B10]/82 to-[#08080A]/45'
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08080A]/90 via-transparent to-transparent pointer-events-none" />

          <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 items-center gap-4 px-5 py-5 sm:px-7 sm:py-6">
            <div className="md:col-span-8 flex flex-col justify-between gap-4 min-w-0">
              <div className="flex items-start gap-3.5 min-w-0">
                <img
                  src={GRAB_ASSETS.logo}
                  alt="Ghrab Crest"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover border border-white/[0.15] bg-[#08080A] shrink-0 hidden sm:block shadow-md"
                />
                <div className="min-w-0 space-y-2">
                  <div>
                    <span className="graffiti-badge">
                      {bi(language, 'منظومة غراب المتكاملة · تحكم مركزي', 'Ghrab Ecosystem · Command Center')}
                    </span>
                  </div>
                  <h2 className="graffiti-title text-2xl sm:text-3xl">
                    {bi(language, 'مركز القيادة والإشراف الحي للسيرفر', 'Live Server Command & Operations')}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={load} className="graffiti-btn text-sm">
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>{ov.refreshTelemetry}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="graffiti-btn-secondary text-sm"
                >
                  <span>{ov.fullAnalytics}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>

            {/* Interactive 3D Sculpture Viewport */}
            <div className="md:col-span-4 h-[176px] sm:h-[196px] w-full flex items-center justify-center relative">
              <Hero3DEmblem size="compact" className="w-full h-full" />
            </div>
          </div>
        </section>
      </FadeSlideIn>

      {/* Operational Status Strip */}
      <FadeSlideIn delay={0.05}>
        <section aria-label="Operational connectivity" className="grab-surface px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  data.bot.status === 'connected'
                    ? 'bg-[#34D399]'
                    : data.bot.status === 'error'
                      ? 'bg-[#F87171]'
                      : 'bg-[#FBBF24]'
                }`}
                aria-hidden="true"
              />
              <span className="text-[#71717A]">{ov.discordBot}:</span>
              <span
                className={
                  data.bot.status === 'connected'
                    ? 'text-[#34D399] font-medium'
                    : data.bot.status === 'error'
                      ? 'text-[#F87171] font-medium'
                      : 'text-[#FBBF24] font-medium'
                }
              >
                {botLabel}
              </span>
            </div>

            <span className="hidden md:inline text-white/[0.1]" aria-hidden="true">|</span>

            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] shrink-0" aria-hidden="true" />
              <span className="text-[#71717A]">{ov.database}:</span>
              <span className="text-[#34D399] font-medium">{ov.sqliteOperational}</span>
            </div>

            <span className="hidden md:inline text-white/[0.1]" aria-hidden="true">|</span>

            <div className="flex items-center gap-2">
              <span className="text-[#71717A]">{ov.studyAi}:</span>
              <span dir="ltr" className="text-[#F4F4F6] font-medium font-mono">
                {data.ai.model}
              </span>
            </div>

            {data.safeMode && (
              <>
                <span className="hidden md:inline text-white/[0.1]" aria-hidden="true">|</span>
                <span className="graffiti-badge">{ov.safeModeActive}</span>
              </>
            )}
            {data.maintenanceMode && (
              <>
                <span className="hidden md:inline text-white/[0.1]" aria-hidden="true">|</span>
                <span className="graffiti-badge graffiti-badge-amber">{ov.maintenanceActive}</span>
              </>
            )}
          </div>
        </section>
      </FadeSlideIn>

      {/* Primary Interactive 3D Tilt KPI Grid */}
      <section aria-label="Live community metrics">
        <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" staggerDelay={0.055}>
          <StaggerItem>
            <KpiCard
              label={ov.communityMembers}
              value={data.metrics.totalMembers.toLocaleString()}
              subtext={ov.onlineBotMeta(data.metrics.onlineMembers, data.metrics.botAccounts)}
              icon={Users}
              onClick={() => onNavigate('members')}
            />
          </StaggerItem>
          <StaggerItem>
            <KpiCard
              label={ov.activeStudySessions}
              value={data.metrics.activeStudySessions.toLocaleString()}
              subtext={ov.trackedAcademy}
              icon={BookOpen}
              onClick={() => onNavigate('study')}
            />
          </StaggerItem>
          <StaggerItem>
            <KpiCard
              label={ov.openTickets}
              value={data.metrics.openTickets.toLocaleString()}
              subtext={ov.centralSupportQueue}
              icon={Ticket}
              onClick={() => onNavigate('tickets')}
            />
          </StaggerItem>
          <StaggerItem>
            <KpiCard
              label={ov.tempVoiceRooms}
              value={data.metrics.activeVoiceRooms.toLocaleString()}
              subtext={ov.activeParticipants(data.metrics.voiceParticipants)}
              icon={Headphones}
              onClick={() => onNavigate('voice')}
            />
          </StaggerItem>
        </StaggerGroup>
      </section>

      {/* Main Chart + Systems Matrix */}
      <FadeSlideIn delay={0.14}>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel
          className="lg:col-span-2"
          icon={Activity}
          title={ov.activityChartTitle}
          subtitle={ov.activityChartSub}
          action={
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="grab-btn-ghost"
            >
              <span>{ov.fullAnalytics}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <div dir="ltr" className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.dailyTrend}>
                <defs>
                  <linearGradient id="grabStudyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#DC2626" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#DC2626" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="grabMsgFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A1A1AA" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#A1A1AA" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.055)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#6B6B76"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => String(v).slice(5)}
                />
                <YAxis stroke="#6B6B76" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#121217',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '0.625rem',
                    fontSize: '12px',
                    color: '#F4F4F6',
                    boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="study_minutes"
                  name={ov.studyMinutes}
                  stroke="#DC2626"
                  fill="url(#grabStudyFill)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="messages_count"
                  name={ov.messages}
                  stroke="#9A9AA6"
                  fill="url(#grabMsgFill)"
                  strokeWidth={1.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          icon={Cpu}
          title={ov.modularSystems}
          subtitle={ov.systemsSummary(data.enabledSystems.length, data.disabledSystems.length)}
          action={
            <button
              type="button"
              onClick={() => onNavigate('config')}
              className="grab-btn-ghost"
            >
              <span>{ov.configure}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          }
          bodyClassName="flex flex-col justify-between gap-4"
        >
          <div className="divide-y divide-white/[0.06] max-h-56 overflow-y-auto pe-1">
            {data.enabledSystems.map((sys) => (
              <div key={sys} className="py-2 flex items-center justify-between text-xs">
                <span className="text-[#E4E4E9]">{formatSystemName(sys)}</span>
                <span className="inline-flex items-center gap-1.5 text-[#34D399]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" aria-hidden="true" />
                  {t.common.enabled}
                </span>
              </div>
            ))}
            {data.disabledSystems.map((sys) => (
              <div key={sys} className="py-2 flex items-center justify-between text-xs">
                <span className="text-[#71717A]">{formatSystemName(sys)}</span>
                <span className="text-[#6B6B76]">{t.common.disabled}</span>
              </div>
            ))}
          </div>

          <div className="pt-3.5 border-t border-white/[0.07] flex items-center justify-between text-xs">
            <span className="text-[#8E8E98]">{ov.openSecurityAlerts}</span>
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className={`font-mono font-semibold tabular-nums hover:underline cursor-pointer ${
                data.metrics.openSecurityAlerts > 0 ? 'text-[#F87171]' : 'text-[#34D399]'
              }`}
            >
              {ov.activeAlertsCount(data.metrics.openSecurityAlerts)}
            </button>
          </div>
        </Panel>
      </div>
      </FadeSlideIn>

      {/* Security Alerts & Owner-Only Recent Audit Activity */}
      <FadeSlideIn delay={0.2}>
      <div className={`grid grid-cols-1 ${isOwner ? 'lg:grid-cols-2' : ''} gap-6`}>
        <Panel
          icon={ShieldAlert}
          title={ov.recentSecurityAlerts}
          action={
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="grab-btn-ghost"
            >
              <span>{ov.openSecurityCenter}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {data.recentSecurity.length === 0 ? (
            <EmptyState icon={ShieldAlert} title={ov.noSecurityIncidents} />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {data.recentSecurity.map((inc) => (
                <div key={inc.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-[#F4F4F6] truncate">{inc.title}</span>
                    <span
                      className={`text-xs capitalize whitespace-nowrap shrink-0 ${
                        inc.risk_level === 'critical' || inc.risk_level === 'high'
                          ? 'text-[#F87171]'
                          : 'text-[#FBBF24]'
                      }`}
                    >
                      {inc.risk_level} · {inc.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#71717A] font-mono tabular-nums">
                    {new Date(inc.created_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        {isOwner && (
          <Panel
            title={ov.recentAdminActivity}
            action={
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="grab-btn-ghost"
              >
                <span>{ov.allAuditLogs}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            }
          >
            <div className="divide-y divide-white/[0.06]">
              {data.recentAudit.map((entry) => (
                <div key={entry.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <div className="text-[#F4F4F6] font-medium truncate">
                      {entry.actor_name}{' '}
                      <span dir="ltr" className="text-[#71717A] font-mono inline-block">
                        {entry.action}
                      </span>
                    </div>
                    <div className="text-[#71717A] font-mono tabular-nums mt-0.5 text-[11px]">
                      {entry.resource_type} · {new Date(entry.created_at).toLocaleTimeString()}
                    </div>
                  </div>
                  <span
                    className={`capitalize shrink-0 font-medium ${
                      entry.result === 'success'
                        ? 'text-[#34D399]'
                        : entry.result === 'denied'
                          ? 'text-[#FBBF24]'
                          : 'text-[#F87171]'
                    }`}
                  >
                    {entry.result}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
      </FadeSlideIn>

      {/* Floating Moderator Quick Actions Menu */}
      <QuickActionsMenu
        language={language}
        canKick={canKick}
        canClearChat={canClearChat}
        canSlowMode={canSlowMode}
        refreshSignal={refreshSignal}
        onActionComplete={load}
        onNotify={onNotify}
      />
    </div>
  );
};
