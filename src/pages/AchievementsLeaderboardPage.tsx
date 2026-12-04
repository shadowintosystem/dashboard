import React, { useEffect, useState } from 'react';
import { Award, Edit3, Gift, Plus, Trash2, Trophy, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  BADGE_RARITY_LIST,
  getRarityLabel,
  getRarityVisual,
  normalizeFrontendRarity,
  type BadgeRarityKey,
} from '../lib/rarities';
import { Sculpture3DStage } from '../components/Sculpture3DStage';
import { EmptyState, Panel, SegmentedControl, ToggleSwitch } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface HolderRow {
  userId: string;
  displayName: string;
  username: string;
  unlockedAt: string;
}

interface AchievementRow {
  id: string;
  name: string;
  name_ar: string;
  description: string;
  description_ar: string;
  icon?: string;
  category: string;
  rarity: string;
  requirement_type: string;
  requirement_value: number;
  xp_reward: number;
  enabled: number;
  unlockedCount: number;
  holders?: HolderRow[];
  awardedUsers?: HolderRow[];
}

interface MemberPick {
  id: string;
  displayName: string;
  username: string;
  isBot?: boolean;
}

interface RankingRow {
  rank: number;
  id: string;
  displayName: string;
  username: string;
  level: number;
  periodStudyMinutes: number;
  periodXp: number;
  streakDays: number;
  communityScore: number;
  achievementsCount: number;
}

interface AchievementsLeaderboardPageProps {
  mode: 'achievements' | 'leaderboards';
  language: Language;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const MEDAL_ICONS = ['🏅', '🏆', '👑', '🦅', '🔥', '⚡', '💎', '🛡️', '⭐', '🎖️'];

export const AchievementsLeaderboardPage: React.FC<AchievementsLeaderboardPageProps> = ({
  mode,
  language,
  onNotify,
}) => {
  const [achievements, setAchievements] = useState<AchievementRow[]>([]);
  const [members, setMembers] = useState<MemberPick[]>([]);
  const [rankings, setRankings] = useState<RankingRow[]>([]);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [metric, setMetric] = useState<'study' | 'xp' | 'consistency' | 'community' | 'achievements'>('study');

  // Create / Edit custom medal state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [icon, setIcon] = useState('🏅');
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'study' | 'consistency' | 'community' | 'coding' | 'events'>('community');
  const [rarity, setRarity] = useState<BadgeRarityKey>('rare');
  const [xpReward, setXpReward] = useState(150);

  // Award medal state
  const [awardTargetByMedal, setAwardTargetByMedal] = useState<Record<string, string>>({});
  const [sendDmOnAward, setSendDmOnAward] = useState(true);

  const resetForm = () => {
    setEditingId(null);
    setIcon('🏅');
    setName('');
    setNameAr('');
    setDescription('');
    setCategory('community');
    setRarity('rare');
    setXpReward(150);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (ach: AchievementRow) => {
    setEditingId(ach.id);
    setIcon(ach.icon || '🏅');
    setName(ach.name);
    setNameAr(ach.name_ar || ach.name);
    setDescription(ach.description_ar || ach.description);
    const validCat = ['study', 'consistency', 'community', 'coding', 'events'].includes(ach.category)
      ? (ach.category as typeof category)
      : 'community';
    setCategory(validCat);
    setRarity(normalizeFrontendRarity(ach.rarity));
    setXpReward(Number(ach.xp_reward || 0));
    setShowForm(true);
  };

  const loadAchievements = async () => {
    try {
      const [achRes, memRes] = await Promise.all([
        apiRequest<{ achievements: AchievementRow[] }>('/api/achievements'),
        apiRequest<{ members: MemberPick[] }>('/api/members').catch(() => ({ members: [] })),
      ]);
      setAchievements(achRes.achievements);
      setMembers(memRes.members.filter((m) => !m.isBot));
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحميل الأوسمة.', 'Failed to load medals.')
      );
    }
  };

  const loadLeaderboards = async () => {
    try {
      const res = await apiRequest<{ rankings: RankingRow[] }>(
        `/api/leaderboards?period=${period}&metric=${metric}`
      );
      setRankings(res.rankings);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحميل لوحة الصدارة.', 'Failed to load leaderboard.')
      );
    }
  };

