import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  Film,
  Hash,
  Image as ImageIcon,
  Mail,
  MessageSquare,
  Save,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS, GRAB_LOCAL_AVATAR_PRESETS } from '../lib/assets';
import { WelcomeCardCanvas, type WelcomeAnimationStyle } from '../components/WelcomeCardCanvas';
import { EmptyState, Panel, ToggleSwitch } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface WelcomeDispatchItem {
  id: string;
  username: string;
  memberNumber: number;
  inviterName: string | null;
  avatarUrl: string | null;
  avatarLoaded: boolean;
  animationStyle: WelcomeAnimationStyle;
  channelName: string;
  deliveryMode: 'discord_live' | 'simulated' | 'slash_preview';
  status: 'sent' | 'rendered' | 'skipped' | 'failed';
  gifBytes: number;
  frameCount: number;
  renderMs: number;
  createdAt: string;
}

interface WelcomeSystemPageProps {
  language: Language;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const WelcomeSystemPage: React.FC<WelcomeSystemPageProps> = ({ language, onNotify }) => {
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);

  // Welcome system persisted settings
  const [welcomeEnabled, setWelcomeEnabled] = useState(true);
  const [animatedGifEnabled, setAnimatedGifEnabled] = useState(true);
  const [welcomeChannelName, setWelcomeChannelName] = useState('𖤍・welcome');
  const [welcomeHeadline, setWelcomeHeadline] = useState('أهلاً بك في غراب · Ghrab');
  const [welcomeMessage, setWelcomeMessage] = useState(
    'مرحباً {user} في {server}! نتمنى لك وقتاً ممتعاً معنا.'
  );
  const [animationStyle, setAnimationStyle] = useState<WelcomeAnimationStyle>('crimson_pulse');
  const [welcomeDmEnabled, setWelcomeDmEnabled] = useState(true);
  const [welcomeDmTitle, setWelcomeDmTitle] = useState('أهلاً بك في غراب | Ghrab');
  const [welcomeDmTemplate, setWelcomeDmTemplate] = useState(
    'مرحباً {user}! سعيدون بانضمامك إلى {server} (العضو رقم #{memberNumber}). تفقد قنوات السيرفر واستمتع بوقتك!'
  );

  // Live preview state
  const [sampleMember, setSampleMember] = useState('New Member');
  const [sampleMemberNumber, setSampleMemberNumber] = useState(1);
  const [sampleAvatarUrl, setSampleAvatarUrl] = useState('/assets/aistudio/Main_logg-cleaned_7b0583bf.png');
  const [sampleInviter, setSampleInviter] = useState('');
  const [directoryMembers, setDirectoryMembers] = useState<
    Array<{
      id: string;
      displayName: string;
      username: string;
      avatarUrl?: string | null;
      invitedBy?: { inviterName: string } | null;
    }>
  >([]);
  const [welcomeBotConnected, setWelcomeBotConnected] = useState(false);
  const [welcomeDispatches, setWelcomeDispatches] = useState<WelcomeDispatchItem[]>([]);
  const [welcomeStats, setWelcomeStats] = useState<{
    totalDispatches: number;
    liveDiscordSent: number;
    avatarCompositedCount: number;
    avgRenderMs: number;
  } | null>(null);
  const [dispatchingWelcome, setDispatchingWelcome] = useState(false);

