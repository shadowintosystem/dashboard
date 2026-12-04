import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Gift,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  Terminal,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS, type BannerFocalPosition } from '../lib/assets';
import { BannerPicker } from '../components/BannerPicker';
import { ComponentsV2Preview } from '../components/ComponentsV2Preview';
import { EmptyState, KpiCard, PageBanner, Panel, SkeletonCards } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface GiveawayEntry {
  userId: string | null;
  discordUserId: string;
  username: string;
  enteredAt: string;
}

interface GiveawayWinner {
  discordUserId: string;
  username: string;
}

interface GiveawayItem {
  id: string;
  prize: string;
  description: string;
  channelName: string;
  reactionEmoji: string;
  winnersCount: number;
  bannerUrl: string | null;
  bannerPosition: BannerFocalPosition;
  status: 'active' | 'ended' | 'cancelled';
  endsAt: string;
  hostId: string;
  hostName: string;
  winners: GiveawayWinner[];
  createdAt: string;
  endedAt: string | null;
  remaining: {
    expired: boolean;
    totalSeconds: number;
    labelEn: string;
    labelAr: string;
  };
  entriesCount: number;
  hasReacted: boolean;
  entries: GiveawayEntry[];
}

interface GiveawaysPageProps {
  language: Language;
  refreshSignal: number;
  canManage?: boolean;
  canEnter?: boolean;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const EMOJI_CHOICES = ['🎉', '🔥', '💎', '🎁', '🏆'];

const DURATION_PRESETS = [
  { minutes: 30, ar: '30 دقيقة', en: '30m' },
  { minutes: 60, ar: 'ساعة واحدة', en: '1h' },
  { minutes: 360, ar: '6 ساعات', en: '6h' },
  { minutes: 1440, ar: '24 ساعة', en: '24h' },
  { minutes: 4320, ar: '3 أيام', en: '3d' },
];

const POSITION_CLASS: Record<BannerFocalPosition, string> = {
  top: 'object-top',
  center: 'object-center',
  bottom: 'object-bottom',
};

export const GiveawaysPage: React.FC<GiveawaysPageProps> = ({
  language,
  refreshSignal,
  canManage = true,
  canEnter = true,
  onNotify,
}) => {
  const [giveaways, setGiveaways] = useState<GiveawayItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Create form state
  const [prize, setPrize] = useState('');
  const [description, setDescription] = useState('');
  const [channelName, setChannelName] = useState('𖤍・announcements');
  const [reactionEmoji, setReactionEmoji] = useState('🎉');
  const [winnersCount, setWinnersCount] = useState(1);
  const [durationMinutes, setDurationMinutes] = useState(1440);
  const [bannerUrl, setBannerUrl] = useState<string | null>(GRAB_ASSETS.giveawayBanner);
  const [bannerPosition, setBannerPosition] = useState<BannerFocalPosition>('center');

  // Inline banner editor for existing giveaways
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [editBannerUrl, setEditBannerUrl] = useState<string | null>(null);
  const [editBannerPos, setEditBannerPos] = useState<BannerFocalPosition>('center');
  const [savingBanner, setSavingBanner] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<{ giveaways: GiveawayItem[] }>('/api/giveaways');
      setGiveaways(res.giveaways);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل قائمة الجيفاوي.', 'Failed to load giveaways.')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const stats = useMemo(() => {
    const active = giveaways.filter((g) => g.status === 'active').length;
    const totalEntries = giveaways.reduce((acc, g) => acc + g.entriesCount, 0);
    const totalWinners = giveaways.reduce((acc, g) => acc + g.winners.length, 0);
    return { active, totalEntries, totalWinners };
  }, [giveaways]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prize.trim()) {
      onNotify('error', bi(language, 'يرجى كتابة اسم الجائزة.', 'Please enter a giveaway prize.'));
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/giveaways', {
        method: 'POST',
        body: {
          prize: prize.trim(),
          description:
            description.trim() ||
            bi(
              language,
              `اضغط على الرياكت ${reactionEmoji} للدخول في السحب التلقائي العادل!`,
              `React with ${reactionEmoji} to enter the automated giveaway draw!`
            ),
          channelName: channelName.trim() || '𖤍・announcements',
          reactionEmoji,
          winnersCount,
          durationMinutes,
          bannerUrl,
          bannerPosition,
        },
      });
      setPrize('');
      setDescription('');
      onNotify(
        'success',
        bi(
          language,
          'تم إطلاق الجيفاوي بالبانر المخصص وتفعيل الدخول بالرياكت!',
          'Giveaway launched with custom banner and reaction entry!'
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(
              language,
              'تعذر إطلاق الجيفاوي. تأكد من صلاحية إدارة الجيفاوي.',
              'Failed to create giveaway.'
            )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openBannerEditor = (gw: GiveawayItem) => {
    setEditingBannerId(gw.id);
    setEditBannerUrl(gw.bannerUrl ?? GRAB_ASSETS.giveawayBanner);
    setEditBannerPos(gw.bannerPosition || 'center');
  };

  const handleSaveCardBanner = async (gwId: string) => {
    setSavingBanner(true);
    try {
      await apiRequest(`/api/giveaways/${gwId}/banner`, {
        method: 'PATCH',
        body: {
          bannerUrl: editBannerUrl,
          bannerPosition: editBannerPos,
        },
      });
      setEditingBannerId(null);
      onNotify(
        'success',
        bi(language, 'تم تحديث صورة بانر الجيفاوي بنجاح.', 'Giveaway banner updated.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحديث صورة الجيفاوي.', 'Failed to update giveaway banner.')
      );
    } finally {
      setSavingBanner(false);
    }
  };

  const handleToggleReact = async (gw: GiveawayItem) => {
    if (!canEnter) {
      onNotify(
        'error',
        bi(
          language,
          'رتبتك لا تملك صلاحية الدخول في الجيفاوي.',
          'Your role does not have permission to enter giveaways.'
        )
      );
      return;
    }
    try {
      const res = await apiRequest<{ entered: boolean }>(`/api/giveaways/${gw.id}/react`, {
        method: 'POST',
      });
      onNotify(
        'success',
        res.entered
          ? bi(
              language,
              `تم تسجيل دخولك بالرياكت ${gw.reactionEmoji} في سحب "${gw.prize}".`,
              `Entered "${gw.prize}" with ${gw.reactionEmoji}.`
            )
          : bi(
              language,
              `تم سحب مشاركتك من "${gw.prize}".`,
              `Removed reaction entry from "${gw.prize}".`
            )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تسجيل مشاركتك في السحب.', 'Could not toggle giveaway entry.')
      );
    }
  };

  const handleDraw = async (gw: GiveawayItem, mode: 'end' | 'reroll') => {
    try {
      const res = await apiRequest<{ winners: GiveawayWinner[] }>(`/api/giveaways/${gw.id}/draw`, {
        method: 'POST',
        body: { mode },
      });
      const names = res.winners.map((w) => w.username).join('، ');
      onNotify(
        'success',
        mode === 'reroll'
          ? bi(language, `تمت إعادة السحب! الفائز الجديد: ${names}`, `Rerolled! New winner: ${names}`)
          : bi(language, `انتهى السحب! الفائز: ${names}`, `Giveaway drawn! Winner: ${names}`)
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(
              language,
              'تعذر إجراء السحب. يتطلب صلاحية إدارة الجيفاوي.',
              'Failed to draw winners.'
            )
      );
    }
  };

  const previewTitle = prize.trim()
    ? `${reactionEmoji} ${prize.trim()}`
    : bi(
        language,
        `${reactionEmoji} اشتراك Discord Nitro شهري — جيفاوي غراب`,
        `${reactionEmoji} Discord Nitro Monthly — Ghrab Giveaway`
      );

  const previewBody = `${
    description.trim() ||
    bi(
      language,
      `اضغط على الرياكت ${reactionEmoji} بالأسفل للدخول التلقائي في السحب العادل!`,
      `React with ${reactionEmoji} below to enter the automated draw!`
    )
  }\n\n${bi(language, 'عدد الفائزين:', 'Winners:')} ${winnersCount} · ${bi(
    language,
    'المدة:',
    'Duration:'
  )} ${DURATION_PRESETS.find((d) => d.minutes === durationMinutes)?.[language === 'ar' ? 'ar' : 'en'] || `${durationMinutes}m`}`;

  return (
    <div className="space-y-6">
      <PageBanner
        imageSrc={GRAB_ASSETS.giveawayBanner}
        imageAlt={bi(language, 'بانر سحوبات وجيفاوي مجتمع غراب', 'Ghrab Giveaways Brand Banner')}
        language={language}
        icon={Gift}
        meta={bi(language, 'براند كيت غراب · سحوبات ديسكورد بالرياكت', 'GHRAB BRAND KIT · REACTION GIVEAWAYS')}
        title={bi(
          language,
          'إدارة سحوبات الجيفاوي وتخصيص صور البانر',
          'Giveaway Campaigns & Custom Banner Studio'
        )}
        subtitle={bi(
          language,
          'أطلق سحوبات مخصصة ببانرات غراب أو صورك الخاصة، مع تحكم كامل بصورة كل رسالة جيفاوي وسحب عشوائي مشفّر.',
          'Launch reaction giveaways with Ghrab Brand Kit banners or local uploads, with full per-message banner control.'
        )}
        action={
          <div
            className="text-xs font-mono bg-[#0B0B0F]/90 border border-white/[0.1] rounded-lg px-3.5 py-2 text-[#E4E4E9]"
            dir="ltr"
          >
            /giveaway start · end · reroll
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={bi(language, 'السحوبات النشطة الآن', 'Active Giveaways')}
          value={stats.active}
          subtext={bi(language, 'سحب تلقائي عند انتهاء المؤقت', 'Auto-draw on timer expiry')}
          icon={Gift}
          accent={stats.active > 0 ? 'emerald' : 'default'}
        />
        <KpiCard
          label={bi(language, 'إجمالي تفاعلات الدخول', 'Total Reaction Entries')}
          value={stats.totalEntries.toLocaleString()}
          subtext={bi(language, 'يُحسب عبر رياكت ديسكورد واللوحة', 'Synced from Discord reactions')}
          icon={Users}
        />
        <KpiCard
          label={bi(language, 'الفائزون المختارون', 'Winners Drawn')}
          value={stats.totalWinners.toLocaleString()}
          subtext={bi(language, 'سحب عشوائي مشفّر (Fisher-Yates)', 'Crypto-random unbiased draw')}
          icon={Trophy}
          accent="crimson"
        />
        <KpiCard
          label={bi(language, 'أمر البوت في ديسكورد', 'Discord Bot Command')}
          value="/giveaway"
          subtext="start · end · reroll · list"
          icon={Terminal}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Launch Giveaway + Banner Control + Live Discord Components V2 Preview */}
        {canManage && (
          <div className="lg:col-span-5 space-y-6">
            <Panel
              title={bi(language, 'إطلاق جيفاوي جديد بالرياكت', 'Launch Reaction Giveaway')}
              subtitle={bi(
                language,
                'خصّص الجائزة، المدة، ورمز الرياكت مع معاينة فورية لرسالة ديسكورد.',
                'Configure prize, timer, reaction emoji, and banner with live Discord preview.'
              )}
              icon={Sparkles}
            >
              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <label htmlFor="gw-prize" className="grab-label">
                    {bi(language, 'اسم الجائزة', 'Giveaway Prize')}
                  </label>
                  <input
                    id="gw-prize"
                    type="text"
                    required
                    value={prize}
                    onChange={(e) => setPrize(e.target.value)}
                    placeholder={bi(
                      language,
                      'مثال: اشتراك Discord Nitro لمدة شهر',
                      'e.g. Discord Nitro Monthly'
                    )}
                    className="grab-input"
                  />
                </div>

                <div>
                  <label htmlFor="gw-desc" className="grab-label">
                    {bi(language, 'تفاصيل وشروط السحب', 'Description & Rules')}
                  </label>
                  <textarea
                    id="gw-desc"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={bi(
                      language,
                      'اضغط على الرياكت للدخول في السحب التلقائي...',
                      'React below to enter the automated draw...'
                    )}
                    className="grab-textarea"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="gw-channel" className="grab-label">
                      {bi(language, 'قناة النشر', 'Target Channel')}
                    </label>
                    <input
                      id="gw-channel"
                      type="text"
                      dir="ltr"
                      value={channelName}
                      onChange={(e) => setChannelName(e.target.value)}
                      className="grab-input font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="gw-winners" className="grab-label">
                      {bi(language, 'عدد الفائزين', 'Winners Count')}
                    </label>
                    <input
                      id="gw-winners"
                      type="number"
                      min={1}
                      max={10}
                      value={winnersCount}
                      onChange={(e) =>
                        setWinnersCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                      }
                      className="grab-input font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="grab-label">
                      {bi(language, 'رمز الرياكت للدخول', 'Entry Reaction Emoji')}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {EMOJI_CHOICES.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setReactionEmoji(em)}
                          className={`w-9 h-9 rounded-lg border text-base flex items-center justify-center transition-all cursor-pointer ${
                            reactionEmoji === em
                              ? 'bg-[#B91C1C]/20 border-[#DC2626] shadow-sm'
                              : 'bg-[#0B0B0F] border-white/[0.08] hover:border-white/[0.18]'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="gw-duration" className="grab-label">
                      {bi(language, 'مدة السحب', 'Duration')}
                    </label>
                    <select
                      id="gw-duration"
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Number(e.target.value))}
                      className="grab-select"
                    >
                      {DURATION_PRESETS.map((p) => (
                        <option key={p.minutes} value={p.minutes}>
                          {language === 'ar' ? p.ar : p.en}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <BannerPicker
                  language={language}
                  value={bannerUrl}
                  position={bannerPosition}
                  defaultBanner={GRAB_ASSETS.giveawayBanner}
                  onChange={(url, pos) => {
                    setBannerUrl(url);
                    setBannerPosition(pos);
                  }}
                  onNotify={onNotify}
                />

                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="launch-giveaway-btn"
                  className="grab-btn-primary w-full py-2.5"
                >
                  {submitting
                    ? bi(language, 'جارٍ إطلاق الجيفاوي...', 'Launching Giveaway...')
                    : bi(language, 'إطلاق الجيفاوي وتفعيل الرياكت', 'Launch Reaction Giveaway')}
                </button>
              </form>
            </Panel>

            <ComponentsV2Preview
              channelName={`# ${channelName || '𖤍・announcements'}`}
              title={previewTitle}
              body={previewBody}
              bannerUrl={bannerUrl}
              bannerPosition={bannerPosition}
              buttons={[
                {
                  label: `${reactionEmoji} ${bi(language, 'تفاعل للدخول في السحب', 'React to Enter')}`,
                  style: 'primary',
                },
              ]}
              footer={bi(
                language,
                'نظام السحوبات التلقائي في غراب · يلتقط تفاعلات ديسكورد لحظياً عبر /giveaway',
                'Ghrab Automated Giveaways · Tracks Discord message reactions live via /giveaway'
              )}
            />
          </div>
        )}

        {/* Right: Active & Completed Giveaways */}
        <div className={`${canManage ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#F4F4F6] font-display">
              {bi(
                language,
                `السحوبات المسجلة (${giveaways.length})`,
                `Server Giveaways (${giveaways.length})`
              )}
            </h2>
            <button type="button" onClick={load} className="grab-btn-secondary grab-btn-sm">
              <RefreshCw className="w-3.5 h-3.5" />
              {bi(language, 'تحديث', 'Refresh')}
            </button>
          </div>

          {loading ? (
            <SkeletonCards count={2} cols="grid-cols-1" />
          ) : giveaways.length === 0 ? (
            <div className="grab-surface">
              <EmptyState
                icon={Gift}
                title={bi(language, 'لا توجد سحوبات جيفاوي بعد', 'No giveaways yet')}
                description={bi(
                  language,
                  'أطلق أول سحب بالرياكت من النموذج الجانبي أو عبر أمر /giveaway في ديسكورد.',
                  'Launch your first reaction giveaway from the composer or using /giveaway in Discord.'
                )}
              />
            </div>
          ) : (
            giveaways.map((gw) => {
              const isActive = gw.status === 'active';
              const isEditingBanner = editingBannerId === gw.id;
              return (
                <article
                  key={gw.id}
                  data-testid={`giveaway-card-${gw.id}`}
                  className="grab-surface overflow-hidden"
                >
                  <div
                    className={`h-[2px] w-full ${
                      isActive
                        ? 'bg-gradient-to-r from-[#B91C1C] via-[#DC2626] to-[#B91C1C]'
                        : 'bg-white/[0.06]'
                    }`}
                  />

                  {gw.bannerUrl && (
                    <div className="relative h-36 w-full overflow-hidden border-b border-white/[0.06] bg-[#08080A]">
                      <img
                        src={gw.bannerUrl}
                        alt={gw.prize}
                        className={`w-full h-full object-cover ${POSITION_CLASS[gw.bannerPosition] ?? 'object-center'}`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#121217] via-transparent to-transparent" />
                    </div>
                  )}

                  <div className="p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">{gw.reactionEmoji}</span>
                          <h3 className="text-base font-semibold text-[#F4F4F6] font-display">
                            {gw.prize}
                          </h3>
                        </div>
                        <p className="text-xs text-[#9A9AA6] leading-relaxed">{gw.description}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#71717A] pt-1">
                          <span dir="ltr" className="font-mono">
                            #{gw.channelName}
                          </span>
                          <span>·</span>
                          <span>
                            {bi(language, 'المنظّم:', 'Host:')}{' '}
                            <strong className="text-[#D4D4D8] font-medium">{gw.hostName}</strong>
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {bi(language, `${gw.winnersCount} فائز`, `${gw.winnersCount} winner(s)`)}
                          </span>
                        </div>
                      </div>

                      <div className="text-end shrink-0">
                        <div
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            isActive ? 'text-[#34D399]' : 'text-[#8E8E98]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isActive ? 'bg-[#34D399]' : 'bg-[#71717A]'
                            }`}
                          />
                          <span>
                            {isActive
                              ? bi(language, 'نشط — متاح للتفاعل', 'Active — Open')
                              : bi(language, 'منتهٍ — تم السحب', 'Ended — Drawn')}
                          </span>
                        </div>
                        <div className="flex items-center justify-end gap-1 text-[11px] font-mono text-[#8E8E98] mt-1 tabular-nums">
                          <Clock className="w-3 h-3 text-[#6B6B76]" />
                          <span>
                            {isActive
                              ? language === 'ar'
                                ? gw.remaining.labelAr
                                : gw.remaining.labelEn
                              : gw.endedAt
                                ? new Date(gw.endedAt).toLocaleDateString(
                                    language === 'ar' ? 'ar-SA' : undefined
                                  )
                                : '—'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Inline Banner Editor Panel */}
                    {isEditingBanner && canManage && (
                      <div className="space-y-3 pt-3 border-t border-white/[0.065]">
                        <BannerPicker
                          language={language}
                          compact
                          value={editBannerUrl}
                          position={editBannerPos}
                          defaultBanner={GRAB_ASSETS.giveawayBanner}
                          onChange={(url, pos) => {
                            setEditBannerUrl(url);
                            setEditBannerPos(pos);
                          }}
                          onNotify={onNotify}
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBannerId(null)}
                            className="grab-btn-ghost grab-btn-sm"
                          >
                            <X className="w-3.5 h-3.5" />
                            {bi(language, 'إلغاء', 'Cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={savingBanner}
                            data-testid="save-giveaway-banner-btn"
                            onClick={() => handleSaveCardBanner(gw.id)}
                            className="grab-btn-primary grab-btn-sm"
                          >
                            {savingBanner
                              ? bi(language, 'جارٍ الحفظ...', 'Saving...')
                              : bi(language, 'حفظ الصورة الجديدة', 'Save Banner')}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Winners Banner if Ended */}
                    {gw.winners.length > 0 && (
                      <div className="p-3.5 rounded-lg bg-[#B91C1C]/[0.08] border border-[#DC2626]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-[#F4F4F6]">
                          <Trophy className="w-4 h-4 text-[#F87171] shrink-0" />
                          <span>
                            {bi(language, 'الفائز بالسحب:', 'Winner(s):')}{' '}
                            <strong className="text-[#FCA5A5]">
                              {gw.winners.map((w) => w.username).join(' · ')}
                            </strong>
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-[#9A9AA6] tabular-nums">
                          {bi(
                            language,
                            `من أصل ${gw.entriesCount} مشارك`,
                            `from ${gw.entriesCount} entries`
                          )}
                        </span>
                      </div>
                    )}

                    {/* Action Bar: Reaction Button + Change Banner + Draw / Reroll */}
                    <div className="pt-3.5 border-t border-white/[0.065] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={!isActive || !canEnter}
                          title={
                            !canEnter
                              ? bi(
                                  language,
                                  'دخول السحب غير مفعل لرتبتك',
                                  'Entering giveaways is disabled for your role'
                                )
                              : undefined
                          }
                          onClick={() => handleToggleReact(gw)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all disabled:opacity-50 cursor-pointer ${
                            gw.hasReacted
                              ? 'bg-[#B91C1C]/20 border-[#DC2626]/70 text-[#F4F4F6]'
                              : 'bg-[#0B0B0F] hover:bg-white/[0.05] border-white/[0.1] text-[#E4E4E9]'
                          }`}
                        >
                          <span>{gw.reactionEmoji}</span>
                          <span className="font-mono tabular-nums font-semibold">
                            {gw.entriesCount}
                          </span>
                          <span className="text-[#9A9AA6]">
                            {gw.hasReacted
                              ? bi(language, 'تم دخولك', 'Entered')
                              : bi(language, 'تفاعل للدخول', 'React to Enter')}
                          </span>
                        </button>

                        {gw.entries.length > 0 && (
                          <span className="text-[11px] text-[#71717A] truncate max-w-[200px] hidden sm:inline">
                            {gw.entries
                              .slice(0, 3)
                              .map((e) => e.username)
                              .join('، ')}
                            {gw.entries.length > 3 ? ` +${gw.entries.length - 3}` : ''}
                          </span>
                        )}
                      </div>

                      {canManage && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid={`edit-giveaway-banner-${gw.id}`}
                            onClick={() =>
                              isEditingBanner ? setEditingBannerId(null) : openBannerEditor(gw)
                            }
                            className="grab-btn-secondary grab-btn-sm"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-[#F87171]" />
                            {gw.bannerUrl
                              ? bi(language, 'تغيير الصورة', 'Change Banner')
                              : bi(language, 'إضافة صورة', 'Add Banner')}
                          </button>

                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => handleDraw(gw, 'end')}
                              className="grab-btn-primary grab-btn-sm"
                            >
                              {bi(language, 'سحب الفائزين الآن', 'Draw Winners Now')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDraw(gw, 'reroll')}
                              className="grab-btn-secondary grab-btn-sm"
                            >
                              {bi(language, 'إعادة السحب (Reroll)', 'Reroll Winner')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
