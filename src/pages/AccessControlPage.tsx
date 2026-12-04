import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Eye,
  Lock,
  MessageSquare,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  UserCog,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import { PageBanner } from '../components/ui';
import { bi, TRANSLATIONS } from '../i18n/translations';
import type { Language, PageId, PreviewPersona, RoleSummary } from '../types/grab';

interface AccessPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  permissions: string[];
}

interface MemberAccessRow {
  id: string;
  username: string;
  displayName: string;
  isOwner: boolean;
  status: string;
  roles: Array<{ id: string; name: string; hierarchy: number }>;
  overrides: Array<{ permission: string; effect: 'allow' | 'deny' }>;
  effectivePermissions: string[];
  deniedPermissions: string[];
  allowedPages: PageId[];
}

interface PermissionsPayload {
  allPermissions: string[];
  ownerOnlyPermissions: string[];
  discordCapabilities?: string[];
  accessPresets: AccessPreset[];
  roles: Array<RoleSummary & { allowedPages: PageId[] }>;
  members: MemberAccessRow[];
}

type PermCategory = 'stats_admin' | 'community_pages' | 'writing' | 'actions';
type PillarTab = 'all' | 'visibility' | 'writing' | 'actions' | 'discord';

interface PermMeta {
  key: string;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  category: PermCategory;
}

interface DiscordCapMeta {
  key: string;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  group: 'chat_voice' | 'mod_admin';
}

