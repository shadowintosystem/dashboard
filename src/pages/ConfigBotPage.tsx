import React, { useEffect, useState } from 'react';
import {
  Film,
  Layers,
  Power,
  Save,
  Send,
  Shield,
  Sliders,
  Trash2,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import { Sculpture3DStage } from '../components/Sculpture3DStage';
import { AccessControlPage } from './AccessControlPage';
import { WelcomeSystemPage } from './WelcomeSystemPage';
import { DmNotificationsCard } from '../components/DmNotificationsCard';
import {
  Panel,
  SegmentedControl,
  SkeletonCards,
  ToggleSwitch,
} from '../components/ui';
import { bi, TRANSLATIONS } from '../i18n/translations';
import type { Language, PreviewPersona } from '../types/grab';

interface BotControlsState {
  presenceStatus: 'online' | 'idle' | 'dnd';
  activityType: 'Watching' | 'Playing' | 'Listening' | 'Competing';
  activityText: string;
  autoJoinPrefixEnabled: boolean;
  autoJoinPrefix: string;
  profileButtonChannel: string;
  profileButtonTitle: string;
  profileButtonBody: string;
  slashCommandsEnabled: boolean;
}

interface ConfigBotPageProps {
  language: Language;
  mode: 'config' | 'bot_settings';
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onStartPreview?: (persona: PreviewPersona) => void;
  onPermissionsChanged?: () => void;
}

export const ConfigBotPage: React.FC<ConfigBotPageProps> = ({
  language,
  mode,
  onNotify,
  onStartPreview,
  onPermissionsChanged,
}) => {
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [presets, setPresets] = useState<Array<{ id: string; name: string; description: string }>>([]);
  const [subTab, setSubTab] = useState<'systems' | 'welcome' | 'permissions'>('systems');

  // Bot Control Center state
  const [botControls, setBotControls] = useState<BotControlsState>({
    presenceStatus: 'online',
    activityType: 'Watching',
    activityText: 'Ghrab Community · غراب',
    autoJoinPrefixEnabled: true,
    autoJoinPrefix: '(𖤍) ',
    profileButtonChannel: '𖤍・general',
    profileButtonTitle: 'ملفك الشخصي في السيرفر',
    profileButtonBody: 'اضغط على الزر أدناه لعرض ملخص ملفك الشخصي ومستواك وأوسمتك داخل الديسكورد مباشرة.',
    slashCommandsEnabled: false,
  });
  const [quickDeployChannel, setQuickDeployChannel] = useState('𖤍・tickets');
  const [savingBotControls, setSavingBotControls] = useState(false);
  const [deployingType, setDeployingType] = useState<string | null>(null);
  const [clearingSlash, setClearingSlash] = useState(false);

  const [blueprint, setBlueprint] = useState<{
    telemetry: {
      status: string;
      botTag: string | null;
      guildCount: number;
      wsPingMs: number | null;
    };
    rolesBlueprint: Array<{ name: string; hierarchy: number; colorHex: string }>;
    structureBlueprint: Array<{
      name: string;
      staffOnly?: boolean;
      channels: Array<{ name: string; type: string; isTempVoiceTrigger?: boolean }>;
    }>;
    botControls?: Partial<BotControlsState>;
    discordRequirements: {
      intents: string[];
      permissions: Array<{ name: string; reason: string }>;
    };
  } | null>(null);

  const systemNames = TRANSLATIONS[language].overview.systemNames;

  const botStatusLabel = (status: string) => {
    if (status === 'connected') return bi(language, 'متصل ونشط', 'Online & Active');
    if (status === 'standby_no_token') return bi(language, 'وضع الاستعداد', 'Standby');
    if (status === 'connecting') return bi(language, 'جارٍ الاتصال', 'Connecting');
    return status;
  };

  const load = async () => {
    try {
      if (mode === 'config') {
        const cfgRes = await apiRequest<{
          config: Record<string, unknown>;
          presets: Array<{ id: string; name: string; description: string }>;
        }>('/api/config');
        setConfig(cfgRes.config);
        setPresets(cfgRes.presets);
      } else {
        const bp = await apiRequest<typeof blueprint>('/api/bot/blueprint');
        setBlueprint(bp);
        if (bp?.botControls) {
          setBotControls((prev) => ({
            ...prev,
            ...bp.botControls,
          }));
        }
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل الإعدادات.', 'Failed to load configuration.')
      );
    }
  };

  useEffect(() => {
    load();
  }, [mode]);

  const updateSection = async (section: string, value: unknown, successMsg: string) => {
    try {
      await apiRequest(`/api/config/${section}`, {
        method: 'PUT',
        body: { value },
      });
      onNotify('success', successMsg);
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل تحديث الإعدادات.', 'Configuration update failed.')
      );
    }
  };

  const handleSaveBotControls = async () => {
    setSavingBotControls(true);
    try {
      await apiRequest('/api/config/botControls', {
        method: 'PUT',
        body: { value: botControls },
      });
      onNotify(
        'success',
        bi(language, 'تم حفظ وتطبيق إعدادات البوت مباشرة.', 'Bot controls saved and applied live.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'فشل حفظ إعدادات البوت.', 'Failed to save bot controls.')
      );
    } finally {
      setSavingBotControls(false);
    }
  };

  const handleDeployPanel = async (
    panelType: 'profile_panel' | 'voice_control_panel' | 'ticket_panel',
    channelIdOrName: string,
    title?: string,
    body?: string
  ) => {
    if (!channelIdOrName.trim()) return;
    setDeployingType(panelType);
    try {
      await apiRequest('/api/bot/deploy-panel', {
        method: 'POST',
        body: {
          panelType,
          channelIdOrName: channelIdOrName.trim(),
          title,
          body,
        },
      });
      onNotify(
        'success',
        bi(language, `تم نشر اللوحة التفاعلية في ${channelIdOrName}.`, `Interactive panel posted to ${channelIdOrName}.`)
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذر النشر — تأكد من اتصال البوت واسم القناة.', 'Deploy failed — check bot connection & channel.')
      );
    } finally {
      setDeployingType(null);
    }
  };

  const handleClearSlashCommands = async () => {
    setClearingSlash(true);
    try {
      await apiRequest('/api/bot/clear-commands', { method: 'POST' });
      onNotify(
        'success',
        bi(language, 'تم مسح جميع أوامر السلاش من البوت بالكامل.', 'All Discord slash commands cleared.')
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذر مسح أوامر السلاش.', 'Failed to clear slash commands.')
      );
    } finally {
      setClearingSlash(false);
    }
  };

  // ============================================================================
  // MODE: BOT CONTROL CENTER (Zero Slash Commands, Rich Bot Controls + Profile Button)
  // ============================================================================
  if (mode === 'bot_settings') {
    if (!blueprint) {
      return <SkeletonCards count={3} cols="grid-cols-1 md:grid-cols-3" />;
    }

    const isConnected = blueprint.telemetry.status === 'connected';

    return (
      <div className="space-y-6" data-testid="bot-control-center">
        {/* 3D Bot Reactor Hero */}
        <section className="relative rounded-xl overflow-hidden border border-white/[0.09] bg-[#0B0B10] p-6 grid grid-cols-1 lg:grid-cols-12 items-center gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`graffiti-badge ${isConnected ? 'graffiti-badge-emerald' : 'graffiti-badge-amber'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-[#34D399]' : 'bg-[#FBBF24]'}`} />
                <span>{botStatusLabel(blueprint.telemetry.status)}</span>
              </span>
              <span className="graffiti-badge">
                {bi(language, 'بدون أوامر سلاش', 'Zero Slash Commands')}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
              {bi(language, 'مركز التحكم المباشر بالبوت', 'Live Discord Bot Control Center')}
            </h2>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="bot-save-controls-btn"
                disabled={savingBotControls}
                onClick={handleSaveBotControls}
                className="graffiti-btn h-10 px-4 text-sm"
              >
                <Save className="w-4 h-4" />
                <span>{savingBotControls ? bi(language, 'جارٍ الحفظ...', 'Saving...') : bi(language, 'حفظ وتطبيق على البوت', 'Save & Apply Live')}</span>
              </button>
              <button
                type="button"
                data-testid="bot-clear-slash-btn"
                disabled={clearingSlash}
                onClick={handleClearSlashCommands}
                className="grab-btn-secondary h-10"
              >
                <Trash2 className="w-4 h-4 text-[#F87171]" />
                <span>
                  {clearingSlash
                    ? bi(language, 'جارٍ المسح...', 'Clearing...')
                    : bi(language, 'مسح جميع الكوماندات (/)', 'Clear All Slash Commands')}
                </span>
              </button>
            </div>
          </div>
          <div className="lg:col-span-4 hidden sm:flex items-center justify-center">
            <Sculpture3DStage
              variant="bot_reactor"
              label="Ghrab 3D Bot Reactor"
              className="w-full max-w-[240px] h-[200px]"
            />
          </div>
        </section>

        {/* Presence, Activity & Auto Join Prefix Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <Panel
            title={bi(language, 'حالة ونشاط البوت المباشر', 'Bot Presence & Live Activity')}
            icon={Power}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="grab-label">{bi(language, 'حالة الاتصال', 'Presence Status')}</label>
                  <select
                    data-testid="bot-presence-select"
                    value={botControls.presenceStatus}
                    onChange={(e) =>
                      setBotControls((prev) => ({
                        ...prev,
                        presenceStatus: e.target.value as BotControlsState['presenceStatus'],
                      }))
                    }
                    className="grab-select"
                  >
                    <option value="online">{bi(language, 'متصل (Online)', 'Online')}</option>
                    <option value="idle">{bi(language, 'خامل (Idle)', 'Idle')}</option>
                    <option value="dnd">{bi(language, 'عدم الإزعاج (DND)', 'Do Not Disturb')}</option>
                  </select>
                </div>
                <div>
                  <label className="grab-label">{bi(language, 'نوع النشاط', 'Activity Type')}</label>
                  <select
                    value={botControls.activityType}
                    onChange={(e) =>
                      setBotControls((prev) => ({
                        ...prev,
                        activityType: e.target.value as BotControlsState['activityType'],
                      }))
                    }
                    className="grab-select"
                  >
                    <option value="Watching">Watching</option>
                    <option value="Playing">Playing</option>
                    <option value="Listening">Listening</option>
                    <option value="Competing">Competing</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="grab-label">{bi(language, 'نص حالة البوت', 'Activity Status Text')}</label>
                <input
                  type="text"
                  data-testid="bot-activity-input"
                  value={botControls.activityText}
                  onChange={(e) =>
                    setBotControls((prev) => ({ ...prev, activityText: e.target.value }))
                  }
                  className="grab-input"
                />
              </div>

              <div className="grab-well p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[#FFFFFF]">
                    {bi(language, 'تغيير لقب العضو تلقائياً عند الدخول', 'Auto-Prefix Nickname on Member Join')}
                  </span>
                  <ToggleSwitch
                    checked={botControls.autoJoinPrefixEnabled}
                    onChange={() =>
                      setBotControls((prev) => ({
                        ...prev,
                        autoJoinPrefixEnabled: !prev.autoJoinPrefixEnabled,
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="grab-label">{bi(language, 'الرمز المضاف قبل الاسم', 'Join Prefix Symbol')}</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={botControls.autoJoinPrefix}
                    onChange={(e) =>
                      setBotControls((prev) => ({ ...prev, autoJoinPrefix: e.target.value }))
                    }
                    className="grab-input font-mono"
                  />
                </div>
              </div>
            </div>
          </Panel>

          {/* In-Chat Discord Profile Button Studio + Preview */}
          <Panel
            title={bi(language, 'زر البروفايل داخل شات الديسكورد', 'Discord In-Chat Profile Button')}
            icon={UserCheck}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="grab-label">{bi(language, 'القناة المستهدفة (الاسم أو ID)', 'Target Channel (Name or ID)')}</label>
                  <input
                    type="text"
                    dir="ltr"
                    data-testid="profile-panel-channel-input"
                    value={botControls.profileButtonChannel}
                    onChange={(e) =>
                      setBotControls((prev) => ({ ...prev, profileButtonChannel: e.target.value }))
                    }
                    placeholder="𖤍・general"
                    className="grab-input font-mono"
                  />
                </div>
                <div>
                  <label className="grab-label">{bi(language, 'عنوان الرسالة', 'Message Title')}</label>
                  <input
                    type="text"
                    value={botControls.profileButtonTitle}
                    onChange={(e) =>
                      setBotControls((prev) => ({ ...prev, profileButtonTitle: e.target.value }))
                    }
                    className="grab-input"
                  />
                </div>
              </div>

              <div>
                <label className="grab-label">{bi(language, 'محتوى الرسالة', 'Message Body')}</label>
                <textarea
                  rows={2}
                  value={botControls.profileButtonBody}
                  onChange={(e) =>
                    setBotControls((prev) => ({ ...prev, profileButtonBody: e.target.value }))
                  }
                  className="grab-textarea"
                />
              </div>

              {/* Live Preview of Discord Button + Ephemeral Profile Card */}
              <div className="rounded-xl border border-white/[0.08] bg-[#1E1F22] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <img
                    src={GRAB_ASSETS.logo}
                    alt="Ghrab Bot"
                    className="w-7 h-7 rounded-full object-cover border border-white/15"
                  />
                  <span className="text-xs font-bold text-[#FFFFFF]">Ghrab</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#5865F2] text-[10px] font-bold text-white">APP</span>
                </div>
                <div className="rounded-lg border-s-4 border-[#DC2626] bg-[#2B2D31] p-3 space-y-1.5">
                  <div className="text-xs font-bold text-[#FFFFFF]">{botControls.profileButtonTitle}</div>
                  <p className="text-xs text-[#DBDEE1] leading-relaxed">{botControls.profileButtonBody}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#5865F2] text-xs font-semibold text-white">
                    👤 {bi(language, 'عرض بروفايلي | View Profile', 'View Profile | عرض بروفايلي')}
                  </span>
                </div>
                <div className="rounded-lg bg-[#2B2D31]/80 border border-white/[0.06] p-3 text-[11px] text-[#B5BAC1] space-y-1">
                  <div className="text-[#FFFFFF] font-semibold">
                    {bi(language, 'معاينة الرد الخاص عند الضغط (يظهر للعضو فقط):', 'Ephemeral Reply Preview (Visible Only to Clicker):')}
                  </div>
                  <div className="font-mono text-[#DBDEE1]">
                    ⭐ المستوى · 📨 الرسائل · 📚 ساعات الدراسة · 🔗 الدعوات · 🏅 الأوسمة المكتسبة
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid="deploy-profile-panel-btn"
                disabled={deployingType === 'profile_panel'}
                onClick={() =>
                  handleDeployPanel(
                    'profile_panel',
                    botControls.profileButtonChannel,
                    botControls.profileButtonTitle,
                    botControls.profileButtonBody
                  )
                }
                className="grab-btn-primary w-full"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {deployingType === 'profile_panel'
                    ? bi(language, 'جارٍ الإرسال للديسكورد...', 'Posting to Discord...')
                    : bi(language, 'إرسال رسالة زر البروفايل إلى الشات الآن', 'Post Profile Button Message to Chat')}
                </span>
              </button>
            </div>
          </Panel>
        </div>

        {/* DM Notifications Control (Master Toggle + Giveaways + Announcements) */}
        <DmNotificationsCard language={language} onNotify={onNotify} />

        {/* Quick Panel Deployer (Tickets & Voice) */}
        <Panel
          title={bi(language, 'نشر اللوحات التفاعلية في السيرفر', 'Quick Interactive Panel Deployer')}
          icon={Layers}
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="grab-label">{bi(language, 'اسم أو ID القناة', 'Channel Name or ID')}</label>
              <input
                type="text"
                dir="ltr"
                value={quickDeployChannel}
                onChange={(e) => setQuickDeployChannel(e.target.value)}
                placeholder="𖤍・tickets"
                className="grab-input font-mono"
              />
            </div>
            <div className="md:col-span-7 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={deployingType === 'ticket_panel'}
                onClick={() => handleDeployPanel('ticket_panel', quickDeployChannel)}
                className="grab-btn-secondary"
              >
                <Send className="w-3.5 h-3.5 text-[#F87171]" />
                <span>{bi(language, 'نشر لوحة التذاكر', 'Post Ticket Panel')}</span>
              </button>
              <button
                type="button"
                disabled={deployingType === 'voice_control_panel'}
                onClick={() => handleDeployPanel('voice_control_panel', quickDeployChannel)}
                className="grab-btn-secondary"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#34D399]" />
                <span>{bi(language, 'نشر لوحة التحكم الصوتي', 'Post Voice Control Panel')}</span>
              </button>
            </div>
          </div>
        </Panel>

        {/* Server Blueprint & Developer Requirements */}
        <Panel
          title={bi(language, 'هيكل السيرفر ومتطلبات البوت', 'Server Structure & Bot Permissions')}
          icon={Shield}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2.5">
              <div className="font-semibold text-[#FFFFFF]">
                {bi(language, 'الصلاحيات المطلوبة', 'Required Discord Permissions')}
              </div>
              <ul className="space-y-2 text-[#9A9AA6] leading-relaxed">
                {blueprint.discordRequirements.permissions.map((p) => (
                  <li key={p.name}>
                    <span className="text-[#FFFFFF] font-medium font-mono" dir="ltr">
                      {p.name}:
                    </span>{' '}
                    {p.reason}
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-4 text-[#9A9AA6]">
              <div>
                <div className="font-semibold text-[#FFFFFF] mb-1.5">
                  {bi(language, 'Gateway Intents', 'Gateway Intents')}
                </div>
                <div className="font-mono text-[#D4D4D8] grab-well px-3 py-2" dir="ltr">
                  {blueprint.discordRequirements.intents.join(' · ')}
                </div>
              </div>
              <div>
                <div className="font-semibold text-[#FFFFFF] mb-1.5">
                  {bi(language, 'رابط OAuth2 Redirect', 'OAuth2 Redirect URL')}
                </div>
                <code
                  dir="ltr"
                  className="block p-2.5 rounded-lg bg-[#0B0B0F] border border-white/[0.08] text-[#FFFFFF] break-all text-left font-mono"
                >
                  {window.location.origin}/auth/callback
                </code>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  // ============================================================================
  // MODE: CONFIGURATION CENTER (Systems + Full Welcome & DM Studio + Permissions)
  // ============================================================================
  const systems = (config?.systems as Record<string, boolean>) || {};

  return (
    <div className="space-y-6" data-testid="config-center-page">
      <SegmentedControl
        value={subTab}
        onChange={setSubTab}
        options={[
          { id: 'systems', label: bi(language, 'الأنظمة والإعدادات', 'Systems & Presets'), icon: Sliders },
          { id: 'welcome', label: bi(language, 'نظام الترحيب والخاص', 'Welcome System & DM'), icon: Film },
          { id: 'permissions', label: bi(language, 'الصلاحيات', 'Permissions'), icon: Shield },
        ]}
      />

      {subTab === 'systems' && config && (
        <div className="space-y-6">
          <DmNotificationsCard language={language} onNotify={onNotify} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <Panel title={bi(language, 'ضوابط الحماية العامة', 'Global Safeguards')} icon={Shield} noPadding>
              <div className="divide-y divide-white/[0.055]">
                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="text-sm font-medium text-[#FFFFFF]">
                    {bi(language, 'وضع الصيانة', 'Maintenance Mode')}
                  </div>
                  <ToggleSwitch
                    checked={Boolean(config.maintenanceMode)}
                    onChange={() =>
                      updateSection(
                        'maintenanceMode',
                        !config.maintenanceMode,
                        bi(language, 'تم تحديث وضع الصيانة.', 'Maintenance Mode updated.')
                      )
                    }
                  />
                </div>
                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="text-sm font-medium text-[#FFFFFF]">
                    {bi(language, 'الوضع الآمن', 'Safe Mode')}
                  </div>
                  <ToggleSwitch
                    checked={Boolean(config.safeMode)}
                    onChange={() =>
                      updateSection(
                        'safeMode',
                        !config.safeMode,
                        bi(language, 'تم تحديث الوضع الآمن.', 'Safe Mode updated.')
                      )
                    }
                  />
                </div>
              </div>
            </Panel>

            <Panel title={bi(language, 'القوالب الجاهزة', 'Presets')} icon={Sliders} noPadding>
              <div className="divide-y divide-white/[0.055]">
                {presets.map((p) => {
                  const active = config.activePreset === p.id;
                  return (
                    <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#FFFFFF]">{p.name}</div>
                        <div className="text-xs text-[#8E8E98] mt-0.5">{p.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateSection('activePreset', p.id, bi(language, `تم تطبيق ${p.name}.`, `Applied ${p.name}.`))
                        }
                        className={active ? 'grab-btn-primary grab-btn-sm' : 'grab-btn-secondary grab-btn-sm'}
                      >
                        {active ? bi(language, 'نشط', 'Active') : bi(language, 'تطبيق', 'Apply')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>

          <Panel title={bi(language, 'وحدات المنظومة', 'Ecosystem Modules')} icon={Layers}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Object.entries(systems).map(([key, enabled]) => {
                const label = systemNames[key] || key.replace(/([A-Z])/g, ' $1');
                return (
                  <div key={key} className="grab-well px-4 py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[#FFFFFF] truncate">{label}</span>
                    <ToggleSwitch
                      checked={Boolean(enabled)}
                      onChange={() =>
                        updateSection(
                          'systems',
                          { ...systems, [key]: !enabled },
                          bi(language, `تم تحديث ${label}.`, `Updated ${label}.`)
                        )
                      }
                    />
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}

      {subTab === 'welcome' && <WelcomeSystemPage language={language} onNotify={onNotify} />}

      {subTab === 'permissions' && (
        <AccessControlPage
          language={language}
          onNotify={onNotify}
          onStartPreview={(persona) => onStartPreview?.(persona)}
          onPermissionsChanged={onPermissionsChanged}
        />
      )}
    </div>
  );
};
