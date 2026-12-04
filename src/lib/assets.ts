/**
 * Client-side Ghrab Obsidian & Crimson Brand Kit manifest.
 * 100% local assets — zero external internet images.
 */
export const GRAB_ASSETS = {
  logo: '/assets/aistudio/Main_logg-cleaned_7b0583bf.png',
  overviewBanner: '/src/assets/images/grab_overview_banner_1796164218224.jpg',
  giveawayBanner: '/src/assets/images/grab_giveaway_banner_1796164215530.jpg',
  announcementBanner: '/src/assets/images/grab_announcement_banner_1796164217307.jpg',
  governanceBanner: '/src/assets/images/grab_governance_banner_1796164219518.jpg',
  welcomeBanner: '/src/assets/images/grab_welcome_banner_1796157514411.jpg',
  studyBanner: '/src/assets/images/grab_study_banner_1796157514251.jpg',
  eventBanner: '/src/assets/images/grab_event_banner_1796157514008.jpg',
  profileBackdrop: '/src/assets/images/grab_profile_backdrop_1796157513948.jpg',
  achievementCrest: '/src/assets/images/grab_achievement_crest_1796157513720.jpg',
} as const;

export type BannerFocalPosition = 'top' | 'center' | 'bottom';

export interface BrandKitBannerOption {
  id: string;
  url: string;
  nameAr: string;
  nameEn: string;
  tagAr: string;
  tagEn: string;
}

export const GRAB_BRAND_KIT_BANNERS: readonly BrandKitBannerOption[] = [
  {
    id: 'giveaway',
    url: GRAB_ASSETS.giveawayBanner,
    nameAr: 'بانر الجيفاوي القرمزي',
    nameEn: 'Crimson Giveaway Vault',
    tagAr: 'جيفاوي',
    tagEn: 'Giveaway',
  },
  {
    id: 'announcement',
    url: GRAB_ASSETS.announcementBanner,
    nameAr: 'بانر الإعلانات الرسمي',
    nameEn: 'Official Broadcast',
    tagAr: 'إعلانات',
    tagEn: 'Broadcast',
  },
  {
    id: 'overview',
    url: GRAB_ASSETS.overviewBanner,
    nameAr: 'قلعة قيادة غراب',
    nameEn: 'Ghrab Command Citadel',
    tagAr: 'قيادة',
    tagEn: 'Command',
  },
  {
    id: 'event',
    url: GRAB_ASSETS.eventBanner,
    nameAr: 'منصة الفعاليات والقمم',
    nameEn: 'Community Summit Stage',
    tagAr: 'فعاليات',
    tagEn: 'Events',
  },
  {
    id: 'governance',
    url: GRAB_ASSETS.governanceBanner,
    nameAr: 'درع الحوكمة والصلاحيات',
    nameEn: 'Governance Shield',
    tagAr: 'حوكمة',
    tagEn: 'Access',
  },
  {
    id: 'welcome',
    url: GRAB_ASSETS.welcomeBanner,
    nameAr: 'بوابة الترحيب بالعضو',
    nameEn: 'Raven Welcome Gate',
    tagAr: 'ترحيب',
    tagEn: 'Welcome',
  },
  {
    id: 'study',
    url: GRAB_ASSETS.studyBanner,
    nameAr: 'أكاديمية التركيز والدراسة',
    nameEn: 'Study Academy Desk',
    tagAr: 'أكاديمية',
    tagEn: 'Study',
  },
  {
    id: 'profile',
    url: GRAB_ASSETS.profileBackdrop,
    nameAr: 'خلفية ملف غراب الملكية',
    nameEn: 'Obsidian Profile Crest',
    tagAr: 'بروفايل',
    tagEn: 'Profile',
  },
] as const;

export const GRAB_LOCAL_AVATAR_PRESETS = [
  {
    id: 'raven_crest',
    url: GRAB_ASSETS.logo,
    nameAr: 'شعار غراب الرسمي',
    nameEn: 'Ghrab Raven Crest',
  },
  {
    id: 'achievement_crest',
    url: GRAB_ASSETS.achievementCrest,
    nameAr: 'وسام التميز القرمزي',
    nameEn: 'Crimson Achievement Crest',
  },
  {
    id: 'profile_backdrop',
    url: GRAB_ASSETS.profileBackdrop,
    nameAr: 'خلفية غراب الداكنة',
    nameEn: 'Obsidian Crest Tile',
  },
] as const;
