import type { Language } from '../types/grab';

export type BadgeRarityKey = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export interface BadgeRarityVisual {
  id: BadgeRarityKey;
  labelAr: string;
  labelEn: string;
  symbol: string;
  hex: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
  badgeClass: string;
  glowShadow: string;
  cardAura: string;
}

export const BADGE_RARITY_LIST: readonly BadgeRarityVisual[] = [
  {
    id: 'common',
    labelAr: 'عادي',
    labelEn: 'Common',
    symbol: '●',
    hex: '#94A3B8',
    borderClass: 'border-slate-400/30',
    bgClass: 'bg-slate-400/10',
    textClass: 'text-slate-300',
    badgeClass: 'bg-slate-500/15 text-slate-200 border-slate-400/35',
    glowShadow: '0 0 18px rgba(148, 163, 184, 0.14)',
    cardAura: 'linear-gradient(135deg, rgba(148,163,184,0.08) 0%, rgba(11,11,15,0.92) 60%)',
  },
  {
    id: 'rare',
    labelAr: 'نادر',
    labelEn: 'Rare',
    symbol: '◆',
    hex: '#38BDF8',
    borderClass: 'border-sky-400/45',
    bgClass: 'bg-sky-400/12',
    textClass: 'text-sky-300',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/45',
    glowShadow: '0 0 22px rgba(56, 189, 248, 0.22)',
    cardAura: 'linear-gradient(135deg, rgba(56,189,248,0.12) 0%, rgba(11,11,15,0.92) 62%)',
  },
  {
    id: 'epic',
    labelAr: 'ملحمي',
    labelEn: 'Epic',
    symbol: '❖',
    hex: '#A855F7',
    borderClass: 'border-purple-400/50',
    bgClass: 'bg-purple-500/14',
    textClass: 'text-purple-300',
    badgeClass: 'bg-purple-500/20 text-purple-200 border-purple-400/55',
    glowShadow: '0 0 26px rgba(168, 85, 247, 0.28)',
    cardAura: 'linear-gradient(135deg, rgba(168,85,247,0.16) 0%, rgba(11,11,15,0.92) 62%)',
  },
  {
    id: 'legendary',
    labelAr: 'أسطوري',
    labelEn: 'Legendary',
    symbol: '★',
    hex: '#F59E0B',
    borderClass: 'border-amber-400/60',
    bgClass: 'bg-amber-500/15',
    textClass: 'text-amber-300',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/65',
    glowShadow: '0 0 30px rgba(245, 158, 11, 0.34)',
    cardAura: 'linear-gradient(135deg, rgba(245,158,11,0.18) 0%, rgba(11,11,15,0.92) 62%)',
  },
  {
    id: 'mythic',
    labelAr: 'خرافي',
    labelEn: 'Mythic',
    symbol: '✦',
    hex: '#EF4444',
    borderClass: 'border-red-500/70',
    bgClass: 'bg-red-500/18',
    textClass: 'text-red-300',
    badgeClass: 'bg-red-600/25 text-red-200 border-red-500/75',
    glowShadow: '0 0 36px rgba(239, 68, 68, 0.42)',
    cardAura: 'linear-gradient(135deg, rgba(239,68,68,0.22) 0%, rgba(127,29,29,0.12) 38%, rgba(11,11,15,0.94) 72%)',
  },
] as const;

const RARITY_MAP: Record<BadgeRarityKey, BadgeRarityVisual> = {
  common: BADGE_RARITY_LIST[0],
  rare: BADGE_RARITY_LIST[1],
  epic: BADGE_RARITY_LIST[2],
  legendary: BADGE_RARITY_LIST[3],
  mythic: BADGE_RARITY_LIST[4],
};

export function normalizeFrontendRarity(raw?: string | null): BadgeRarityKey {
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

export function getRarityVisual(raw?: string | null): BadgeRarityVisual {
  return RARITY_MAP[normalizeFrontendRarity(raw)];
}

export function getRarityLabel(raw: string | null | undefined, language: Language): string {
  const meta = getRarityVisual(raw);
  return language === 'ar' ? meta.labelAr : meta.labelEn;
}
