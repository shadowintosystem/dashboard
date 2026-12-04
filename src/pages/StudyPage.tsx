import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, History, Pause, Play, Square, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import { EmptyState, KpiCard, PageBanner, Panel } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface StudySessionRow {
  id: string;
  user_id: string;
  memberName: string;
  subject: string;
  goal: string;
  status: 'active' | 'paused' | 'completed';
  is_group: number;
  started_at: string;
  paused_at: string | null;
  total_paused_ms: number;
  ended_at: string | null;
  duration_minutes: number;
  xp_awarded: number;
  reminder_minutes: number;
}

interface StudyPageProps {
  language: Language;
  refreshSignal: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const StudyPage: React.FC<StudyPageProps> = ({ language, refreshSignal, onNotify }) => {
  const [sessions, setSessions] = useState<StudySessionRow[]>([]);
  const [dailyMinutes, setDailyMinutes] = useState(0);
  const [weeklyMinutes, setWeeklyMinutes] = useState(0);
  const [subject, setSubject] = useState('');
  const [goal, setGoal] = useState('');
  const [isGroup, setIsGroup] = useState(false);
  const [reminderMinutes, setReminderMinutes] = useState(45);
  const [nowMs, setNowMs] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<{
        sessions: StudySessionRow[];
        dailyMinutes: number;
        weeklyMinutes: number;
      }>('/api/study/sessions');
      setSessions(res.sessions);
      setDailyMinutes(res.dailyMinutes);
      setWeeklyMinutes(res.weeklyMinutes);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحميل جلسات الدراسة.', 'Failed to load study sessions.')
      );
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const activeSession =
    sessions.find((s) => s.status === 'active' || s.status === 'paused') ?? null;