const PERMISSION_CATALOG: PermMeta[] = [
  // 1. Server Stats & Admin Visibility
  {
    key: 'overview.view',
    ar: 'مركز التحكم وإحصائيات السيرفر',
    en: 'Control Center & Server Stats',
    descAr: 'رؤية أرقام السيرفر الحية، النشاط العام، والأجهزة المتصلة',
    descEn: 'View live server telemetry, active counts, and charts',
    category: 'stats_admin',
  },
  {
    key: 'analytics.view',
    ar: 'التحليلات والرسوم البيانية',
    en: 'Server Analytics',
    descAr: 'استعراض تقارير النمو اليومية والأسبوعية والشهرية',
    descEn: 'Inspect daily, weekly, and monthly community trends',
    category: 'stats_admin',
  },
  {
    key: 'health.view',
    ar: 'صحة النظام والخادم',
    en: 'System Health & Diagnostics',
    descAr: 'مؤشرات الذاكرة وقاعدة البيانات واتصال البوت',
    descEn: 'Inspect DB latency, bot gateway, and memory diagnostics',
    category: 'stats_admin',
  },
  {
    key: 'members.view',
    ar: 'دليل الأعضاء ورؤية ملفات الآخرين',
    en: 'Member Directory & Other Profiles',
    descAr: 'إذا كان مغلقاً: يرى العضو ملفه الشخصي فقط ولا يرى أي عضو آخر',
    descEn: 'When off: member can ONLY see their own personal profile',
    category: 'stats_admin',
  },
  {
    key: 'invites.view',
    ar: 'تتبع الدعوات ورسائل الأعضاء',
    en: 'Invites & Message Tracker',
    descAr: 'معرفة كم رسالة أرسل كل عضو وكم شخص دخل من دعوته',
    descEn: 'Inspect every member’s messages sent and invite attribution',
    category: 'stats_admin',
  },
  {
    key: 'security.view',
    ar: 'مركز الأمان والحوادث',
    en: 'Security Center',
    descAr: 'متابعة تنبيهات الاختراق والهجمات والتهديدات',
    descEn: 'Inspect security alerts and threat logs',
    category: 'stats_admin',
  },
  {
    key: 'audit.view',
    ar: 'سجلات التدقيق (حصري للمالك)',
    en: 'Audit Log (Owner Only)',
    descAr: 'متاح حصرياً لمالك السيرفر لتتبع تغييرات الرتب والإعدادات وطرد الأعضاء',
    descEn: 'Strictly owner-only audit trail for role changes, config updates, and member kicks',
    category: 'stats_admin',
  },

  // 2. Community & Academy Visibility (What They Can SEE)
  {
    key: 'profile.view',
    ar: 'الملف الشخصي للعضو',
    en: 'Own Member Profile',
    descAr: 'عرض بطاقة العضو الشخصية ومستواه وإنجازاته فقط',
    descEn: 'View personal Ghrab card, XP bar, and own achievements',
    category: 'community_pages',
  },
  {
    key: 'giveaways.view',
    ar: 'رؤية صفحة الجيفاوي والسحوبات',
    en: 'View Giveaways Page',
    descAr: 'إظهار صفحة السحوبات في القائمة (للمشاهدة فقط بدون إطلاق)',
    descEn: 'Show giveaways page in sidebar (read-only unless write/enter is granted)',
    category: 'community_pages',
  },
  {
    key: 'announcements.view',
    ar: 'رؤية مركز الإعلانات (قراءة فقط)',
    en: 'View Announcements (Read-Only)',
    descAr: 'قراءة إعلانات السيرفر والأخبار دون صلاحية الكتابة أو الإرسال',
    descEn: 'Read server announcements without publishing capability',
    category: 'community_pages',
  },
  {
    key: 'events.view',
    ar: 'رؤية الفعاليات والأنشطة',
    en: 'View Community Events',
    descAr: 'استعراض الورش والفعاليات والتسجيل بها',
    descEn: 'Browse and RSVP to community events',
    category: 'community_pages',
  },
  {
    key: 'tickets.view',
    ar: 'رؤية صفحة التذاكر والدعم',
    en: 'View Support Tickets',
    descAr: 'عرض التذاكر وطابور الدعم الفني',
    descEn: 'View support queue and ticket threads',
    category: 'community_pages',
  },
  {
    key: 'voice.manage_own',
    ar: 'الغرف الصوتية الخاصة',
    en: 'Personal Temp Voice',
    descAr: 'إنشاء وإدارة غرفته الصوتية المؤقتة',
    descEn: 'Create and control own temporary voice room',
    category: 'community_pages',
  },
  {
    key: 'study.use',
    ar: 'نظام الدراسة وجلسات التركيز',
    en: 'Study System & Pomodoro',
    descAr: 'بدء جلسات البومودورو وتوثيق وقت الدراسة',
    descEn: 'Use study sessions and Pomodoro focus tracking',
    category: 'community_pages',
  },
  {
    key: 'ai.use',
    ar: 'مساعد الدراسة الذكي',
    en: 'AI Study Assistant',
    descAr: 'توليد جداول دراسية مخصصة بالذكاء الاصطناعي',
    descEn: 'Generate personalized study plans',
    category: 'community_pages',
  },
  {
    key: 'achievements.view',
    ar: 'رؤية الإنجازات والأوسمة',
    en: 'Achievements Catalog',
    descAr: 'استعراض جميع الأوسمة والإنجازات المتاحة',
    descEn: 'Browse all available server badges and milestones',
    category: 'community_pages',
  },
  {
    key: 'leaderboard.view',
    ar: 'رؤية لوحات الصدارة',
    en: 'Leaderboards',
    descAr: 'عرض ترتيب الأعضاء المتصدرين في السيرفر',
    descEn: 'View community rankings and top members',
    category: 'community_pages',
  },

  // 3. Writing, Publishing & Interactions (What They Can WRITE / POST)
  {
    key: 'giveaways.enter',
    ar: 'التفاعل والدخول في الجيفاوي',
    en: 'React & Enter Giveaways',
    descAr: 'السماح بالضغط على الرياكت للمشاركة في السحوبات النشطة',
    descEn: 'Allow reacting to enter active giveaway draws',
    category: 'writing',
  },
  {
    key: 'giveaways.manage',
    ar: 'إنشاء الجيفاوي وتغيير صورته وسحب الفائز',
    en: 'Create Giveaways, Edit Banners & Draw Winners',
    descAr: 'إطلاق سحوبات جديدة، تعديل صور البانر، وسحب الفائزين أو إعادة السحب',
    descEn: 'Launch giveaways, change giveaway banners, and draw/reroll winners',
    category: 'writing',
  },
  {
    key: 'announcements.send',
    ar: 'كتابة ونشر الإعلانات وتغيير بانرها',
    en: 'Write & Publish Announcements + Banners',
    descAr: 'كتابة إعلانات Components V2 وإرسالها أو جدولتها وتعديل صورها',
    descEn: 'Compose, schedule, send announcements and edit their banner media',
    category: 'writing',
  },
  {
    key: 'events.manage',
    ar: 'إنشاء ونشر الفعاليات المجتمعية',
    en: 'Create & Publish Events',
    descAr: 'إضافة فعاليات جديدة وتحديد البانر والسعة القصوى',
    descEn: 'Publish new community events and configure their banners',
    category: 'writing',
  },
  {
    key: 'media.upload',
    ar: 'رفع صور وبانرات مخصصة من الجهاز',
    en: 'Upload Custom Local Banners',
    descAr: 'السماح برفع صور محلية للبانرات داخل الجيفاوي والإعلانات والفعاليات',
    descEn: 'Allow uploading local image banners for giveaways, announcements, and events',
    category: 'writing',
  },
  {
    key: 'tickets.create',
    ar: 'فتح تذكرة دعم جديدة',
    en: 'Open New Support Tickets',
    descAr: 'السماح للعضو بكتابة وفتح تذاكر دعم جديدة',
    descEn: 'Allow writing and opening new support tickets',
    category: 'writing',
  },
  {
    key: 'tickets.reply',
    ar: 'كتابة ردود داخل التذاكر',
    en: 'Write Replies Inside Tickets',
    descAr: 'السماح بإرسال رسائل وردود داخل التذاكر المفتوحة',
    descEn: 'Allow posting replies inside open ticket threads',
    category: 'writing',
  },
  {
    key: 'squads.create',
    ar: 'إنشاء فرق الدراسة الجماعية',
    en: 'Create Study Squads',
    descAr: 'السماح بإنشاء فرق بومودورو جديدة وتحديد أهدافها',
    descEn: 'Allow creating new Pomodoro study squads',
    category: 'writing',
  },
  {
    key: 'commands.manage',
    ar: 'إنشاء وتعديل أوامر البوت المخصصة',
    en: 'Write & Edit Custom Bot Commands',
    descAr: 'إضافة محفّزات ورسائل رد تلقائي مخصصة للبوت',
    descEn: 'Create, edit, and delete custom bot auto-responders',
    category: 'writing',
  },

  // 4. Moderation & Administrative Actions (What They Can DO / ACT)
  {
    key: 'permissions.manage',
    ar: 'إدارة الصلاحيات والظهور للرتب والأعضاء',
    en: 'Manage Access & Role Matrix',
    descAr: 'التحكم الكامل فيما تراه وتكتبه وتفعله كل رتبة وكل عضو',
    descEn: 'Configure per-role and per-member view, write, and action rules',
    category: 'actions',
  },
  {
    key: 'members.manage_roles',
    ar: 'تعيين وإزالة رتب الأعضاء',
    en: 'Assign & Sync Member Roles',
    descAr: 'منح الرتب الأدنى ومزامنتها مع ديسكورد',
    descEn: 'Assign or remove lower-hierarchy member roles',
    category: 'actions',
  },
  {
    key: 'config.manage',
    ar: 'إعدادات السيرفر واستوديو الترحيب GIF',
    en: 'Server Config & Welcome GIF Studio',
    descAr: 'تعديل الأنظمة الـ 15 وتخصيص بطاقة الترحيب المتحركة GIF',
    descEn: 'Configure ecosystem modules and Welcome GIF studio',
    category: 'actions',
  },
  {
    key: 'moderation.view',
    ar: 'الوصول لمركز الإشراف وسجل المخالفات',
    en: 'Access Moderation Center',
    descAr: 'رؤية صفحة الإشراف وسجل التحذيرات والحماية التلقائية',
    descEn: 'Access Moderation and Auto-Moderation console',
    category: 'actions',
  },
  {
    key: 'moderation.warn',
    ar: 'توجيه التحذيرات الرسمية',
    en: 'Issue Warnings',
    descAr: 'تسجيل تحذيرات رسمية للأعضاء المخالفين',
    descEn: 'Issue audited warnings to members',
    category: 'actions',
  },
  {
    key: 'moderation.timeout',
    ar: 'إسكات مؤقت (Timeout)',
    en: 'Timeout Members',
    descAr: 'فرض إسكات مؤقت على الأعضاء المخالفين',
    descEn: 'Apply temporary timeouts',
    category: 'actions',
  },
  {
    key: 'moderation.restrict',
    ar: 'تقييد عضو داخل السيرفر (Restrict)',
    en: 'Restrict Member',
    descAr: 'فرض قيود كتابة أو تفاعل مؤقتة على عضو مخالف',
    descEn: 'Place temporary interaction restrictions on a member',
    category: 'actions',
  },
  {
    key: 'moderation.kick',
    ar: 'طرد الأعضاء (Kick)',
    en: 'Kick Members',
    descAr: 'طرد الأعضاء من السيرفر',
    descEn: 'Kick members from the server',
    category: 'actions',
  },
  {
    key: 'moderation.ban',
    ar: 'حظر الأعضاء (Ban)',
    en: 'Ban Members',
    descAr: 'حظر الأعضاء نهائياً من السيرفر',
    descEn: 'Ban members permanently from the server',
    category: 'actions',
  },
  {
    key: 'automod.manage',
    ar: 'إدارة قواعد الحماية التلقائية',
    en: 'Manage Auto-Mod Rules',
    descAr: 'إنشاء وتعديل قواعد مكافحة السبام والروابط',
    descEn: 'Create and toggle Auto-Moderation rules',
    category: 'actions',
  },
  {
    key: 'tickets.manage',
    ar: 'استلام وإغلاق التذاكر وملاحظات الفريق',
    en: 'Claim, Close Tickets & Internal Notes',
    descAr: 'إدارة التذاكر وإضافة ملاحظات سرية للفريق وإغلاقها',
    descEn: 'Claim, transfer, post internal staff notes, and close tickets',
    category: 'actions',
  },
  {
    key: 'tickets.configure',
    ar: 'تخصيص أنواع وفئات التذاكر',
    en: 'Configure Ticket Types',
    descAr: 'إنشاء وتفعيل أو إيقاف أقسام التذاكر',
    descEn: 'Create and configure support ticket categories',
    category: 'actions',
  },
  {
    key: 'voice.manage_all',
    ar: 'التحكم بجميع الغرف الصوتية',
    en: 'Manage All Voice Rooms',
    descAr: 'قفل أو إدارة غرف الآخرين الصوتية',
    descEn: 'Lock or manage any member’s voice room',
    category: 'actions',
  },
  {
    key: 'achievements.manage',
    ar: 'منح وإدارة الأوسمة والإنجازات',
    en: 'Manage Achievements',
    descAr: 'منح أوسمة مخصصة للأعضاء وتعديل قواعدها وندرتها',
    descEn: 'Award and configure custom achievements and rarity tiers',
    category: 'actions',
  },
  {
    key: 'xp.manage',
    ar: 'إدارة الليفلات والنقاط والـ XP',
    en: 'Manage Levels, Points & XP',
    descAr: 'السماح بإضافة أو خصم أو تعيين الليفلات والنقاط والـ XP للأعضاء مع تسجيل اللوجات',
    descEn: 'Allow adding, deducting, or setting member Levels, Points, and XP with audit logging',
    category: 'actions',
  },
  {
    key: 'security.contain',
    ar: 'الاحتواء الأمني الفوري',
    en: 'Security Containment',
    descAr: 'تفعيل إجراءات الاحتواء الفوري عند الهجمات',
    descEn: 'Trigger safe containment actions during incidents',
    category: 'actions',
  },
  {
    key: 'backup.create',
    ar: 'إنشاء النسخ الاحتياطي',
    en: 'Create Backups',
    descAr: 'أخذ نسخ احتياطية موثقة لقاعدة البيانات',
    descEn: 'Create checksum-verified database snapshots',
    category: 'actions',
  },
  {
    key: 'bot.setup',
    ar: 'تهيئة البوت (!setup) — للمالك فقط',
    en: 'Bot Setup (!setup) — Owner Only',
    descAr: 'صلاحية حصرية للمالك لإدارة مخطط التأسيس',
    descEn: 'Owner-exclusive bot setup blueprint control',
    category: 'actions',
  },
  {
    key: 'backup.restore',
    ar: 'استعادة النسخ الاحتياطي — للمالك فقط',
    en: 'Restore Backups — Owner Only',
    descAr: 'صلاحية حصرية للمالك لاستعادة قاعدة البيانات',
    descEn: 'Owner-exclusive database restore',
    category: 'actions',
  },
  {
    key: 'security.owner_confirm',
    ar: 'تأكيد الإجراءات الحساسة — للمالك فقط',
    en: 'Owner Security Confirm — Owner Only',
    descAr: 'صلاحية حصرية للمالك للإجراءات الحرجة',
    descEn: 'Owner-exclusive destructive confirmation',
    category: 'actions',
  },
];

