import { calculateLevelFromXp, xpForLevel } from './study';

export type BadgeRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export interface BadgeRarityMeta {
  id: BadgeRarity;
  labelAr: string;
  labelEn: string;
  hex: string;
  symbol: string;
  discordEmoji: string;
  rank: number;
}

export const BADGE_RARITY_ORDER: readonly BadgeRarity[] = [
  'common',
  'rare',
  'epic',
  'legendary',
  'mythic',
] as const;

export const BADGE_RARITIES: Record<BadgeRarity, BadgeRarityMeta> = {
  common: {
    id: 'common',
    labelAr: 'عادي',
    labelEn: 'Common',
    hex: '#94A3B8',
    symbol: '●',
    discordEmoji: '⚪',
    rank: 1,
  },
  rare: {
    id: 'rare',
    labelAr: 'نادر',
    labelEn: 'Rare',
    hex: '#38BDF8',
    symbol: '◆',
    discordEmoji: '🔵',
    rank: 2,
  },
  epic: {
    id: 'epic',
    labelAr: 'ملحمي',
    labelEn: 'Epic',
    hex: '#A855F7',
    symbol: '❖',
    discordEmoji: '🟣',
    rank: 3,
  },
  legendary: {
    id: 'legendary',
    labelAr: 'أسطوري',
    labelEn: 'Legendary',
    hex: '#F59E0B',
    symbol: '★',
    discordEmoji: '🟡',
    rank: 4,
  },
  mythic: {
    id: 'mythic',
    labelAr: 'خرافي',
    labelEn: 'Mythic',
    hex: '#EF4444',
    symbol: '✦',
    discordEmoji: '🔴',
    rank: 5,
  },
};

export function normalizeBadgeRarity(raw?: string | null): BadgeRarity {
  const key = (raw || '').trim().toLowerCase();
  if (key === 'obsidian') return 'mythic';
  if (
    key === 'common' ||
    key === 'rare' ||
    key === 'epic' ||
    key === 'legendary' ||
    key === 'mythic'
  ) {
    return key;
  }
  return 'common';
}

export function getBadgeRarityMeta(raw?: string | null): BadgeRarityMeta {
  return BADGE_RARITIES[normalizeBadgeRarity(raw)];
}

export type ProgressionMetric = 'xp' | 'points' | 'level';
export type ProgressionOperation = 'add' | 'deduct' | 'set';

export const MAX_XP_VALUE = 10_000_000;
export const MAX_POINTS_VALUE = 10_000_000;
export const MAX_LEVEL_VALUE = 200;

export interface ProgressionAdjustmentInput {
  currentXp: number;
  currentPoints: number;
  currentLevel: number;
  metric: ProgressionMetric;
  operation: ProgressionOperation;
  amount: number;
}

export interface ProgressionAdjustmentResult {
  metric: ProgressionMetric;
  operation: ProgressionOperation;
  amount: number;
  beforeValue: number;
  afterValue: number;
  nextXp: number;
  nextPoints: number;
  nextLevel: number;
}

function applyArithmetic(current: number, operation: ProgressionOperation, amount: number): number {
  const safeAmount = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (operation === 'add') return current + safeAmount;
  if (operation === 'deduct') return current - safeAmount;
  return safeAmount;
}

/**
 * Pure deterministic progression calculator for Owner / Authorized Admin adjustments.
 * - Clamps XP & Points to [0, 10_000_000] and Level to [1, 200].
 * - Keeps XP and Level synchronized whenever either XP or Level is modified.
 */
export function applyProgressionAdjustment(
  input: ProgressionAdjustmentInput
): ProgressionAdjustmentResult {
  const safeXp = Math.max(0, Math.floor(input.currentXp || 0));
  const safePoints = Math.max(0, Math.floor(input.currentPoints || 0));
  const safeLevel = Math.max(1, Math.min(MAX_LEVEL_VALUE, Math.floor(input.currentLevel || 1)));
  const safeAmount = Math.max(0, Math.floor(Number.isFinite(input.amount) ? input.amount : 0));

  if (input.metric === 'xp') {
    const rawNext = applyArithmetic(safeXp, input.operation, safeAmount);
    const nextXp = Math.max(0, Math.min(MAX_XP_VALUE, rawNext));
    const nextLevel = calculateLevelFromXp(nextXp).level;
    return {
      metric: 'xp',
      operation: input.operation,
      amount: safeAmount,
      beforeValue: safeXp,
      afterValue: nextXp,
      nextXp,
      nextPoints: safePoints,
      nextLevel,
    };
  }

  if (input.metric === 'points') {
    const rawNext = applyArithmetic(safePoints, input.operation, safeAmount);
    const nextPoints = Math.max(0, Math.min(MAX_POINTS_VALUE, rawNext));
    return {
      metric: 'points',
      operation: input.operation,
      amount: safeAmount,
      beforeValue: safePoints,
      afterValue: nextPoints,
      nextXp: safeXp,
      nextPoints,
      nextLevel: safeLevel,
    };
  }

  // metric === 'level'
  const rawNext = applyArithmetic(safeLevel, input.operation, safeAmount);
  const nextLevel = Math.max(1, Math.min(MAX_LEVEL_VALUE, rawNext));
  const nextXp = xpForLevel(nextLevel);
  return {
    metric: 'level',
    operation: input.operation,
    amount: safeAmount,
    beforeValue: safeLevel,
    afterValue: nextLevel,
    nextXp,
    nextPoints: safePoints,
    nextLevel,
  };
}