  const formatElapsed = (ses: StudySessionRow) => {
    const start = new Date(ses.started_at).getTime();
    const pauseExtra =
      ses.status === 'paused' && ses.paused_at
        ? Math.max(0, nowMs - new Date(ses.paused_at).getTime())
        : 0;
    const elapsedSec = Math.max(
      0,
      Math.floor((nowMs - start - ses.total_paused_ms - pauseExtra) / 1000)
    );
    const hrs = Math.floor(elapsedSec / 3600);
    const mins = Math.floor((elapsedSec % 3600) / 60);
    const secs = elapsedSec % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !goal.trim()) {
      onNotify(
        'error',
        bi(
          language,
          'الرجاء إدخال المادة الدراسية والهدف من الجلسة.',
          'Please enter both a study subject and a clear session goal.'
        )
      );
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/study/sessions', {
        method: 'POST',
        body: { subject, goal, isGroup, reminderMinutes },
      });
      setSubject('');
      setGoal('');
      onNotify(
        'success',
        bi(
          language,
          'تم بدء جلسة الدراسة ومزامنتها مع أكاديمية غراب.',
          'Study session started and synced to Ghrab Academy.'
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر بدء جلسة الدراسة.', 'Could not start study session.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePauseResume = async (ses: StudySessionRow) => {
    setBusy(true);
    try {
      const endpoint = ses.status === 'active' ? 'pause' : 'resume';
      await apiRequest(`/api/study/sessions/${ses.id}/${endpoint}`, { method: 'POST' });
      onNotify(
        'info',
        ses.status === 'active'
          ? bi(language, 'تم إيقاف مؤقت الدراسة مؤقتاً.', 'Study timer paused.')
          : bi(language, 'تم استئناف مؤقت الدراسة.', 'Study timer resumed.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحديث حالة الجلسة.', 'Could not update session state.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async (ses: StudySessionRow) => {
    setBusy(true);
    try {
      const res = await apiRequest<{ durationMinutes: number; xpAwarded: number }>(
        `/api/study/sessions/${ses.id}/end`,
        { method: 'POST', body: {} }
      );
      onNotify(
        'success',
        bi(
          language,
          `اكتملت الجلسة (${res.durationMinutes} دقيقة · +${res.xpAwarded} خبرة).`,
          `Session completed (${res.durationMinutes} min · +${res.xpAwarded} XP recorded).`
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر إنهاء الجلسة.', 'Could not finish session.')
      );
    } finally {
      setBusy(false);
    }
  };

  const statusText = (s: StudySessionRow['status']) =>
    s === 'active'
      ? bi(language, 'نشطة', 'Active')
      : s === 'paused'
        ? bi(language, 'متوقفة مؤقتاً', 'Paused')
        : bi(language, 'مكتملة', 'Completed');

  return (
    <div className="space-y-6">
      <PageBanner
        imageSrc={GRAB_ASSETS.studyBanner}
        imageAlt={bi(language, 'أكاديمية غراب للدراسة الليلية', 'Ghrab Academy nocturnal study sanctuary')}
        language={language}
        icon={BookOpen}
        meta={bi(language, 'الأكاديمية · تتبع تركيز موثّق', 'THE ACADEMY · VERIFIED FOCUS TRACKING')}
        title={bi(language, 'جلسات دراسة منظمة بدون تضخيم أو سبام', 'Structured Study Sessions Without Spam Inflation')}
        subtitle={bi(
          language,
          'الجلسات التي تتجاوز 5 دقائق تمنح 4 خبرة/دقيقة، مع مكافأة +15% للدراسة الجماعية و+20% للاستمرارية.',
          'Sessions over 5 minutes earn 4 XP/min, +15% group collaboration bonus, and +20% streak bonus.'
        )}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label={bi(language, 'الدراسة الموثّقة اليوم', "Today's Verified Study")}
          value={bi(language, `${dailyMinutes} د`, `${dailyMinutes} min`)}
          icon={Clock}
          accent="crimson"
        />
        <KpiCard
          label={bi(language, 'دراسة المجتمع (آخر 7 أيام)', '7-Day Community Study')}
          value={bi(language, `${(weeklyMinutes / 60).toFixed(1)} س`, `${(weeklyMinutes / 60).toFixed(1)} hrs`)}
          icon={BookOpen}
        />
        <KpiCard
          label={bi(language, 'الجلسات المسجّلة', 'Recorded Sessions')}
          value={sessions.length}
          icon={History}
        />
      </div>

      {/* Live Timer OR Start New Session */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Panel
          title={
            activeSession
              ? bi(language, 'مؤقت الدراسة النشط', 'Active Study Timer')
              : bi(language, 'بدء جلسة تركيز جديدة', 'Start Focus Session')
          }
          icon={Clock}
        >
          {activeSession ? (
            <div className="space-y-5">
              <div className="p-6 rounded-xl bg-[#0B0B0F] border border-[#DC2626]/35 text-center space-y-2.5">
                <div className="text-xs text-[#9A9AA6]">
                  {activeSession.subject} ·{' '}
                  {activeSession.is_group
                    ? bi(language, 'دراسة جماعية (+15% خبرة)', 'Group Study (+15% XP)')
                    : bi(language, 'تركيز فردي', 'Solo Focus')}
                </div>
                <div
                  dir="ltr"
                  data-testid="study-live-timer"
                  className="text-4xl sm:text-5xl font-bold font-mono tabular-nums text-[#F4F4F6] tracking-tight py-1"
                >
                  {formatElapsed(activeSession)}
                </div>
                <div className="text-xs text-[#8E8E98]">{activeSession.goal}</div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F87171] pt-1">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      activeSession.status === 'active' ? 'bg-[#34D399]' : 'bg-[#FBBF24]'
                    }`}
                  />
                  <span>
                    {bi(
                      language,
                      `الحالة: ${statusText(activeSession.status)} · تذكير كل ${activeSession.reminder_minutes} دقيقة`,
                      `Status: ${statusText(activeSession.status)} · Reminder every ${activeSession.reminder_minutes}m`
                    )}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePauseResume(activeSession)}
                  className="grab-btn-secondary flex-1 py-2.5"
                >
                  {activeSession.status === 'active' ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> {bi(language, 'إيقاف مؤقت', 'Pause Session')}
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" /> {bi(language, 'استئناف الجلسة', 'Resume Session')}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleEnd(activeSession)}
                  className="grab-btn-primary flex-1 py-2.5"
                >
                  <Square className="w-3.5 h-3.5" />{' '}
                  {bi(language, 'إنهاء وتسجيل الجلسة', 'End & Log Session')}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleStart} className="space-y-4">
              <div>
                <label htmlFor="study-subject" className="grab-label">
                  {bi(language, 'المادة / الموضوع', 'Subject')}
                </label>
                <input
                  id="study-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={bi(
                    language,
                    'مثال: الأنظمة الموزعة، الكيمياء العضوية',
                    'e.g. Distributed Systems, Organic Chemistry'
                  )}
                  required
                  className="grab-input"
                />
              </div>
              <div>
                <label htmlFor="study-goal" className="grab-label">
                  {bi(language, 'هدف الجلسة', 'Session Goal')}
                </label>
                <input
                  id="study-goal"
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder={bi(
                    language,
                    'مثال: إنهاء تمارين الفصل الرابع وتلخيص النقاط الرئيسية',
                    'e.g. Complete Chapter 4 exercises & summary'
                  )}
                  required
                  className="grab-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="study-reminder" className="grab-label">
                    {bi(language, 'تذكير الاستراحة (دقيقة)', 'Break Reminder (minutes)')}
                  </label>
                  <input
                    id="study-reminder"
                    type="number"
                    min={10}
                    max={180}
                    value={reminderMinutes}
                    onChange={(e) => setReminderMinutes(Number(e.target.value))}
                    className="grab-input font-mono tabular-nums"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-[#E4E4E9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isGroup}
                      onChange={(e) => setIsGroup(e.target.checked)}
                      className="accent-[#B91C1C]"
                    />
                    <Users className="w-3.5 h-3.5 text-[#8E8E98]" />
                    <span>
                      {bi(language, 'جلسة دراسة جماعية (+15% خبرة)', 'Group Study Session (+15% XP)')}
                    </span>
                  </label>
                </div>
              </div>

              <button type="submit" disabled={busy} className="grab-btn-primary w-full py-2.5">
                {bi(language, 'بدء جلسة الدراسة', 'Start Study Session')}
              </button>
            </form>
          )}
        </Panel>

        {/* Session History */}
        <Panel
          title={bi(language, 'سجل الجلسات الدراسية', 'Session History')}
          icon={History}
          noPadding
        >
          {sessions.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={bi(language, 'لا توجد جلسات دراسة مسجّلة بعد', 'No study sessions logged yet')}
              description={bi(
                language,
                'ابدأ جلسة تركيز من النموذج المقابل لتوثيق تقدمك الدراسي وكسب نقاط الخبرة.',
                'Start a focus session to log verified study minutes and earn XP.'
              )}
            />
          ) : (
            <div className="divide-y divide-white/[0.055] max-h-[420px] overflow-y-auto">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-white/[0.015] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F4F4F6] truncate">
                      {s.subject}{' '}
                      <span className="text-xs text-[#71717A] font-normal">· {s.memberName}</span>
                    </div>
                    <div className="text-xs text-[#9A9AA6] truncate mt-0.5">{s.goal}</div>
                    <div className="text-[11px] text-[#71717A] font-mono tabular-nums mt-1">
                      {new Date(s.started_at).toLocaleString(
                        language === 'ar' ? 'ar-SA' : undefined
                      )}{' '}
                      · {s.is_group ? bi(language, 'جماعية', 'Group') : bi(language, 'فردية', 'Solo')}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-xs font-mono tabular-nums text-[#F4F4F6] font-medium">
                      {s.status === 'completed'
                        ? bi(language, `${s.duration_minutes} د`, `${s.duration_minutes} min`)
                        : statusText(s.status)}
                    </div>
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono tabular-nums text-[#34D399] mt-0.5"
                    >
                      +{s.xp_awarded} XP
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
