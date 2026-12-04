import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Play, Plus, Sparkles, Terminal, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { bi } from '../i18n/translations';
import { ComponentsV2Preview } from '../components/ComponentsV2Preview';
import { EmptyState, KpiCard, Panel, ToggleSwitch } from '../components/ui';
import type { Language, ToastMessage } from '../types/grab';

interface CustomCommandItem {
  id: string;
  triggerText: string;
  matchType: 'exact' | 'starts_with' | 'contains';
  title: string;
  responseBody: string;
  useComponentsV2: boolean;
  cooldownSeconds: number;
  enabled: boolean;
  usesCount: number;
  createdBy: string;
  createdAt: string;
}

interface SimulatorResult {
  matched: boolean;
  command?: {
    triggerText: string;
    matchType: string;
    title: string;
    useComponentsV2: boolean;
  };
  renderedBody?: string;
}

interface CustomCommandsPageProps {
  language: Language;
  refreshSignal: number;
  onNotify: (tone: ToastMessage['tone'], text: string) => void;
}

export const CustomCommandsPage: React.FC<CustomCommandsPageProps> = ({
  language,
  refreshSignal,
  onNotify,
}) => {
  const [commands, setCommands] = useState<CustomCommandItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Create form state
  const [triggerText, setTriggerText] = useState('!');
  const [autoBangPrefix, setAutoBangPrefix] = useState(true);
  const [matchType, setMatchType] = useState<'exact' | 'starts_with' | 'contains'>('exact');
  const [title, setTitle] = useState('');
  const [responseBody, setResponseBody] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(5);
  const [useComponentsV2, setUseComponentsV2] = useState(true);
  const [saving, setSaving] = useState(false);

  // Live Simulator state
  const [testInput, setTestInput] = useState('');
  const [simResult, setSimResult] = useState<SimulatorResult | null>(null);
  const [testing, setTesting] = useState(false);

  const loadCommands = useCallback(async () => {
    try {
      const res = await apiRequest<{ commands: CustomCommandItem[] }>('/api/custom-commands');
      setCommands(res.commands);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحميل الاختصارات.', 'Failed to load chat shortcuts.')
      );
    } finally {
      setLoading(false);
    }
  }, [language, onNotify]);

  const runSimulator = useCallback(
    async (messageText: string) => {
      if (!messageText.trim()) return;
      setTesting(true);
      try {
        const res = await apiRequest<SimulatorResult>('/api/custom-commands/test', {
          method: 'POST',
          body: {
            message: messageText,
            sampleUser: '@Member',
            sampleChannel: '#𖤍・general',
          },
        });
        setSimResult(res);
      } catch (err) {
        onNotify(
          'error',
          err instanceof Error
            ? err.message
            : bi(language, 'تعذّر تشغيل المحاكي.', 'Failed to test shortcut.')
        );
      } finally {
        setTesting(false);
      }
    },
    [language, onNotify]
  );

  useEffect(() => {
    loadCommands();
  }, [loadCommands, refreshSignal]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawTrigger = triggerText.trim();
    if (!rawTrigger || rawTrigger === '!' || !responseBody.trim()) return;
    const normalizedTrigger =
      autoBangPrefix && !rawTrigger.startsWith('!') ? `!${rawTrigger}` : rawTrigger;

    setSaving(true);
    try {
      await apiRequest('/api/custom-commands', {
        method: 'POST',
        body: {
          triggerText: normalizedTrigger,
          matchType,
          title: title.trim() || normalizedTrigger,
          responseBody: responseBody.trim(),
          cooldownSeconds: Number(cooldownSeconds),
          useComponentsV2,
        },
      });
      setTriggerText(autoBangPrefix ? '!' : '');
      setTitle('');
      setResponseBody('');
      onNotify(
        'success',
        bi(language, `تم حفظ الاختصار ${normalizedTrigger} وتفعيله فوراً في الشات.`, `Shortcut ${normalizedTrigger} saved and live in chat.`)
      );
      await loadCommands();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر حفظ الاختصار.', 'Failed to save shortcut.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (cmd: CustomCommandItem) => {
    try {
      await apiRequest(`/api/custom-commands/${cmd.id}`, {
        method: 'PATCH',
        body: { enabled: !cmd.enabled },
      });
      onNotify(
        'success',
        !cmd.enabled
          ? bi(language, `تم تفعيل الاختصار ${cmd.triggerText}.`, `Enabled ${cmd.triggerText}.`)
          : bi(language, `تم إيقاف الاختصار ${cmd.triggerText}.`, `Disabled ${cmd.triggerText}.`)
      );
      await loadCommands();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر تحديث حالة الاختصار.', 'Failed to toggle shortcut.')
      );
    }
  };

  const handleDelete = async (cmd: CustomCommandItem) => {
    try {
      await apiRequest(`/api/custom-commands/${cmd.id}`, { method: 'DELETE' });
      onNotify('info', bi(language, `تم حذف الاختصار ${cmd.triggerText}.`, `Deleted ${cmd.triggerText}.`));
      await loadCommands();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذّر حذف الاختصار.', 'Failed to delete shortcut.')
      );
    }
  };

  const enabledCount = commands.filter((c) => c.enabled).length;
  const totalUses = commands.reduce((sum, c) => sum + c.usesCount, 0);
  const v2Count = commands.filter((c) => c.useComponentsV2).length;

  const matchTypeLabel = (mt: CustomCommandItem['matchType']) => {
    if (mt === 'exact') return bi(language, 'مطابقة تامة', 'Exact');
    if (mt === 'starts_with') return bi(language, 'يبدأ بـ', 'Starts With');
    return bi(language, 'يحتوي على', 'Contains');
  };

  return (
    <div className="space-y-6" data-testid="chat-shortcuts-page">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label={bi(language, 'اختصارات الشات النشطة (!)', 'Active Chat Shortcuts (!)')}
          value={`${enabledCount} / ${commands.length}`}
          icon={Terminal}
          accent="crimson"
        />
        <KpiCard
          label={bi(language, 'مرات الاستجابة', 'Total Replies')}
          value={totalUses.toLocaleString()}
          icon={MessageSquare}
        />
        <KpiCard
          label={bi(language, 'بطاقات منسّقة', 'Styled Cards')}
          value={v2Count}
          icon={Sparkles}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6">
          <Panel
            title={bi(language, 'إضافة اختصار شات جديد (!)', 'New Chat Shortcut (!)')}
            icon={Plus}
          >
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="grab-label">
                    {bi(language, 'الاختصار (مثال: !روابط)', 'Shortcut Trigger (e.g. !links)')}
                  </label>
                  <input
                    type="text"
                    data-testid="shortcut-trigger-input"
                    dir="ltr"
                    value={triggerText}
                    onChange={(e) => setTriggerText(e.target.value)}
                    placeholder="!links"
                    className="grab-input font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="grab-label">{bi(language, 'طريقة المطابقة', 'Match Mode')}</label>
                  <select
                    value={matchType}
                    onChange={(e) =>
                      setMatchType(e.target.value as 'exact' | 'starts_with' | 'contains')
                    }
                    className="grab-select"
                  >
                    <option value="exact">{bi(language, 'مطابقة تامة', 'Exact match')}</option>
                    <option value="starts_with">{bi(language, 'يبدأ بـ', 'Starts with')}</option>
                    <option value="contains">{bi(language, 'يحتوي على', 'Contains')}</option>
                  </select>
                </div>

                <div>
                  <label className="grab-label">
                    {bi(language, 'التبريد (ثانية)', 'Cooldown (sec)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={cooldownSeconds}
                    onChange={(e) => setCooldownSeconds(Number(e.target.value))}
                    className="grab-input font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="grab-label">
                  {bi(language, 'عنوان الرد (اختياري)', 'Reply Title (Optional)')}
                </label>
                <input
                  type="text"
                  data-testid="shortcut-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={bi(language, 'عنوان البطاقة في الديسكورد', 'Card title in Discord')}
                  className="grab-input"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="grab-label mb-0">
                    {bi(language, 'نص رد البوت', 'Bot Reply Text')}
                  </label>
                  <span className="text-[11px] font-mono text-[#71717A]" dir="ltr">
                    {'{user} {server} {channel}'}
                  </span>
                </div>
                <textarea
                  rows={3}
                  data-testid="shortcut-body-input"
                  value={responseBody}
                  onChange={(e) => setResponseBody(e.target.value)}
                  placeholder={bi(language, 'اكتب النص الذي يرد به البوت هنا...', 'Write the exact reply text...')}
                  className="grab-textarea"
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-[#9A9AA6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoBangPrefix}
                      onChange={(e) => setAutoBangPrefix(e.target.checked)}
                      className="accent-[#B91C1C]"
                    />
                    <span>{bi(language, 'إضافة علامة ! تلقائياً', 'Auto-prefix with !')}</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[#9A9AA6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useComponentsV2}
                      onChange={(e) => setUseComponentsV2(e.target.checked)}
                      className="accent-[#B91C1C]"
                    />
                    <span>{bi(language, 'بطاقة Components V2', 'Components V2 Card')}</span>
                  </label>
                </div>

                <button
                  type="submit"
                  data-testid="shortcut-save-btn"
                  disabled={saving}
                  className="grab-btn-primary"
                >
                  {saving
                    ? bi(language, 'جارٍ الحفظ...', 'Saving...')
                    : bi(language, 'حفظ الاختصار', 'Save Shortcut')}
                </button>
              </div>
            </form>
          </Panel>

          <Panel
            title={bi(language, 'الاختصارات المحفوظة', 'Saved Chat Shortcuts')}
            icon={Terminal}
            noPadding
          >
            {loading ? (
              <div className="p-6 text-xs text-[#8E8E98]">
                {bi(language, 'جارٍ التحميل...', 'Loading...')}
              </div>
            ) : commands.length === 0 ? (
              <EmptyState
                icon={Terminal}
                title={bi(language, 'لا توجد اختصارات بعد', 'No chat shortcuts yet')}
              />
            ) : (
              <div className="divide-y divide-white/[0.055]" data-testid="shortcuts-list">
                {commands.map((cmd) => (
                  <div
                    key={cmd.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.015] transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <code className="font-mono text-sm font-semibold text-[#F87171]" dir="ltr">
                          {cmd.triggerText}
                        </code>
                        <span className="text-xs font-medium text-[#FFFFFF]">{cmd.title}</span>
                        <span className="text-[11px] text-[#71717A] font-mono">
                          · {matchTypeLabel(cmd.matchType)} · {cmd.cooldownSeconds}s
                        </span>
                      </div>
                      <p className="text-xs text-[#9A9AA6] line-clamp-2 leading-relaxed">
                        {cmd.responseBody}
                      </p>
                      <div className="text-[11px] text-[#71717A] flex items-center gap-2.5">
                        <span className="font-mono tabular-nums">
                          {cmd.usesCount} {bi(language, 'استخدام', 'uses')}
                        </span>
                        <span>·</span>
                        <span>{cmd.createdBy}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setTestInput(cmd.triggerText);
                          runSimulator(cmd.triggerText);
                        }}
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        <Play className="w-3 h-3 text-[#F87171]" />
                        <span>{bi(language, 'اختبار', 'Test')}</span>
                      </button>
                      <ToggleSwitch
                        checked={cmd.enabled}
                        onChange={() => handleToggle(cmd)}
                        ariaLabel={cmd.triggerText}
                      />
                      <button
                        type="button"
                        onClick={() => handleDelete(cmd)}
                        className="p-1.5 rounded-lg bg-[#0B0B0F] hover:bg-red-950/40 border border-white/[0.08] hover:border-[#DC2626]/40 text-[#8E8E98] hover:text-[#F87171] transition-colors cursor-pointer"
                        title={bi(language, 'حذف', 'Delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="xl:col-span-5 space-y-5">
          <Panel title={bi(language, 'اختبار الاختصار مباشرة', 'Test Shortcut Live')} icon={Play}>
            <div className="space-y-3.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={testInput}
                  onChange={(e) => setTestInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      runSimulator(testInput);
                    }
                  }}
                  placeholder="!links"
                  className="grab-input flex-1 font-mono"
                />
                <button
                  type="button"
                  disabled={testing || !testInput.trim()}
                  onClick={() => runSimulator(testInput)}
                  className="grab-btn-primary shrink-0"
                >
                  {testing ? bi(language, 'اختبار...', 'Testing...') : bi(language, 'اختبار', 'Test')}
                </button>
              </div>

              {commands.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {commands.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setTestInput(c.triggerText);
                        runSimulator(c.triggerText);
                      }}
                      dir="ltr"
                      className="px-2.5 py-1 rounded-md bg-[#0B0B0F] hover:bg-white/[0.05] border border-white/[0.08] text-xs font-mono text-[#9A9AA6] hover:text-[#FFFFFF] transition-colors cursor-pointer"
                    >
                      {c.triggerText}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Panel>

          {simResult?.matched && simResult.command ? (
            <ComponentsV2Preview
              channelName="#𖤍・general"
              title={simResult.command.title}
              body={simResult.renderedBody || ''}
              footer={`${simResult.command.triggerText} · Ghrab`}
            />
          ) : (
            <div className="grab-surface">
              <EmptyState
                icon={Terminal}
                title={bi(language, 'اختر أو اكتب اختصاراً لمعاينة الرد', 'Select or type a shortcut to preview')}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
