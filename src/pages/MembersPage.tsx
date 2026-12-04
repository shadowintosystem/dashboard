import React, { useEffect, useState } from 'react';
import { Award, BookOpen, Search, Shield, UserCheck, UserPlus, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import { getRarityLabel, getRarityVisual } from '../lib/rarities';
import { EmptyState, Panel, SkeletonTableRows } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language, RoleSummary } from '../types/grab';

interface MemberRow {
  id: string;
  discordId: string;
  username: string;
  displayName: string;
  isOwner: boolean;
  isBot: boolean;
  status: string;
  joinedAt: string;
  xp: number;
  points?: number;
  level: number;
  levelProgressPercent: number;
  messageCount: number;
  voiceMinutes: number;
  studyMinutes: number;
  sessionsCompleted: number;
  streakDays: number;
  achievementsCount: number;
  invitesCount?: number;
  inviteStats?: { total: number; valid: number; left: number; fake: number; effective: number; totalCodeUses?: number };
  invitedBy?: { inviterName: string; inviteCode: string } | null;
  bio: string;
  roles: RoleSummary[];
}

interface DetailedProfile extends MemberRow {
  currentLevelXp: number;
  nextLevelXp: number;
  codingContributions: number;
  eventsAttended: number;
  achievements: Array<{ id: string; name: string; name_ar?: string; icon?: string; rarity: string; xp_reward: number; unlockedAt: string }>;
  recentSessions: Array<{ id: string; subject: string; goal: string; duration_minutes: number; xp_awarded: number; started_at: string }>;
  moderationHistory: Array<{ id: string; action_type: string; reason: string; status: string; created_at: string }>;
}

