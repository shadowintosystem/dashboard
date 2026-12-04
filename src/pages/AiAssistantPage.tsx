import React, { useEffect, useState } from 'react';
import { BookMarked, CalendarClock, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { EmptyState, Panel } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface PlanBlock {
  day: string;
  subject: string;
  durationMinutes: number;
  focusTopic: string;
  method: string;
}

interface GeneratedPlan {
  provider: string;
  summary: string;
  weeklyHours: number;
  recommendedSessionLengthMinutes: number;
  schedule: PlanBlock[];
  milestones: string[];
  timeManagementTips: string[];
}

interface SavedPlanRecord {
  id: string;
  title: string;
  provider: string;
  plan: GeneratedPlan;
  createdAt: string;
}

interface AiAssistantPageProps {
  language: Language;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const ALL_DAYS: Array<{ key: string; ar: string; enShort: string }> = [
  { key: 'Monday', ar: 'الإثنين', enShort: 'Mon' },
  { key: 'Tuesday', ar: 'الثلاثاء', enShort: 'Tue' },
  { key: 'Wednesday', ar: 'الأربعاء', enShort: 'Wed' },
  { key: 'Thursday', ar: 'الخميس', enShort: 'Thu' },
  { key: 'Friday', ar: 'الجمعة', enShort: 'Fri' },
  { key: 'Saturday', ar: 'السبت', enShort: 'Sat' },
  { key: 'Sunday', ar: 'الأحد', enShort: 'Sun' },
];

export const AiAssistantPage: React.FC<AiAssistantPageProps> = ({ language, onNotify }) => {
  const [providerInfo, setProviderInfo] = useState<{
    activeProvider: string;
    model: string;
    configured: boolean;
  } | null>(null);
  const [savedPlans, setSavedPlans] = useState<SavedPlanRecord[]>([]);
  const [activePlan, setActivePlan] = useState<GeneratedPlan | null>(null);

  const [subjectsText, setSubjectsText] = useState('الخوارزميات، أنظمة التشغيل، الجبر الخطي');
  const [hoursPerWeek, setHoursPerWeek] = useState(12);
  const [availableDays, setAvailableDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Thursday',
    'Saturday',
    'Sunday',
  ]);
  const [examDate, setExamDate] = useState('');
  const [difficulty, setDifficulty] = useState<'foundational' | 'balanced' | 'intensive'>(
    'balanced'
  );
  const [currentProgress, setCurrentProgress] = useState(25);
  const [generating, setGenerating] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<{
        providerStatus: { activeProvider: string; model: string; configured: boolean };
        plans: SavedPlanRecord[];
      }>('/api/ai/plans');
      setProviderInfo(res.providerStatus);
      setSavedPlans(res.plans);
      if (res.plans.length > 0 && !activePlan) {
        setActivePlan(res.plans[0].plan);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحميل الخطط الدراسية.', 'Failed to load study plans.')
      );
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleDay = (day: string) => {
    setAvailableDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const subjects = subjectsText
      .split(/[,،]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (subjects.length === 0 || availableDays.length === 0) {
      onNotify(
        'error',
        bi(
          language,
          'أدخل مادة دراسية واحدة على الأقل واختر يوماً واحداً على الأقل.',
          'Enter at least one subject and choose at least one study day.'
        )
      );
      return;
    }

    setGenerating(true);
    try {
      const res = await apiRequest<{ plan: GeneratedPlan; provider: string }>('/api/ai/plan', {
        method: 'POST',
        body: {
          subjects,
          hoursPerWeek,
          availableDays,
          examDate: examDate || undefined,
          difficulty,
          currentProgressPercent: currentProgress,
          language,
        },
      });
      setActivePlan(res.plan);
      onNotify(
        'success',
        bi(
          language,
          `تم إنشاء الخطة الدراسية عبر ${res.provider === 'deterministic-fallback' ? 'المخطط المدمج' : res.provider}.`,
          `Study plan generated via ${res.provider === 'deterministic-fallback' ? 'Built-In Non-AI Planner' : res.provider}.`
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر إنشاء الخطة الدراسية.', 'Failed to generate study plan.')
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Provider-Independent Architecture Bar */}
      <div className="grab-surface px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#34D399] shrink-0" />
          <span className="text-[#8E8E98]">
            {bi(language, 'محرك الدراسة النشط:', 'Active Study Engine:')}
          </span>
          <span dir="ltr" className="text-[#F4F4F6] font-medium font-mono">
            {providerInfo
              ? `${providerInfo.model} (${providerInfo.activeProvider})`
              : bi(language, 'جارٍ التحميل...', 'Loading...')}
          </span>
        </div>
        <span className="text-[#71717A]">
          {bi(
            language,
            'بنية مستقلة عن المزوّد (Gemini · متوافق مع OpenAI · مخطط احتياطي مدمج)',
            'Provider-independent backend (Gemini · OpenAI-compatible · Built-In Non-AI Fallback)'
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Form */}
        <Panel
          className="lg:col-span-5"
          title={bi(language, 'مدخلات الخطة الدراسية المخصصة', 'Personalized Study Plan Inputs')}
          icon={Sparkles}
        >
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label htmlFor="ai-subjects" className="grab-label">
                {bi(language, 'المواد الدراسية (مفصولة بفاصلة)', 'Subjects (comma-separated)')}
              </label>
              <input
                id="ai-subjects"
                type="text"
                value={subjectsText}
                onChange={(e) => setSubjectsText(e.target.value)}
                required
                className="grab-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ai-hours" className="grab-label">
                  {bi(language, 'ساعات / أسبوع', 'Hours / Week')}
                </label>
                <input
                  id="ai-hours"
                  type="number"
                  min={1}
                  max={60}
                  value={hoursPerWeek}
                  onChange={(e) => setHoursPerWeek(Number(e.target.value))}
                  className="grab-input font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ai-exam-date" className="grab-label">
                  {bi(language, 'تاريخ الاختبار (اختياري)', 'Exam Date (optional)')}
                </label>
                <input
                  id="ai-exam-date"
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="grab-input font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ai-difficulty" className="grab-label">
                  {bi(language, 'وتيرة التركيز', 'Intensity Preference')}
                </label>
                <select
                  id="ai-difficulty"
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as 'foundational' | 'balanced' | 'intensive')
                  }
                  className="grab-select"
                >
                  <option value="foundational">
                    {bi(language, 'تأسيسي (30 د)', 'Foundational (30m)')}
                  </option>
                  <option value="balanced">{bi(language, 'متوازن (45 د)', 'Balanced (45m)')}</option>
                  <option value="intensive">{bi(language, 'مكثّف (60 د)', 'Intensive (60m)')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="ai-progress" className="grab-label">
                  {bi(
                    language,
                    `التقدّم الحالي (${currentProgress}%)`,
                    `Current Progress (${currentProgress}%)`
                  )}
                </label>
                <input
                  id="ai-progress"
                  type="range"
                  min={0}
                  max={100}
                  value={currentProgress}
                  onChange={(e) => setCurrentProgress(Number(e.target.value))}
                  className="w-full accent-[#B91C1C] mt-2.5 cursor-pointer"
                />
              </div>
            </div>

            <div>
              <span className="grab-label">
                {bi(language, 'أيام الدراسة المتاحة', 'Available Study Days')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ALL_DAYS.map((day) => {
                  const active = availableDays.includes(day.key);
                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() => toggleDay(day.key)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#B91C1C] border-[#DC2626] text-white'
                          : 'bg-[#0B0B0F] text-[#9A9AA6] border-white/[0.08] hover:text-[#F4F4F6] hover:border-white/[0.15]'
                      }`}
                    >
                      {language === 'ar' ? day.ar : day.enShort}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="submit" disabled={generating} className="grab-btn-primary w-full py-2.5">
              <Sparkles className="w-3.5 h-3.5" />
              {generating
                ? bi(language, 'جارٍ إعداد الخطة الدراسية...', 'Building Study Plan...')
                : bi(language, 'إنشاء خطة دراسية ذكية', 'Generate Study Plan')}
            </button>
          </form>
        </Panel>

        {/* Output Schedule + Saved History */}
        <div className="lg:col-span-7 space-y-6">
          {activePlan ? (
            <Panel
              title={bi(language, 'خارطة الدراسة المقترحة', 'Generated Study Roadmap')}
              subtitle={activePlan.summary}
              icon={CalendarClock}
              action={
                <span className="text-xs font-mono tabular-nums text-[#9A9AA6] whitespace-nowrap">
                  {bi(
                    language,
                    `${activePlan.weeklyHours} ساعة/أسبوع · ${activePlan.recommendedSessionLengthMinutes} د/جلسة`,
                    `${activePlan.weeklyHours}h/wk · ${activePlan.recommendedSessionLengthMinutes}m blocks`
                  )}
                </span>
              }
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="grab-table">
                  <thead>
                    <tr>
                      <th>{bi(language, 'اليوم', 'Day')}</th>
                      <th>{bi(language, 'المادة', 'Subject')}</th>
                      <th>{bi(language, 'المحور والمنهجية', 'Focus & Method')}</th>
                      <th className="text-end">{bi(language, 'المدة', 'Duration')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activePlan.schedule.map((block, idx) => (
                      <tr key={`${block.day}-${idx}`}>
                        <td className="font-medium text-[#F4F4F6] whitespace-nowrap text-xs">
                          {block.day}
                        </td>
                        <td className="text-[#F87171] font-medium whitespace-nowrap text-xs">
                          {block.subject}
                        </td>
                        <td className="text-xs">
                          <div className="text-[#E4E4E9]">{block.focusTopic}</div>
                          <div className="text-[#71717A] text-[11px] mt-0.5">{block.method}</div>
                        </td>
                        <td className="text-end font-mono tabular-nums text-xs text-[#9A9AA6] whitespace-nowrap">
                          {bi(language, `${block.durationMinutes} د`, `${block.durationMinutes}m`)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 p-5 border-t border-white/[0.065] text-xs bg-[#0B0B0F]/50">
                <div className="space-y-2">
                  <div className="font-semibold text-[#F4F4F6]">
                    {bi(language, 'محطات الإتقان والاختبار', 'Exam & Mastery Milestones')}
                  </div>
                  <ul className="space-y-1.5 text-[#9A9AA6] leading-relaxed">
                    {activePlan.milestones.map((m, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="w-1 h-1 rounded-full bg-[#DC2626] mt-2 shrink-0" />
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-[#F4F4F6]">
                    {bi(language, 'إدارة الوقت والتعويض', 'Time Management & Recovery')}
                  </div>
                  <ul className="space-y-1.5 text-[#9A9AA6] leading-relaxed">
                    {activePlan.timeManagementTips.map((tip, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="w-1 h-1 rounded-full bg-[#34D399] mt-2 shrink-0" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Panel>
          ) : (
            <div className="grab-surface">
              <EmptyState
                icon={Sparkles}
                title={bi(language, 'لم يتم إنشاء خطة دراسية بعد', 'No Study Plan Generated Yet')}
                description={bi(
                  language,
                  'أدخل موادك وساعاتك الأسبوعية وتاريخ الاختبار الاختياري لإنشاء جدول مخصص.',
                  'Enter your subjects, weekly availability, and optional exam date to generate a tailored plan.'
                )}
              />
            </div>
          )}

          {savedPlans.length > 0 && (
            <Panel
              title={bi(language, 'الخطط الدراسية المحفوظة', 'Saved Study Plans')}
              icon={BookMarked}
              noPadding
            >
              <div className="divide-y divide-white/[0.055]">
                {savedPlans.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setActivePlan(sp.plan)}
                    className="w-full px-5 py-3 text-start flex items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors text-xs cursor-pointer"
                  >
                    <span className="text-[#F4F4F6] font-medium truncate">{sp.title}</span>
                    <span dir="ltr" className="text-[#71717A] font-mono tabular-nums shrink-0">
                      {sp.provider} · {new Date(sp.createdAt).toLocaleDateString()}
                    </span>
                  </button>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
};