const DISCORD_CAPABILITY_CATALOG: DiscordCapMeta[] = [
  // Chat, Media & Voice
  {
    key: 'SEND_MESSAGES',
    ar: 'الكتابة وإرسال الرسائل في القنوات',
    en: 'Send Messages in Channels',
    descAr: 'السماح للرتبة بالكتابة داخل القنوات النصية في ديسكورد',
    descEn: 'Allow writing messages inside Discord text channels',
    group: 'chat_voice',
  },
  {
    key: 'SEND_MESSAGES_IN_THREADS',
    ar: 'الكتابة داخل المواضيع الفرعية (Threads)',
    en: 'Send Messages in Threads',
    descAr: 'الرد والكتابة داخل المواضيع الفرعية',
    descEn: 'Reply and participate inside public/private threads',
    group: 'chat_voice',
  },
  {
    key: 'CREATE_PUBLIC_THREADS',
    ar: 'إنشاء مواضيع فرعية جديدة',
    en: 'Create Public Threads',
    descAr: 'فتح نقاشات فرعية جديدة تحت الرسائل',
    descEn: 'Start new public discussion threads',
    group: 'chat_voice',
  },
  {
    key: 'EMBED_LINKS',
    ar: 'نشر الروابط والمعاينات المضمّنة',
    en: 'Embed Links',
    descAr: 'إظهار معاينة الروابط المرسلة داخل الشات',
    descEn: 'Show rich previews for posted links',
    group: 'chat_voice',
  },
  {
    key: 'ATTACH_FILES',
    ar: 'إرفاق الصور والملفات',
    en: 'Attach Files & Images',
    descAr: 'رفع صور أو ملفات داخل قنوات ديسكورد',
    descEn: 'Upload images and files in Discord channels',
    group: 'chat_voice',
  },
  {
    key: 'ADD_REACTIONS',
    ar: 'إضافة التفاعلات والرياكت',
    en: 'Add Reactions',
    descAr: 'التفاعل بالرموز التعبيرية على الرسائل والجيفاوي',
    descEn: 'Add emoji reactions to messages and giveaways',
    group: 'chat_voice',
  },
  {
    key: 'USE_EXTERNAL_EMOJIS',
    ar: 'استخدام الإيموجي الخارجية',
    en: 'Use External Emojis',
    descAr: 'استخدام رموز تعبيرية من سيرفرات أخرى',
    descEn: 'Use emojis from other servers',
    group: 'chat_voice',
  },
  {
    key: 'MENTION_EVERYONE',
    ar: 'منشن الجميع (@everyone / @here)',
    en: 'Mention @everyone & @here',
    descAr: 'تنبيه كافة أعضاء السيرفر في القنوات (حساس)',
    descEn: 'Ping all server members in channels (sensitive)',
    group: 'chat_voice',
  },
  {
    key: 'CONNECT',
    ar: 'الدخول إلى القنوات الصوتية',
    en: 'Connect to Voice Channels',
    descAr: 'السماح بالانضمام للغرف الصوتية',
    descEn: 'Allow joining voice channels',
    group: 'chat_voice',
  },
  {
    key: 'SPEAK',
    ar: 'التحدث داخل القنوات الصوتية',
    en: 'Speak in Voice Channels',
    descAr: 'تفعيل الميكروفون والتحدث في الغرف الصوتية',
    descEn: 'Use microphone inside voice channels',
    group: 'chat_voice',
  },

  // Moderation & Server Admin
  {
    key: 'MANAGE_MESSAGES',
    ar: 'حذف وتثبيت رسائل الآخرين',
    en: 'Manage Messages',
    descAr: 'حذف الرسائل المخالفة وتثبيت الرسائل المهمة',
    descEn: 'Delete other members’ messages and pin announcements',
    group: 'mod_admin',
  },
  {
    key: 'MODERATE_MEMBERS',
    ar: 'إسكات الأعضاء (Timeout في ديسكورد)',
    en: 'Moderate Members (Timeout)',
    descAr: 'منع العضو مؤقتاً من الكتابة أو التحدث في ديسكورد',
    descEn: 'Temporarily timeout members in Discord',
    group: 'mod_admin',
  },
  {
    key: 'MUTE_MEMBERS',
    ar: 'كتم الميكروفون في الصوت (Server Mute)',
    en: 'Mute Members in Voice',
    descAr: 'كتم صوت الأعضاء داخل القنوات الصوتية',
    descEn: 'Server-mute members in voice rooms',
    group: 'mod_admin',
  },
  {
    key: 'MOVE_MEMBERS',
    ar: 'نقل الأعضاء بين القنوات الصوتية',
    en: 'Move Voice Members',
    descAr: 'سحب أو نقل الأعضاء بين الغرف الصوتية',
    descEn: 'Move members across voice rooms',
    group: 'mod_admin',
  },
  {
    key: 'KICK_MEMBERS',
    ar: 'طرد الأعضاء من ديسكورد',
    en: 'Kick Members',
    descAr: 'طرد الأعضاء المخالفين من السيرفر',
    descEn: 'Kick members from the Discord guild',
    group: 'mod_admin',
  },
  {
    key: 'BAN_MEMBERS',
    ar: 'حظر الأعضاء من ديسكورد',
    en: 'Ban Members',
    descAr: 'حظر الأعضاء نهائياً من السيرفر',
    descEn: 'Permanently ban members from the Discord guild',
    group: 'mod_admin',
  },
  {
    key: 'MANAGE_CHANNELS',
    ar: 'إنشاء وتعديل وحذف القنوات',
    en: 'Manage Channels',
    descAr: 'التحكم في هيكل القنوات النصية والصوتية',
    descEn: 'Create, edit, and delete channels',
    group: 'mod_admin',
  },
  {
    key: 'MANAGE_ROLES',
    ar: 'إدارة وتعيين الرتب في ديسكورد',
    en: 'Manage Roles',
    descAr: 'إنشاء الرتب الأدنى ومنحها للأعضاء',
    descEn: 'Create and assign lower-hierarchy Discord roles',
    group: 'mod_admin',
  },
  {
    key: 'MANAGE_EVENTS',
    ar: 'إدارة فعاليات ديسكورد المجدولة',
    en: 'Manage Scheduled Events',
    descAr: 'إنشاء وتعديل فعاليات السيرفر المجدولة',
    descEn: 'Create and edit guild scheduled events',
    group: 'mod_admin',
  },
  {
    key: 'VIEW_AUDIT_LOG',
    ar: 'عرض سجل التدقيق في ديسكورد',
    en: 'View Discord Audit Log',
    descAr: 'استعراض سجل إجراءات المشرفين داخل ديسكورد',
    descEn: 'Inspect Discord guild audit history',
    group: 'mod_admin',
  },
  {
    key: 'ADMINISTRATOR',
    ar: 'صلاحية مدير مطلق (ADMINISTRATOR)',
    en: 'Full Administrator',
    descAr: 'تتجاوز قيود القنوات — تُمنح فقط للمالك أو نائبه الموثوق',
    descEn: 'Bypasses channel overrides — grant only to trusted senior admins',
    group: 'mod_admin',
  },
];