interface MembersPageProps {
  mode: 'members' | 'profiles';
  language: Language;
  currentUserId?: string;
  canBrowseAllMembers?: boolean;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const MembersPage: React.FC<MembersPageProps> = ({
  mode,
  language,
  currentUserId,
  canBrowseAllMembers = true,
  onNotify,
}) => {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string>(currentUserId || 'usr_owner');
  const [profile, setProfile] = useState<DetailedProfile | null>(null);
  const [assignRoleId, setAssignRoleId] = useState('role_member');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (currentUserId && !canBrowseAllMembers) {
      setSelectedId(currentUserId);
    }
  }, [currentUserId, canBrowseAllMembers]);

  const loadDirectory = async () => {
    if (mode === 'profiles' && !canBrowseAllMembers) {
      setLoading(false);
      return;
    }
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (roleFilter) qs.set('roleId', roleFilter);
      const [mRes, pRes] = await Promise.all([
        apiRequest<{ members: MemberRow[] }>(`/api/members?${qs.toString()}`),
        apiRequest<{ roles: RoleSummary[] }>('/api/permissions'),
      ]);
      setMembers(mRes.members);
      setRoles(pRes.roles);
      if (!selectedId && mRes.members.length > 0) {
        setSelectedId(mRes.members[0].id);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذّر تحميل الأعضاء.', 'Failed to load members.')
      );
    } finally {
      setLoading(false);
    }
  };

  const loadProfile = async (id: string) => {
    try {
      const res = await apiRequest<{ profile: DetailedProfile }>(`/api/members/${id}`);
      setProfile(res.profile);
    } catch {
      setProfile(null);
    }
  };

  useEffect(() => {
    loadDirectory();
  }, [search, roleFilter, canBrowseAllMembers, mode]);

  useEffect(() => {
    const targetId = !canBrowseAllMembers && currentUserId ? currentUserId : selectedId;
    if (targetId) loadProfile(targetId);
  }, [selectedId, currentUserId, canBrowseAllMembers]);

  const handleRoleChange = async (memberId: string, roleId: string, actionMode: 'assign' | 'remove') => {
    try {
      await apiRequest(`/api/members/${memberId}/roles`, {
        method: 'POST',
        body: { roleId, mode: actionMode },
      });
      onNotify(
        'success',
        actionMode === 'assign'
          ? bi(language, 'تم تعيين الرتبة بنجاح.', 'Role assigned cleanly.')
          : bi(language, 'تمت إزالة الرتبة بنجاح.', 'Role removed cleanly.')
      );
      await loadDirectory();
      if (selectedId === memberId) await loadProfile(memberId);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذّر تحديث الرتبة.', 'Role update failed.')
      );
    }
  };

  const statusLabel = (s: string) =>
    s === 'online'
      ? bi(language, 'متصل', 'Online')
      : s === 'idle'
        ? bi(language, 'خامل', 'Idle')
        : bi(language, 'غير متصل', 'Offline');

  if (mode === 'profiles') {
    return (
      <div className={canBrowseAllMembers ? 'grid grid-cols-1 lg:grid-cols-12 gap-6' : 'max-w-4xl mx-auto'}>
        {/* Member Selector List — ONLY shown when viewer has members.view permission */}
        {canBrowseAllMembers && (
          <Panel
            className="lg:col-span-4 h-fit"
            icon={Users}
            title={bi(language, 'أعضاء السيرفر', 'Community Members')}
            bodyClassName="p-4 space-y-3"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={bi(language, 'ابحث عن ملف عضو...', 'Find member profile...')}
                aria-label={bi(language, 'البحث عن ملف عضو', 'Find member profile')}
                className="grab-input ps-9"
              />
            </div>
            <div className="space-y-1 max-h-[540px] overflow-y-auto">
              {members
                .filter((m) => !m.isBot)
                .map((m) => {
                  const active = selectedId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedId(m.id)}
                      className={`w-full py-2.5 px-3 text-start flex items-center justify-between gap-2.5 transition-colors rounded-lg cursor-pointer ${
                        active
                          ? 'bg-white/[0.08] text-[#F4F4F6] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'hover:bg-white/[0.035] text-[#A1A1AA]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#F4F4F6] truncate">{m.displayName}</div>
                        <div className="text-[11px] text-[#71717A] truncate mt-0.5">
                          <span dir="ltr" className="inline-block">@{m.username}</span> ·{' '}
                          {bi(language, `المستوى ${m.level}`, `Lvl ${m.level}`)}
                        </div>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#8E8E98] shrink-0">
                        {bi(language, `${(m.studyMinutes / 60).toFixed(1)} س`, `${(m.studyMinutes / 60).toFixed(1)}h`)}
                      </span>
                    </button>
                  );
                })}
            </div>
          </Panel>
        )}

        {/* Rich Ghrab Profile Card */}
        <section className={canBrowseAllMembers ? 'lg:col-span-8 space-y-6' : 'space-y-6'}>
          {profile ? (
            <div className="grab-surface overflow-hidden">
              <div className="relative h-44 sm:h-48 w-full overflow-hidden border-b border-white/[0.075] bg-[#08080A]">
                <img
                  src={GRAB_ASSETS.profileBackdrop}
                  alt={bi(language, 'خلفية ملف غراب', 'Ghrab obsidian feather profile backdrop')}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-70"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#121217] via-[#121217]/50 to-transparent" />
                <div className="absolute bottom-5 inset-x-6 flex items-end justify-between gap-4">
                  <div className="flex items-end gap-4 min-w-0">
                    <div className="w-16 h-16 rounded-2xl bg-[#0B0B0F] border-2 border-[#DC2626] flex items-center justify-center text-xl font-bold font-display text-[#F4F4F6] shrink-0 shadow-xl">
                      {profile.displayName
                        .split(' ')
                        .slice(0, 2)
                        .map((s) => s[0])
                        .join('')}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-xl font-bold text-[#F4F4F6] font-display truncate">
                        {profile.displayName}
                      </h2>
                      <div className="text-xs text-[#A1A1AA] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1">
                        <span dir="ltr" className="font-mono text-[11px]">@{profile.username}</span>
                        <span aria-hidden="true" className="text-white/20">·</span>
                        <span>{profile.roles[0]?.name || '𖤍・MEMBER'}</span>
                        <span aria-hidden="true" className="text-white/20">·</span>
                        <span className="font-mono tabular-nums text-[11px]">
                          {bi(language, 'انضم ', 'Joined ')}
                          {new Date(profile.joinedAt).toLocaleDateString(language === 'ar' ? 'ar-SA' : undefined)}
                        </span>
                        {profile.invitedBy && (
                          <>
                            <span aria-hidden="true" className="text-white/20">·</span>
                            <span className="text-[#F87171]">
                              {bi(language, `دُعي بواسطة ${profile.invitedBy.inviterName}`, `Invited by ${profile.invitedBy.inviterName}`)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-end hidden sm:block shrink-0">
                    <div className="text-[11px] text-[#8E8E98]">{bi(language, 'مستوى غراب', 'Ghrab Level')}</div>
                    <div className="text-3xl font-bold font-mono tabular-nums text-[#F4F4F6] leading-tight">
                      {profile.level}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 space-y-6">
                {/* XP Progress Bar */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-[#8E8E98] font-medium">
                      {bi(language, 'تقدّم نقاط الخبرة', 'Experience Progress')}
                    </span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">
                      {bi(
                        language,
                        `${profile.xp.toLocaleString()} خبرة (${profile.levelProgressPercent}% نحو المستوى ${profile.level + 1})`,
                        `${profile.xp.toLocaleString()} XP (${profile.levelProgressPercent}% to Level ${profile.level + 1})`
                      )}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#0B0B0F] overflow-hidden border border-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#991B1B] to-[#DC2626] transition-all duration-300"
                      style={{ width: `${profile.levelProgressPercent}%` }}
                    />
                  </div>
                </div>

                {/* Stats Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 py-5 border-y border-white/[0.07]">
                  <div>
                    <div className="text-xs text-[#71717A]">{bi(language, 'النقاط', 'Points')}</div>
                    <div
                      data-testid="profile-points-value"
                      className="text-xl font-bold font-mono tabular-nums text-[#FBBF24] mt-1"
                    >
                      {(profile.points ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#71717A]">{bi(language, 'الرسائل المرسلة', 'Messages Sent')}</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#F4F4F6] mt-1">
                      {profile.messageCount.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#71717A]">{bi(language, 'الدعوات الفعّالة', 'Invited Members')}</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#F87171] mt-1">
                      {(profile.invitesCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#71717A]">{bi(language, 'ساعات الدراسة', 'Study Hours')}</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#F4F4F6] mt-1">
                      {bi(language, `${(profile.studyMinutes / 60).toFixed(1)} س`, `${(profile.studyMinutes / 60).toFixed(1)}h`)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#71717A]">{bi(language, 'جلسات الدراسة', 'Study Sessions')}</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#F4F4F6] mt-1">
                      {profile.sessionsCompleted}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#71717A]">{bi(language, 'النشاط الصوتي', 'Voice Activity')}</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#F4F4F6] mt-1">
                      {bi(language, `${(profile.voiceMinutes / 60).toFixed(1)} س`, `${(profile.voiceMinutes / 60).toFixed(1)}h`)}
                    </div>
                  </div>
                </div>

                {/* Unlocked Achievements / Badges with Rarity Effects */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F6] font-display">
                    <Award className="w-4 h-4 text-[#DC2626]" />
                    <span>
                      {bi(
                        language,
                        `الأوسمة المكتسبة (${profile.achievements.length})`,
                        `Earned Badges (${profile.achievements.length})`
                      )}
                    </span>
                  </div>
                  {profile.achievements.length === 0 ? (
                    <p className="text-xs text-[#71717A]">
                      {bi(language, 'لم تُمنح أوسمة بعد.', 'No badges earned yet.')}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="profile-badges-grid">
                      {profile.achievements.map((a) => {
                        const rarityVis = getRarityVisual(a.rarity);
                        return (
                          <div
                            key={a.id}
                            data-testid={`profile-badge-${rarityVis.id}`}
                            style={{ boxShadow: rarityVis.glowShadow, background: rarityVis.cardAura }}
                            className={`rounded-xl border ${rarityVis.borderClass} px-3.5 py-3 flex items-center justify-between gap-2.5 transition-all`}
                          >
                            <div className="min-w-0 flex items-center gap-2.5">
                              <span
                                className={`w-9 h-9 rounded-lg border ${rarityVis.borderClass} ${rarityVis.bgClass} flex items-center justify-center text-base shrink-0`}
                              >
                                {a.icon || '🏅'}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#FFFFFF] truncate">
                                  {language === 'ar' ? a.name_ar || a.name : a.name}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${rarityVis.badgeClass}`}
                                  >
                                    <span>{rarityVis.symbol}</span>
                                    <span>{getRarityLabel(a.rarity, language)}</span>
                                  </span>
                                  <span className="text-[10px] font-mono text-[#A1A1AA]">
                                    +{a.xp_reward} XP
                                  </span>
                                </div>
                              </div>
                            </div>
                            <span className="text-[11px] font-mono text-[#8E8E98] tabular-nums shrink-0">
                              {new Date(a.unlockedAt).toLocaleDateString(language === 'ar' ? 'ar-SA' : undefined)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Recent Study Sessions */}
                <div className="pt-5 border-t border-white/[0.07] space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F6] font-display">
                    <BookOpen className="w-4 h-4 text-[#DC2626]" />
                    <span>{bi(language, 'أحدث جلسات الدراسة', 'Recent Study Sessions')}</span>
                  </div>
                  {profile.recentSessions.length === 0 ? (
                    <p className="text-xs text-[#71717A]">
                      {bi(language, 'لا توجد جلسات دراسية مكتملة بعد.', 'No completed study sessions logged yet.')}
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {profile.recentSessions.map((s) => (
                        <div key={s.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between text-xs gap-4">
                          <div className="min-w-0">
                            <div className="text-[#F4F4F6] font-medium truncate">{s.subject}</div>
                            <div className="text-[#71717A] truncate mt-0.5">{s.goal}</div>
                          </div>
                          <div dir="ltr" className="font-mono tabular-nums text-[#8E8E98] shrink-0">
                            {s.duration_minutes}m · +{s.xp_awarded} XP
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="grab-surface">
              <EmptyState
                icon={UserCheck}
                title={bi(language, 'اختر عضواً لاستعراض بطاقته التعريفية في غراب.', 'Select a member to inspect their Ghrab profile card.')}
              />
            </div>
          )}
        </section>
      </div>
    );
  }

  // Member Management Table View
  return (
    <div className="space-y-5">
      <div className="grab-surface p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi(language, 'ابحث بالاسم أو اسم المستخدم...', 'Search username or display name...')}
              aria-label={bi(language, 'البحث عن الأعضاء', 'Search members')}
              className="grab-input ps-9"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label={bi(language, 'تصفية حسب الرتبة', 'Filter by role')}
            className="grab-select w-auto min-w-[160px]"
          >
            <option value="">{bi(language, 'جميع الرتب', 'All Roles')}</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <label htmlFor="quick-assign-role" className="text-xs text-[#8E8E98] whitespace-nowrap">
            {bi(language, 'رتبة التعيين السريع:', 'Assign Role:')}
          </label>
          <select
            id="quick-assign-role"
            value={assignRoleId}
            onChange={(e) => setAssignRoleId(e.target.value)}
            className="grab-select w-auto min-w-[170px]"
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grab-surface overflow-x-auto">
        <table className="grab-table">
          <thead>
            <tr>
              <th className="text-start">{bi(language, 'العضو', 'Member')}</th>
              <th className="text-start">{bi(language, 'الرتب', 'Roles')}</th>
              <th className="text-end">{bi(language, 'الرسائل', 'Messages')}</th>
              <th className="text-end">{bi(language, 'الدعوات', 'Invites')}</th>
              <th className="text-end">{bi(language, 'المستوى / الخبرة', 'Level / XP')}</th>
              <th className="text-start">{bi(language, 'الحالة', 'Status')}</th>
              <th className="text-end">{bi(language, 'مزامنة الرتب', 'Role Sync')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonTableRows rows={5} cols={7} />
            ) : members.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    icon={Users}
                    title={bi(language, 'لا يوجد أعضاء يطابقون التصفية.', 'No members match your filter.')}
                  />
                </td>
              </tr>
            ) : (
              members.map((m) => (
                <tr key={m.id}>
                  <td>
                    <div className="font-medium text-[#F4F4F6]">{m.displayName}</div>
                    <div className="text-[11px] text-[#71717A] mt-0.5">
                      <span dir="ltr" className="inline-block font-mono">@{m.username}</span> ·{' '}
                      {new Date(m.joinedAt).toLocaleDateString(language === 'ar' ? 'ar-SA' : undefined)}
                    </div>
                  </td>
                  <td className="text-xs text-[#D4D4D8]">
                    {m.roles.map((r) => r.name).join(' · ') || bi(language, 'بدون رتبة', 'No role')}
                  </td>
                  <td className="text-end font-mono tabular-nums text-xs text-[#F4F4F6]">
                    {m.messageCount.toLocaleString()}
                  </td>
                  <td className="text-end font-mono tabular-nums text-xs font-semibold text-[#F87171]">
                    {(m.invitesCount ?? 0).toLocaleString()}
                  </td>
                  <td className="text-end font-mono tabular-nums text-xs">
                    <div className="text-[#F4F4F6]">
                      {bi(language, `مستوى ${m.level}`, `Lvl ${m.level}`)} ·{' '}
                      <span className="text-[#FBBF24]">{(m.points ?? 0).toLocaleString()} pts</span>
                    </div>
                    <div dir="ltr" className="text-[#71717A] text-[11px]">{m.xp.toLocaleString()} XP</div>
                  </td>
                  <td className="text-xs whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          m.status === 'online'
                            ? 'bg-[#34D399]'
                            : m.status === 'idle'
                              ? 'bg-[#FBBF24]'
                              : 'bg-[#6B6B76]'
                        }`}
                      />
                      <span
                        className={
                          m.status === 'online'
                            ? 'text-[#34D399]'
                            : m.status === 'idle'
                              ? 'text-[#FBBF24]'
                              : 'text-[#71717A]'
                        }
                      >
                        {statusLabel(m.status)}
                      </span>
                    </span>
                  </td>
                  <td className="text-end">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRoleChange(m.id, assignRoleId, 'assign')}
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        <UserPlus className="w-3 h-3 text-[#DC2626]" />
                        <span>{bi(language, 'تعيين', 'Assign')}</span>
                      </button>
                      {m.roles[0] && !m.isOwner && (
                        <button
                          type="button"
                          onClick={() => handleRoleChange(m.id, m.roles[0].id, 'remove')}
                          className="grab-btn-ghost"
                        >
                          <Shield className="w-3 h-3" />
                          <span>{bi(language, 'إزالة العليا', 'Remove Top')}</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
