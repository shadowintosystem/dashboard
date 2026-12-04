import React, { useEffect, useState } from 'react';
import { Calendar, Image as ImageIcon, Megaphone, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS, type BannerFocalPosition } from '../lib/assets';
import { BannerPicker } from '../components/BannerPicker';
import { ComponentsV2Preview } from '../components/ComponentsV2Preview';
import { EmptyState, PageBanner, Panel } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface AnnouncementRow {
  id: string;
  channel_name: string;
  title: string;
  body: string;
  buttons_json: string;
  banner_url?: string | null;
  banner_position?: BannerFocalPosition;
  status: string;
  scheduled_for: string | null;
  sent_at: string | null;
  authorName: string;
  created_at: string;
}

interface EventRow {
  id: string;
  title: string;
  description: string;
  category: string;
  starts_at: string;
  status: string;
  hostName: string;
  max_participants: number;
  banner_url?: string | null;
  banner_position?: BannerFocalPosition;
  participantCount: number;
  attendedCount: number;
  registeredByMe: boolean;
}

interface AnnouncementsEventsPageProps {
  language: Language;
  mode: 'announcements' | 'events';
  canWrite?: boolean;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const POSITION_CLASS: Record<BannerFocalPosition, string> = {
  top: 'object-top',
  center: 'object-center',
  bottom: 'object-bottom',
};

export const AnnouncementsEventsPage: React.FC<AnnouncementsEventsPageProps> = ({
  language,
  mode,
  canWrite = true,
  onNotify,
}) => {
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);

  const [channelName, setChannelName] = useState('𖤍・announcements');
  const [annTitle, setAnnTitle] = useState('جدول جلسات التركيز الأسبوعية في غراب');
  const [annBody, setAnnBody] = useState(
    'انضم إلى جلسات الأكاديمية المسائية يومياً الساعة 20:00 بتوقيت غرينتش. وثّق جلساتك عبر /study start لكسب نقاط خبرة موثّقة.'
  );
  const [annButtonLabel, setAnnButtonLabel] = useState('فتح دليل الدراسة');
  const [annSchedule, setAnnSchedule] = useState('');
  const [annBannerUrl, setAnnBannerUrl] = useState<string | null>(GRAB_ASSETS.announcementBanner);
  const [annBannerPos, setAnnBannerPos] = useState<BannerFocalPosition>('center');

  // Inline banner edit for saved announcements
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [editAnnBannerUrl, setEditAnnBannerUrl] = useState<string | null>(null);
  const [editAnnBannerPos, setEditAnnBannerPos] = useState<BannerFocalPosition>('center');
  const [savingAnnBanner, setSavingAnnBanner] = useState(false);

