import React, { useEffect, useMemo, useState } from 'react';
import { Award, Link2, MessageSquare, Plus, Search, Terminal, UserPlus, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  EmptyState,
  KpiCard,
  Panel,
  SegmentedControl,
  SkeletonTableRows,
} from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface MemberActivityRow {
  id: string;
  discordId: string;
  username: string;
  displayName: string;
  status: string;
  joinedAt: string;
  messageCount: number;
  voiceMinutes: number;
  studyMinutes: number;
  xp: number;
  level: number;
  invitesEffective: number;
  invitesTotal: number;
  invitesValid: number;
  invitesLeft: number;
  inviteCodesCount: number;
  invitedBy: { inviterName: string; inviteCode: string } | null;
}

interface InviteCodeRow {
  code: string;
  inviterUserId: string;
  channelName: string;
  usesCount: number;
  maxUses: number | null;
  createdAt: string;
  inviterName: string;
  inviterUsername: string;
}

interface InviteJoinRow {
  id: string;
  inviterUserId: string;
  invitedUserId: string;
  inviteCode: string;
  status: 'valid' | 'left' | 'fake';
  joinedAt: string;
  inviterName: string;
  invitedName: string;
  invitedUsername: string;
}

interface InvitesResponse {
  stats: {
    totalMessages: number;
    totalInvites: number;
    activeInviteCodes: number;
    trackedJoins: number;
    topInviterName: string | null;
    topInviterCount: number;
  };
  memberActivity: MemberActivityRow[];
  inviteCodes: InviteCodeRow[];
  recentJoins: InviteJoinRow[];
}