  useEffect(() => {
    if (mode === 'achievements') void loadAchievements();
    else void loadLeaderboards();
  }, [mode, period, metric]);

  const handleSaveMedal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      if (editingId) {
        await apiRequest(`/api/achievements/${editingId}`, {
          method: 'PATCH',
          body: {
            name: name.trim(),
            nameAr: nameAr.trim() || name.trim(),
            description: description.trim() || name.trim(),
            descriptionAr: description.trim() || nameAr.trim() || name.trim(),
            icon,
            category,
            rarity,
            xpReward,
          },
        });
        onNotify('success', bi(language, 'تم تحديث الوسام ودرجة ندرته بنجاح.', 'Medal & rarity updated.'));
      } else {
        await apiRequest('/api/achievements', {
          method: 'POST',
          body: {
            name: name.trim(),
            nameAr: nameAr.trim() || name.trim(),
            description: description.trim() || name.trim(),
            descriptionAr: description.trim() || nameAr.trim() || name.trim(),
            icon,
            category,
            rarity,
            requirementType: 'manual_award',
            requirementValue: 1,
            xpReward,
          },
        });
        onNotify('success', bi(language, 'تم إنشاء الوسام بنجاح.', 'Custom medal created.'));
      }
      resetForm();
      setShowForm(false);
      await loadAchievements();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر حفظ الوسام.', 'Could not save medal.')
      );
    }
  };

  const handleToggle = async (ach: AchievementRow) => {
    try {
      await apiRequest(`/api/achievements/${ach.id}`, {
        method: 'PATCH',
        body: { enabled: !ach.enabled },
      });
      await loadAchievements();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذّر التحديث.', 'Update failed.')
      );
    }
  };

  const handleDeleteMedal = async (ach: AchievementRow) => {
    try {
      await apiRequest(`/api/achievements/${ach.id}`, { method: 'DELETE' });
      onNotify('info', bi(language, 'تم حذف الوسام.', 'Medal deleted.'));
      await loadAchievements();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذّر حذف الوسام.', 'Delete failed.')
      );
    }
  };

  const handleAward = async (medalId: string) => {
    const userId = awardTargetByMedal[medalId] || members[0]?.id;
    if (!userId) {
      onNotify('error', bi(language, 'اختر عضواً لمنحه الوسام.', 'Select a member to award.'));
      return;
    }
    try {
      await apiRequest(`/api/achievements/${medalId}/award`, {
        method: 'POST',
        body: { userId, sendDm: sendDmOnAward },
      });
      onNotify('success', bi(language, 'تم منح الوسام للعضو بنجاح.', 'Medal awarded to member.'));
      await loadAchievements();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذّر منح الوسام.', 'Could not award medal.')
      );
    }
  };

  const handleRevoke = async (medalId: string, userId: string) => {
    try {
      await apiRequest(`/api/achievements/${medalId}/award/${userId}`, { method: 'DELETE' });
      onNotify('info', bi(language, 'تم سحب الوسام من العضو.', 'Medal revoked.'));
      await loadAchievements();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذّر سحب الوسام.', 'Could not revoke medal.')
      );
    }
  };

  if (mode === 'leaderboards') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <SegmentedControl
            value={period}
            onChange={setPeriod}
            options={[
              { id: 'daily', label: bi(language, 'يومي', 'Daily') },
              { id: 'weekly', label: bi(language, 'أسبوعي', 'Weekly') },
              { id: 'monthly', label: bi(language, 'شهري', 'Monthly') },
            ]}
          />
          <SegmentedControl
            value={metric}
            onChange={setMetric}
            options={[
              { id: 'study', label: bi(language, 'ساعات الدراسة', 'Study Hours') },
              { id: 'consistency', label: bi(language, 'الاستمرارية', 'Consistency') },
              { id: 'xp', label: bi(language, 'نقاط الخبرة', 'XP') },
              { id: 'community', label: bi(language, 'المشاركة', 'Participation') },
              { id: 'achievements', label: bi(language, 'الأوسمة', 'Medals') },
            ]}
          />
        </div>

        <Panel
          title={bi(language, 'لوحة الصدارة', 'Community Leaderboard')}
          icon={Trophy}
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="grab-table">
              <thead>
                <tr>
                  <th>{bi(language, 'الترتيب', 'Rank')}</th>
                  <th>{bi(language, 'العضو', 'Member')}</th>
                  <th className="text-end">{bi(language, 'وقت الدراسة', 'Study Time')}</th>
                  <th className="text-end">{bi(language, 'السلسلة', 'Streak')}</th>
                  <th className="text-end">{bi(language, 'الخبرة', 'XP')}</th>
                  <th className="text-end">{bi(language, 'الأوسمة', 'Medals')}</th>
                </tr>
              </thead>
              <tbody>
                {rankings.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        icon={Trophy}
                        title={bi(language, 'لا توجد بيانات ترتيب بعد', 'No rankings available yet')}
                      />
                    </td>
                  </tr>
                ) : (
                  rankings.map((row) => (
                    <tr key={row.id}>
                      <td className="font-mono tabular-nums font-bold">
                        <span className={row.rank <= 3 ? 'text-[#F87171]' : 'text-[#71717A]'}>
                          #{String(row.rank).padStart(2, '0')}
                        </span>
                      </td>
                      <td>
                        <div className="font-medium text-[#FFFFFF] flex items-center gap-2">
                          {row.rank === 1 && <Trophy className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />}
                          <span>{row.displayName}</span>
                        </div>
                        <div className="text-xs text-[#71717A]">
                          <span dir="ltr" className="inline-block font-mono">@{row.username}</span> ·{' '}
                          {bi(language, `المستوى ${row.level}`, `Level ${row.level}`)}
                        </div>
                      </td>
                      <td className="text-end font-mono tabular-nums text-xs text-[#FFFFFF]">
                        {(row.periodStudyMinutes / 60).toFixed(1)}h
                      </td>
                      <td className="text-end font-mono tabular-nums text-xs text-[#9A9AA6]">
                        {row.streakDays}d
                      </td>
                      <td className="text-end font-mono tabular-nums text-xs text-[#9A9AA6]">
                        {row.periodXp.toLocaleString()}
                      </td>
                      <td className="text-end font-mono tabular-nums text-xs text-[#9A9AA6]">
                        {row.achievementsCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="medals-studio-page">
      {/* 3D Medal Crest Hero */}
      <section className="relative rounded-xl overflow-hidden border border-white/[0.09] bg-[#0B0B10] p-6 grid grid-cols-1 lg:grid-cols-12 items-center gap-6">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="graffiti-badge graffiti-badge-amber">
              {bi(language, `${achievements.length} وسام مخصّص`, `${achievements.length} Custom Medals`)}
            </span>
            {BADGE_RARITY_LIST.map((r) => (
              <span
                key={r.id}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${r.badgeClass}`}
              >
                <span>{r.symbol}</span>
                <span>{language === 'ar' ? r.labelAr : r.labelEn}</span>
              </span>
            ))}
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
            {bi(language, 'صانع الأوسمة ونظام الندرة', 'Medals Creator & Rarity Tiers')}
          </h2>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              data-testid="medal-new-btn"
              onClick={() => (showForm && !editingId ? setShowForm(false) : openCreateForm())}
              className="graffiti-btn h-10 px-4 text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>{bi(language, 'إنشاء وسام جديد', 'Create New Medal')}</span>
            </button>
            <label className="inline-flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer">
              <input
                type="checkbox"
                checked={sendDmOnAward}
                onChange={(e) => setSendDmOnAward(e.target.checked)}
                className="accent-[#B91C1C]"
              />
              <span>{bi(language, 'إرسال إشعار على الخاص عند المنح', 'Notify member via Discord DM')}</span>
            </label>
          </div>
        </div>
        <div className="lg:col-span-4 hidden sm:flex items-center justify-center">
          <Sculpture3DStage
            variant="medal_emblem"
            label="Ghrab 3D Medal Crest"
            className="w-full max-w-[230px] h-[195px]"
          />
        </div>
      </section>

      {showForm && (
        <Panel
          title={
            editingId
              ? bi(language, 'تعديل الوسام ودرجة الندرة', 'Edit Medal & Rarity Tier')
              : bi(language, 'إنشاء وسام مخصّص جديد', 'Create Custom Medal')
          }
          icon={Award}
        >
          <form onSubmit={handleSaveMedal} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="grab-label">{bi(language, 'أيقونة الوسام', 'Medal Icon')}</label>
              <div className="flex flex-wrap gap-2">
                {MEDAL_ICONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setIcon(emoji)}
                    className={`w-10 h-10 rounded-lg border text-lg flex items-center justify-center transition-all cursor-pointer ${
                      icon === emoji
                        ? 'border-[#DC2626] bg-[#DC2626]/20 scale-105'
                        : 'border-white/[0.08] bg-[#0B0B0F] hover:border-white/25'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* 5-Tier Visual Rarity Picker */}
            <div className="md:col-span-2">
              <label className="grab-label">{bi(language, 'درجة الندرة (Rarity Tier)', 'Badge Rarity Tier')}</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {BADGE_RARITY_LIST.map((tier) => {
                  const active = rarity === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      data-testid={`rarity-option-${tier.id}`}
                      onClick={() => setRarity(tier.id)}
                      style={active ? { boxShadow: tier.glowShadow, background: tier.cardAura } : undefined}
                      className={`px-3 py-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        active
                          ? `${tier.borderClass} text-[#FFFFFF]`
                          : 'border-white/[0.08] bg-[#0B0B0F] text-[#9A9AA6] hover:border-white/25'
                      }`}
                    >
                      <span className={`text-sm font-bold ${tier.textClass}`}>{tier.symbol}</span>
                      <span className="text-xs font-bold text-[#FFFFFF]">
                        {language === 'ar' ? tier.labelAr : tier.labelEn}
                      </span>
                      <span className="text-[10px] font-mono opacity-75">
                        {language === 'ar' ? tier.labelEn : tier.labelAr}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="grab-label">{bi(language, 'اسم الوسام (عربي)', 'Medal Name (Arabic)')}</label>
              <input
                type="text"
                data-testid="medal-name-ar-input"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder={bi(language, 'مثال: وسام الغراب الأسطوري', 'e.g. وسام التميز')}
                className="grab-input"
              />
            </div>

            <div>
              <label className="grab-label">{bi(language, 'اسم الوسام (إنجليزي)', 'Medal Name (English)')}</label>
              <input
                type="text"
                data-testid="medal-name-en-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. Mythic Raven"
                className="grab-input"
              />
            </div>

            <div>
              <label className="grab-label">{bi(language, 'الفئة', 'Category')}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="grab-select"
              >
                <option value="community">{bi(language, 'المجتمع', 'Community')}</option>
                <option value="study">{bi(language, 'الدراسة', 'Study')}</option>
                <option value="consistency">{bi(language, 'الاستمرارية', 'Consistency')}</option>
                <option value="coding">{bi(language, 'البرمجة', 'Coding')}</option>
                <option value="events">{bi(language, 'الفعاليات', 'Events')}</option>
              </select>
            </div>

            <div>
              <label className="grab-label">{bi(language, 'مكافأة XP', 'XP Reward')}</label>
              <input
                type="number"
                min={0}
                value={xpReward}
                onChange={(e) => setXpReward(Number(e.target.value))}
                className="grab-input font-mono tabular-nums"
              />
            </div>

            <div className="md:col-span-2">
              <label className="grab-label">{bi(language, 'وصف الوسام', 'Medal Description')}</label>
              <input
                type="text"
                data-testid="medal-desc-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                placeholder={bi(language, 'سبب منح هذا الوسام للعضو', 'What this medal recognizes')}
                className="grab-input"
              />
            </div>

            <div className="md:col-span-2 flex justify-end gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
                className="grab-btn-ghost grab-btn-sm"
              >
                {bi(language, 'إلغاء', 'Cancel')}
              </button>
              <button type="submit" data-testid="medal-save-btn" className="grab-btn-primary grab-btn-sm">
                {editingId
                  ? bi(language, 'حفظ التعديلات', 'Save Changes')
                  : bi(language, 'حفظ الوسام', 'Save Medal')}
              </button>
            </div>
          </form>
        </Panel>
      )}

      {achievements.length === 0 ? (
        <div className="grab-surface">
          <EmptyState
            icon={Award}
            title={bi(language, 'لا توجد أوسمة مخصّصة بعد', 'No custom medals created yet')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="medals-grid">
          {achievements.map((a) => {
            const rarityVis = getRarityVisual(a.rarity);
            const holders = a.holders ?? a.awardedUsers ?? [];
            return (
              <div
                key={a.id}
                data-testid={`medal-card-${rarityVis.id}`}
                style={{ boxShadow: rarityVis.glowShadow, background: rarityVis.cardAura }}
                className={`rounded-xl border ${rarityVis.borderClass} p-5 flex flex-col justify-between space-y-4 transition-all`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-11 h-11 rounded-xl border ${rarityVis.borderClass} ${rarityVis.bgClass} flex items-center justify-center text-xl shrink-0`}
                      >
                        {a.icon || '🏅'}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-[#FFFFFF] leading-snug truncate">
                          {language === 'ar' ? a.name_ar : a.name}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${rarityVis.badgeClass}`}
                          >
                            <span>{rarityVis.symbol}</span>
                            <span>{getRarityLabel(a.rarity, language)}</span>
                          </span>
                          <span className="text-[11px] text-[#F87171] font-mono">+{a.xp_reward} XP</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`medal-edit-btn-${a.id}`}
                        onClick={() => openEditForm(a)}
                        className="p-1.5 rounded-lg bg-[#0B0B0F]/80 hover:bg-white/[0.08] border border-white/[0.08] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                        title={bi(language, 'تعديل الوسام', 'Edit Medal')}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMedal(a)}
                        className="p-1.5 rounded-lg bg-[#0B0B0F]/80 hover:bg-red-950/40 border border-white/[0.08] text-[#71717A] hover:text-[#F87171] transition-colors cursor-pointer"
                        title={bi(language, 'حذف الوسام', 'Delete Medal')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-[#C8C8D2] leading-relaxed">
                    {language === 'ar' ? a.description_ar : a.description}
                  </p>

                  {/* Award to Member Row */}
                  <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
                    <div className="flex gap-2">
                      <select
                        value={awardTargetByMedal[a.id] ?? members[0]?.id ?? ''}
                        onChange={(e) =>
                          setAwardTargetByMedal((prev) => ({ ...prev, [a.id]: e.target.value }))
                        }
                        className="grab-select text-xs h-8 flex-1"
                      >
                        {members.length === 0 ? (
                          <option value="">{bi(language, 'لا يوجد أعضاء', 'No members')}</option>
                        ) : (
                          members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.displayName} (@{m.username})
                            </option>
                          ))
                        )}
                      </select>
                      <button
                        type="button"
                        data-testid={`medal-award-btn-${a.id}`}
                        disabled={members.length === 0}
                        onClick={() => handleAward(a.id)}
                        className="grab-btn-primary grab-btn-sm shrink-0"
                      >
                        <Gift className="w-3 h-3" />
                        <span>{bi(language, 'منح', 'Award')}</span>
                      </button>
                    </div>

                    {holders.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {holders.map((h) => (
                          <span
                            key={h.userId}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.1] text-[11px] text-[#E4E4E9]"
                          >
                            <span>{h.displayName}</span>
                            <button
                              type="button"
                              onClick={() => handleRevoke(a.id, h.userId)}
                              className="text-[#8E8E98] hover:text-[#F87171] cursor-pointer"
                              title={bi(language, 'سحب الوسام', 'Revoke')}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#8E8E98] font-mono tabular-nums">
                    {bi(language, `${a.unlockedCount} حاصلين عليه`, `${a.unlockedCount} awarded`)}
                  </span>
                  <ToggleSwitch
                    checked={Boolean(a.enabled)}
                    onChange={() => handleToggle(a)}
                    label={a.enabled ? bi(language, 'مفعّل', 'Active') : bi(language, 'معطّل', 'Off')}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