  const [showEventForm, setShowEventForm] = useState(false);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtDesc, setEvtDesc] = useState('');
  const [evtCategory, setEvtCategory] = useState<'study' | 'coding' | 'community' | 'competition'>(
    'study'
  );
  const [evtDate, setEvtDate] = useState(() =>
    new Date(Date.now() + 86400_000 * 3).toISOString().slice(0, 16)
  );
  const [evtMax, setEvtMax] = useState(40);
  const [evtBannerUrl, setEvtBannerUrl] = useState<string | null>(GRAB_ASSETS.eventBanner);
  const [evtBannerPos, setEvtBannerPos] = useState<BannerFocalPosition>('center');

  const catLabel = (cat: string) => {
    const map: Record<string, [string, string]> = {
      study: ['دراسة', 'Study'],
      coding: ['برمجة', 'Coding'],
      community: ['مجتمع', 'Community'],
      competition: ['منافسة', 'Competition'],
    };
    const pair = map[cat];
    return pair ? bi(language, pair[0], pair[1]) : cat;
  };

  const eventStatusLabel = (status: string) => {
    if (status === 'upcoming') return bi(language, 'قادم', 'Upcoming');
    if (status === 'completed') return bi(language, 'مكتمل', 'Completed');
    if (status === 'live') return bi(language, 'مباشر', 'Live');
    return status;
  };

  const annStatusLabel = (status: string) => {
    if (status === 'sent') return bi(language, 'مُرسل', 'Sent');
    if (status === 'scheduled') return bi(language, 'مُجدول', 'Scheduled');
    if (status === 'template') return bi(language, 'قالب محفوظ', 'Template');
    return status;
  };

  const load = async () => {
    try {
      if (mode === 'announcements') {
        const res = await apiRequest<{ announcements: AnnouncementRow[] }>('/api/announcements');
        setAnnouncements(res.announcements);
      } else {
        const res = await apiRequest<{ events: EventRow[] }>('/api/events');
        setEvents(res.events);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل البيانات.', 'Failed to load data.')
      );
    }
  };

  useEffect(() => {
    load();
  }, [mode]);

  const handleSaveAnnouncement = async (status: 'sent' | 'scheduled' | 'template') => {
    if (!annTitle.trim() || !annBody.trim()) {
      onNotify('error', bi(language, 'العنوان والمحتوى مطلوبان.', 'Title and content are required.'));
      return;
    }
    try {
      await apiRequest('/api/announcements', {
        method: 'POST',
        body: {
          channelName,
          title: annTitle,
          body: annBody,
          status,
          scheduledFor: status === 'scheduled' && annSchedule ? annSchedule : undefined,
          bannerUrl: annBannerUrl,
          bannerPosition: annBannerPos,
          buttons: annButtonLabel.trim()
            ? [{ label: annButtonLabel.trim(), style: 'primary' }]
            : [],
        },
      });
      onNotify(
        'success',
        status === 'sent'
          ? bi(language, 'تم إرسال الإعلان بالبانر المخصص وتوثيقه بنجاح.', 'Announcement dispatched with custom banner.')
          : status === 'scheduled'
            ? bi(language, 'تمت جدولة الإعلان بنجاح.', 'Announcement scheduled.')
            : bi(language, 'تم حفظ قالب الإعلان.', 'Announcement template saved.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر حفظ الإعلان.', 'Could not save announcement.')
      );
    }
  };

  const handleUpdateAnnBanner = async (annId: string) => {
    setSavingAnnBanner(true);
    try {
      await apiRequest(`/api/announcements/${annId}/banner`, {
        method: 'PATCH',
        body: {
          bannerUrl: editAnnBannerUrl,
          bannerPosition: editAnnBannerPos,
        },
      });
      setEditingAnnId(null);
      onNotify('success', bi(language, 'تم تحديث صورة الإعلان بنجاح.', 'Announcement banner updated.'));
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحديث صورة الإعلان.', 'Failed to update announcement banner.')
      );
    } finally {
      setSavingAnnBanner(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    try {
      await apiRequest(`/api/announcements/${id}`, { method: 'DELETE' });
      onNotify('info', bi(language, 'تم حذف الإعلان.', 'Announcement removed.'));
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر حذف الإعلان.', 'Could not delete announcement.')
      );
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/events', {
        method: 'POST',
        body: {
          title: evtTitle,
          description: evtDesc,
          category: evtCategory,
          startsAt: new Date(evtDate).toISOString(),
          maxParticipants: evtMax,
          bannerUrl: evtBannerUrl,
          bannerPosition: evtBannerPos,
        },
      });
      setEvtTitle('');
      setEvtDesc('');
      setShowEventForm(false);
      onNotify(
        'success',
        bi(language, 'تم نشر الفعالية المجتمعية بالبانر المخصص.', 'Community event published with banner.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر إنشاء الفعالية.', 'Could not create event.')
      );
    }
  };

  const handleToggleRegister = async (eventId: string) => {
    try {
      const res = await apiRequest<{ registered: boolean }>(`/api/events/${eventId}/register`, {
        method: 'POST',
      });
      onNotify(
        'success',
        res.registered
          ? bi(language, 'تم تسجيلك في الفعالية بنجاح.', 'Registered for event.')
          : bi(language, 'تم إلغاء تسجيلك في الفعالية.', 'Registration cancelled.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحديث التسجيل.', 'Could not update registration.')
      );
    }
  };

  if (mode === 'events') {
    return (
      <div className="space-y-6">
        <PageBanner
          imageSrc={GRAB_ASSETS.eventBanner}
          imageAlt={bi(language, 'منصة فعاليات مجتمع غراب', 'Ghrab community summit stage')}
          language={language}
          icon={Calendar}
          meta={bi(language, 'براند كيت غراب · فعاليات المجتمع والأكاديمية', 'GHRAB BRAND KIT · COMMUNITY EVENTS')}
          title={bi(
            language,
            'ماراثونات الدراسة، مراجعات الكود، واللقاءات المجتمعية',
            'Study Marathons, Code Reviews & Community Summits'
          )}
          subtitle={bi(
            language,
            'تابع التسجيلات، السعة القصوى للمشاركين، التذكيرات، وسجل الحضور الموثّق.',
            'Track registrations, participant capacity, reminders, and verified attendance.'
          )}
          action={
            canWrite ? (
              <button
                type="button"
                onClick={() => setShowEventForm((v) => !v)}
                className="grab-btn-primary"
              >
                <Plus className="w-3.5 h-3.5" />
                {bi(language, 'إنشاء فعالية', 'Create Event')}
              </button>
            ) : undefined
          }
        />

        {showEventForm && canWrite && (
          <Panel
            title={bi(language, 'إنشاء فعالية مجتمعية جديدة', 'Publish Community Event')}
            icon={Calendar}
          >
            <form
              onSubmit={handleCreateEvent}
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              <div>
                <label htmlFor="evt-title" className="grab-label">
                  {bi(language, 'عنوان الفعالية', 'Event Title')}
                </label>
                <input
                  id="evt-title"
                  type="text"
                  value={evtTitle}
                  onChange={(e) => setEvtTitle(e.target.value)}
                  required
                  placeholder={bi(
                    language,
                    'مثال: ورشة تصميم الأنظمة لنهاية الأسبوع',
                    'e.g. Weekend System Design Workshop'
                  )}
                  className="grab-input"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="evt-cat" className="grab-label">
                    {bi(language, 'التصنيف', 'Category')}
                  </label>
                  <select
                    id="evt-cat"
                    value={evtCategory}
                    onChange={(e) => setEvtCategory(e.target.value as typeof evtCategory)}
                    className="grab-select"
                  >
                    <option value="study">{bi(language, 'دراسة', 'Study')}</option>
                    <option value="coding">{bi(language, 'برمجة', 'Coding')}</option>
                    <option value="community">{bi(language, 'مجتمع', 'Community')}</option>
                    <option value="competition">{bi(language, 'منافسة', 'Competition')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="evt-max" className="grab-label">
                    {bi(language, 'السعة القصوى', 'Max Capacity')}
                  </label>
                  <input
                    id="evt-max"
                    type="number"
                    min={2}
                    max={500}
                    value={evtMax}
                    onChange={(e) => setEvtMax(Number(e.target.value))}
                    className="grab-input font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="evt-date" className="grab-label">
                  {bi(language, 'تاريخ ووقت البداية', 'Start Date & Time')}
                </label>
                <input
                  id="evt-date"
                  type="datetime-local"
                  value={evtDate}
                  onChange={(e) => setEvtDate(e.target.value)}
                  required
                  className="grab-input font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="evt-desc" className="grab-label">
                  {bi(language, 'الوصف', 'Description')}
                </label>
                <input
                  id="evt-desc"
                  type="text"
                  value={evtDesc}
                  onChange={(e) => setEvtDesc(e.target.value)}
                  required
                  placeholder={bi(
                    language,
                    'الأهداف، القاعة الصوتية، والمتطلبات المسبقة',
                    'Goals, voice lounge location, and prerequisites'
                  )}
                  className="grab-input"
                />
              </div>
              <div className="md:col-span-2">
                <BannerPicker
                  language={language}
                  compact
                  value={evtBannerUrl}
                  position={evtBannerPos}
                  defaultBanner={GRAB_ASSETS.eventBanner}
                  onChange={(url, pos) => {
                    setEvtBannerUrl(url);
                    setEvtBannerPos(pos);
                  }}
                  onNotify={onNotify}
                />
              </div>
              <div className="md:col-span-2 flex justify-end gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setShowEventForm(false)}
                  className="grab-btn-ghost"
                >
                  {bi(language, 'إلغاء', 'Cancel')}
                </button>
                <button type="submit" className="grab-btn-primary">
                  {bi(language, 'نشر الفعالية', 'Publish Event')}
                </button>
              </div>
            </form>
          </Panel>
        )}

        {events.length === 0 ? (
          <div className="grab-surface">
            <EmptyState
              icon={Calendar}
              title={bi(language, 'لا توجد فعاليات مجدولة حالياً', 'No community events yet')}
              description={bi(
                language,
                'أنشئ أول فعالية دراسة أو مراجعة كود ليتمكن الأعضاء من التسجيل فيها.',
                'Publish your first study marathon or code review summit for members to RSVP.'
              )}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {events.map((ev) => {
              const cardBanner =
                ev.banner_url ||
                (ev.category === 'study'
                  ? GRAB_ASSETS.studyBanner
                  : ev.category === 'competition'
                    ? GRAB_ASSETS.giveawayBanner
                    : GRAB_ASSETS.eventBanner);
              return (
                <article
                  key={ev.id}
                  className="grab-surface overflow-hidden flex flex-col justify-between transition-colors hover:border-white/[0.14]"
                >
                  <div>
                    <div className="relative h-28 w-full overflow-hidden border-b border-white/[0.06] bg-[#08080A]">
                      <img
                        src={cardBanner}
                        alt={ev.title}
                        className={`w-full h-full object-cover ${POSITION_CLASS[ev.banner_position || 'center'] ?? 'object-center'}`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#121217] via-transparent to-transparent" />
                    </div>
                    <div className="p-5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                        <span className="truncate">
                          {catLabel(ev.category)} · {bi(language, 'بتنظيم', 'Hosted by')} {ev.hostName}
                        </span>
                        <span
                          className={`shrink-0 font-medium ${
                            ev.status === 'upcoming'
                              ? 'text-[#34D399]'
                              : ev.status === 'completed'
                                ? 'text-[#8E8E98]'
                                : 'text-[#FBBF24]'
                          }`}
                        >
                          {eventStatusLabel(ev.status)}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-[#F4F4F6] font-display leading-snug">
                        {ev.title}
                      </h3>
                      <p className="text-xs text-[#9A9AA6] leading-relaxed">{ev.description}</p>
                      <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-[#71717A] pt-1">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span dir="ltr">{new Date(ev.starts_at).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-3.5 border-t border-white/[0.065] flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono tabular-nums text-[#9A9AA6]">
                      {bi(
                        language,
                        `${ev.participantCount}/${ev.max_participants} مسجّل`,
                        `${ev.participantCount}/${ev.max_participants} registered`
                      )}
                    </span>
                    {ev.status === 'upcoming' && (
                      <button
                        type="button"
                        onClick={() => handleToggleRegister(ev.id)}
                        className={
                          ev.registeredByMe
                            ? 'grab-btn-secondary grab-btn-sm'
                            : 'grab-btn-primary grab-btn-sm'
                        }
                      >
                        {ev.registeredByMe
                          ? bi(language, 'إلغاء التسجيل', 'Cancel RSVP')
                          : bi(language, 'تسجيل', 'Register')}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageBanner
        imageSrc={GRAB_ASSETS.announcementBanner}
        imageAlt={bi(language, 'بانر مركز إعلانات غراب الرسمي', 'Ghrab Announcements Broadcast Banner')}
        language={language}
        icon={Megaphone}
        meta={bi(language, 'براند كيت غراب · مركز الإعلانات الرسمي', 'GHRAB BRAND KIT · BROADCAST CENTER')}
        title={bi(
          language,
          'صياغة وإرسال الإعلانات مع تحكم كامل بصورة البانر',
          'Announcements Composer & Banner Media Control'
        )}
        subtitle={bi(
          language,
          'اختر بانراً من براند كيت غراب أو ارفع صورتك الخاصة وعاين النتيجة مباشرة قبل النشر في ديسكورد.',
          'Choose a Ghrab Brand Kit banner or upload from your device with live Components V2 preview.'
        )}
      />

      {canWrite && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <Panel
            title={bi(language, 'محرر الإعلانات', 'Announcement Composer')}
            subtitle={bi(
              language,
              'أرسل مباشرةً إلى القنوات المصرح بها أو جدول الإعلان لوقت لاحق.',
              'Dispatch directly to authorized channels, schedule ahead, or save as a reusable template.'
            )}
            icon={Megaphone}
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ann-channel" className="grab-label">
                    {bi(language, 'القناة المستهدفة المصرح بها', 'Authorized Destination Channel')}
                  </label>
                  <select
                    id="ann-channel"
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    dir="ltr"
                    className="grab-select font-mono text-xs"
                  >
                    <option value="𖤍・announcements">𖤍・announcements</option>
                    <option value="𖤍・server-guide">𖤍・server-guide</option>
                    <option value="𖤍・study-chat">𖤍・study-chat</option>
                    <option value="𖤍・projects">𖤍・projects</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ann-schedule" className="grab-label">
                    {bi(language, 'وقت الجدولة (اختياري)', 'Schedule Time (optional)')}
                  </label>
                  <input
                    id="ann-schedule"
                    type="datetime-local"
                    value={annSchedule}
                    onChange={(e) => setAnnSchedule(e.target.value)}
                    className="grab-input font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ann-title" className="grab-label">
                  {bi(language, 'العنوان الرئيسي', 'Headline')}
                </label>
                <input
                  id="ann-title"
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  className="grab-input"
                />
              </div>

              <div>
                <label htmlFor="ann-body" className="grab-label">
                  {bi(language, 'نص الإعلان المنسق', 'Formatted Body')}
                </label>
                <textarea
                  id="ann-body"
                  rows={4}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  className="grab-textarea"
                />
              </div>

              <div>
                <label htmlFor="ann-btn" className="grab-label">
                  {bi(language, 'نص الزر التفاعلي (اختياري)', 'Interactive Action Button Label (optional)')}
                </label>
                <input
                  id="ann-btn"
                  type="text"
                  value={annButtonLabel}
                  onChange={(e) => setAnnButtonLabel(e.target.value)}
                  className="grab-input"
                />
              </div>

              <BannerPicker
                language={language}
                value={annBannerUrl}
                position={annBannerPos}
                defaultBanner={GRAB_ASSETS.announcementBanner}
                onChange={(url, pos) => {
                  setAnnBannerUrl(url);
                  setAnnBannerPos(pos);
                }}
                onNotify={onNotify}
              />

              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => handleSaveAnnouncement('sent')}
                  className="grab-btn-primary"
                >
                  {bi(language, 'إرسال الإعلان الآن', 'Send Announcement')}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveAnnouncement('scheduled')}
                  className="grab-btn-secondary"
                >
                  {bi(language, 'جدولة', 'Schedule')}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveAnnouncement('template')}
                  className="grab-btn-ghost"
                >
                  {bi(language, 'حفظ كقالب', 'Save Template')}
                </button>
              </div>
            </div>
          </Panel>

          <ComponentsV2Preview
            channelName={`#${channelName}`}
            title={annTitle || bi(language, 'عنوان الإعلان', 'Announcement Title')}
            body={
              annBody ||
              bi(
                language,
                'اكتب محتوى الإعلان لمعاينته مباشرة هنا.',
                'Compose announcement content to preview it live.'
              )
            }
            bannerUrl={annBannerUrl}
            bannerPosition={annBannerPos}
            buttons={
              annButtonLabel.trim() ? [{ label: annButtonLabel.trim(), style: 'primary' }] : []
            }
            footer={bi(
              language,
              'مركز إعلانات غراب • إرسال موثّق',
              'Ghrab Announcement Center • Audited Dispatch'
            )}
          />
        </div>
      )}

      <Panel
        title={bi(
          language,
          `سجل الإعلانات المرسلة والقوالب المحفوظة (${announcements.length})`,
          `Sent History & Saved Templates (${announcements.length})`
        )}
        noPadding
      >
        {announcements.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title={bi(language, 'لا توجد إعلانات مسجلة بعد', 'No announcements yet')}
            description={bi(
              language,
              'ستظهر هنا الإعلانات المرسلة والمجدولة والقوالب المحفوظة فور إنشائها.',
              'Sent broadcasts, scheduled dispatches, and saved templates will appear here.'
            )}
          />
        ) : (
          <div className="divide-y divide-white/[0.055]">
            {announcements.map((a) => {
              const isEditing = editingAnnId === a.id;
              return (
                <div key={a.id} className="p-5 space-y-3 hover:bg-white/[0.015] transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      {a.banner_url && (
                        <img
                          src={a.banner_url}
                          alt={a.title}
                          className={`w-24 h-14 rounded-lg object-cover border border-white/[0.08] shrink-0 hidden sm:block ${POSITION_CLASS[a.banner_position || 'center'] ?? 'object-center'}`}
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-medium text-[#F4F4F6]">
                          {a.title}{' '}
                          <span className="text-xs font-mono text-[#71717A]" dir="ltr">
                            · #{a.channel_name}
                          </span>
                        </div>
                        <p className="text-xs text-[#9A9AA6] line-clamp-2 leading-relaxed">
                          {a.body}
                        </p>
                        <div className="text-[11px] text-[#71717A] font-mono tabular-nums">
                          <span
                            className={
                              a.status === 'sent'
                                ? 'text-[#34D399]'
                                : a.status === 'scheduled'
                                  ? 'text-[#FBBF24]'
                                  : 'text-[#8E8E98]'
                            }
                          >
                            {annStatusLabel(a.status)}
                          </span>{' '}
                          · {bi(language, 'بواسطة', 'By')} {a.authorName} ·{' '}
                          <span dir="ltr">{new Date(a.created_at).toLocaleString()}</span>
                        </div>
                      </div>
                    </div>

                    {canWrite && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingAnnId(null);
                            } else {
                              setEditingAnnId(a.id);
                              setEditAnnBannerUrl(a.banner_url ?? GRAB_ASSETS.announcementBanner);
                              setEditAnnBannerPos(a.banner_position || 'center');
                            }
                          }}
                          className="grab-btn-secondary grab-btn-sm"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-[#F87171]" />
                          {a.banner_url
                            ? bi(language, 'تغيير الصورة', 'Change Banner')
                            : bi(language, 'إضافة صورة', 'Add Banner')}
                        </button>
                        <button
                          type="button"
                          aria-label={bi(
                            language,
                            `حذف الإعلان ${a.title}`,
                            `Delete announcement ${a.title}`
                          )}
                          onClick={() => handleDeleteAnnouncement(a.id)}
                          className="p-2 rounded-lg bg-[#0B0B0F] hover:bg-red-950/40 border border-white/[0.08] hover:border-[#DC2626]/40 text-[#8E8E98] hover:text-[#F87171] transition-colors shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing && canWrite && (
                    <div className="space-y-3 pt-3 border-t border-white/[0.06]">
                      <BannerPicker
                        language={language}
                        compact
                        value={editAnnBannerUrl}
                        position={editAnnBannerPos}
                        defaultBanner={GRAB_ASSETS.announcementBanner}
                        onChange={(url, pos) => {
                          setEditAnnBannerUrl(url);
                          setEditAnnBannerPos(pos);
                        }}
                        onNotify={onNotify}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingAnnId(null)}
                          className="grab-btn-ghost grab-btn-sm"
                        >
                          <X className="w-3.5 h-3.5" />
                          {bi(language, 'إلغاء', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={savingAnnBanner}
                          onClick={() => handleUpdateAnnBanner(a.id)}
                          className="grab-btn-primary grab-btn-sm"
                        >
                          {savingAnnBanner
                            ? bi(language, 'جارٍ الحفظ...', 'Saving...')
                            : bi(language, 'حفظ الصورة', 'Save Banner')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
};
