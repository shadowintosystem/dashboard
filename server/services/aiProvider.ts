import { GoogleGenAI, Type } from '@google/genai';
import {
  buildDeterministicStudyPlan,
  type GeneratedStudyPlan,
  type StudyPlanInput,
} from '../core/study';
import { isSafeExternalUrl } from '../core/security';

export interface AiProviderStatus {
  activeProvider: 'gemini' | 'openai-compatible' | 'deterministic-fallback';
  model: string;
  configured: boolean;
}

export function getAiProviderStatus(): AiProviderStatus {
  const preferred = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
  if (preferred === 'openai-compatible' && process.env.AI_API_KEY && process.env.AI_BASE_URL) {
    return {
      activeProvider: 'openai-compatible',
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      configured: true,
    };
  }
  if (process.env.GEMINI_API_KEY && preferred !== 'fallback') {
    return {
      activeProvider: 'gemini',
      model: process.env.AI_MODEL || 'gemini-4-hydrogen',
      configured: true,
    };
  }
  return {
    activeProvider: 'deterministic-fallback',
    model: 'Ghrab Built-In Planner',
    configured: false,
  };
}

export async function generateStudyPlan(input: StudyPlanInput): Promise<GeneratedStudyPlan> {
  const status = getAiProviderStatus();

  if (status.activeProvider === 'deterministic-fallback') {
    return buildDeterministicStudyPlan(input);
  }

  const prompt = [
    `Create a realistic, structured weekly study plan for a Ghrab Academy student.`,
    `Language for all text outputs: ${input.language === 'ar' ? 'Arabic (Modern Standard Arabic)' : 'English'}.`,
    `Subjects: ${input.subjects.join(', ')}`,
    `Available study hours per week: ${input.hoursPerWeek}`,
    `Available study days: ${input.availableDays.join(', ')}`,
    `Difficulty cadence: ${input.difficulty}`,
    input.examDate ? `Target exam date: ${input.examDate}` : 'No fixed exam date — optimize for steady mastery.',
    typeof input.currentProgressPercent === 'number'
      ? `Current progress: ${input.currentProgressPercent}%`
      : '',
    `Ensure schedule blocks fit within the available days and hours, include concrete study methods, exam milestones, and practical time-management advice if the student falls behind.`,
  ]
    .filter(Boolean)
    .join('\n');

  if (status.activeProvider === 'gemini') {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are the Ghrab Study Assistant. Output concise, practical, motivating study plans tailored to the student inputs. Always populate schedule (at least one block per available day), milestones (3-4 items), and timeManagementTips (3-4 items).',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: [
            'summary',
            'weeklyHours',
            'recommendedSessionLengthMinutes',
            'schedule',
            'milestones',
            'timeManagementTips',
          ],
          properties: {
            summary: { type: Type.STRING },
            weeklyHours: { type: Type.NUMBER },
            recommendedSessionLengthMinutes: { type: Type.INTEGER },
            schedule: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['day', 'subject', 'durationMinutes', 'focusTopic', 'method'],
                properties: {
                  day: { type: Type.STRING },
                  subject: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  focusTopic: { type: Type.STRING },
                  method: { type: Type.STRING },
                },
              },
            },
            milestones: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            timeManagementTips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('AI provider returned an empty study plan response.');
    }
    const parsed = JSON.parse(rawText) as Partial<Omit<GeneratedStudyPlan, 'provider'>>;
    const fallback = buildDeterministicStudyPlan(input);
    const validSchedule =
      Array.isArray(parsed.schedule) && parsed.schedule.length > 0
        ? parsed.schedule.filter((b) => b && b.day && b.subject)
        : [];
    return {
      provider: 'gemini',
      summary: parsed.summary?.trim() || fallback.summary,
      weeklyHours: Number(parsed.weeklyHours) > 0 ? Number(parsed.weeklyHours) : fallback.weeklyHours,
      recommendedSessionLengthMinutes:
        Number(parsed.recommendedSessionLengthMinutes) > 0
          ? Number(parsed.recommendedSessionLengthMinutes)
          : fallback.recommendedSessionLengthMinutes,
      schedule: validSchedule.length > 0 ? validSchedule : fallback.schedule,
      milestones:
        Array.isArray(parsed.milestones) && parsed.milestones.length > 0
          ? parsed.milestones
          : fallback.milestones,
      timeManagementTips:
        Array.isArray(parsed.timeManagementTips) && parsed.timeManagementTips.length > 0
          ? parsed.timeManagementTips
          : fallback.timeManagementTips,
    };
  }

  // OpenAI-compatible provider with SSRF protection
  const baseUrl = process.env.AI_BASE_URL!;
  if (!isSafeExternalUrl(baseUrl)) {
    throw new Error('Configured AI_BASE_URL is blocked by SSRF safety rules.');
  }

  const endpoint = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.AI_API_KEY}`,
    },
    body: JSON.stringify({
      model: status.model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are the Ghrab Study Assistant. Return JSON with keys: summary, weeklyHours, recommendedSessionLengthMinutes, schedule (array of {day, subject, durationMinutes, focusTopic, method}), milestones (string[]), timeManagementTips (string[]).',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`External AI provider error (${resp.status}).`);
  }
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('External AI provider returned empty content.');
  }
  const parsed = JSON.parse(content) as Partial<Omit<GeneratedStudyPlan, 'provider'>>;
  const fallback = buildDeterministicStudyPlan(input);
  return {
    provider: 'openai-compatible',
    summary: parsed.summary?.trim() || fallback.summary,
    weeklyHours: Number(parsed.weeklyHours) > 0 ? Number(parsed.weeklyHours) : fallback.weeklyHours,
    recommendedSessionLengthMinutes:
      Number(parsed.recommendedSessionLengthMinutes) > 0
        ? Number(parsed.recommendedSessionLengthMinutes)
        : fallback.recommendedSessionLengthMinutes,
    schedule:
      Array.isArray(parsed.schedule) && parsed.schedule.length > 0 ? parsed.schedule : fallback.schedule,
    milestones:
      Array.isArray(parsed.milestones) && parsed.milestones.length > 0
        ? parsed.milestones
        : fallback.milestones,
    timeManagementTips:
      Array.isArray(parsed.timeManagementTips) && parsed.timeManagementTips.length > 0
        ? parsed.timeManagementTips
        : fallback.timeManagementTips,
  };
}
