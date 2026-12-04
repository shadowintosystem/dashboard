import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Flame, LogIn, LogOut, Plus, Timer, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { bi } from '../i18n/translations';
import { ComponentsV2Preview } from '../components/ComponentsV2Preview';
import { EmptyState, KpiCard, Panel, SkeletonCards } from '../components/ui';
import type { Language, ToastMessage } from '../types/grab';

interface SquadMember {
  userId: string;
  displayName: string;
  username: string;
  contributedMinutes: number;
  joinedAt: string;
}

interface StudySquad {
  id: string;
  name: string;
  subject: string;
  description: string;
  pomodoroMode: '25/5' | '50/10' | '90/15';
  weeklyGoalMinutes: number;
  loggedMinutes: number;
  leaderId: string;
  leaderName: string;
  maxMembers: number;
  status: string;
  createdAt: string;
  isMember: boolean;
  progress: {
    percent: number;
    remainingMinutes: number;
    goalReached: boolean;
  };
  members: SquadMember[];
}

interface StudySquadsPageProps {
  language: Language;
  refreshSignal: number;
  onNotify: (tone: ToastMessage['tone'], text: string) => void;
}

export const StudySquadsPage: React.FC<StudySquadsPageProps> = ({
  language,
  refreshSignal,
  onNotify,
}) => {
  const [squads, setSquads] = useState<StudySquad[]>([]);
  const [selectedSquadId, setSelectedSquadId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create squad form state
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [pomodoroMode, setPomodoroMode] = useState<'25/5' | '50/10' | '90/15'>('50/10');
  const [weeklyGoalMinutes, setWeeklyGoalMinutes] = useState(600);
  const [maxMembers, setMaxMembers] = useState(8);
  const [creating, setCreating] = useState(false);

  const loadSquads = useCallback(async () => {
    try {
      const res = await apiRequest<{ squads: StudySquad[] }>('/api/squads');
      setSquads(res.squads);
      setSelectedSquadId((prev) => prev || res.squads[0]?.id || null);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحميل فرق الدراسة.', 'Failed to load study squads.')
      );
    } finally {
      setLoading(false);
    }
  }, [language, onNotify]);

  useEffect(() => {
    loadSquads();
  }, [loadSquads, refreshSignal]);

  const handleCreateSquad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !subject.trim()) return;
    setCreating(true);
    try {
      await apiRequest('/api/squads', {
        method: 'POST',
        body: {
          name: name.trim(),
          subject: subject.trim(),
          description: description.trim(),
          pomodoroMode,
          weeklyGoalMinutes: Number(weeklyGoalMinutes),
          maxMembers: Number(maxMembers),
        },
      });
      setName('');
      setSubject('');
      setDescription('');
      onNotify(
        'success',
        bi(language, 'تم إنشاء فرقة الدراسة الجديدة بنجاح.', 'New study squad created successfully.')
      );
      await loadSquads();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'يتطلب تسجيل الدخول لإنشاء فرقة دراسة.', 'Sign in required to create a study squad.')
      );
    } finally {
      setCreating(false);
    }
  };

  const handleMembership = async (squad: StudySquad, action: 'join' | 'leave') => {
    setBusyId(squad.id);
    try {
      await apiRequest(`/api/squads/${squad.id}/membership`, {
        method: 'POST',
        body: { action },
      });
      onNotify(
        'success',
        action === 'join'
          ? bi(language, `تم الانضمام إلى ${squad.name}.`, `Joined ${squad.name}.`)
          : bi(language, `تمت مغادرة ${squad.name}.`, `Left ${squad.name}.`)
      );
      await loadSquads();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'سجّل الدخول لتعديل عضويتك في الفرقة.', 'Sign in to update squad membership.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleLogMinutes = async (squad: StudySquad, minutes: number) => {
    setBusyId(squad.id);
    try {
      const res = await apiRequest<{ xpEarned: number }>(`/api/squads/${squad.id}/log`, {
        method: 'POST',
        body: { minutes },
      });
      onNotify(
        'success',
        bi(
          language,
          `تم تسجيل ${minutes} دقيقة تركيز في ${squad.name} (+${res.xpEarned} XP).`,
          `Logged ${minutes} focus minutes to ${squad.name} (+${res.xpEarned} XP).`
        )
      );
      await loadSquads();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'سجّل الدخول لتسجيل دقائق التركيز.', 'Sign in to log focus minutes.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const totalMinutes = squads.reduce((sum, s) => sum + s.loggedMinutes, 0);
  const totalParticipants = squads.reduce((sum, s) => sum + s.members.length, 0);
  const avgProgress = squads.length
    ? Math.round(squads.reduce((sum, s) => sum + s.progress.percent, 0) / squads.length)
    : 0;

  const selectedSquad = squads.find((s) => s.id === selectedSquadId) ?? squads[0];

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={bi(language, 'فرق الدراسة النشطة', 'Active Study Squads')}
          value={squads.length}
          subtext="/squad list · /squad log"
          icon={Flame}
          accent="crimson"
        />
        <KpiCard
          label={bi(language, 'إجمالي دقائق التركيز الجماعي', 'Total Squad Focus')}
          value={bi(
            language,
            `${(totalMinutes / 60).toFixed(1)} س`,
            `${(totalMinutes / 60).toFixed(1)} hrs`
          )}
          subtext={`${totalMinutes} ${bi(language, 'دقيقة موثقة', 'verified mins')}`}
          icon={Timer}
        />
        <KpiCard
          label={bi(language, 'متوسط إنجاز التحدي الأسبوعي', 'Avg Weekly Goal')}
          value={`${avgProgress}%`}
          subtext={bi(language, 'مضاعف خبرة حتى +25%', 'Up to +25% Pomodoro XP')}
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          label={bi(language, 'المشاركون في الفرق', 'Squad Participants')}
          value={totalParticipants}
          subtext={bi(language, 'متزامن مع غرفة الدراسة', 'Synced with Study Room')}
          icon={Users}
        />
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Active Squads List */}
        <div className="xl:col-span-7 space-y-4">
          <div>
            <h2 className="text-sm font-display font-semibold text-[#F4F4F6]">
              {bi(language, 'تحديات الفرق الأسبوعية', 'Weekly Squad Challenges')}
            </h2>
            <p className="text-xs text-[#8E8E98] mt-0.5">
              {bi(
                language,
                'انضم إلى فرقة بومودورو وسجّل دقائقك لرفع تقدم الفريق وكسب خبرة إضافية.',
                'Join a Pomodoro squad and log focus minutes to advance the group goal and earn bonus XP.'
              )}
            </p>
          </div>

          {loading ? (
            <SkeletonCards count={2} cols="grid-cols-1" />
          ) : squads.length === 0 ? (
            <div className="grab-surface">
              <EmptyState
                icon={Flame}
                title={bi(language, 'لا توجد فرق دراسة حالياً', 'No study squads yet')}
                description={bi(
                  language,
                  'أنشئ أول فرقة من النموذج المقابل لبدء تحدي بومودورو جماعي.',
                  'Create the first squad using the form to start a shared Pomodoro challenge.'
                )}
              />
            </div>
          ) : (
            squads.map((squad) => {
              const isSelected = selectedSquad?.id === squad.id;
              return (
                <div
                  key={squad.id}
                  onClick={() => setSelectedSquadId(squad.id)}
                  className={`grab-surface p-5 transition-colors cursor-pointer ${
                    isSelected ? 'border-[#DC2626]/60' : 'hover:border-white/[0.15]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-sm font-semibold text-[#F4F4F6] font-display">
                          {squad.name}
                        </h3>
                        <span className="text-xs font-mono text-[#F87171]" dir="ltr">
                          {squad.pomodoroMode}
                        </span>
                      </div>
                      <div className="text-xs text-[#8E8E98] mt-1">
                        {squad.subject} · {bi(language, 'القائد:', 'Leader:')}{' '}
                        <span className="text-[#E4E4E9]">{squad.leaderName}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={busyId === squad.id}
                        onClick={() =>
                          handleLogMinutes(
                            squad,
                            squad.pomodoroMode === '90/15'
                              ? 90
                              : squad.pomodoroMode === '50/10'
                                ? 50
                                : 25
                          )
                        }
                        className="grab-btn-primary grab-btn-sm"
                      >
                        {bi(
                          language,
                          `+ تسجيل ${squad.pomodoroMode.split('/')[0]} د`,
                          `+ Log ${squad.pomodoroMode.split('/')[0]}m`
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === squad.id}
                        onClick={() => handleMembership(squad, squad.isMember ? 'leave' : 'join')}
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        {squad.isMember ? (
                          <LogOut className="w-3.5 h-3.5" />
                        ) : (
                          <LogIn className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {squad.isMember ? bi(language, 'مغادرة', 'Leave') : bi(language, 'انضمام', 'Join')}
                        </span>
                      </button>
                    </div>
                  </div>

                  {squad.description && (
                    <p className="text-xs text-[#9A9AA6] mt-2.5 leading-relaxed">
                      {squad.description}
                    </p>
                  )}

                  {/* Progress Bar */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#8E8E98]">
                        {bi(language, 'التقدم نحو الهدف الأسبوعي', 'Weekly Goal Progress')}
                      </span>
                      <span className="font-mono text-[#F4F4F6] tabular-nums" dir="ltr">
                        {squad.loggedMinutes} / {squad.weeklyGoalMinutes}m ({squad.progress.percent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-[#0B0B0F] rounded-full overflow-hidden border border-white/[0.06]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          squad.progress.goalReached
                            ? 'bg-gradient-to-r from-[#059669] to-[#34D399]'
                            : 'bg-gradient-to-r from-[#B91C1C] to-[#EF4444]'
                        }`}
                        style={{ width: `${squad.progress.percent}%` }}
                      />
                    </div>
                  </div>

                  {/* Roster Strip */}
                  <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#9A9AA6]">
                      {squad.members.slice(0, 4).map((m) => (
                        <span key={m.userId}>
                          <span className="text-[#E4E4E9]">{m.displayName}</span>{' '}
                          <span className="text-[#71717A] font-mono tabular-nums" dir="ltr">
                            ({m.contributedMinutes}m)
                          </span>
                        </span>
                      ))}
                    </div>
                    <span className="text-[#71717A] font-mono tabular-nums" dir="ltr">
                      {squad.members.length}/{squad.maxMembers} {bi(language, 'أعضاء', 'members')}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Column: Create Form + Live Discord Components V2 Preview */}
        <div className="xl:col-span-5 space-y-6">
          <Panel title={bi(language, 'إنشاء فرقة دراسة جديدة', 'Create New Study Squad')} icon={Plus}>
            <form onSubmit={handleCreateSquad} className="space-y-4">
              <div>
                <label className="grab-label">{bi(language, 'اسم الفرقة', 'Squad Name')}</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={bi(
                    language,
                    'مثال: فرقة تطوير الويب المسائية',
                    'e.g., Late-Night Systems Sprint'
                  )}
                  className="grab-input"
                  required
                />
              </div>

              <div>
                <label className="grab-label">{bi(language, 'المجال أو المادة', 'Subject / Track')}</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={bi(
                    language,
                    'مثال: هندسة البرمجيات، الذكاء الاصطناعي...',
                    'e.g., Distributed Systems, Calculus...'
                  )}
                  className="grab-input"
                  required
                />
              </div>

              <div>
                <label className="grab-label">{bi(language, 'وصف مختصر', 'Short Description')}</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={bi(
                    language,
                    'هدف الفرقة ومواعيد الجلسات المعتادة...',
                    'Squad goals and usual session schedule...'
                  )}
                  className="grab-textarea"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="grab-label">{bi(language, 'وضع بومودورو', 'Pomodoro')}</label>
                  <select
                    value={pomodoroMode}
                    onChange={(e) =>
                      setPomodoroMode(e.target.value as '25/5' | '50/10' | '90/15')
                    }
                    dir="ltr"
                    className="grab-select font-mono text-xs"
                  >
                    <option value="25/5">25/5 (1.0x)</option>
                    <option value="50/10">50/10 (1.15x)</option>
                    <option value="90/15">90/15 (1.25x)</option>
                  </select>
                </div>

                <div>
                  <label className="grab-label">{bi(language, 'الهدف (دقيقة)', 'Goal (min)')}</label>
                  <input
                    type="number"
                    min={120}
                    max={6000}
                    step={30}
                    value={weeklyGoalMinutes}
                    onChange={(e) => setWeeklyGoalMinutes(Number(e.target.value))}
                    className="grab-input font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="grab-label">{bi(language, 'أقصى عدد', 'Max Size')}</label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={maxMembers}
                    onChange={(e) => setMaxMembers(Number(e.target.value))}
                    className="grab-input font-mono tabular-nums"
                  />
                </div>
              </div>

              <button type="submit" disabled={creating} className="grab-btn-primary w-full py-2.5">
                {creating
                  ? bi(language, 'جارٍ الإنشاء...', 'Creating...')
                  : bi(language, 'إطلاق فرقة الدراسة', 'Launch Study Squad')}
              </button>
            </form>
          </Panel>

          {selectedSquad && (
            <ComponentsV2Preview
              channelName="#𖤍・study-together"
              title={selectedSquad.name}
              body={`${bi(language, 'المسار:', 'Track:')} ${selectedSquad.subject}\n${bi(language, 'وضع بومودورو:', 'Pomodoro Mode:')} ${selectedSquad.pomodoroMode}\n${bi(language, 'تقدم التحدي الأسبوعي:', 'Weekly Challenge:')} ${selectedSquad.loggedMinutes}/${selectedSquad.weeklyGoalMinutes}m (${selectedSquad.progress.percent}%)\n${bi(language, 'الأعضاء النشطون:', 'Active Members:')} ${selectedSquad.members.length}/${selectedSquad.maxMembers}`}
              buttons={[
                { label: bi(language, 'انضمام للفرقة', 'Join Squad'), style: 'primary' },
                { label: bi(language, 'تسجيل جلسة /squad log', 'Log /squad log'), style: 'secondary' },
              ]}
              footer="Ghrab Academy • Study Squads · /squad list"
            />
          )}
        </div>
      </div>
    </div>
  );
};