  const load = async () => {
    try {
      const [cfgRes, memRes, histRes] = await Promise.all([
        apiRequest<{ config: Record<string, unknown> }>('/api/config'),
        apiRequest<{
          members: Array<{
            id: string;
            displayName: string;
            username: string;
            avatarUrl?: string | null;
            isBot?: boolean;
            invitedBy?: { inviterName: string } | null;
          }>;
        }>('/api/members').catch(() => ({ members: [] })),
        apiRequest<{
          botConnected: boolean;
          stats: {
            totalDispatches: number;
            liveDiscordSent: number;
            avatarCompositedCount: number;
            avgRenderMs: number;
          };
          dispatches: WelcomeDispatchItem[];
        }>('/api/welcome/history').catch(() => null),
      ]);

      setConfig(cfgRes.config);
      const humans = memRes.members.filter((m) => !m.isBot);
      setDirectoryMembers(humans);
      if (humans[0] && sampleMember === 'New Member') {
        setSampleMember(humans[0].displayName);
        setSampleMemberNumber(Math.max(1, humans.length));
      }

      const systems = (cfgRes.config.systems as Record<string, boolean> | undefined) || {};
      const w = (cfgRes.config.welcome as Record<string, unknown> | undefined) || {};
      setWelcomeEnabled(systems.welcome !== false && w.enabled !== false);
      if (typeof w.animatedGif === 'boolean') setAnimatedGifEnabled(w.animatedGif);
      if (typeof w.channelName === 'string' && w.channelName.trim()) setWelcomeChannelName(w.channelName);
      if (typeof w.headline === 'string' && w.headline.trim()) setWelcomeHeadline(w.headline);
      if (typeof w.messageTemplate === 'string' && w.messageTemplate.trim()) setWelcomeMessage(w.messageTemplate);
      if (w.animationStyle === 'crimson_pulse' || w.animationStyle === 'obsidian_scan' || w.animationStyle === 'raven_embers') {
        setAnimationStyle(w.animationStyle);
      }
      if (typeof w.dmEnabled === 'boolean') setWelcomeDmEnabled(w.dmEnabled);
      if (typeof w.dmTitle === 'string' && w.dmTitle.trim()) setWelcomeDmTitle(w.dmTitle);
      if (typeof w.dmMessageTemplate === 'string' && w.dmMessageTemplate.trim()) {
        setWelcomeDmTemplate(w.dmMessageTemplate);
      }

      if (histRes) {
        setWelcomeBotConnected(histRes.botConnected);
        setWelcomeStats(histRes.stats);
        setWelcomeDispatches(histRes.dispatches);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل إعدادات نظام الترحيب.', 'Failed to load Welcome System configuration.')
      );
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveWelcomeConfig = async () => {
    setSaving(true);
    try {
      const currentSystems = (config?.systems as Record<string, boolean>) || {};
      const currentWelcome = (config?.welcome as Record<string, unknown>) || {};
      await Promise.all([
        apiRequest('/api/config/systems', {
          method: 'PUT',
          body: { value: { ...currentSystems, welcome: welcomeEnabled } },
        }),
        apiRequest('/api/config/welcome', {
          method: 'PUT',
          body: {
            value: {
              ...currentWelcome,
              enabled: welcomeEnabled,
              animatedGif: animatedGifEnabled,
              channelName: welcomeChannelName.trim() || '𖤍・welcome',
              headline: welcomeHeadline.trim() || 'أهلاً بك في غراب · Ghrab',
              messageTemplate:
                welcomeMessage.trim() || 'مرحباً {user} في مجتمع غراب! نتمنى لك وقتاً ممتعاً معنا.',
              animationStyle,
              dmEnabled: welcomeDmEnabled,
              dmTitle: welcomeDmTitle.trim() || 'أهلاً بك في غراب | Ghrab',
              dmMessageTemplate: welcomeDmTemplate.trim(),
            },
          },
        }),
      ]);

      onNotify(
        'success',
        bi(
          language,
          'تم حفظ إعدادات الترحيب وربطها بالبوت وقاعدة البيانات بنجاح.',
          'Welcome System settings saved and synced to the bot & database.'
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر حفظ إعدادات الترحيب.', 'Failed to save Welcome System settings.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDispatchTestWelcome = async () => {
    setDispatchingWelcome(true);
    try {
      const isDataUrl = sampleAvatarUrl.startsWith('data:');
      const res = await apiRequest<{
        dispatch: WelcomeDispatchItem;
        meta: { bytes: number; frameCount: number; renderMs: number; avatarLoaded: boolean };
      }>('/api/welcome/dispatch', {
        method: 'POST',
        body: {
          username: sampleMember.trim() || 'Ghrab Member',
          memberNumber: sampleMemberNumber,
          headline: welcomeHeadline.trim() || undefined,
          inviterName: sampleInviter.trim() || null,
          animationStyle,
          avatarUrl: !isDataUrl && sampleAvatarUrl.trim() ? sampleAvatarUrl.trim() : null,
          avatarDataUrl: isDataUrl ? sampleAvatarUrl : null,
          sendToDiscord: welcomeBotConnected,
        },
      });
      onNotify(
        'success',
        bi(
          language,
          `تم توليد بطاقة الترحيب لـ ${res.dispatch.username} (${(res.meta.bytes / 1024).toFixed(0)} KB).`,
          `Welcome card rendered for ${res.dispatch.username} (${(res.meta.bytes / 1024).toFixed(0)} KB).`
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر توليد بطاقة الترحيب.', 'Failed to render welcome card.')
      );
    } finally {
      setDispatchingWelcome(false);
    }
  };

  const guildNameStr = String(config?.guildName || 'غراب | Ghrab');
  const renderedChannelWelcome = welcomeMessage
    .replaceAll('{user}', `@${sampleMember || 'Member'}`)
    .replaceAll('{server}', guildNameStr)
    .replaceAll('{memberCount}', String(sampleMemberNumber))
    .replaceAll('{memberNumber}', String(sampleMemberNumber))
    .replaceAll('{inviter}', sampleInviter || 'Ghrab');
  const renderedDmWelcome = welcomeDmTemplate
    .replaceAll('{user}', `@${sampleMember || 'Member'}`)
    .replaceAll('{server}', guildNameStr)
    .replaceAll('{memberCount}', String(sampleMemberNumber))
    .replaceAll('{memberNumber}', String(sampleMemberNumber));

  const downloadParams = new URLSearchParams({
    username: sampleMember || 'Ghrab Member',
    memberNumber: String(sampleMemberNumber),
    headline: welcomeHeadline || 'أهلاً بك في غراب · Ghrab',
    style: animationStyle,
    static: animatedGifEnabled ? '0' : '1',
  });
  if (sampleInviter.trim()) downloadParams.set('inviter', sampleInviter.trim());
  if (!sampleAvatarUrl.startsWith('data:') && sampleAvatarUrl.trim()) {
    downloadParams.set('avatarUrl', sampleAvatarUrl.trim());
  }

  return (
    <div className="space-y-6" data-testid="welcome-studio-panel">
      {/* Top Status & Quick Controls Bar */}
      <section className="grab-surface p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-white/[0.09]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/40 flex items-center justify-center text-[#F87171] shrink-0">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#FFFFFF]">
                {bi(language, 'نظام الترحيب وبطاقة الجرافيتي', 'Welcome System & Graffiti Card Studio')}
              </h2>
              <span className={`graffiti-badge ${welcomeEnabled ? 'graffiti-badge-emerald' : ''}`}>
                {welcomeEnabled
                  ? bi(language, 'مفعّل على البوت', 'Active on Bot')
                  : bi(language, 'متوقف مؤقتاً', 'Paused')}
              </span>
            </div>
            <div className="text-xs text-[#8E8E98] mt-1">
              {bi(
                language,
                'يُنفّذ تلقائياً عبر البوت فور انضمام أي عضو جديد إلى السيرفر.',
                'Triggered automatically by the bot whenever a new member joins the server.'
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <ToggleSwitch
            checked={welcomeEnabled}
            onChange={() => setWelcomeEnabled((v) => !v)}
            label={welcomeEnabled ? bi(language, 'الترحيب مفعّل', 'Enabled') : bi(language, 'الترحيب متوقف', 'Disabled')}
          />
          <button
            type="button"
            data-testid="welcome-save-btn"
            disabled={saving}
            onClick={handleSaveWelcomeConfig}
            className="graffiti-btn h-10 px-5 text-sm"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? bi(language, 'جارٍ الحفظ...', 'Saving...')
                : bi(language, 'حفظ إعدادات الترحيب', 'Save Welcome Settings')}
            </span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Welcome Configuration Form */}
        <Panel
          className="lg:col-span-5"
          title={bi(language, 'إعدادات الروم والرسالة والخاص', 'Channel, Card & DM Configuration')}
          icon={Hash}
        >
          <div className="space-y-4">
            {/* Card Mode: Animated GIF vs Static Graffiti Card */}
            <div className="space-y-1.5">
              <label className="grab-label">
                {bi(language, 'نوع بطاقة الترحيب الجرافيتي', 'Graffiti Welcome Card Mode')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="welcome-mode-animated"
                  onClick={() => setAnimatedGifEnabled(true)}
                  className={`px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    animatedGifEnabled
                      ? 'bg-[#B91C1C]/20 border-[#DC2626] text-[#FFFFFF]'
                      : 'bg-[#0B0B0F] border-white/[0.08] text-[#9A9AA6] hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5 text-[#F87171]" />
                  <span>{bi(language, 'بطاقة متحركة (GIF)', 'Animated GIF')}</span>
                </button>
                <button
                  type="button"
                  data-testid="welcome-mode-static"
                  onClick={() => setAnimatedGifEnabled(false)}
                  className={`px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    !animatedGifEnabled
                      ? 'bg-[#B91C1C]/20 border-[#DC2626] text-[#FFFFFF]'
                      : 'bg-[#0B0B0F] border-white/[0.08] text-[#9A9AA6] hover:text-white'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#F87171]" />
                  <span>{bi(language, 'بطاقة ثابتة (Static)', 'Static Card')}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="grab-label flex items-center gap-1">
                  <Hash className="w-3 h-3 text-[#F87171]" />
                  <span>{bi(language, 'روم الترحيب (الاسم أو ID)', 'Welcome Channel (Name or ID)')}</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  data-testid="welcome-channel-input"
                  value={welcomeChannelName}
                  onChange={(e) => setWelcomeChannelName(e.target.value)}
                  placeholder="𖤍・welcome"
                  className="grab-input font-mono"
                />
              </div>
              <div>
                <label className="grab-label">{bi(language, 'طابع الجرافيتي', 'Graffiti Style')}</label>
                <select
                  data-testid="welcome-style-select"
                  value={animationStyle}
                  onChange={(e) => setAnimationStyle(e.target.value as WelcomeAnimationStyle)}
                  className="grab-select"
                >
                  <option value="crimson_pulse">Crimson Pulse · نبض قرمزي</option>
                  <option value="obsidian_scan">Obsidian Scan · مسح أوبسيديان</option>
                  <option value="raven_embers">Raven Embers · جمر الغراب</option>
                </select>
              </div>
            </div>

            <div>
              <label className="grab-label">{bi(language, 'العنوان داخل بطاقة الترحيب', 'Card Headline')}</label>
              <input
                type="text"
                data-testid="welcome-headline-input"
                value={welcomeHeadline}
                onChange={(e) => setWelcomeHeadline(e.target.value)}
                className="grab-input"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="grab-label mb-0">
                  {bi(language, 'رسالة الترحيب في الروم', 'Welcome Channel Message')}
                </label>
                <span className="text-[10px] font-mono text-[#71717A]" dir="ltr">
                  {'{user} {server} {memberNumber}'}
                </span>
              </div>
              <textarea
                rows={3}
                data-testid="welcome-channel-msg-input"
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                className="grab-textarea"
              />
            </div>

            {/* Welcome Private Message (DM) Settings */}
            <div className="grab-well p-4 space-y-3 border-[#DC2626]/25">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-[#FFFFFF] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#F87171]" />
                  {bi(language, 'رسالة الترحيب على الخاص (DM)', 'Welcome Private Message (DM)')}
                </span>
                <ToggleSwitch
                  checked={welcomeDmEnabled}
                  onChange={() => setWelcomeDmEnabled((v) => !v)}
                />
              </div>

              <div>
                <label className="grab-label">{bi(language, 'عنوان رسالة الخاص', 'DM Title')}</label>
                <input
                  type="text"
                  data-testid="welcome-dm-title-input"
                  value={welcomeDmTitle}
                  onChange={(e) => setWelcomeDmTitle(e.target.value)}
                  className="grab-input"
                />
              </div>

              <div>
                <label className="grab-label">{bi(language, 'نص رسالة الخاص', 'DM Message Body')}</label>
                <textarea
                  rows={3}
                  data-testid="welcome-dm-body-input"
                  value={welcomeDmTemplate}
                  onChange={(e) => setWelcomeDmTemplate(e.target.value)}
                  className="grab-textarea"
                />
              </div>
            </div>
          </div>
        </Panel>

        {/* Right: Live Graffiti Preview + Test Simulator + Dispatch Log */}
        <div className="lg:col-span-7 space-y-6">
          <Panel
            title={bi(language, 'معاينة حية لبطاقة الترحيب ورسالة ديسكورد', 'Live Graffiti Card & Discord Preview')}
            icon={Sparkles}
            action={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/welcome/gif?${downloadParams.toString()}`}
                  download={`ghrab-welcome-${sampleMemberNumber}.gif`}
                  className="grab-btn-secondary grab-btn-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{bi(language, 'تحميل البطاقة', 'Download')}</span>
                </a>
                <button
                  type="button"
                  data-testid="welcome-test-dispatch-btn"
                  disabled={dispatchingWelcome}
                  onClick={handleDispatchTestWelcome}
                  className="grab-btn-primary grab-btn-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {dispatchingWelcome
                      ? bi(language, 'جارٍ التوليد...', 'Rendering...')
                      : welcomeBotConnected
                        ? bi(language, 'إرسال تجربة للديسكورد', 'Send Live Test')
                        : bi(language, 'اختبار التوليد', 'Test Render')}
                  </span>
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              {/* Preview member selector & customizer */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                {directoryMembers.length > 0 && (
                  <div className="sm:col-span-4">
                    <label className="grab-label">{bi(language, 'عضو للمعاينة', 'Preview Member')}</label>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const picked = directoryMembers[Number(e.target.value)];
                        if (picked) {
                          setSampleMember(picked.displayName);
                          setSampleInviter(picked.invitedBy?.inviterName || '');
                        }
                      }}
                      className="grab-select"
                    >
                      <option value="">{bi(language, '— اختر عضواً —', '— Pick Member —')}</option>
                      {directoryMembers.map((m, idx) => (
                        <option key={m.id} value={idx}>
                          {m.displayName} (@{m.username})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className={directoryMembers.length > 0 ? 'sm:col-span-5' : 'sm:col-span-8'}>
                  <label className="grab-label">{bi(language, 'الاسم في المعاينة', 'Preview Name')}</label>
                  <input
                    type="text"
                    value={sampleMember}
                    onChange={(e) => setSampleMember(e.target.value)}
                    className="grab-input"
                  />
                </div>
                <div className={directoryMembers.length > 0 ? 'sm:col-span-3' : 'sm:col-span-4'}>
                  <label className="grab-label">{bi(language, 'رقم العضو #', 'Member #')}</label>
                  <input
                    type="number"
                    min={1}
                    value={sampleMemberNumber}
                    onChange={(e) => setSampleMemberNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="grab-input font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* Avatar presets + upload */}
              <div className="flex flex-wrap items-center justify-between gap-2 grab-well p-3">
                <div className="flex items-center gap-2">
                  {GRAB_LOCAL_AVATAR_PRESETS.map((preset) => {
                    const active = sampleAvatarUrl === preset.url;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSampleAvatarUrl(preset.url)}
                        className={`relative w-10 h-10 rounded-lg border overflow-hidden cursor-pointer ${
                          active ? 'border-[#DC2626] ring-1 ring-[#DC2626]' : 'border-white/[0.1]'
                        }`}
                      >
                        <img src={preset.url} alt={preset.nameEn} className="w-full h-full object-cover" />
                        {active && (
                          <span className="absolute top-0.5 end-0.5 w-3.5 h-3.5 rounded-full bg-[#B91C1C] text-white flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <label className="grab-btn-secondary grab-btn-sm cursor-pointer">
                  <Upload className="w-3 h-3 text-[#F87171]" />
                  <span>{bi(language, 'رفع صورة للمعاينة', 'Upload Preview Avatar')}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') setSampleAvatarUrl(reader.result);
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
              </div>

              {/* Discord Channel Message + Graffiti Welcome Card Mockup */}
              <div className="rounded-xl border border-white/[0.09] bg-[#1E1F22] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <img
                      src={GRAB_ASSETS.logo}
                      alt="Ghrab Bot"
                      className="w-7 h-7 rounded-full object-cover border border-white/15"
                    />
                    <span className="font-bold text-[#FFFFFF]">Ghrab</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#5865F2] text-[10px] font-bold text-white">APP</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#949BA4]" dir="ltr">
                    #{welcomeChannelName}
                  </span>
                </div>

                <p className="text-xs text-[#DBDEE1] leading-relaxed whitespace-pre-wrap">
                  {renderedChannelWelcome}
                </p>

                <div className="rounded-lg overflow-hidden border border-white/[0.08] bg-[#08080A]">
                  {animatedGifEnabled ? (
                    <WelcomeCardCanvas
                      language={language}
                      username={sampleMember || 'Ghrab Member'}
                      memberNumber={sampleMemberNumber}
                      headline={welcomeHeadline}
                      joinDate={new Date().toISOString().slice(0, 10)}
                      avatarUrl={sampleAvatarUrl}
                      inviterName={sampleInviter.trim() || undefined}
                      animationStyle={animationStyle}
                    />
                  ) : (
                    <div className="p-3 space-y-2">
                      <img
                        src={`/api/welcome/gif?${downloadParams.toString()}`}
                        alt={bi(language, 'معاينة بطاقة الترحيب الثابتة', 'Static Graffiti Welcome Card Preview')}
                        className="w-full h-auto rounded-lg border border-white/[0.08]"
                      />
                      <div className="text-[11px] text-[#8E8E98] text-center">
                        {bi(language, 'وضع البطاقة الثابتة بطابع الجرافيتي (Static Graffiti Card)', 'Static Graffiti Card Mode')}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Welcome DM Preview */}
              {welcomeDmEnabled && (
                <div className="rounded-xl border border-[#DC2626]/30 bg-[#14141A] p-4 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[#9A9AA6]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#FFFFFF]">
                      <MessageSquare className="w-3.5 h-3.5 text-[#F87171]" />
                      <span>{bi(language, 'معاينة رسالة الخاص (DM)', 'Direct Message Preview')}</span>
                    </span>
                    <span className="font-mono">DM</span>
                  </div>
                  <div className="text-xs font-bold text-[#FFFFFF]">𖤍・{welcomeDmTitle}</div>
                  <p className="text-xs text-[#D4D4D8] leading-relaxed whitespace-pre-wrap">
                    {renderedDmWelcome}
                  </p>
                </div>
              )}
            </div>
          </Panel>

          {/* Recent Dispatches Log */}
          <Panel
            title={bi(language, 'سجل الترحيبات الأخيرة', 'Recent Welcome Dispatches')}
            icon={CheckCircle2}
            action={
              welcomeStats ? (
                <span className="text-xs font-mono text-[#8E8E98]" dir="ltr">
                  {welcomeStats.totalDispatches} total · {welcomeStats.liveDiscordSent} live
                </span>
              ) : undefined
            }
            noPadding
          >
            {welcomeDispatches.length === 0 ? (
              <EmptyState
                icon={Film}
                title={bi(language, 'لا توجد ترحيبات مسجّلة بعد', 'No welcome dispatches recorded yet')}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="grab-table">
                  <thead>
                    <tr>
                      <th className="text-start">{bi(language, 'العضو', 'Member')}</th>
                      <th className="text-start">{bi(language, 'القناة', 'Channel')}</th>
                      <th className="text-start">{bi(language, 'الوضع', 'Mode')}</th>
                      <th className="text-end">{bi(language, 'التاريخ', 'Date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {welcomeDispatches.slice(0, 8).map((d) => (
                      <tr key={d.id}>
                        <td>
                          <div className="text-xs font-semibold text-[#FFFFFF]">{d.username}</div>
                          <div className="text-[11px] font-mono text-[#71717A]" dir="ltr">
                            #{d.memberNumber} · {d.frameCount > 1 ? 'GIF' : 'Static'}
                          </div>
                        </td>
                        <td className="text-xs font-mono text-[#A1A1AA]" dir="ltr">
                          {d.channelName}
                        </td>
                        <td className="text-xs">
                          <span
                            className={`graffiti-badge ${
                              d.status === 'sent'
                                ? 'graffiti-badge-emerald'
                                : d.status === 'failed'
                                  ? ''
                                  : 'graffiti-badge-amber'
                            }`}
                          >
                            {d.status === 'sent'
                              ? bi(language, 'أُرسل للديسكورد', 'Sent Live')
                              : d.status === 'rendered'
                                ? bi(language, 'اختبار', 'Preview')
                                : d.status}
                          </span>
                        </td>
                        <td className="text-end text-[11px] font-mono text-[#71717A] tabular-nums" dir="ltr">
                          {new Date(d.createdAt).toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
};
