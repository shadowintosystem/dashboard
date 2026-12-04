import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Edit3,
  FileText,
  FolderOpen,
  Hash,
  Layers,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Save,
  ScrollText,
  Send,
  Shield,
  ShieldAlert,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { Language } from '../types/grab';
import { EmptyState, Panel, ToggleSwitch } from '../components/ui';

interface TicketsPageProps {
  language: Language;
  refreshSignal: number;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface TicketTypeItem {
  id: number;
  name: string;
  emoji: string;
  description: string;
  category_id: string | null;
  staff_roles: string[];
  intro: string;
}

interface TicketRowItem {
  id: number;
  channel_id: string;
  type_id: number | null;
  type_name: string | null;
  type_emoji: string | null;
  opener_id: string;
  opener_name: string | null;
  claimed_by: string | null;
  claimed_by_name: string | null;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at: string | null;
  closed_by: string | null;
  message_count: number;
}

interface GuildChannelMeta {
  id: string;
  name: string;
  parentId?: string | null;
}

interface GuildRoleMeta {
  id: string;
  name: string;
  colorHex?: string;
}

interface TicketSettingsState {
  ticket_open_channel: string;
  ticket_rules_channel: string;
  ticket_default_category: string;
  ticket_panel_title: string;
  ticket_panel_text: string;
  ticket_rules_text: string;
  log_tickets: string;
  ticket_msg_open?: string;
  ticket_msg_rules?: string;
}

interface TicketDmSettingsState {
  guildId: string;
  masterEnabled: boolean;
  ticketOpenDmEnabled: boolean;
  ticketReplyDmEnabled: boolean;
  ticketCloseDmEnabled: boolean;
  ticketCloseIncludeTranscript: boolean;
}

interface TicketTypeFormState {
  id?: number;
  name: string;
  emoji: string;
  description: string;
  category_id: string;
  staff_roles: string[];
  intro: string;
}

const EMPTY_TYPE_FORM: TicketTypeFormState = {
  id: undefined,
  name: '',
  emoji: '🎫',
  description: '',
  category_id: '',
  staff_roles: [],
  intro: '',
};

const QUICK_UNICODE_EMOJIS = ['🎫', '🛠️', '🛡️', '📚', '💡', '⚖️', '🤝', '🎨', '🐛', '⭐'];

export const TicketsPage: React.FC<TicketsPageProps> = ({ refreshSignal, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [savingType, setSavingType] = useState(false);
  const [deletingTypeId, setDeletingTypeId] = useState<number | null>(null);

  const [types, setTypes] = useState<TicketTypeItem[]>([]);
  const [tickets, setTickets] = useState<TicketRowItem[]>([]);
  const [guildMeta, setGuildMeta] = useState<{
    connected: boolean;
    textChannels: GuildChannelMeta[];
    categories: GuildChannelMeta[];
    roles: GuildRoleMeta[];
  }>({
    connected: false,
    textChannels: [],
    categories: [],
    roles: [],
  });

  const [settings, setSettings] = useState<TicketSettingsState>({
    ticket_open_channel: '',
    ticket_rules_channel: '',
    ticket_default_category: '',
    ticket_panel_title: 'مركز التذاكر والدعم',
    ticket_panel_text: 'اختر نوع التذكرة المناسب من القائمة بالأسفل لفتح تذكرة خاصة مع فريق الدعم.',
    ticket_rules_text:
      '• يرجى احترام فريق الدعم وشرح مشكلتك بوضوح.\n• يُمنع فتح أكثر من تذكرة في نفس الوقت.\n• التذاكر غير النشطة قد يتم إغلاقها تلقائياً.',
    log_tickets: '',
  });

  const [savingDm, setSavingDm] = useState(false);
  const [dmSettings, setDmSettings] = useState<TicketDmSettingsState>({
    guildId: 'default',
    masterEnabled: true,
    ticketOpenDmEnabled: true,
    ticketReplyDmEnabled: true,
    ticketCloseDmEnabled: true,
    ticketCloseIncludeTranscript: true,
  });

  const [typeForm, setTypeForm] = useState<TicketTypeFormState>(EMPTY_TYPE_FORM);
  const [customRoleInput, setCustomRoleInput] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        tickets: TicketRowItem[];
        types: TicketTypeItem[];
        settings: TicketSettingsState;
        dmSettings?: TicketDmSettingsState;
        guildMeta: {
          connected: boolean;
          textChannels: GuildChannelMeta[];
          categories: GuildChannelMeta[];
          roles: GuildRoleMeta[];
        };
      }>('/api/tickets');

      setTickets(res.tickets ?? []);
      setTypes(res.types ?? []);
      setGuildMeta(
        res.guildMeta ?? {
          connected: false,
          textChannels: [],
          categories: [],
          roles: [],
        }
      );
      if (res.settings) {
        setSettings((prev) => ({
          ...prev,
          ...res.settings,
        }));
      }
      if (res.dmSettings) {
        setDmSettings((prev) => ({
          ...prev,
          ...res.dmSettings,
        }));
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر تحميل بيانات التيكتات.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const roleNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of guildMeta.roles) {
      map.set(r.id, r.name);
    }
    return map;
  }, [guildMeta.roles]);

  const handleSaveTicketDmSettings = async () => {
    setSavingDm(true);
    try {
      const res = await apiRequest<{ ok: boolean; settings: TicketDmSettingsState }>('/api/dm-settings', {
        method: 'PATCH',
        body: {
          ticketOpenDmEnabled: dmSettings.ticketOpenDmEnabled,
          ticketReplyDmEnabled: dmSettings.ticketReplyDmEnabled,
          ticketCloseDmEnabled: dmSettings.ticketCloseDmEnabled,
          ticketCloseIncludeTranscript: dmSettings.ticketCloseIncludeTranscript,
        },
      });
      if (res?.settings) {
        setDmSettings((prev) => ({ ...prev, ...res.settings }));
      }
      onNotify('success', 'تم حفظ إعدادات إشعارات الخاص للتيكتات بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر حفظ إعدادات خاص التيكتات.');
    } finally {
      setSavingDm(false);
    }
  };

  const handleSaveAndPublish = async () => {
    setPublishing(true);
    try {
      await apiRequest('/api/settings', {
        method: 'POST',
        body: {
          ticket_open_channel: settings.ticket_open_channel.trim(),
          ticket_rules_channel: settings.ticket_rules_channel.trim(),
          ticket_default_category: settings.ticket_default_category.trim(),
          ticket_panel_title: settings.ticket_panel_title.trim(),
          ticket_panel_text: settings.ticket_panel_text.trim(),
          ticket_rules_text: settings.ticket_rules_text.trim(),
          log_tickets: settings.log_tickets.trim(),
        },
      });

      await apiRequest('/api/dm-settings', {
        method: 'PATCH',
        body: {
          ticketOpenDmEnabled: dmSettings.ticketOpenDmEnabled,
          ticketReplyDmEnabled: dmSettings.ticketReplyDmEnabled,
          ticketCloseDmEnabled: dmSettings.ticketCloseDmEnabled,
          ticketCloseIncludeTranscript: dmSettings.ticketCloseIncludeTranscript,
        },
      });

      const pubRes = await apiRequest<{
        ok: boolean;
        open: { ok: boolean; messageId?: string; error?: string };
        rules: { ok: boolean; messageId?: string; error?: string };
        settings?: TicketSettingsState;
      }>('/api/tickets/publish', {
        method: 'POST',
      });

      if (pubRes.settings) {
        setSettings((prev) => ({ ...prev, ...pubRes.settings }));
      }

      if (pubRes.open.ok && pubRes.rules.ok) {
        onNotify('success', 'تم حفظ الإعدادات ونشر لوحتي فتح التيكت والقوانين في الديسكورد بنجاح.');
      } else if (pubRes.open.ok || pubRes.rules.ok) {
        const parts: string[] = [];
        if (pubRes.open.ok) parts.push('لوحة الفتح: تم النشر');
        else if (pubRes.open.error) parts.push(`لوحة الفتح: ${pubRes.open.error}`);
        if (pubRes.rules.ok) parts.push('لوحة القوانين: تم النشر');
        else if (pubRes.rules.error) parts.push(`لوحة القوانين: ${pubRes.rules.error}`);
        onNotify('info', `تم حفظ الإعدادات. ${parts.join(' — ')}`);
      } else {
        const errDetail = pubRes.open.error || pubRes.rules.error || 'تعذّر النشر في الديسكورد.';
        onNotify('info', `تم حفظ الإعدادات محلياً. حالة النشر: ${errDetail}`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل حفظ الإعدادات أو نشر الرسائل.');
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typeForm.name.trim()) {
      onNotify('error', 'يرجى إدخال اسم نوع التذكرة.');
      return;
    }

    setSavingType(true);
    try {
      const payload = {
        ...(typeForm.id ? { id: typeForm.id } : {}),
        name: typeForm.name.trim(),
        emoji: typeForm.emoji.trim(),
        description: typeForm.description.trim(),
        category_id: typeForm.category_id.trim() || null,
        staff_roles: typeForm.staff_roles,
        intro: typeForm.intro.trim(),
      };

      const res = await apiRequest<{ ok: boolean; type: TicketTypeItem }>('/api/ticket-types', {
        method: 'POST',
        body: payload,
      });

      if (typeForm.id) {
        setTypes((prev) => prev.map((t) => (t.id === res.type.id ? res.type : t)));
        onNotify('success', `تم تحديث النوع "${res.type.name}" بنجاح.`);
      } else {
        setTypes((prev) => [...prev, res.type]);
        onNotify('success', `تمت إضافة النوع "${res.type.name}" بنجاح.`);
      }
      setTypeForm(EMPTY_TYPE_FORM);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر حفظ نوع التذكرة.');
    } finally {
      setSavingType(false);
    }
  };

  const handleEditType = (t: TicketTypeItem) => {
    setTypeForm({
      id: t.id,
      name: t.name,
      emoji: t.emoji || '',
      description: t.description || '',
      category_id: t.category_id || '',
      staff_roles: Array.isArray(t.staff_roles) ? [...t.staff_roles] : [],
      intro: t.intro || '',
    });
  };

  const handleDeleteType = async (t: TicketTypeItem) => {
    setDeletingTypeId(t.id);
    try {
      await apiRequest(`/api/ticket-types/${t.id}`, { method: 'DELETE' });
      setTypes((prev) => prev.filter((item) => item.id !== t.id));
      if (typeForm.id === t.id) {
        setTypeForm(EMPTY_TYPE_FORM);
      }
      onNotify('success', `تم حذف النوع "${t.name}". التذاكر القائمة لن تتأثر.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر حذف نوع التذكرة.');
    } finally {
      setDeletingTypeId(null);
    }
  };

  const handleAddStaffRole = (roleId: string) => {
    const clean = roleId.trim();
    if (!clean) return;
    setTypeForm((prev) =>
      prev.staff_roles.includes(clean)
        ? prev
        : { ...prev, staff_roles: [...prev.staff_roles, clean] }
    );
  };

  const handleRemoveStaffRole = (roleId: string) => {
    setTypeForm((prev) => ({
      ...prev,
      staff_roles: prev.staff_roles.filter((r) => r !== roleId),
    }));
  };

  const openCount = useMemo(
    () => tickets.filter((t) => t.status === 'open').length,
    [tickets]
  );

  return (
    <div dir="rtl" className="space-y-6 text-right" data-testid="tickets-page">
      {/* Top Action Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-grab-border bg-grab-surface p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-grab-border bg-grab-elevated text-grab-accent">
            <Ticket className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">التيكتات</h2>
            <p className="mt-0.5 text-xs text-grab-muted">
              <span className="tabular-nums text-white">{types.length}</span> / 25 نوع ·{' '}
              <span className="tabular-nums text-white">{openCount}</span> تذكرة مفتوحة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="grab-btn-secondary grab-btn-sm"
            data-testid="tickets-refresh-btn"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveAndPublish()}
            disabled={publishing}
            className="grab-btn-primary"
            data-testid="tickets-save-publish-btn"
          >
            {publishing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>{publishing ? 'جارٍ الحفظ والنشر...' : 'حفظ ونشر الرسائل بالديسكورد'}</span>
          </button>
        </div>
      </div>

      {/* Section 1: الرومات */}
      <Panel
        title="الرومات"
        action={
          <span className="inline-flex items-center gap-1.5 text-xs text-grab-muted">
            <Hash className="h-3.5 w-3.5 text-grab-accent" />
            {guildMeta.connected ? 'متصل بسيرفر الديسكورد' : 'إدخال معرّفات الرومات متاح'}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {/* روم فتح التيكتات */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-grab-text">روم فتح التيكتات</label>
            <select
              className="grab-select"
              data-testid="setting-open-channel-select"
              value={settings.ticket_open_channel}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, ticket_open_channel: e.target.value }))
              }
            >
              <option value="">-- اختر روم فتح التيكتات --</option>
              {guildMeta.textChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  #{ch.name}
                </option>
              ))}
              {settings.ticket_open_channel &&
                !guildMeta.textChannels.some((c) => c.id === settings.ticket_open_channel) && (
                  <option value={settings.ticket_open_channel}>
                    ID: {settings.ticket_open_channel}
                  </option>
                )}
            </select>
            {!guildMeta.connected && (
              <input
                type="text"
                dir="ltr"
                className="grab-input text-xs"
                placeholder="Channel ID (مثال: 123456789012345678)"
                value={settings.ticket_open_channel}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, ticket_open_channel: e.target.value }))
                }
              />
            )}
          </div>

          {/* روم قوانين التيكتات */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-grab-text">روم قوانين التيكتات</label>
            <select
              className="grab-select"
              data-testid="setting-rules-channel-select"
              value={settings.ticket_rules_channel}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, ticket_rules_channel: e.target.value }))
              }
            >
              <option value="">-- اختر روم القوانين --</option>
              {guildMeta.textChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  #{ch.name}
                </option>
              ))}
              {settings.ticket_rules_channel &&
                !guildMeta.textChannels.some((c) => c.id === settings.ticket_rules_channel) && (
                  <option value={settings.ticket_rules_channel}>
                    ID: {settings.ticket_rules_channel}
                  </option>
                )}
            </select>
            {!guildMeta.connected && (
              <input
                type="text"
                dir="ltr"
                className="grab-input text-xs"
                placeholder="Channel ID"
                value={settings.ticket_rules_channel}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, ticket_rules_channel: e.target.value }))
                }
              />
            )}
          </div>

          {/* الكاتيجوري الافتراضية */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-grab-text">الكاتيجوري الافتراضية</label>
            <select
              className="grab-select"
              data-testid="setting-default-category-select"
              value={settings.ticket_default_category}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, ticket_default_category: e.target.value }))
              }
            >
              <option value="">-- بدون كاتيجوري محددة --</option>
              {guildMeta.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
              {settings.ticket_default_category &&
                !guildMeta.categories.some((c) => c.id === settings.ticket_default_category) && (
                  <option value={settings.ticket_default_category}>
                    ID: {settings.ticket_default_category}
                  </option>
                )}
            </select>
            {!guildMeta.connected && (
              <input
                type="text"
                dir="ltr"
                className="grab-input text-xs"
                placeholder="Category ID"
                value={settings.ticket_default_category}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, ticket_default_category: e.target.value }))
                }
              />
            )}
          </div>

          {/* روم لوجات التيكتات */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-grab-text">روم لوجات التيكتات (الترانسكربت)</label>
            <select
              className="grab-select"
              data-testid="setting-log-channel-select"
              value={settings.log_tickets}
              onChange={(e) => setSettings((prev) => ({ ...prev, log_tickets: e.target.value }))}
            >
              <option value="">-- اختر روم اللوجات --</option>
              {guildMeta.textChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  #{ch.name}
                </option>
              ))}
              {settings.log_tickets &&
                !guildMeta.textChannels.some((c) => c.id === settings.log_tickets) && (
                  <option value={settings.log_tickets}>ID: {settings.log_tickets}</option>
                )}
            </select>
            {!guildMeta.connected && (
              <input
                type="text"
                dir="ltr"
                className="grab-input text-xs"
                placeholder="Log Channel ID"
                value={settings.log_tickets}
                onChange={(e) => setSettings((prev) => ({ ...prev, log_tickets: e.target.value }))}
              />
            )}
          </div>
        </div>
      </Panel>

      {/* Section 1B: إشعارات الخاص للتيكتات (Ticket DM Notifications) */}
      <Panel
        title="إشعارات الرسائل الخاصة للتيكتات (Ticket DM Notifications)"
        icon={Mail}
        action={
          <button
            type="button"
            onClick={handleSaveTicketDmSettings}
            disabled={savingDm}
            data-testid="ticket-dm-save-btn"
            className="grab-btn-primary grab-btn-sm"
          >
            {savingDm ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>حفظ إعدادات خاص التيكتات</span>
          </button>
        }
      >
        <div className="space-y-4" data-testid="ticket-dm-settings-panel">
          {!dmSettings.masterEnabled && (
            <div
              data-testid="ticket-dm-master-warning"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/[0.09] px-4 py-3 text-xs text-[#FCA5A5]"
            >
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#F87171]" />
                <span>
                  المفتاح الرئيسي لرسائل الخاص (Master Toggle) مغلق حالياً من إعدادات السيرفر؛ لن تُرسل أي رسالة خاصة للتيكتات حتى تفعيله.
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded bg-[#DC2626]/25 px-2 py-0.5 text-[11px] font-bold text-[#FCA5A5]">
                <BellOff className="h-3 w-3" />
                الخاص متوقف عاماً
              </span>
            </div>
          )}

          <div
            className={`grid grid-cols-1 gap-3 md:grid-cols-2 transition-opacity ${
              dmSettings.masterEnabled ? 'opacity-100' : 'opacity-60'
            }`}
          >
            {/* Ticket Open DM */}
            <div className="grab-well flex items-center justify-between gap-4 p-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/15 text-[#F87171]">
                  <MessageSquarePlus className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#FFFFFF]">إشعار فتح تيكت جديد</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8E8E98]">
                    إرسال تأكيد ورابط روم التذكرة في الخاص للعضو فور فتح تيكت جديد.
                  </p>
                </div>
              </div>
              <ToggleSwitch
                checked={dmSettings.ticketOpenDmEnabled}
                testId="ticket-dm-toggle-open"
                onChange={() =>
                  setDmSettings((prev) => ({ ...prev, ticketOpenDmEnabled: !prev.ticketOpenDmEnabled }))
                }
              />
            </div>

            {/* Ticket Reply / Claim DM */}
            <div className="grab-well flex items-center justify-between gap-4 p-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/15 text-[#F87171]">
                  <Bell className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#FFFFFF]">إشعار الرد على التيكت والاستلام</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8E8E98]">
                    إرسال تنبيه في الخاص للعضو عند استلام التذكرة أو رد فريق الدعم داخلها.
                  </p>
                </div>
              </div>
              <ToggleSwitch
                checked={dmSettings.ticketReplyDmEnabled}
                testId="ticket-dm-toggle-reply"
                onChange={() =>
                  setDmSettings((prev) => ({ ...prev, ticketReplyDmEnabled: !prev.ticketReplyDmEnabled }))
                }
              />
            </div>

            {/* Ticket Close DM */}
            <div className="grab-well flex items-center justify-between gap-4 p-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/15 text-[#F87171]">
                  <Lock className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#FFFFFF]">إشعار إغلاق التيكت</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8E8E98]">
                    إبلاغ العضو في الخاص بملخص التذكرة عند إغلاقها (المدة وعدد الرسائل).
                  </p>
                </div>
              </div>
              <ToggleSwitch
                checked={dmSettings.ticketCloseDmEnabled}
                testId="ticket-dm-toggle-close"
                onChange={() =>
                  setDmSettings((prev) => ({ ...prev, ticketCloseDmEnabled: !prev.ticketCloseDmEnabled }))
                }
              />
            </div>

            {/* Ticket Close Transcript Attachment */}
            <div
              className={`grab-well flex items-center justify-between gap-4 p-4 transition-opacity ${
                dmSettings.ticketCloseDmEnabled ? 'opacity-100' : 'opacity-50'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/15 text-[#F87171]">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#FFFFFF]">إرفاق سجل المحادثة (Transcript)</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8E8E98]">
                    إرفاق ملف HTML كامل لمحادثة التذكرة مع رسالة الإغلاق في الخاص.
                  </p>
                </div>
              </div>
              <ToggleSwitch
                checked={dmSettings.ticketCloseIncludeTranscript}
                disabled={!dmSettings.ticketCloseDmEnabled}
                testId="ticket-dm-toggle-transcript"
                onChange={() =>
                  setDmSettings((prev) => ({
                    ...prev,
                    ticketCloseIncludeTranscript: !prev.ticketCloseIncludeTranscript,
                  }))
                }
              />
            </div>
          </div>
        </div>
      </Panel>

      {/* Sections 2 & 3: رسالة فتح التيكت + قوانين التيكتات */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Section 2: رسالة فتح التيكت */}
        <Panel
          title="رسالة فتح التيكت"
          action={<MessageSquare className="h-4 w-4 text-grab-accent" />}
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-grab-text">العنوان</label>
              <input
                type="text"
                maxLength={150}
                className="grab-input"
                data-testid="setting-panel-title-input"
                placeholder="مركز التذاكر والدعم"
                value={settings.ticket_panel_title}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, ticket_panel_title: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-grab-text">النص</label>
              <textarea
                rows={6}
                maxLength={2500}
                className="grab-textarea"
                data-testid="setting-panel-text-input"
                placeholder="اكتب نص لوحة فتح التيكتات..."
                value={settings.ticket_panel_text}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, ticket_panel_text: e.target.value }))
                }
              />
            </div>
          </div>
        </Panel>

        {/* Section 3: قوانين التيكتات */}
        <Panel
          title="قوانين التيكتات"
          action={<ScrollText className="h-4 w-4 text-grab-accent" />}
        >
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-grab-text">نص قوانين التيكتات</label>
            <textarea
              rows={10}
              maxLength={3500}
              className="grab-textarea"
              data-testid="setting-rules-text-input"
              placeholder="اكتب قوانين وإرشادات فتح التذاكر..."
              value={settings.ticket_rules_text}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, ticket_rules_text: e.target.value }))
              }
            />
          </div>
        </Panel>
      </div>

      {/* Section 4: أنواع التيكتات */}
      <Panel
        title="أنواع التيكتات"
        action={
          <span className="inline-flex items-center gap-1.5 text-xs text-grab-muted tabular-nums">
            <Layers className="h-3.5 w-3.5 text-grab-accent" />
            {types.length} / 25
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Existing Ticket Type Cards */}
          <div className="space-y-3 xl:col-span-6">
            {types.length === 0 ? (
              <EmptyState
                icon={FolderOpen}
                title="لا توجد أنواع تيكتات بعد"
                description="أضف أول نوع تذكرة من النموذج المجاور ليظهر في القائمة المنسدلة بالديسكورد."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {types.map((t) => {
                  const isEditing = typeForm.id === t.id;
                  return (
                    <div
                      key={t.id}
                      data-testid={`ticket-type-card-${t.id}`}
                      className={`rounded-xl border p-4 transition-colors ${
                        isEditing
                          ? 'border-grab-accent bg-grab-elevated'
                          : 'border-grab-border bg-grab-base/60 hover:border-grab-border-strong'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            {t.emoji && <span className="text-lg leading-none">{t.emoji}</span>}
                            <h4 className="truncate text-sm font-bold text-white">{t.name}</h4>
                          </div>
                          {t.description && (
                            <p className="mt-1 text-xs text-grab-muted line-clamp-2">{t.description}</p>
                          )}
                          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-grab-muted">
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Shield className="h-3.5 w-3.5 text-grab-accent" />
                              رولات الدعم: <strong className="text-white">{t.staff_roles.length}</strong>
                            </span>
                            {t.category_id && (
                              <span className="inline-flex items-center gap-1" dir="ltr">
                                Cat: {t.category_id}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditType(t)}
                            className="grab-btn-secondary grab-btn-sm"
                            data-testid={`edit-ticket-type-${t.id}`}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>تعديل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteType(t)}
                            disabled={deletingTypeId === t.id}
                            className="grab-btn-danger grab-btn-sm"
                            data-testid={`delete-ticket-type-${t.id}`}
                          >
                            {deletingTypeId === t.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add / Edit Ticket Type Form */}
          <form
            onSubmit={handleSaveType}
            className="space-y-4 rounded-xl border border-grab-border bg-grab-elevated/50 p-4 xl:col-span-6"
            data-testid="ticket-type-form"
          >
            <div className="flex items-center justify-between border-b border-grab-border pb-3">
              <h4 className="text-sm font-bold text-white">
                {typeForm.id ? `تعديل النوع (#${typeForm.id})` : 'إضافة نوع تيكت جديد'}
              </h4>
              <button
                type="button"
                onClick={() => setTypeForm(EMPTY_TYPE_FORM)}
                className="grab-btn-secondary grab-btn-sm"
                data-testid="ticket-type-new-btn"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>جديد</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-semibold text-grab-text">الاسم</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  className="grab-input"
                  data-testid="ticket-type-name-input"
                  placeholder="مثال: الدعم الفني"
                  value={typeForm.name}
                  onChange={(e) => setTypeForm((prev) => ({ ...prev, name: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-grab-text">الإيموجي (Unicode)</label>
                <input
                  type="text"
                  maxLength={16}
                  className="grab-input text-center text-base"
                  data-testid="ticket-type-emoji-input"
                  placeholder="🎫"
                  value={typeForm.emoji}
                  onChange={(e) => setTypeForm((prev) => ({ ...prev, emoji: e.target.value }))}
                />
              </div>
            </div>

            {/* Quick Unicode Emoji Picker */}
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_UNICODE_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setTypeForm((prev) => ({ ...prev, emoji: em }))}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg border text-sm transition-colors ${
                    typeForm.emoji === em
                      ? 'border-grab-accent bg-grab-accent/15'
                      : 'border-grab-border bg-grab-surface hover:border-grab-border-strong'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-grab-text">وصف قصير</label>
              <input
                type="text"
                maxLength={100}
                className="grab-input"
                data-testid="ticket-type-desc-input"
                placeholder="يظهر أسفل اسم النوع في القائمة المنسدلة (حتى 100 حرف)"
                value={typeForm.description}
                onChange={(e) => setTypeForm((prev) => ({ ...prev, description: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-grab-text">
                كاتيجوري مخصصة (اختياري)
              </label>
              <select
                className="grab-select"
                data-testid="ticket-type-category-select"
                value={typeForm.category_id}
                onChange={(e) => setTypeForm((prev) => ({ ...prev, category_id: e.target.value }))}
              >
                <option value="">-- استخدام الكاتيجوري الافتراضية --</option>
                {guildMeta.categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                {typeForm.category_id &&
                  !guildMeta.categories.some((c) => c.id === typeForm.category_id) && (
                    <option value={typeForm.category_id}>ID: {typeForm.category_id}</option>
                  )}
              </select>
              {!guildMeta.connected && (
                <input
                  type="text"
                  dir="ltr"
                  className="grab-input text-xs"
                  placeholder="Custom Category ID (اختياري)"
                  value={typeForm.category_id}
                  onChange={(e) => setTypeForm((prev) => ({ ...prev, category_id: e.target.value }))}
                />
              )}
            </div>

            {/* Staff Roles Multi-Select with Removable Chips */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-grab-text">
                رولات الدعم المسموح لها برؤية واستلام هذا النوع
              </label>

              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  className="grab-select flex-1"
                  data-testid="ticket-type-staff-role-select"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleAddStaffRole(e.target.value);
                    }
                  }}
                >
                  <option value="">-- أضف رول دعم من القائمة --</option>
                  {guildMeta.roles
                    .filter((r) => !typeForm.staff_roles.includes(r.id))
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    className="grab-input w-40 text-xs"
                    placeholder="أو Role ID"
                    value={customRoleInput}
                    onChange={(e) => setCustomRoleInput(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customRoleInput.trim()) {
                        handleAddStaffRole(customRoleInput.trim());
                        setCustomRoleInput('');
                      }
                    }}
                    className="grab-btn-secondary grab-btn-sm shrink-0"
                  >
                    إضافة
                  </button>
                </div>
              </div>

              {/* Selected Staff Roles Chips */}
              {typeForm.staff_roles.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1" data-testid="ticket-type-role-chips">
                  {typeForm.staff_roles.map((roleId) => (
                    <span
                      key={roleId}
                      className="inline-flex items-center gap-1.5 rounded-full border border-grab-accent/40 bg-grab-accent/15 px-3 py-1 text-xs font-medium text-white"
                    >
                      <span>{roleNameMap.get(roleId) || roleId}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveStaffRole(roleId)}
                        aria-label="إزالة الرول"
                        className="rounded-full p-0.5 text-grab-muted transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-grab-text">
                رسالة ترحيب داخل التيكت (اختياري)
              </label>
              <textarea
                rows={4}
                maxLength={1500}
                className="grab-textarea"
                data-testid="ticket-type-intro-input"
                placeholder="رسالة مخصصة تظهر داخل قناة التذكرة فور فتحها (حتى 1500 حرف)..."
                value={typeForm.intro}
                onChange={(e) => setTypeForm((prev) => ({ ...prev, intro: e.target.value }))}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTypeForm(EMPTY_TYPE_FORM)}
                className="grab-btn-secondary"
              >
                جديد
              </button>
              <button
                type="submit"
                disabled={savingType}
                className="grab-btn-primary"
                data-testid="ticket-type-save-btn"
              >
                {savingType ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>حفظ النوع</span>
              </button>
            </div>
          </form>
        </div>
      </Panel>

      {/* Section 5: آخر التيكتات */}
      <Panel
        title="آخر التيكتات"
        action={
          <span className="text-xs text-grab-muted tabular-nums">
            آخر {tickets.length} تذكرة (بحد أقصى 50)
          </span>
        }
      >
        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-grab-muted">
            <Loader2 className="ml-2 h-4 w-4 animate-spin" />
            جارٍ تحميل السجل...
          </div>
        ) : tickets.length === 0 ? (
          <EmptyState
            icon={Ticket}
            title="لا توجد تيكتات مسجلة حتى الآن"
            description="بمجرد فتح الأعضاء للتذاكر من لوحة الديسكورد ستظهر هنا مع عدد الرسائل والمستلم والحالة."
          />
        ) : (
          <div className="overflow-x-auto" data-testid="recent-tickets-table">
            <table className="w-full min-w-[680px] border-collapse text-right text-sm">
              <thead>
                <tr className="border-b border-grab-border text-xs font-semibold text-grab-muted">
                  <th className="px-3 py-3">#</th>
                  <th className="px-3 py-3">النوع</th>
                  <th className="px-3 py-3">صاحب التيكت</th>
                  <th className="px-3 py-3">المستلم</th>
                  <th className="px-3 py-3">الحالة</th>
                  <th className="px-3 py-3">عدد الرسائل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-grab-border/70">
                {tickets.map((t) => {
                  const isOpen = t.status === 'open';
                  return (
                    <tr
                      key={t.id}
                      className="transition-colors hover:bg-grab-elevated/50"
                    >
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-white tabular-nums">
                        #{t.id}
                      </td>
                      <td className="px-3 py-3 text-white">
                        <span className="inline-flex items-center gap-1.5">
                          {t.type_emoji && <span>{t.type_emoji}</span>}
                          <span>{t.type_name || 'نوع محذوف'}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 text-grab-text">
                        {t.opener_name ? (
                          <span>{t.opener_name}</span>
                        ) : (
                          <span dir="ltr" className="font-mono text-xs text-grab-muted">
                            {t.opener_id}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-grab-text">
                        {t.claimed_by ? (
                          t.claimed_by_name ? (
                            <span>{t.claimed_by_name}</span>
                          ) : (
                            <span dir="ltr" className="font-mono text-xs text-grab-muted">
                              {t.claimed_by}
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-grab-muted">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            isOpen ? 'text-emerald-400' : 'text-grab-muted'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isOpen ? 'bg-emerald-400' : 'bg-zinc-500'
                            }`}
                          />
                          {isOpen ? 'مفتوح' : 'مغلق'}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-white tabular-nums">
                        {t.message_count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
};
