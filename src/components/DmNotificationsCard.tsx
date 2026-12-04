import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Gift,
  Loader2,
  Mail,
  Megaphone,
  Power,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { Panel, ToggleSwitch } from './ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

export interface GuildDmSettingsState {
  guildId: string;
  masterEnabled: boolean;
  giveawaysDmEnabled: boolean;
  announcementsDmEnabled: boolean;
  ticketOpenDmEnabled: boolean;
  ticketReplyDmEnabled: boolean;
  ticketCloseDmEnabled: boolean;
  ticketCloseIncludeTranscript: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

const DEFAULT_STATE: GuildDmSettingsState = {
  guildId: 'default',
  masterEnabled: true,
  giveawaysDmEnabled: true,
  announcementsDmEnabled: true,
  ticketOpenDmEnabled: true,
  ticketReplyDmEnabled: true,
  ticketCloseDmEnabled: true,
  ticketCloseIncludeTranscript: true,
};

interface DmNotificationsCardProps {
  language: Language;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const DmNotificationsCard: React.FC<DmNotificationsCardProps> = ({ language, onNotify }) => {
  const [settings, setSettings] = useState<GuildDmSettingsState>(DEFAULT_STATE);
  const [savedSnapshot, setSavedSnapshot] = useState<GuildDmSettingsState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ guildId: string; settings: GuildDmSettingsState }>('/api/dm-settings');
      if (res?.settings) {
        setSettings(res.settings);
        setSavedSnapshot(res.settings);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحميل إعدادات الرسائل الخاصة.', 'Failed to load DM notification settings.')
      );
    } finally {
      setLoading(false);
    }
  }, [language, onNotify]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const isDirty =
    settings.masterEnabled !== savedSnapshot.masterEnabled ||
    settings.giveawaysDmEnabled !== savedSnapshot.giveawaysDmEnabled ||
    settings.announcementsDmEnabled !== savedSnapshot.announcementsDmEnabled;

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; settings: GuildDmSettingsState }>('/api/dm-settings', {
        method: 'PATCH',
        body: {
          masterEnabled: settings.masterEnabled,
          giveawaysDmEnabled: settings.giveawaysDmEnabled,
          announcementsDmEnabled: settings.announcementsDmEnabled,
        },
      });
      if (res?.settings) {
        setSettings(res.settings);
        setSavedSnapshot(res.settings);
      }
      onNotify(
        'success',
        bi(
          language,
          'تم حفظ إعدادات الإشعارات والرسائل الخاصة (DM) وتطبيقها على البوت بنجاح.',
          'DM notification settings saved and applied to the bot.'
        )
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل حفظ إعدادات الرسائل الخاصة.', 'Failed to save DM notification settings.')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel
      title={bi(language, 'إعدادات الإشعارات والرسائل الخاصة (DM Settings)', 'DM Notifications Control')}
      icon={Mail}
      action={
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || loading}
          data-testid="dm-settings-save-btn"
          className="grab-btn-primary grab-btn-sm"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{bi(language, 'حفظ إعدادات الخاص', 'Save DM Settings')}</span>
        </button>
      }
    >
      <div className="space-y-4" data-testid="dm-notifications-panel">
        {/* Master Toggle Banner */}
        <div
          className={`rounded-xl border p-4 transition-colors ${
            settings.masterEnabled
              ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
              : 'border-[#DC2626]/45 bg-[#DC2626]/[0.09]'
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`mt-0.5 w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                  settings.masterEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                    : 'bg-[#DC2626]/20 border-[#DC2626]/40 text-[#F87171]'
                }`}
              >
                <Power className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[#FFFFFF]">
                    {bi(language, 'المفتاح الرئيسي لرسائل الخاص (Master Toggle)', 'Master DM Switch')}
                  </span>
                  <span
                    data-testid="dm-master-status-badge"
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ${
                      settings.masterEnabled
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-[#DC2626]/25 text-[#FCA5A5]'
                    }`}
                  >
                    {settings.masterEnabled ? (
                      <>
                        <Bell className="w-3 h-3" />
                        {bi(language, 'مفعّل', 'Active')}
                      </>
                    ) : (
                      <>
                        <BellOff className="w-3 h-3" />
                        {bi(language, 'متوقف بالكامل', 'All DMs Paused')}
                      </>
                    )}
                  </span>
                </div>
                <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
                  {bi(
                    language,
                    'إيقاف أو تشغيل جميع الرسائل الخاصة الصادرة من البوت للأعضاء (الجيفاواي، الإعلانات، التيكتات، الترحيب) بضغطة زر واحدة.',
                    'Enable or pause all outgoing bot Direct Messages (Giveaways, Announcements, Tickets, Welcome) with a single switch.'
                  )}
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <ToggleSwitch
                checked={settings.masterEnabled}
                disabled={loading}
                testId="dm-toggle-master"
                onChange={() => setSettings((prev) => ({ ...prev, masterEnabled: !prev.masterEnabled }))}
              />
            </div>
          </div>
        </div>

        {/* Warning when Master Toggle is OFF */}
        {!settings.masterEnabled && (
          <div
            data-testid="dm-master-paused-notice"
            className="flex items-center gap-2.5 rounded-lg border border-[#DC2626]/35 bg-[#1A1013] px-3.5 py-2.5 text-xs text-[#FCA5A5]"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 text-[#F87171]" />
            <span>
              {bi(
                language,
                'المفتاح الرئيسي مغلق حالياً؛ سيتجاهل البوت إرسال أي رسالة خاصة حتى إعادة تفعيله.',
                'Master Toggle is OFF; the bot will skip all outgoing Direct Messages until re-enabled.'
              )}
            </span>
          </div>
        )}

        {/* Independent Category Toggles */}
        <div
          className={`grid grid-cols-1 md:grid-cols-2 gap-3 transition-opacity ${
            settings.masterEnabled ? 'opacity-100' : 'opacity-55'
          }`}
        >
          {/* 1. Giveaway DMs */}
          <div className="grab-well p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="mt-0.5 w-8 h-8 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 flex items-center justify-center text-[#F87171] shrink-0">
                <Gift className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#FFFFFF]">
                  {bi(language, 'إشعارات الجيفاواي (Giveaway DMs)', 'Giveaway DMs')}
                </div>
                <p className="text-[11px] text-[#8E8E98] mt-1 leading-relaxed">
                  {bi(
                    language,
                    'إرسال رسالة تهنئة وإشعار في الخاص للفائزين عند انتهاء السحب أو إعادة السحب.',
                    'Send winner congratulations and giveaway alerts via DM when a draw completes.'
                  )}
                </p>
              </div>
            </div>
            <div className="shrink-0">
              <ToggleSwitch
                checked={settings.giveawaysDmEnabled}
                disabled={loading || !settings.masterEnabled}
                testId="dm-toggle-giveaways"
                onChange={() => setSettings((prev) => ({ ...prev, giveawaysDmEnabled: !prev.giveawaysDmEnabled }))}
              />
            </div>
          </div>

          {/* 2. Announcements DMs */}
          <div className="grab-well p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="mt-0.5 w-8 h-8 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 flex items-center justify-center text-[#F87171] shrink-0">
                <Megaphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#FFFFFF]">
                  {bi(language, 'الإعلانات المهمة والتنبيهات العامة (Announcements DMs)', 'Announcements DMs')}
                </div>
                <p className="text-[11px] text-[#8E8E98] mt-1 leading-relaxed">
                  {bi(
                    language,
                    'إرسال نسخة من الإعلانات المهمة والتنبيهات العامة المنشورة إلى خاص الأعضاء.',
                    'Deliver published server announcements and important alerts to members via DM.'
                  )}
                </p>
              </div>
            </div>
            <div className="shrink-0">
              <ToggleSwitch
                checked={settings.announcementsDmEnabled}
                disabled={loading || !settings.masterEnabled}
                testId="dm-toggle-announcements"
                onChange={() => setSettings((prev) => ({ ...prev, announcementsDmEnabled: !prev.announcementsDmEnabled }))}
              />
            </div>
          </div>
        </div>

        {/* Footer metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#8E8E98]">
          <span>
            {bi(
              language,
              'محمي تلقائياً ضد خطأ إغلاق الخاص عند الأعضاء لمنع توقف البوت.',
              'Automatically protected against closed-DM errors so the bot never crashes.'
            )}
          </span>
          {isDirty && (
            <span className="text-amber-400 font-semibold">
              {bi(language, 'لديك تعديلات غير محفوظة', 'Unsaved changes')}
            </span>
          )}
        </div>
      </div>
    </Panel>
  );
};
