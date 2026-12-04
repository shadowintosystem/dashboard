export interface StudySessionTiming {
  startedAtMs: number;
  endedAtMs: number;
  totalPausedMs: number;
}

/**
 * Computes active study minutes excluding paused intervals.
 * Caps a single continuous session at 600 minutes (10 hours) to prevent AFK inflation.
 */
export function computeStudyDurationMinutes(timing: StudySessionTiming): number {
  const rawElapsed = Math.max(0, timing.endedAtMs - timing.startedAtMs - Math.max(0, timing.totalPausedMs));
  const minutes = Math.round(rawElapsed / 60000);
  return Math.min(600, Math.max(0, minutes));
}

/**
 * Anti-spam XP calculator for study sessions:
 * - Sessions under 5 minutes earn 0 XP (prevents start/stop spam)
 * - 4 XP per focused minute up to 180 minutes per session
 * - +15% group study collaboration bonus
 * - +20% streak bonus when streak >= 3 days
 */
export function calculateStudyXp(params: {
  durationMinutes: number;
  isGroup: boolean;
  currentStreakDays: number;
}): number {
  if (params.durationMinutes < 5) return 0;
  const effectiveMinutes = Math.min(params.durationMinutes, 180);
  let xp = effectiveMinutes * 4;
  if (params.isGroup) {
    xp = Math.round(xp * 1.15);
  }
  if (params.currentStreakDays >= 3) {
    xp = Math.round(xp * 1.2);
  }
  return xp;
}

/**
 * Progressive level curve: Level L requires total XP = 100 * (L - 1)^1.6
 */
export function calculateLevelFromXp(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (xpForLevel(level + 1) <= safeXp && level < 200) {
    level++;
  }
  const floorXp = xpForLevel(level);
  const ceilXp = xpForLevel(level + 1);
  const span = Math.max(1, ceilXp - floorXp);
  const progressPercent = Math.min(100, Math.max(0, Math.round(((safeXp - floorXp) / span) * 100)));
  return {
    level,
    currentLevelXp: safeXp - floorXp,
    nextLevelXp: span,
    progressPercent,
  };
}

export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.floor(100 * Math.pow(level - 1, 1.6));
}

export interface StudyPlanInput {
  subjects: string[];
  hoursPerWeek: number;
  availableDays: string[];
  examDate?: string;
  difficulty: 'foundational' | 'balanced' | 'intensive';
  currentProgressPercent?: number;
  language?: 'en' | 'ar';
}

export interface StudyPlanBlock {
  day: string;
  subject: string;
  durationMinutes: number;
  focusTopic: string;
  method: string;
}

export interface GeneratedStudyPlan {
  provider: 'gemini' | 'openai-compatible' | 'deterministic-fallback';
  summary: string;
  weeklyHours: number;
  recommendedSessionLengthMinutes: number;
  schedule: StudyPlanBlock[];
  milestones: string[];
  timeManagementTips: string[];
}

/**
 * Deterministic non-AI study plan generator used whenever no external AI provider
 * is configured. Produces an actionable, balanced weekly schedule.
 */
export function buildDeterministicStudyPlan(input: StudyPlanInput): GeneratedStudyPlan {
  const cleanSubjects = input.subjects.map((s) => s.trim()).filter(Boolean);
  const subjects = cleanSubjects.length > 0 ? cleanSubjects : ['Core Subject'];
  const days = input.availableDays.length > 0 ? input.availableDays : ['Monday', 'Wednesday', 'Friday', 'Saturday'];
  const weeklyHours = Math.max(1, Math.min(60, input.hoursPerWeek));
  const totalMinutes = weeklyHours * 60;
  const sessionLength = input.difficulty === 'intensive' ? 60 : input.difficulty === 'balanced' ? 45 : 30;
  const sessionsPerWeek = Math.max(days.length, Math.round(totalMinutes / sessionLength));
  const isAr = input.language === 'ar';

  const methodsEn = [
    'Active recall & summary notes',
    'Timed problem-solving drill',
    'Concept mapping & spaced repetition',
    'Past-paper simulation & error log',
  ];
  const methodsAr = [
    'الاسترجاع النشط وتلخيص المفاهيم',
    'حل تمارين عملية بوقت محدد',
    'خرائط ذهنية ومراجعة متباعدة',
    'محاكاة اختبارات سابقة وتحليل الأخطاء',
  ];

  const schedule: StudyPlanBlock[] = [];
  for (let i = 0; i < sessionsPerWeek; i++) {
    const day = days[i % days.length];
    const subject = subjects[i % subjects.length];
    const cycle = Math.floor(i / subjects.length) + 1;
    const methods = isAr ? methodsAr : methodsEn;
    schedule.push({
      day,
      subject,
      durationMinutes: sessionLength,
      focusTopic: isAr
        ? `الوحدة ${cycle}: ترسيخ الأساسيات وتطبيق عملي في ${subject}`
        : `Cycle ${cycle}: Core principles & applied practice in ${subject}`,
      method: methods[i % methods.length],
    });
  }

  const examNote = input.examDate
    ? isAr
      ? `الاستعداد للاختبار بتاريخ ${input.examDate} مع تخصيص آخر أسبوعين للمراجعة الشاملة.`
      : `Paced toward exam date ${input.examDate} with the final two weeks reserved for full mock reviews.`
    : isAr
      ? 'خطة أسبوعية منتظمة لبناء الاستمرارية دون إرهاق.'
      : 'Steady weekly cadence designed to sustain focus consistency without burnout.';

  return {
    provider: 'deterministic-fallback',
    summary: isAr
      ? `خطة دراسية منظمة لـ ${subjects.length} مادة بمعدل ${weeklyHours} ساعة أسبوعياً (${sessionLength} دقيقة لكل جلسة). ${examNote}`
      : `Structured study plan across ${subjects.length} subject(s) at ${weeklyHours}h/week (${sessionLength}-minute focused blocks). ${examNote}`,
    weeklyHours,
    recommendedSessionLengthMinutes: sessionLength,
    schedule,
    milestones: isAr
      ? [
          `الأسبوع 1–2: تغطية المفاهيم الأساسية في ${subjects.join('، ')}`,
          'الأسبوع 3: مراجعة متباعدة وحل مجموعات تمارين متوسطة الصعوبة',
          'الأسبوع 4: جلسات محاكاة زمنية ومعالجة نقاط الضعف المرصودة',
        ]
      : [
          `Weeks 1–2: Complete foundational coverage across ${subjects.join(', ')}`,
          'Week 3: Spaced repetition review and timed intermediate drills',
          'Week 4: Full-length mock sessions and targeted gap remediation',
        ],
    timeManagementTips: isAr
      ? [
          'استخدم مؤقت نظام الدراسة في Ghrab مع استراحة 10 دقائق بعد كل جلسة.',
          'أغلق الإشعارات غير الضرورية وابدأ بالمادة الأصعب في أول جلسة.',
          'إذا فاتتك جلسة، وزّع وقتها على يومين لاحقين بدلاً من تكديسها في يوم واحد.',
        ]
      : [
          'Track each block with the Ghrab Study Timer and take a 10-minute break between blocks.',
          'Start each day with your highest-difficulty subject while mental energy is highest.',
          'If you fall behind by a session, redistribute 15 minutes across the next two days instead of cramming.',
        ],
  };
}