interface InvitesActivityPageProps {
  language: Language;
  refreshSignal: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const InvitesActivityPage: React.FC<InvitesActivityPageProps> = ({
  language,
  refreshSignal,
  onNotify,
}) => {
  const [data, setData] = useState<InvitesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'invites' | 'messages' | 'study'>('invites');

  // New tracked invite code form
  const [newCode, setNewCode] = useState('');
  const [newChannel, setNewChannel] = useState('𖤍・welcome');
  const [newMaxUses, setNewMaxUses] = useState('');
  const [creatingCode, setCreatingCode] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<InvitesResponse>('/api/invites');
      setData(res);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل بيانات الدعوات والرسائل.', 'Failed to load invites & message stats.')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const sortedMembers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const filtered = data.memberActivity.filter(
      (m) =>
        !q ||
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        (m.invitedBy?.inviterName.toLowerCase().includes(q) ?? false)
    );
    return [...filtered].sort((a, b) => {
      if (sortBy === 'invites')
        return b.invitesEffective - a.invitesEffective || b.messageCount - a.messageCount;
      if (sortBy === 'messages')
        return b.messageCount - a.messageCount || b.invitesEffective - a.invitesEffective;
      return b.studyMinutes - a.studyMinutes;
    });
  }, [data, search, sortBy]);

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim()) return;
    setCreatingCode(true);
    try {
      await apiRequest('/api/invites/codes', {
        method: 'POST',
        body: {
          code: newCode.trim(),
          channelName: newChannel.trim() || '𖤍・welcome',
          maxUses: newMaxUses.trim() ? Number(newMaxUses) : null,
        },
      });
      setNewCode('');
      setNewMaxUses('');
      onNotify(
        'success',
        bi(language, 'تم تسجيل كود الدعوة بنجاح لبدء تتبع المنضمين عبره.', 'Tracked invite code registered.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر إنشاء كود الدعوة. تأكد من تسجيل الدخول.', 'Failed to register invite code.')
      );
    } finally {
      setCreatingCode(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={bi(language, 'إجمالي رسائل الأعضاء', 'Total Member Messages')}
          value={(data?.stats.totalMessages ?? 0).toLocaleString()}
          subtext={bi(language, 'يُحدّث تلقائياً مع كل رسالة في ديسكورد', 'Tracked live on every Discord message')}
          icon={MessageSquare}
        />
        <KpiCard
          label={bi(language, 'الدعوات الفعّالة المسجلة', 'Effective Invites')}
          value={(data?.stats.totalInvites ?? 0).toLocaleString()}
          subtext={bi(language, 'يستثني المغادرين تلقائياً (Invite Diff)', 'Automatically subtracts leavers')}
          icon={UserPlus}
          accent="crimson"
        />
        <KpiCard
          label={bi(language, 'أكثر عضو جلب أعضاء', 'Top Community Inviter')}
          value={data?.stats.topInviterName || '—'}
          subtext={bi(
            language,
            `${data?.stats.topInviterCount ?? 0} دعوة فعّالة`,
            `${data?.stats.topInviterCount ?? 0} effective invites`
          )}
          icon={Award}
        />
        <KpiCard
          label={bi(language, 'أوامر الفحص في ديسكورد', 'Bot Inspection Commands')}
          value="/invites"
          subtext={bi(language, 'يعرض رسائل أي شخص ودعواته فوراً', 'Shows any member’s messages & invites')}
          icon={Terminal}
        />
      </div>

      {/* Main Member Messages & Invites Table */}
      <Panel
        title={bi(language, 'إحصائيات الرسائل والدعوات لكل عضو', 'Per-Member Messages Sent & Invited Members')}
        subtitle={bi(
          language,
          'اعرف بالضبط كم رسالة أرسل كل شخص، وكم عضو دخل السيرفر عبر رابط دعوته، ومن دعاه.',
          'Inspect exact message counts, effective/total/left invite counts, and inviter attribution per member.'
        )}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={bi(language, 'ابحث عن عضو أو داعي...', 'Search member or inviter...')}
                className="grab-input ps-8 py-1.5 text-xs"
              />
            </div>

            <SegmentedControl
              value={sortBy}
              onChange={setSortBy}
              options={[
                { id: 'invites', label: bi(language, 'الأكثر دعوة', 'Most Invites') },
                { id: 'messages', label: bi(language, 'الأكثر رسائل', 'Most Messages') },
                { id: 'study', label: bi(language, 'الدراسة', 'Study') },
              ]}
            />
          </div>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="grab-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{bi(language, 'العضو', 'Member')}</th>
                <th className="text-end">{bi(language, 'الرسائل المرسلة', 'Messages Sent')}</th>
                <th className="text-end">{bi(language, 'الدعوات الفعّالة', 'Effective Invites')}</th>
                <th className="text-end">{bi(language, 'إجمالي / غادروا', 'Total / Left')}</th>
                <th>{bi(language, 'دخل عبر دعوة', 'Invited By')}</th>
                <th className="text-end">{bi(language, 'الصوت / الدراسة', 'Voice / Study')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonTableRows rows={6} cols={7} />
              ) : sortedMembers.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={Users}
                      title={bi(language, 'لا توجد نتائج مطابقة', 'No matching members found')}
                    />
                  </td>
                </tr>
              ) : (
                sortedMembers.map((m, idx) => (
                  <tr key={m.id}>
                    <td className="font-mono text-xs text-[#71717A] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td>
                      <div className="font-medium text-[#F4F4F6]">{m.displayName}</div>
                      <div className="text-xs text-[#71717A]">
                        <span dir="ltr" className="inline-block font-mono">
                          @{m.username}
                        </span>{' '}
                        · {bi(language, `المستوى ${m.level}`, `Lvl ${m.level}`)}
                      </div>
                    </td>
                    <td className="text-end font-mono tabular-nums text-sm font-semibold text-[#F4F4F6]">
                      {m.messageCount.toLocaleString()}
                    </td>
                    <td className="text-end font-mono tabular-nums text-sm font-bold text-[#FCA5A5]">
                      {m.invitesEffective}
                    </td>
                    <td className="text-end font-mono tabular-nums text-xs text-[#9A9AA6]">
                      {m.invitesTotal} /{' '}
                      <span className={m.invitesLeft > 0 ? 'text-[#F87171]' : 'text-[#71717A]'}>
                        {m.invitesLeft}
                      </span>
                    </td>
                    <td className="text-xs">
                      {m.invitedBy ? (
                        <div>
                          <span className="text-[#F4F4F6]">{m.invitedBy.inviterName}</span>{' '}
                          <span dir="ltr" className="font-mono text-[#71717A]">
                            ({m.invitedBy.inviteCode})
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#71717A]">
                          {bi(language, 'انضمام مباشر', 'Direct join')}
                        </span>
                      )}
                    </td>
                    <td className="text-end font-mono tabular-nums text-xs text-[#9A9AA6]">
                      {bi(
                        language,
                        `${(m.voiceMinutes / 60).toFixed(1)} س · ${(m.studyMinutes / 60).toFixed(1)} س`,
                        `${(m.voiceMinutes / 60).toFixed(1)}h · ${(m.studyMinutes / 60).toFixed(1)}h`
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Bottom Grid: Invite Codes Registry + Recent Invite Joins */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Panel
          className="lg:col-span-6"
          title={bi(language, 'أكواد الدعوة النشطة', 'Tracked Invite Codes')}
          icon={Link2}
        >
          <div className="space-y-4">
            <form onSubmit={handleCreateCode} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                dir="ltr"
                required
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="ghrab-promo"
                className="grab-input sm:col-span-4 font-mono text-xs"
              />
              <input
                type="text"
                dir="ltr"
                value={newChannel}
                onChange={(e) => setNewChannel(e.target.value)}
                placeholder="𖤍・welcome"
                className="grab-input sm:col-span-3 font-mono text-xs"
              />
              <input
                type="number"
                min={1}
                value={newMaxUses}
                onChange={(e) => setNewMaxUses(e.target.value)}
                placeholder={bi(language, 'أقصى استخدام', 'Max uses')}
                className="grab-input sm:col-span-3 font-mono text-xs tabular-nums"
              />
              <button
                type="submit"
                disabled={creatingCode}
                className="grab-btn-primary sm:col-span-2"
              >
                <Plus className="w-3.5 h-3.5" />
                {bi(language, 'إضافة', 'Add')}
              </button>
            </form>

            {(data?.inviteCodes ?? []).length === 0 ? (
              <EmptyState
                icon={Link2}
                title={bi(language, 'لا توجد أكواد دعوة مسجلة', 'No tracked invite codes')}
              />
            ) : (
              <div className="divide-y divide-white/[0.055]">
                {(data?.inviteCodes ?? []).map((c) => (
                  <div
                    key={c.code}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <code dir="ltr" className="font-mono font-semibold text-[#F4F4F6]">
                          discord.gg/{c.code}
                        </code>
                        <span className="text-[#71717A] font-mono" dir="ltr">
                          #{c.channelName}
                        </span>
                      </div>
                      <div className="text-[#8E8E98] mt-0.5">
                        {bi(language, 'بواسطة:', 'Created by:')} {c.inviterName}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-end shrink-0">
                      <div className="text-[#F4F4F6] font-semibold">
                        {c.usesCount} {bi(language, 'دخول', 'uses')}
                      </div>
                      <div className="text-[11px] text-[#71717A]">
                        {c.maxUses
                          ? `${bi(language, 'حد', 'max')} ${c.maxUses}`
                          : bi(language, 'غير محدود', 'Unlimited')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>

        <Panel
          className="lg:col-span-6"
          title={bi(language, 'سجل المنضمين عبر الدعوات', 'Recent Invite Joins')}
          icon={Users}
          noPadding
        >
          {(data?.recentJoins ?? []).length === 0 ? (
            <EmptyState
              icon={Users}
              title={bi(
                language,
                'لا توجد عمليات دخول مسجلة عبر الدعوات بعد',
                'No tracked invite joins yet'
              )}
            />
          ) : (
            <div className="divide-y divide-white/[0.055] max-h-[400px] overflow-y-auto">
              {(data?.recentJoins ?? []).map((j) => (
                <div
                  key={j.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs hover:bg-white/[0.015] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[#F4F4F6] font-medium">
                      {j.invitedName}{' '}
                      <span dir="ltr" className="text-[#71717A] font-mono font-normal">
                        @{j.invitedUsername}
                      </span>
                    </div>
                    <div className="text-[#8E8E98] mt-0.5">
                      {bi(language, 'دخل عبر دعوة', 'Invited by')}{' '}
                      <strong className="text-[#E4E4E9] font-medium">{j.inviterName}</strong> ·{' '}
                      <span dir="ltr" className="font-mono text-[#71717A]">
                        {j.inviteCode}
                      </span>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div
                      className={`font-medium ${
                        j.status === 'valid'
                          ? 'text-[#34D399]'
                          : j.status === 'left'
                            ? 'text-[#F87171]'
                            : 'text-[#FBBF24]'
                      }`}
                    >
                      {j.status === 'valid'
                        ? bi(language, 'موجود بالسيرفر', 'Active')
                        : j.status === 'left'
                          ? bi(language, 'غادر السيرفر', 'Left')
                          : bi(language, 'مكرر', 'Filtered')}
                    </div>
                    <div className="text-[11px] font-mono text-[#71717A] tabular-nums mt-0.5">
                      {new Date(j.joinedAt).toLocaleDateString(
                        language === 'ar' ? 'ar-SA' : undefined
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
