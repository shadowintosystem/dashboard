import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Eraser,
  Hash,
  Shield,
  UserX,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface ChannelModState {
  id: string;
  name: string;
  category: string;
  slowModeSeconds: number;
  messagesClearedTotal: number;
  lastClearedAt: string | null;
  lastClearedCount: number;
  updatedAt: string;
}

interface KickableMember {
  id: string;
  username: string;
  displayName: string;
  status: string;
  roleName: string;
}

interface QuickActionsCapabilities {
  canKick: boolean;
  canClearChat: boolean;
  canSlowMode: boolean;
}

interface QuickActionsMenuProps {
  language: Language;
  canKick: boolean;
  canClearChat: boolean;
  canSlowMode: boolean;
  refreshSignal: number;
  onActionComplete: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const SLOW_MODE_PRESETS = [5, 15, 30, 60] as const;
const CLEAR_COUNT_PRESETS = [10, 25, 50] as const;

export const QuickActionsMenu: React.FC<QuickActionsMenuProps> = ({
  language,
  canKick,
  canClearChat,
  canSlowMode,
  refreshSignal,
  onActionComplete,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<'slow' | 'clear' | 'kick' | null>(null);
  const [channels, setChannels] = useState<ChannelModState[]>([]);
  const [members, setMembers] = useState<KickableMember[]>([]);
  const [serverCaps, setServerCaps] = useState<QuickActionsCapabilities>({
    canKick,
    canClearChat,
    canSlowMode,
  });

  const [selectedChannelId, setSelectedChannelId] = useState<string>('ch_general');
  const [slowDelayPreset, setSlowDelayPreset] = useState<number>(15);
  const [clearCount, setClearCount] = useState<number>(25);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [kickReason, setKickReason] = useState<string>('');
  const [lastActionSummary, setLastActionSummary] = useState<string | null>(null);

  const loadQuickState = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiRequest<{
        channels: ChannelModState[];
        kickableMembers: KickableMember[];
        capabilities: QuickActionsCapabilities;
      }>('/api/moderation/quick-state');

      setChannels(res.channels);
      setMembers(res.kickableMembers);
      setServerCaps(res.capabilities);

      if (res.channels.length > 0 && !res.channels.some((c) => c.id === selectedChannelId)) {
        setSelectedChannelId(res.channels[0].id);
      }
      if (res.kickableMembers.length > 0 && !res.kickableMembers.some((m) => m.id === selectedMemberId)) {
        setSelectedMemberId(res.kickableMembers[0].id);
      }
    } catch {
      // Silently defer until opened if transient
    } finally {
      setLoading(false);
    }
  }, [selectedChannelId, selectedMemberId]);

  useEffect(() => {
    loadQuickState();
  }, [refreshSignal]);

  useEffect(() => {
    if (open) {
      loadQuickState();
    }
  }, [open, loadQuickState]);

  const effectiveCanKick = canKick && serverCaps.canKick;
  const effectiveCanClear = canClearChat && serverCaps.canClearChat;
  const effectiveCanSlow = canSlowMode && serverCaps.canSlowMode;

  if (!effectiveCanKick && !effectiveCanClear && !effectiveCanSlow) {
    return null;
  }

  const activeChannel = channels.find((c) => c.id === selectedChannelId) ?? channels[0] ?? null;
  const activeSlowChannelsCount = channels.filter((c) => c.slowModeSeconds > 0).length;

  const handleToggleSlowMode = async (forceDelay?: number) => {
    if (!activeChannel || busyAction) return;
    setBusyAction('slow');
    try {
      const nextEnabled = typeof forceDelay === 'number' ? forceDelay > 0 : activeChannel.slowModeSeconds === 0;
      const delaySeconds = nextEnabled ? (forceDelay ?? slowDelayPreset) : 0;

      const res = await apiRequest<{
        ok: boolean;
        channelName: string;
        slowModeSeconds: number;
        enabled: boolean;
      }>('/api/moderation/quick/slow-mode', {
        method: 'POST',
        body: {
          channelId: activeChannel.id,
          enabled: nextEnabled,
          delaySeconds,
        },
      });

      setChannels((prev) =>
        prev.map((c) =>
          c.id === activeChannel.id ? { ...c, slowModeSeconds: res.slowModeSeconds } : c
        )
      );

      const summary = res.enabled
        ? bi(
            language,
            `تم تفعيل الوضع البطيء (${res.slowModeSeconds}ث) في #${res.channelName}`,
            `Slow mode enabled (${res.slowModeSeconds}s) in #${res.channelName}`
          )
        : bi(
            language,
            `تم إيقاف الوضع البطيء في #${res.channelName}`,
            `Slow mode disabled in #${res.channelName}`
          );

      setLastActionSummary(summary);
      onNotify('success', summary);
      onActionComplete();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحديث الوضع البطيء.', 'Failed to toggle slow mode.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearChat = async () => {
    if (!activeChannel || busyAction) return;
    setBusyAction('clear');
    try {
      const res = await apiRequest<{
        ok: boolean;
        channelName: string;
        clearedCount: number;
        messagesClearedTotal: number;
        lastClearedAt: string;
      }>('/api/moderation/quick/clear-chat', {
        method: 'POST',
        body: {
          channelId: activeChannel.id,
          count: clearCount,
        },
      });

      setChannels((prev) =>
        prev.map((c) =>
          c.id === activeChannel.id
            ? {
                ...c,
                messagesClearedTotal: res.messagesClearedTotal,
                lastClearedCount: res.clearedCount,
                lastClearedAt: res.lastClearedAt,
              }
            : c
        )
      );

      const summary = bi(
        language,
        `تم تنظيف ${res.clearedCount} رسالة من #${res.channelName}`,
        `Cleared ${res.clearedCount} messages in #${res.channelName}`
      );
      setLastActionSummary(summary);
      onNotify('success', summary);
      onActionComplete();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تنظيف رسائل القناة.', 'Failed to clear channel chat.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickKick = async () => {
    if (!selectedMemberId || busyAction) return;
    setBusyAction('kick');
    try {
      const res = await apiRequest<{
        ok: boolean;
        targetName: string;
      }>('/api/moderation/quick/kick', {
        method: 'POST',
        body: {
          targetUserId: selectedMemberId,
          reason: kickReason.trim() || undefined,
        },
      });

      setKickReason('');
      const summary = bi(
        language,
        `تم طرد العضو ${res.targetName} وتوثيق الإجراء في سجل التدقيق.`,
        `Kicked ${res.targetName} and recorded the action in the Audit Log.`
      );
      setLastActionSummary(summary);
      onNotify('success', summary);
      await loadQuickState();
      onActionComplete();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تنفيذ طرد العضو.', 'Failed to kick member.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed bottom-5 end-5 z-40 flex flex-col items-end gap-3">
      {/* Expanded Floating Moderator Command Drawer */}
      {open && (
        <div
          id="quick-actions-panel"
          data-testid="quick-actions-panel"
          role="dialog"
          aria-label={bi(language, 'قائمة الإجراءات السريعة للمشرفين', 'Moderator Quick Actions Menu')}
          className="w-[370px] max-w-[calc(100vw-2rem)] grab-surface shadow-2xl overflow-hidden"
        >
          <div className="h-[2px] w-full bg-[#DC2626]" />

          {/* Header */}
          <div className="px-4 py-3.5 border-b border-white/[0.07] bg-[#0B0B0F] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#B91C1C]/20 border border-[#DC2626]/35 flex items-center justify-center shrink-0">
                <Shield className="w-3.5 h-3.5 text-[#F87171]" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#FFFFFF] font-display truncate">
                  {bi(language, 'إجراءات الإشراف السريعة', 'Moderator Quick Actions')}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={bi(language, 'إغلاق قائمة الإجراءات السريعة', 'Close quick actions menu')}
              className="p-1.5 rounded-lg text-[#8E8E98] hover:text-white hover:bg-white/[0.06] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
            {/* Target Channel Selector */}
            {(effectiveCanSlow || effectiveCanClear) && (
              <div className="space-y-1.5">
                <label
                  htmlFor="quick-channel-select"
                  className="flex items-center justify-between text-[11px] font-medium text-[#A1A1AA]"
                >
                  <span className="inline-flex items-center gap-1">
                    <Hash className="w-3 h-3 text-[#71717A]" />
                    {bi(language, 'القناة المستهدفة', 'Target Channel')}
                  </span>
                  {activeChannel && (
                    <span className={`tabular-nums text-[#71717A] ${language === 'en' ? 'font-mono' : ''}`}>
                      {activeChannel.slowModeSeconds > 0
                        ? bi(language, `بطيء: ${activeChannel.slowModeSeconds}ث`, `Slow: ${activeChannel.slowModeSeconds}s`)
                        : bi(language, 'الوضع العادي', 'Normal speed')}
                    </span>
                  )}
                </label>
                <select
                  id="quick-channel-select"
                  dir="ltr"
                  value={selectedChannelId}
                  onChange={(e) => setSelectedChannelId(e.target.value)}
                  className="grab-select font-mono text-xs"
                >
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name} {ch.slowModeSeconds > 0 ? `(${ch.slowModeSeconds}s)` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 1. One-Click Toggle Slow Mode */}
            {effectiveCanSlow && activeChannel && (
              <div className="pt-3.5 border-t border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#F4F4F6]">
                    <Clock className="w-3.5 h-3.5 text-[#DC2626]" />
                    {bi(language, 'الوضع البطيء (Slow Mode)', 'Channel Slow Mode')}
                  </span>
                  <span
                    data-testid="quick-slowmode-status"
                    className={`tabular-nums text-[11px] font-medium ${language === 'en' ? 'font-mono' : ''} ${
                      activeChannel.slowModeSeconds > 0 ? 'text-[#FBBF24]' : 'text-[#71717A]'
                    }`}
                  >
                    {activeChannel.slowModeSeconds > 0
                      ? bi(language, `مفعّل · ${activeChannel.slowModeSeconds}ث`, `ON · ${activeChannel.slowModeSeconds}s`)
                      : bi(language, 'متوقف', 'OFF')}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5 bg-[#0B0B0F] p-1 rounded-lg border border-white/[0.075]">
                    {SLOW_MODE_PRESETS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setSlowDelayPreset(sec)}
                        className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                          slowDelayPreset === sec
                            ? 'bg-white/[0.1] text-[#F4F4F6] font-semibold'
                            : 'text-[#71717A] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-testid="quick-slowmode-toggle-btn"
                    disabled={busyAction !== null || loading}
                    onClick={() => handleToggleSlowMode()}
                    className={`flex-1 h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                      activeChannel.slowModeSeconds > 0
                        ? 'bg-[#FBBF24]/10 hover:bg-[#FBBF24]/15 border-[#FBBF24]/40 text-[#FBBF24]'
                        : 'bg-[#18181F] hover:bg-[#202029] border-white/[0.09] text-[#F4F4F6]'
                    }`}
                  >
                    {busyAction === 'slow'
                      ? '...'
                      : activeChannel.slowModeSeconds > 0
                        ? bi(language, 'إيقاف البطيء', 'Disable Slow Mode')
                        : bi(language, `تفعيل (${slowDelayPreset}ث)`, `Enable (${slowDelayPreset}s)`)}
                  </button>
                </div>
              </div>
            )}

            {/* 2. One-Click Clear Chat */}
            {effectiveCanClear && activeChannel && (
              <div className="pt-3.5 border-t border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#F4F4F6]">
                    <Eraser className="w-3.5 h-3.5 text-[#DC2626]" />
                    {bi(language, 'تنظيف رسائل الشات', 'Clear Channel Chat')}
                  </span>
                  <span
                    data-testid="quick-cleared-total"
                    className={`tabular-nums text-[11px] text-[#71717A] ${language === 'en' ? 'font-mono' : ''}`}
                  >
                    {bi(
                      language,
                      `إجمالي المحذوف: ${activeChannel.messagesClearedTotal}`,
                      `Total cleared: ${activeChannel.messagesClearedTotal}`
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5 bg-[#0B0B0F] p-1 rounded-lg border border-white/[0.075]">
                    {CLEAR_COUNT_PRESETS.map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setClearCount(cnt)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                          clearCount === cnt
                            ? 'bg-white/[0.1] text-[#F4F4F6] font-semibold'
                            : 'text-[#71717A] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-testid="quick-clear-chat-btn"
                    disabled={busyAction !== null || loading}
                    onClick={handleClearChat}
                    className="grab-btn-secondary grab-btn-sm flex-1"
                  >
                    {busyAction === 'clear'
                      ? '...'
                      : bi(language, `حذف ${clearCount} رسالة`, `Clear ${clearCount} Msgs`)}
                  </button>
                </div>
              </div>
            )}

            {/* 3. One-Click Kick Member */}
            {effectiveCanKick && (
              <div className="pt-3.5 border-t border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#F4F4F6]">
                    <UserX className="w-3.5 h-3.5 text-[#DC2626]" />
                    {bi(language, 'طرد عضو سريع', 'Quick Kick Member')}
                  </span>
                  <span className="text-[11px] text-[#71717A] tabular-nums">
                    {bi(language, `${members.length} قابل للإدارة`, `${members.length} eligible`)}
                  </span>
                </div>

                {members.length === 0 ? (
                  <p className="text-[11px] text-[#71717A]">
                    {bi(language, 'لا يوجد أعضاء ضمن نطاق تسلسلك الهرمي.', 'No members within your role hierarchy.')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <select
                      aria-label={bi(language, 'اختر العضو المراد طرده', 'Select member to kick')}
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="grab-select"
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.displayName} (@{m.username}) · {m.roleName}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={kickReason}
                        onChange={(e) => setKickReason(e.target.value)}
                        placeholder={bi(language, 'سبب الطرد (اختياري)...', 'Reason (optional)...')}
                        aria-label={bi(language, 'سبب الطرد', 'Kick reason')}
                        className="grab-input flex-1 min-w-0"
                      />
                      <button
                        type="button"
                        data-testid="quick-kick-btn"
                        disabled={busyAction !== null || !selectedMemberId}
                        onClick={handleQuickKick}
                        className="grab-btn-primary"
                      >
                        {busyAction === 'kick' ? '...' : bi(language, 'طرد', 'Kick')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Instant Confirmation Strip */}
            {lastActionSummary && (
              <div
                data-testid="quick-action-feedback"
                className="pt-3 border-t border-white/[0.07] text-[11px] text-[#34D399] leading-relaxed"
              >
                {lastActionSummary}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Trigger Button (compact 42px height, <=15% mobile sticky cap) */}
      <button
        type="button"
        data-testid="quick-actions-fab"
        aria-expanded={open}
        aria-controls="quick-actions-panel"
        onClick={() => setOpen((prev) => !prev)}
        className={
          open
            ? 'graffiti-btn-secondary h-10 px-4 text-sm'
            : 'graffiti-btn h-10 px-4 text-sm'
        }
      >
        {open ? <X className="w-4 h-4 shrink-0" /> : <Zap className="w-4 h-4 shrink-0" />}
        <span>{bi(language, 'إجراءات سريعة', 'Quick Actions')}</span>
        {!open && activeSlowChannelsCount > 0 && (
          <span className="text-xs font-mono tabular-nums text-white/90">
            · {activeSlowChannelsCount}
          </span>
        )}
      </button>
    </div>
  );
};
