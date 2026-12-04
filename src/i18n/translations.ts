import type { Language, PageId } from '../types/grab';

export function bi(language: Language, ar: string, en: string): string {
  return language === 'ar' ? ar : en;
}

export const TRANSLATIONS: Record<Language, {
  brand: string;
  brandArSub: string;
  groups: {
    command: string;
    community: string;
    academy: string;
    governance: string;
    platform: string;
  };
  pages: Record<PageId, { title: string; subtitle: string }>;
  common: {
    signIn: string;
    signOut: string;
    claimOwner: string;
    searchJump: string;
    save: string;
    cancel: string;
    confirm: string;
    create: string;
    refresh: string;
    loading: string;
    empty: string;
    enabled: string;
    disabled: string;
    ownerOnly: string;
    signInRequired: string;
    exportJson: string;
    exportCsv: string;
  };
  overview: {
    discordBot: string;
    database: string;
    sqliteOperational: string;
    studyAi: string;
    standbyToken: string;
    connectingGateway: string;
    connected: string;
    safeModeActive: string;
    maintenanceActive: string;
    refreshTelemetry: string;
    communityMembers: string;
    onlineBotMeta: (online: number, bots: number) => string;
    activeStudySessions: string;
    trackedAcademy: string;
    openTickets: string;
    centralSupportQueue: string;
    tempVoiceRooms: string;
    activeParticipants: (count: number) => string;
    activityChartTitle: string;
    activityChartSub: string;
    fullAnalytics: string;
    studyMinutes: string;
    messages: string;
    modularSystems: string;
    configure: string;
    systemsSummary: (enabled: number, disabled: number) => string;
    openSecurityAlerts: string;
    activeAlertsCount: (count: number) => string;
    recentSecurityAlerts: string;
    openSecurityCenter: string;
    noSecurityIncidents: string;
    recentAdminActivity: string;
    allAuditLogs: string;
    systemNames: Record<string, string>;
  };
}> = {
  en: {
    brand: 'Ghrab',
    brandArSub: 'غراب',
    groups: {
      command: 'Command',
      community: 'Community',
      academy: 'The Academy',
      governance: 'Governance',
      platform: 'Platform',
    },
    pages: {
      welcome: { title: 'Server Welcome', subtitle: 'Live server name, active members, and bot status via Discord REST API.' },
      welcome_studio: { title: 'Welcome System', subtitle: 'Configure welcome channel, animated or static Graffiti card, and private DM greeting.' },
      overview: { title: 'Global Control Center', subtitle: 'Live operational telemetry, active modules, and community pulse.' },
      members: { title: 'Member Management', subtitle: 'Role hierarchy, directory search, and synchronized Discord roles.' },
      profiles: { title: 'Member Profiles', subtitle: 'Ghrab scholar cards, XP progression, study history, and achievements.' },
      levels_xp: { title: 'Levels & Points', subtitle: 'Adjust member Levels, Points, and XP with strict access control and dedicated audit logs.' },
      moderation: { title: 'Moderation & Auto-Mod', subtitle: 'Audited actions, reversible restrictions, and live Auto-Moderation rule engine.' },
      tickets: { title: 'Tickets', subtitle: 'Central support panel, ticket types, internal staff notes, and transcripts.' },
      voice: { title: 'Temporary Voice', subtitle: 'Fixed voice lounges and live private temporary room controls.' },
      study: { title: 'Study System', subtitle: 'Structured focus sessions, pause/resume timers, and verified XP tracking.' },
      squads: { title: 'Study Squads', subtitle: 'Pomodoro group challenges, weekly study goals, and squad focus leaderboards.' },
      ai_assistant: { title: 'AI Study Assistant', subtitle: 'Provider-independent personalized study schedules and exam preparation.' },
      achievements: { title: 'Achievements', subtitle: 'Meaningful study, coding, and community milestones without spam rewards.' },
      leaderboards: { title: 'Leaderboards', subtitle: 'Daily, weekly, and monthly anti-spam verified community rankings.' },
      announcements: { title: 'Announcements', subtitle: 'Discord Components V2 composer, live preview, templates, and scheduling.' },
      events: { title: 'Events', subtitle: 'Community workshops, study marathons, registrations, and attendance.' },
      giveaways: { title: 'Giveaways', subtitle: 'Discord reaction giveaways (/giveaway), live entries, auto-draw, and rerolls.' },
      invites: { title: 'Invites & Messages', subtitle: 'Track every member’s messages sent, invited members, invite codes, and joins.' },
      custom_commands: { title: 'Chat Shortcuts (!)', subtitle: 'Create ! chat shortcuts with instant custom bot replies.' },
      security: { title: 'Security Center', subtitle: 'Threat detection, risk assessment, safe containment, and owner confirmation.' },
      audit: { title: 'Audit Log', subtitle: 'Owner-only immutable log of role changes, configuration updates, and member kicks.' },
      access_control: { title: 'Access & Visibility Studio', subtitle: 'Control exactly what every role and individual member can see or manage.' },
      analytics: { title: 'Analytics', subtitle: 'Daily, weekly, and monthly community, voice, study, and moderation trends.' },
      config: { title: 'Configuration Center', subtitle: 'Modular system controls, Welcome Studio, presets, and Hybrid Permissions.' },
      bot_settings: { title: 'Bot Control Center', subtitle: 'Bot presence, auto-prefix, Discord panels, and !setup blueprint.' },
      health: { title: 'System Health', subtitle: 'Real-time database latency, Discord gateway connectivity, and runtime diagnostics.' },
      backups: { title: 'Backup & Restore', subtitle: 'Checksum-verified database and configuration snapshots with restore preview.' },
    },
    common: {
      signIn: 'Sign In',
      signOut: 'Sign Out',
      claimOwner: 'Claim Owner Access',
      searchJump: 'Jump to module...',
      save: 'Save Changes',
      cancel: 'Cancel',
      confirm: 'Confirm',
      create: 'Create',
      refresh: 'Refresh',
      loading: 'Loading data...',
      empty: 'No records yet.',
      enabled: 'Enabled',
      disabled: 'Disabled',
      ownerOnly: 'Owner confirmation required',
      signInRequired: 'Sign in with Owner or Staff access to apply changes.',
      exportJson: 'Export JSON',
      exportCsv: 'Export CSV',
    },
    overview: {
      discordBot: 'Discord Bot',
      database: 'Database',
      sqliteOperational: 'SQLite WAL Operational',
      studyAi: 'Study AI',
      standbyToken: 'Standby — Awaiting DISCORD_BOT_TOKEN',
      connectingGateway: 'Connecting to Discord Gateway',
      connected: 'Connected',
      safeModeActive: 'Safe Mode Active',
      maintenanceActive: 'Maintenance Mode Active',
      refreshTelemetry: 'Refresh Telemetry',
      communityMembers: 'Community Members',
      onlineBotMeta: (online, bots) => `${online} online · ${bots} bot`,
      activeStudySessions: 'Active Study Sessions',
      trackedAcademy: 'Tracked live in The Academy',
      openTickets: 'Open Tickets',
      centralSupportQueue: 'Central support queue',
      tempVoiceRooms: 'Temporary Voice Rooms',
      activeParticipants: (count) => `${count} active participants`,
      activityChartTitle: '14-Day Study & Community Activity',
      activityChartSub: 'Verified study minutes and message volume recorded in SQLite',
      fullAnalytics: 'Full Analytics',
      studyMinutes: 'Study Minutes',
      messages: 'Messages',
      modularSystems: 'Modular Systems',
      configure: 'Configure',
      systemsSummary: (enabled, disabled) => `${enabled} enabled · ${disabled} disabled`,
      openSecurityAlerts: 'Open Security Alerts',
      activeAlertsCount: (count) => `${count} active`,
      recentSecurityAlerts: 'Recent Security Alerts',
      openSecurityCenter: 'Open Security Center',
      noSecurityIncidents: 'No security incidents recorded.',
      recentAdminActivity: 'Recent Administrative Activity',
      allAuditLogs: 'All Audit Logs',
      systemNames: {
        welcome: 'Welcome',
        tickets: 'Tickets',
        moderation: 'Moderation',
        automod: 'Auto-Moderation',
        tempVoice: 'Temporary Voice',
        study: 'Study System',
        aiAssistant: 'AI Study Assistant',
        achievements: 'Achievements',
        leaderboards: 'Leaderboards',
        announcements: 'Announcements',
        events: 'Events',
        security: 'Security Center',
        notifications: 'Notifications',
        auditLogs: 'Audit Logs',
      },
    },
  },
  ar: {
    brand: 'غراب',
    brandArSub: 'Ghrab',
    groups: {
      command: 'القيادة',
      community: 'المجتمع',
      academy: 'الأكاديمية',
      governance: 'الحوكمة والأمان',
      platform: 'المنصة',
    },
    pages: {
      welcome: { title: 'الصفحة الترحيبية', subtitle: 'تفاصيل السيرفر الأساسية، الأعضاء النشطون، وحالة البوت عبر Discord REST API.' },
      welcome_studio: { title: 'نظام الترحيب', subtitle: 'إعداد روم الترحيب، بطاقة الجرافيتي المتحركة أو الثابتة، ورسالة الخاص للأعضاء الجدد.' },
      overview: { title: 'مركز التحكم الشامل', subtitle: 'الحالة التشغيلية الحية، الأنظمة المفعّلة، ونبض المجتمع.' },
      members: { title: 'إدارة الأعضاء', subtitle: 'التدرج الهرمي للرتب، البحث، ومزامنة رتب ديسكورد.' },
      profiles: { title: 'ملفات الأعضاء', subtitle: 'بطاقات غراب التعريفية، تقدم الخبرة، سجل الدراسة، والإنجازات.' },
      levels_xp: { title: 'الليفلات والنقاط', subtitle: 'إضافة وخصم وتعديل الليفلات والنقاط والـ XP للأعضاء مع صلاحيات مقيدة وسجل عمليات مخصص.' },
      moderation: { title: 'الإشراف والحماية التلقائية', subtitle: 'إجراءات موثقة، تقييدات قابلة للعكس، ومحرك قواعد الإشراف التلقائي.' },
      tickets: { title: 'التيكتات', subtitle: 'إدارة رومات ولوحات التيكتات، الأنواع، وسجل التذاكر.' },
      voice: { title: 'الغرف الصوتية المؤقتة', subtitle: 'الغرف الثابتة وإدارة الغرف الصوتية الخاصة بشكل لحظي.' },
      study: { title: 'نظام الدراسة', subtitle: 'جلسات تركيز منظمة، إيقاف مؤقت واستئناف، واحتساب خبرة موثق.' },
      squads: { title: 'فرق وتحديات الدراسة', subtitle: 'فرق بومودورو جماعية، أهداف دراسة أسبوعية، وتتبع مساهمات الأعضاء.' },
      ai_assistant: { title: 'مساعد الدراسة الذكي', subtitle: 'تخطيط دراسي مخصص واستعداد للاختبارات ببنية مستقلة عن المزوّد.' },
      achievements: { title: 'الإنجازات والأوسمة', subtitle: 'أوسمة الاستمرارية والدراسة والبرمجة والمشاركة المجتمعية الهادفة.' },
      leaderboards: { title: 'لوحات الصدارة', subtitle: 'تصنيفات يومية وأسبوعية وشهرية محمية ضد التلاعب.' },
      announcements: { title: 'مركز الإعلانات', subtitle: 'محرر Components V2، معاينة مباشرة، قوالب، وجدولة الإعلانات.' },
      events: { title: 'الفعاليات والأنشطة', subtitle: 'ورش العمل وماراثونات الدراسة والتسجيل وتتبع الحضور.' },
      giveaways: { title: 'جيفاوي وسحوبات', subtitle: 'سحوبات ديسكورد بالرياكت (🎉) عبر /giveaway، سحب تلقائي وإعادة سحب فورية.' },
      invites: { title: 'تتبع الدعوات والرسائل', subtitle: 'معرفة عدد رسائل كل عضو وعدد الأعضاء الذين دخلوا عبر دعوته وأكواد الدعوة.' },
      custom_commands: { title: 'اختصارات الشات (!)', subtitle: 'إضافة اختصارات شات بعلامة ! ليرد البوت تلقائياً بالنص الذي تحدده.' },
      security: { title: 'مركز الأمان', subtitle: 'رصد التهديدات، تقييم المخاطر، الاحتواء الآمن، وتأكيد المالك.' },
      audit: { title: 'سجل التدقيق', subtitle: 'سجل حصري للمالك يتتبع تغييرات الرتب وتحديثات الإعدادات وطرد الأعضاء.' },
      access_control: { title: 'التحكم بالصلاحيات والظهور', subtitle: 'تحكم بسلاسة فيما تراه كل رتبة وكل عضو فردي مع معاينة فورية للواجهة.' },
      analytics: { title: 'التحليلات والإحصائيات', subtitle: 'اتجاهات يومية وأسبوعية وشهرية للأعضاء والصوت والدراسة.' },
      config: { title: 'مركز الإعدادات', subtitle: 'التحكم بالأنظمة، استوديو الترحيب، القوالب الجاهزة، والصلاحيات الهجينة.' },
      bot_settings: { title: 'التحكم بالبوت وإعداداته', subtitle: 'حالة البوت، بادئة الأعضاء، إرسال لوحات ديسكورد، ومخطط !setup.' },
      health: { title: 'صحة النظام', subtitle: 'زمن استجابة قاعدة البيانات، اتصال ديسكورد، ومؤشرات التشغيل الفعلية.' },
      backups: { title: 'النسخ الاحتياطي والاستعادة', subtitle: 'نسخ موثقة ببصمة تحقق ومعاينة آمنة قبل الاستعادة.' },
    },
    common: {
      signIn: 'تسجيل الدخول',
      signOut: 'تسجيل الخروج',
      claimOwner: 'تفعيل صلاحية المالك',
      searchJump: 'الانتقال إلى قسم...',
      save: 'حفظ التغييرات',
      cancel: 'إلغاء',
      confirm: 'تأكيد',
      create: 'إنشاء',
      refresh: 'تحديث',
      loading: 'جارٍ تحميل البيانات...',
      empty: 'لا توجد سجلات بعد.',
      enabled: 'مفعّل',
      disabled: 'معطّل',
      ownerOnly: 'يتطلب تأكيد المالك',
      signInRequired: 'سجّل الدخول بصلاحية المالك أو الإدارة لتنفيذ التعديلات.',
      exportJson: 'تصدير JSON',
      exportCsv: 'تصدير CSV',
    },
    overview: {
      discordBot: 'بوت ديسكورد',
      database: 'قاعدة البيانات',
      sqliteOperational: 'SQLite WAL يعمل بكفاءة',
      studyAi: 'مساعد الدراسة',
      standbyToken: 'وضع الاستعداد — بانتظار رمز البوت',
      connectingGateway: 'جارٍ الاتصال ببوابة ديسكورد',
      connected: 'متصل',
      safeModeActive: 'الوضع الآمن مفعّل',
      maintenanceActive: 'وضع الصيانة مفعّل',
      refreshTelemetry: 'تحديث البيانات',
      communityMembers: 'أعضاء المجتمع',
      onlineBotMeta: (online, bots) => `${online} متصل · ${bots} بوت`,
      activeStudySessions: 'جلسات الدراسة النشطة',
      trackedAcademy: 'مباشر داخل الأكاديمية',
      openTickets: 'التذاكر المفتوحة',
      centralSupportQueue: 'طابور الدعم الموحد',
      tempVoiceRooms: 'الغرف الصوتية المؤقتة',
      activeParticipants: (count) => `${count} مشاركين نشطين`,
      activityChartTitle: 'نشاط الدراسة والمجتمع خلال 14 يوماً',
      activityChartSub: 'دقائق الدراسة الموثقة وحجم الرسائل المسجلة في SQLite',
      fullAnalytics: 'كامل التحليلات',
      studyMinutes: 'دقائق الدراسة',
      messages: 'الرسائل',
      modularSystems: 'الأنظمة المعيارية',
      configure: 'تخصيص',
      systemsSummary: (enabled, disabled) => `${enabled} مفعّل · ${disabled} معطّل`,
      openSecurityAlerts: 'تنبيهات الأمان المفتوحة',
      activeAlertsCount: (count) => `${count} نشط`,
      recentSecurityAlerts: 'أحدث تنبيهات الأمان',
      openSecurityCenter: 'فتح مركز الأمان',
      noSecurityIncidents: 'لا توجد حوادث أمنية مسجلة.',
      recentAdminActivity: 'أحدث الإجراءات الإدارية',
      allAuditLogs: 'جميع سجلات التدقيق',
      systemNames: {
        welcome: 'نظام الترحيب',
        tickets: 'التذاكر والدعم',
        moderation: 'الإشراف',
        automod: 'الحماية التلقائية',
        tempVoice: 'الصوت المؤقت',
        study: 'نظام الدراسة',
        aiAssistant: 'مساعد الدراسة الذكي',
        achievements: 'الإنجازات',
        leaderboards: 'لوحات الصدارة',
        announcements: 'الإعلانات',
        events: 'الفعاليات',
        security: 'مركز الأمان',
        notifications: 'الإشعارات',
        auditLogs: 'سجلات التدقيق',
      },
    },
  },
};