interface AccessControlPageProps {
  language: Language;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onStartPreview: (persona: PreviewPersona) => void;
  onPermissionsChanged?: () => void;
}

export const AccessControlPage: React.FC<AccessControlPageProps> = ({
  language,
  onNotify,
  onStartPreview,
  onPermissionsChanged,
}) => {
  const [data, setData] = useState<PermissionsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [mode, setMode] = useState<'role' | 'member'>('role');
  const [pillarTab, setPillarTab] = useState<PillarTab>('all');
  const [selectedRoleId, setSelectedRoleId] = useState<string>('role_member');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [memberSearch, setMemberSearch] = useState('');
  const [permSearch, setPermSearch] = useState('');

  const pageLabels = TRANSLATIONS[language].pages;

  const load = async () => {
    try {
      const res = await apiRequest<PermissionsPayload>('/api/permissions');
      setData(res);
      if (!selectedMemberId && res.members.length > 0) {
        const firstNonOwner = res.members.find((m) => !m.isOwner) ?? res.members[0];
        setSelectedMemberId(firstNonOwner.id);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل مركز الصلاحيات والظهور.', 'Failed to load Access & Visibility Studio.')
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectedRole = useMemo(
    () => data?.roles.find((r) => r.id === selectedRoleId) ?? data?.roles[0] ?? null,
    [data, selectedRoleId]
  );

  const filteredMembers = useMemo(() => {
    if (!data) return [];
    const q = memberSearch.trim().toLowerCase();
    return data.members.filter(
      (m) =>
        !q ||
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.roles.some((r) => r.name.toLowerCase().includes(q))
    );
  }, [data, memberSearch]);

  const selectedMember = useMemo(
    () => data?.members.find((m) => m.id === selectedMemberId) ?? data?.members[0] ?? null,
    [data, selectedMemberId]
  );

  const ownerOnlySet = useMemo(() => new Set(data?.ownerOnlyPermissions ?? []), [data]);

  const filteredCatalog = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return PERMISSION_CATALOG.filter((p) => {
      if (pillarTab === 'visibility' && p.category !== 'stats_admin' && p.category !== 'community_pages') {
        return false;
      }
      if (pillarTab === 'writing' && p.category !== 'writing') return false;
      if (pillarTab === 'actions' && p.category !== 'actions') return false;
      if (pillarTab === 'discord') return false;
      if (!q) return true;
      return (
        p.ar.toLowerCase().includes(q) ||
        p.en.toLowerCase().includes(q) ||
        p.descAr.toLowerCase().includes(q) ||
        p.descEn.toLowerCase().includes(q) ||
        p.key.toLowerCase().includes(q)
      );
    });
  }, [permSearch, pillarTab]);

  const filteredDiscordCaps = useMemo(() => {
    if (mode !== 'role' || (pillarTab !== 'all' && pillarTab !== 'discord')) return [];
    const q = permSearch.trim().toLowerCase();
    if (!q) return DISCORD_CAPABILITY_CATALOG;
    return DISCORD_CAPABILITY_CATALOG.filter(
      (c) =>
        c.ar.toLowerCase().includes(q) ||
        c.en.toLowerCase().includes(q) ||
        c.descAr.toLowerCase().includes(q) ||
        c.descEn.toLowerCase().includes(q) ||
        c.key.toLowerCase().includes(q)
    );
  }, [mode, pillarTab, permSearch]);

  const categories: Array<{ id: PermCategory; title: string; subtitle: string; badge: string }> = [
    {
      id: 'stats_admin',
      badge: bi(language, 'رؤية', 'SEE'),
      title: bi(language, 'إحصائيات السيرفر وصفحات الإدارة (ايش تشوف)', 'Server Stats & Admin Pages (What They See)'),
      subtitle: bi(
        language,
        'مخفية افتراضياً عن الأعضاء العاديين حتى لا يروا إحصائيات السيرفر أو ملفات الآخرين.',
        'Hidden from regular members by default so they never see server stats or other members.'
      ),
    },
    {
      id: 'community_pages',
      badge: bi(language, 'رؤية', 'SEE'),
      title: bi(language, 'صفحات البروفايل والمجتمع (ايش تشوف)', 'Profile & Community Modules (What They See)'),
      subtitle: bi(
        language,
        'تحكم دقيق بالصفحات التي تظهر للرتبة أو العضو في القائمة الجانبية.',
        'Toggle exactly which community pages appear in the sidebar.'
      ),
    },
    {
      id: 'writing',
      badge: bi(language, 'كتابة ونشر', 'WRITE'),
      title: bi(language, 'الكتابة والنشر والتفاعل (ايش تقدر تكتب وتنشر)', 'Writing, Publishing & Interactions (What They Write)'),
      subtitle: bi(
        language,
        'تحكم مستقل فيما يمكنهم كتابته أو نشره: الجيفاوي، الإعلانات، التذاكر، رفع الصور، الشكر، والأوامر.',
        'Independent control over writing and publishing: giveaways, announcements, tickets, banner uploads, and commands.'
      ),
    },
    {
      id: 'actions',
      badge: bi(language, 'أفعال وإدارة', 'ACT'),
      title: bi(language, 'الأفعال الإدارية والقيود (ايش تقدر تعمل)', 'Moderation & Admin Actions (What They Can Do)'),
      subtitle: bi(
        language,
        'صلاحيات الإشراف والطرد والحظر والرتب والأتمتة — تُفرض بصرامة على الخادم.',
        'Moderation, roles, automation, and security actions strictly enforced on the backend.'
      ),
    },
  ];

  // --- Role Mutations ---
  const saveRoleCapabilities = async (
    roleId: string,
    payload: { dashboardPermissions?: string[]; discordPermissions?: string[] },
    toastMsg: string
  ) => {
    setBusyKey(`role:${roleId}`);
    try {
      await apiRequest(`/api/permissions/roles/${roleId}`, {
        method: 'PUT',
        body: payload,
      });
      onNotify('success', toastMsg);
      await load();
      onPermissionsChanged?.();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تم رفض تعديل صلاحية الرتبة.', 'Role permission update failed.')
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleRolePerm = (permKey: string) => {
    if (!selectedRole || selectedRole.id === 'role_owner' || ownerOnlySet.has(permKey)) return;
    const set = new Set(selectedRole.dashboardPermissions ?? []);
    const adding = !set.has(permKey);
    if (adding) set.add(permKey);
    else set.delete(permKey);
    void saveRoleCapabilities(
      selectedRole.id,
      { dashboardPermissions: Array.from(set) },
      bi(
        language,
        adding ? `تم تفعيل الصلاحية لرتبة ${selectedRole.name}.` : `تم إيقاف الصلاحية عن رتبة ${selectedRole.name}.`,
        adding ? `Enabled for ${selectedRole.name}.` : `Disabled for ${selectedRole.name}.`
      )
    );
  };

  const handleToggleDiscordCap = (capKey: string) => {
    if (!selectedRole || selectedRole.id === 'role_owner') return;
    const set = new Set(selectedRole.discordPermissions ?? []);
    const adding = !set.has(capKey);
    if (adding) set.add(capKey);
    else set.delete(capKey);
    void saveRoleCapabilities(
      selectedRole.id,
      { discordPermissions: Array.from(set) },
      bi(
        language,
        adding
          ? `تم تفعيل صلاحية ديسكورد (${capKey}) لرتبة ${selectedRole.name}.`
          : `تم إيقاف صلاحية ديسكورد (${capKey}) عن رتبة ${selectedRole.name}.`,
        adding ? `Enabled Discord ${capKey} for ${selectedRole.name}.` : `Disabled Discord ${capKey} for ${selectedRole.name}.`
      )
    );
  };

  const handleToggleDiscordGroup = (group: DiscordCapMeta['group'], enable: boolean) => {
    if (!selectedRole || selectedRole.id === 'role_owner') return;
    const set = new Set(selectedRole.discordPermissions ?? []);
    for (const item of DISCORD_CAPABILITY_CATALOG) {
      if (item.group !== group) continue;
      if (item.key === 'ADMINISTRATOR' && enable) continue; // Never bulk-grant ADMINISTRATOR accidentally
      if (enable) set.add(item.key);
      else set.delete(item.key);
    }
    void saveRoleCapabilities(
      selectedRole.id,
      { discordPermissions: Array.from(set) },
      bi(
        language,
        enable ? `تم تفعيل صلاحيات القسم في ديسكورد لرتبة ${selectedRole.name}.` : `تم إغلاق صلاحيات القسم في ديسكورد عن رتبة ${selectedRole.name}.`,
        enable ? `Enabled Discord section for ${selectedRole.name}.` : `Disabled Discord section for ${selectedRole.name}.`
      )
    );
  };

  const handleToggleCategoryForRole = (catId: PermCategory, enable: boolean) => {
    if (!selectedRole || selectedRole.id === 'role_owner') return;
    const set = new Set(selectedRole.dashboardPermissions ?? []);
    for (const item of PERMISSION_CATALOG) {
      if (item.category !== catId || ownerOnlySet.has(item.key)) continue;
      if (enable) set.add(item.key);
      else set.delete(item.key);
    }
    void saveRoleCapabilities(
      selectedRole.id,
      { dashboardPermissions: Array.from(set) },
      bi(
        language,
        enable ? `تم تفعيل كامل القسم لرتبة ${selectedRole.name}.` : `تم إيقاف كامل القسم عن رتبة ${selectedRole.name}.`,
        enable ? `Enabled entire section for ${selectedRole.name}.` : `Disabled entire section for ${selectedRole.name}.`
      )
    );
  };

  const handleApplyPresetToRole = (preset: AccessPreset) => {
    if (!selectedRole || selectedRole.id === 'role_owner') return;
    void saveRoleCapabilities(
      selectedRole.id,
      { dashboardPermissions: preset.permissions },
      bi(
        language,
        `تم تطبيق قالب "${preset.nameAr}" على رتبة ${selectedRole.name}.`,
        `Applied "${preset.nameEn}" template to ${selectedRole.name}.`
      )
    );
  };

  // --- Member Mutations ---
  const handleSetMemberOverride = async (
    memberId: string,
    permission: string,
    effect: 'allow' | 'deny' | 'clear'
  ) => {
    setBusyKey(`mem:${permission}`);
    try {
      await apiRequest(`/api/permissions/users/${memberId}`, {
        method: 'POST',
        body: { permission, effect },
      });
      await load();
      onPermissionsChanged?.();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذر حفظ استثناء العضو.', 'Failed to update member override.')
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyPresetToMember = async (preset: AccessPreset) => {
    if (!selectedMember || selectedMember.isOwner || !data) return;
    setBusyKey(`preset:${preset.id}`);
    try {
      const wanted = new Set(preset.permissions);
      const overrides = data.allPermissions
        .filter((p) => !ownerOnlySet.has(p))
        .map((p) => ({
          permission: p,
          effect: wanted.has(p) ? ('allow' as const) : ('deny' as const),
        }));
      await apiRequest(`/api/permissions/users/${selectedMember.id}/bulk`, {
        method: 'PUT',
        body: { overrides, clearAllFirst: true },
      });
      onNotify(
        'success',
        bi(
          language,
          `تم تطبيق قالب "${preset.nameAr}" على العضو ${selectedMember.displayName}.`,
          `Applied "${preset.nameEn}" to ${selectedMember.displayName}.`
        )
      );
      await load();
      onPermissionsChanged?.();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذر تطبيق القالب على العضو.', 'Failed to apply preset.')
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleResetMemberOverrides = async () => {
    if (!selectedMember || selectedMember.isOwner) return;
    setBusyKey('reset');
    try {
      await apiRequest(`/api/permissions/users/${selectedMember.id}/bulk`, {
        method: 'PUT',
        body: { overrides: [], clearAllFirst: true },
      });
      onNotify(
        'success',
        bi(
          language,
          `تمت إعادة ${selectedMember.displayName} إلى صلاحيات رتبته الافتراضية.`,
          `Reset ${selectedMember.displayName} back to inherited role defaults.`
        )
      );
      await load();
      onPermissionsChanged?.();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذر إعادة تعيين الاستثناءات.', 'Failed to reset overrides.')
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCategoryForMember = async (catId: PermCategory, effect: 'allow' | 'deny') => {
    if (!selectedMember || selectedMember.isOwner) return;
    setBusyKey(`cat:${catId}`);
    try {
      const overrides = PERMISSION_CATALOG.filter(
        (item) => item.category === catId && !ownerOnlySet.has(item.key)
      ).map((item) => ({ permission: item.key, effect }));
      await apiRequest(`/api/permissions/users/${selectedMember.id}/bulk`, {
        method: 'PUT',
        body: { overrides, clearAllFirst: false },
      });
      onNotify(
        'success',
        bi(
          language,
          effect === 'allow'
            ? `تم السماح بكامل القسم للعضو ${selectedMember.displayName}.`
            : `تم منع كامل القسم عن العضو ${selectedMember.displayName}.`,
          effect === 'allow'
            ? `Allowed entire section for ${selectedMember.displayName}.`
            : `Denied entire section for ${selectedMember.displayName}.`
        )
      );
      await load();
      onPermissionsChanged?.();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : bi(language, 'تعذر تحديث القسم.', 'Failed to update section.')
      );
    } finally {
      setBusyKey(null);
    }
  };

  if (loading || !data) {
    return (
      <div className="grab-surface p-10 text-center text-xs text-[#8E8E98]">
        {bi(language, 'جارٍ تحميل استوديو التحكم بالصلاحيات والظهور...', 'Loading Access & Capability Matrix...')}
      </div>
    );
  }

  const activeAllowedPages: PageId[] =
    mode === 'role'
      ? selectedRole?.allowedPages ?? []
      : selectedMember?.allowedPages ?? [];

  const activeTargetLabel =
    mode === 'role'
      ? selectedRole?.name ?? ''
      : selectedMember?.displayName ?? '';

  const isTargetOwner =
    mode === 'role'
      ? selectedRole?.id === 'role_owner'
      : Boolean(selectedMember?.isOwner);

  const memberOverrideMap = new Map<string, 'allow' | 'deny'>(
    (selectedMember?.overrides ?? []).map((o) => [o.permission, o.effect])
  );
  const memberEffectiveSet = new Set(selectedMember?.effectivePermissions ?? []);

  const writePermsCount =
    mode === 'role'
      ? PERMISSION_CATALOG.filter(
          (p) =>
            p.category === 'writing' &&
            (selectedRole?.id === 'role_owner' || selectedRole?.dashboardPermissions?.includes(p.key))
        ).length
      : PERMISSION_CATALOG.filter(
          (p) => p.category === 'writing' && (selectedMember?.isOwner || memberEffectiveSet.has(p.key))
        ).length;

  const discordCapsCount =
    mode === 'role' ? (selectedRole?.discordPermissions?.length ?? 0) : 0;

  return (
    <div className="space-y-6">
      {/* Ghrab Brand Kit Governance Hero Banner */}
      <PageBanner
        imageSrc={GRAB_ASSETS.governanceBanner}
        imageAlt={bi(language, 'بانر درع الحوكمة والصلاحيات في غراب', 'Ghrab Access Governance Banner')}
        language={language}
        icon={SlidersHorizontal}
        meta={bi(language, 'مصفوفة التحكم الفائق بالرتب والأعضاء', 'Granular Capability Matrix')}
        title={bi(
          language,
          'تحكم كامل بكل رتبة: ايش تشوف · ايش تكتب · ايش تعمل · صلاحيات ديسكورد',
          'Granular Role Governance: What They See · Write · Do · Discord Perms'
        )}
        subtitle={bi(
          language,
          'افصل بدقة بين المشاهدة والكتابة والنشر والأفعال الإدارية وصلاحيات قنوات ديسكورد مع معاينة حية فورية.',
          'Separate visibility, writing/publishing, moderation actions, and Discord channel permissions with instant Live Preview.'
        )}
      />

      {/* Top Mode Switcher + Pillar Filter Tabs + Search */}
      <div className="grab-surface p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0B0F] border border-white/[0.075] w-fit">
            <button
              type="button"
              data-testid="access-mode-role"
              onClick={() => setMode('role')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'role' ? 'bg-[#B91C1C] text-white' : 'text-[#9A9AA6] hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{bi(language, 'التحكم حسب الرتبة', 'By Role')}</span>
            </button>
            <button
              type="button"
              data-testid="access-mode-member"
              onClick={() => {
                setMode('member');
                if (pillarTab === 'discord') setPillarTab('all');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'member' ? 'bg-[#B91C1C] text-white' : 'text-[#9A9AA6] hover:text-white'
              }`}
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>{bi(language, 'التحكم حسب العضو الفردي', 'By Individual Member')}</span>
            </button>
          </div>

          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={permSearch}
              onChange={(e) => setPermSearch(e.target.value)}
              placeholder={bi(language, 'ابحث عن صفحة، كتابة، فعل، أو صلاحية ديسكورد...', 'Filter pages, writing, actions, or Discord perms...')}
              className="grab-input ps-9"
            />
          </div>
        </div>

        {/* 3-Pillar + Discord Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-white/[0.065]">
          {(
            [
              { id: 'all' as const, icon: SlidersHorizontal, ar: 'الكل', en: 'All' },
              { id: 'visibility' as const, icon: Eye, ar: 'ايش تشوف (الرؤية)', en: 'What They See' },
              { id: 'writing' as const, icon: MessageSquare, ar: 'ايش تكتب وتنشر (الكتابة)', en: 'What They Write' },
              { id: 'actions' as const, icon: Wrench, ar: 'ايش تعمل (الأفعال والإدارة)', en: 'What They Do' },
              ...(mode === 'role'
                ? [{ id: 'discord' as const, icon: Shield, ar: 'صلاحيات ديسكورد (القنوات والإشراف)', en: 'Discord Permissions' }]
                : []),
            ]
          ).map((tab) => {
            const Icon = tab.icon;
            const active = pillarTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`pillar-tab-${tab.id}`}
                onClick={() => setPillarTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#B91C1C]/20 border-[#DC2626]/60 text-[#F4F4F6]'
                    : 'bg-[#0B0B0F] border-white/[0.07] text-[#9A9AA6] hover:text-white hover:border-white/[0.14]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#F87171]' : 'text-[#6B6B76]'}`} />
                <span>{language === 'ar' ? tab.ar : tab.en}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar Selector: Roles OR Members */}
        <aside className="lg:col-span-4 grab-surface p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between px-1 pb-2.5 border-b border-white/[0.07]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F6] font-display">
              {mode === 'role' ? (
                <Shield className="w-4 h-4 text-[#DC2626]" />
              ) : (
                <Users className="w-4 h-4 text-[#DC2626]" />
              )}
              <span>
                {mode === 'role'
                  ? bi(language, `رتب السيرفر (${data.roles.length})`, `Server Roles (${data.roles.length})`)
                  : bi(language, `أعضاء السيرفر (${data.members.length})`, `Server Members (${data.members.length})`)}
              </span>
            </div>
          </div>

          {mode === 'member' && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={bi(language, 'ابحث عن عضو...', 'Search member...')}
                className="grab-input ps-9"
              />
            </div>
          )}

          <div className="space-y-1 max-h-[640px] overflow-y-auto">
            {mode === 'role'
              ? data.roles.map((r) => {
                  const active = selectedRole?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      data-testid={`select-role-${r.id}`}
                      onClick={() => setSelectedRoleId(r.id)}
                      className={`w-full px-3 py-2.5 rounded-lg text-start flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-white/[0.08] border border-[#DC2626]/45 text-[#F4F4F6] font-medium'
                          : 'border border-transparent text-[#9A9AA6] hover:bg-white/[0.035] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate" dir="ltr">
                          {r.name}
                        </div>
                        <div className="text-[11px] text-[#71717A] mt-0.5 flex items-center gap-1.5">
                          <span>
                            {r.allowedPages.length === 1 && r.allowedPages[0] === 'profiles'
                              ? bi(language, 'البروفايل فقط', 'Profile only')
                              : bi(language, `${r.allowedPages.length} صفحة`, `${r.allowedPages.length} pages`)}
                          </span>
                          <span>·</span>
                          <span>
                            {bi(language, `${r.discordPermissions?.length ?? 0} ديسكورد`, `${r.discordPermissions?.length ?? 0} Discord`)}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-[#71717A] tabular-nums shrink-0" dir="ltr">
                        H:{r.hierarchy}
                      </span>
                    </button>
                  );
                })
              : filteredMembers.map((m) => {
                  const active = selectedMember?.id === m.id;
                  const allowCount = m.overrides.filter((o) => o.effect === 'allow').length;
                  const denyCount = m.overrides.filter((o) => o.effect === 'deny').length;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMemberId(m.id)}
                      className={`w-full px-3 py-2.5 rounded-lg text-start flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-white/[0.08] border border-[#DC2626]/45 text-[#F4F4F6] font-medium'
                          : 'border border-transparent text-[#9A9AA6] hover:bg-white/[0.035] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[#F4F4F6] font-medium">{m.displayName}</div>
                        <div className="text-[11px] text-[#71717A] truncate mt-0.5 flex items-center gap-1.5">
                          <bdi dir="ltr" className="truncate">{m.roles[0]?.name || '𖤍・MEMBER'}</bdi>
                          <span>·</span>
                          <span className="shrink-0">
                            {m.allowedPages.length === 1 && m.allowedPages[0] === 'profiles'
                              ? bi(language, 'بروفايل فقط', 'Profile only')
                              : bi(language, `${m.allowedPages.length} صفحة`, `${m.allowedPages.length} pages`)}
                          </span>
                        </div>
                      </div>
                      {(allowCount > 0 || denyCount > 0) && (
                        <span className="font-mono text-[11px] shrink-0" dir="ltr">
                          {allowCount > 0 && <span className="text-[#34D399]">+{allowCount}</span>}
                          {allowCount > 0 && denyCount > 0 && ' '}
                          {denyCount > 0 && <span className="text-[#F87171]">-{denyCount}</span>}
                        </span>
                      )}
                    </button>
                  );
                })}
          </div>
        </aside>

        {/* Right Main Control Matrix */}
        <section className="lg:col-span-8 space-y-5">
          {/* Selected Target Header + 3-Pillar Telemetry + Live Preview */}
          <div className="grab-surface overflow-hidden">
            <div className="h-[2px] w-full bg-[#DC2626]" />
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[#DC2626]" />
                    <h2 className="text-base font-bold text-[#F4F4F6] font-display">
                      {activeTargetLabel}
                    </h2>
                    {isTargetOwner && (
                      <span className="text-[11px] text-[#F87171] font-mono">
                        {bi(language, '(صلاحيات كاملة محمية)', '(Full Owner Access)')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#8E8E98] mt-1">
                    {mode === 'role'
                      ? bi(
                          language,
                          'تحكم فوري بالصفحات الظاهرة، صلاحيات الكتابة والنشر، الأفعال الإدارية، وصلاحيات قنوات ديسكورد.',
                          'Instant control over visible pages, write/publish permissions, admin actions, and Discord channel capabilities.'
                        )
                      : bi(
                          language,
                          'يمكنك منح هذا العضو استثناءات رؤية أو كتابة أو حظر ميزة محددة عنه بشكل فردي.',
                          'Grant or deny individual view, write, or action overrides for this member.'
                        )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {mode === 'member' && selectedMember && !selectedMember.isOwner && selectedMember.overrides.length > 0 && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={handleResetMemberOverrides}
                      className="grab-btn-secondary grab-btn-sm"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{bi(language, 'إرجاع لافتراضي الرتبة', 'Reset to Role Default')}</span>
                    </button>
                  )}

                  {!isTargetOwner && (
                    <button
                      type="button"
                      data-testid="live-preview-persona-btn"
                      onClick={() => {
                        if (mode === 'role' && selectedRole) {
                          onStartPreview({
                            kind: 'role',
                            targetId: selectedRole.id,
                            label: selectedRole.name,
                            allowedPages: selectedRole.allowedPages,
                            permissions: selectedRole.dashboardPermissions ?? [],
                          });
                        } else if (mode === 'member' && selectedMember) {
                          onStartPreview({
                            kind: 'member',
                            targetId: selectedMember.id,
                            label: selectedMember.displayName,
                            allowedPages: selectedMember.allowedPages,
                            permissions: selectedMember.effectivePermissions,
                          });
                        }
                      }}
                      className="grab-btn-primary grab-btn-sm"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{bi(language, 'معاينة الواجهة كما يراها', 'Live Preview As')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 3-Pillar Capability Counters (Clean Horizontal Strip, No Nested Heavy Cards) */}
              <div className="grid grid-cols-3 gap-4 py-4 border-y border-white/[0.07] text-xs">
                <div>
                  <div className="text-[11px] text-[#71717A]">{bi(language, 'صفحات ظاهرة (رؤية)', 'Visible Pages')}</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-[#F4F4F6] mt-0.5">
                    {activeAllowedPages.length} <span className="text-xs text-[#6B6B76]">/ {Object.keys(pageLabels).length}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#71717A]">{bi(language, 'صلاحيات الكتابة والنشر', 'Write Capabilities')}</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-[#F4F4F6] mt-0.5">
                    {writePermsCount} <span className="text-xs text-[#6B6B76]">/ {PERMISSION_CATALOG.filter((p) => p.category === 'writing').length}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#71717A]">
                    {mode === 'role'
                      ? bi(language, 'صلاحيات ديسكورد مفعّلة', 'Discord Capabilities')
                      : bi(language, 'استثناءات فردية نشطة', 'Active Overrides')}
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-[#F4F4F6] mt-0.5">
                    {mode === 'role' ? (
                      <>
                        {discordCapsCount}{' '}
                        <span className="text-xs text-[#6B6B76]">/ {DISCORD_CAPABILITY_CATALOG.length}</span>
                      </>
                    ) : (
                      selectedMember?.overrides.length ?? 0
                    )}
                  </div>
                </div>
              </div>

              {/* Exact Visible Pages Summary */}
              <div className="space-y-1.5 text-xs">
                <div className="text-[#8E8E98] font-medium">
                  {bi(language, 'الصفحات الظاهرة حالياً في القائمة:', 'Pages currently visible in sidebar:')}
                </div>
                <p className="text-[#D4D4D8] leading-relaxed">
                  {activeAllowedPages.length === 0
                    ? bi(language, 'لا توجد صفحات ظاهرة', 'No visible pages')
                    : activeAllowedPages
                        .map((pid) =>
                          pid === 'profiles' && !activeAllowedPages.includes('members')
                            ? bi(language, 'ملفي الشخصي فقط', 'My Profile Only')
                            : pageLabels[pid]?.title || pid
                        )
                        .join(' · ')}
                </p>
              </div>

              {/* 1-Click Quick Templates */}
              {!isTargetOwner && (
                <div className="space-y-2.5 pt-3 border-t border-white/[0.065]">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#8E8E98]">
                    <Sparkles className="w-3.5 h-3.5 text-[#DC2626]" />
                    <span>{bi(language, 'قوالب تحكم جاهزة بنقرة واحدة:', '1-Click Capability Templates:')}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {data.accessPresets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={busyKey !== null}
                        title={language === 'ar' ? preset.descriptionAr : preset.descriptionEn}
                        onClick={() =>
                          mode === 'role'
                            ? handleApplyPresetToRole(preset)
                            : handleApplyPresetToMember(preset)
                        }
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        {language === 'ar' ? preset.nameAr : preset.nameEn}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dashboard 3-Pillar Categorized Smooth Switches */}
          {categories.map((cat) => {
            const items = filteredCatalog.filter((p) => p.category === cat.id);
            if (items.length === 0) return null;

            return (
              <section key={cat.id} className="grab-surface overflow-hidden">
                <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono text-[#F87171] font-medium">
                        {cat.badge}
                      </span>
                      <span className="text-white/20" aria-hidden="true">·</span>
                      <h3 className="text-sm font-semibold text-[#F4F4F6] font-display">{cat.title}</h3>
                    </div>
                    <p className="text-xs text-[#71717A] mt-0.5">{cat.subtitle}</p>
                  </div>
                  {!isTargetOwner && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          mode === 'role'
                            ? handleToggleCategoryForRole(cat.id, true)
                            : handleToggleCategoryForMember(cat.id, 'allow')
                        }
                        className="grab-btn-secondary grab-btn-sm text-[#34D399]"
                      >
                        {bi(language, 'تفعيل الكل', 'Enable All')}
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          mode === 'role'
                            ? handleToggleCategoryForRole(cat.id, false)
                            : handleToggleCategoryForMember(cat.id, 'deny')
                        }
                        className="grab-btn-ghost hover:text-[#F87171]"
                      >
                        {bi(language, 'إيقاف الكل', 'Disable All')}
                      </button>
                    </div>
                  )}
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {items.map((item) => {
                    const isOwnerOnly = ownerOnlySet.has(item.key);
                    const locked = isOwnerOnly || isTargetOwner;

                    if (mode === 'role' && selectedRole) {
                      const enabled =
                        selectedRole.id === 'role_owner' ||
                        Boolean(selectedRole.dashboardPermissions?.includes(item.key));

                      return (
                        <div
                          key={item.key}
                          className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[13px] font-medium text-[#F4F4F6]">
                              <span>{language === 'ar' ? item.ar : item.en}</span>
                              {isOwnerOnly && <Lock className="w-3 h-3 text-[#6B6B76]" />}
                            </div>
                            <div className="text-xs text-[#71717A] mt-0.5">
                              {language === 'ar' ? item.descAr : item.descEn}
                            </div>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            data-testid={`perm-switch-${item.key}`}
                            disabled={locked || busyKey !== null}
                            onClick={() => handleToggleRolePerm(item.key)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:opacity-45 cursor-pointer ${
                              enabled
                                ? 'bg-[#B91C1C] border-[#DC2626]/60'
                                : 'bg-[#18181F] border-white/[0.12]'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                                enabled
                                  ? language === 'ar'
                                    ? '-translate-x-[18px]'
                                    : 'translate-x-[18px]'
                                  : language === 'ar'
                                    ? '-translate-x-[3px]'
                                    : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    }

                    // Individual Member 3-State Smooth Control: Role / Allow / Deny
                    const overrideState = memberOverrideMap.get(item.key) ?? 'inherit';
                    const effectivelyAllowed = isTargetOwner || memberEffectiveSet.has(item.key);

                    return (
                      <div
                        key={item.key}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[13px] font-medium text-[#F4F4F6]">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                effectivelyAllowed ? 'bg-[#34D399]' : 'bg-[#3A3A46]'
                              }`}
                            />
                            <span>{language === 'ar' ? item.ar : item.en}</span>
                            {isOwnerOnly && <Lock className="w-3 h-3 text-[#6B6B76]" />}
                          </div>
                          <div className="text-xs text-[#71717A] mt-0.5">
                            {language === 'ar' ? item.descAr : item.descEn}
                          </div>
                        </div>

                        {selectedMember && (
                          <div className="inline-flex items-center rounded-lg bg-[#0B0B0F] border border-white/[0.08] p-0.5 text-[11px] shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              disabled={locked || busyKey !== null}
                              onClick={() => handleSetMemberOverride(selectedMember.id, item.key, 'clear')}
                              className={`px-2.5 py-1 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer ${
                                overrideState === 'inherit'
                                  ? 'bg-white/[0.1] text-[#F4F4F6] font-medium'
                                  : 'text-[#71717A] hover:text-[#F4F4F6]'
                              }`}
                            >
                              {bi(language, 'من الرتبة', 'Role')}
                            </button>
                            <button
                              type="button"
                              disabled={locked || busyKey !== null}
                              onClick={() => handleSetMemberOverride(selectedMember.id, item.key, 'allow')}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer ${
                                overrideState === 'allow'
                                  ? 'bg-[#34D399]/20 text-[#34D399] font-medium'
                                  : 'text-[#71717A] hover:text-[#34D399]'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              {bi(language, 'سماح', 'Allow')}
                            </button>
                            <button
                              type="button"
                              disabled={locked || busyKey !== null}
                              onClick={() => handleSetMemberOverride(selectedMember.id, item.key, 'deny')}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer ${
                                overrideState === 'deny'
                                  ? 'bg-[#DC2626]/25 text-[#F87171] font-medium'
                                  : 'text-[#71717A] hover:text-[#F87171]'
                              }`}
                            >
                              <X className="w-3 h-3" />
                              {bi(language, 'منع', 'Deny')}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {/* Discord Server-Side Channel, Writing & Moderation Capabilities (Role Mode) */}
          {mode === 'role' &&
            selectedRole &&
            filteredDiscordCaps.length > 0 &&
            (['chat_voice', 'mod_admin'] as const).map((group) => {
              const items = filteredDiscordCaps.filter((c) => c.group === group);
              if (items.length === 0) return null;
              return (
                <section
                  key={group}
                  data-testid={`discord-group-${group}`}
                  className="grab-surface overflow-hidden"
                >
                  <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-[#F87171] font-medium">
                          Discord
                        </span>
                        <span className="text-white/20" aria-hidden="true">·</span>
                        <h3 className="text-sm font-semibold text-[#F4F4F6] font-display">
                          {group === 'chat_voice'
                            ? bi(language, 'الكتابة والتفاعل والصوت داخل ديسكورد', 'Discord Chat, Media & Voice Permissions')
                            : bi(language, 'صلاحيات الإشراف وإدارة ديسكورد', 'Discord Moderation & Server Permissions')}
                        </h3>
                      </div>
                      <p className="text-xs text-[#71717A] mt-0.5">
                        {group === 'chat_voice'
                          ? bi(
                              language,
                              'تحكم مباشر بما تستطيع هذه الرتبة كتابته أو إرفاقه أو التفاعل به داخل قنوات ديسكورد.',
                              'Direct control over sending messages, attaching files, reacting, and speaking in Discord.'
                            )
                          : bi(
                              language,
                              'تحكم دقيق بصلاحيات حذف الرسائل والإسكات والطرد والحظر وإدارة القنوات في ديسكورد.',
                              'Granular control over deleting messages, timing out, kicking, banning, and channel admin.'
                            )}
                      </p>
                    </div>
                    {!isTargetOwner && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleToggleDiscordGroup(group, true)}
                          className="grab-btn-secondary grab-btn-sm text-[#34D399]"
                        >
                          {bi(language, 'تفعيل الكل', 'Enable All')}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleToggleDiscordGroup(group, false)}
                          className="grab-btn-ghost hover:text-[#F87171]"
                        >
                          {bi(language, 'إيقاف الكل', 'Disable All')}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="divide-y divide-white/[0.06]">
                    {items.map((cap) => {
                      const enabled =
                        selectedRole.id === 'role_owner' ||
                        Boolean(selectedRole.discordPermissions?.includes(cap.key));
                      return (
                        <div
                          key={cap.key}
                          className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[13px] font-medium text-[#F4F4F6]">
                              <span>{language === 'ar' ? cap.ar : cap.en}</span>
                              <span className="text-[10px] font-mono text-[#6B6B76]" dir="ltr">
                                {cap.key}
                              </span>
                            </div>
                            <div className="text-xs text-[#71717A] mt-0.5">
                              {language === 'ar' ? cap.descAr : cap.descEn}
                            </div>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            data-testid={`discord-switch-${cap.key}`}
                            disabled={isTargetOwner || busyKey !== null}
                            onClick={() => handleToggleDiscordCap(cap.key)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:opacity-45 cursor-pointer ${
                              enabled
                                ? 'bg-[#B91C1C] border-[#DC2626]/60'
                                : 'bg-[#18181F] border-white/[0.12]'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                                enabled
                                  ? language === 'ar'
                                    ? '-translate-x-[18px]'
                                    : 'translate-x-[18px]'
                                  : language === 'ar'
                                    ? '-translate-x-[3px]'
                                    : 'translate-x-[3px]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
        </section>
      </div>
    </div>
  );
};
