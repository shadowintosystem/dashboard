import React, { useEffect, useState } from 'react';
import { RotateCcw, Shield, ShieldCheck, TestTube2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { EmptyState, Panel, SegmentedControl, ToggleSwitch } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface ModActionRow {
  id: string;
  targetName: string;
  moderatorName: string;
  action_type: string;
  reason: string;
  duration_minutes: number | null;
  status: string;
  created_at: string;
}

interface AutoModRuleRow {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
  action: 'delete' | 'warn' | 'timeout' | 'escalate';
  threshold: number;
  hitsCount: number;
  falsePositivesCount: number;
  exemptRoles: string[];
}

interface ModerationPageProps {
  language: Language;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const ModerationPage: React.FC<ModerationPageProps> = ({ language, onNotify }) => {
  const [actions, setActions] = useState<ModActionRow[]>([]);
  const [rules, setRules] = useState<AutoModRuleRow[]>([]);
  const [members, setMembers] = useState<
    Array<{ id: string; displayName: string; isOwner: boolean; isBot: boolean }>
  >([]);
  const [tab, setTab] = useState<'actions' | 'automod'>('actions');

  const [targetUserId, setTargetUserId] = useState('usr_new1');
  const [actionType, setActionType] = useState<'warn' | 'timeout' | 'restrict' | 'kick' | 'ban'>(
    'restrict'
  );
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [reason, setReason] = useState('');

  const [testContent, setTestContent] = useState('Claim free-nitro now @everyone');
  const [testMentions, setTestMentions] = useState(6);
  const [testMatches, setTestMatches] = useState<
    Array<{ ruleName: string; action: string; reason: string }> | null
  >(null);

  const actionLabel = (type: string) => {
    const map: Record<string, [string, string]> = {
      warn: ['تحذير', 'Warning'],
      timeout: ['إسكات مؤقت', 'Timeout'],
      restrict: ['تقييد قابل للعكس', 'Reversible Restriction'],
      kick: ['طرد', 'Kick'],
      ban: ['حظر', 'Ban'],
      delete: ['حذف', 'Delete'],
      escalate: ['تصعيد', 'Escalate'],
    };
    const pair = map[type];
    return pair ? bi(language, pair[0], pair[1]) : type;
  };

  const statusLabel = (status: string) => {
    if (status === 'active') return bi(language, 'سارٍ', 'Active');
    if (status === 'reversed') return bi(language, 'تم عكسه', 'Reversed');
    if (status === 'expired') return bi(language, 'منتهي', 'Expired');
    return status;
  };

  const load = async () => {
    try {
      const [modRes, memRes] = await Promise.all([
        apiRequest<{ actions: ModActionRow[]; rules: AutoModRuleRow[] }>('/api/moderation'),
        apiRequest<{
          members: Array<{ id: string; displayName: string; isOwner: boolean; isBot: boolean }>;
        }>('/api/members'),
      ]);
      setActions(modRes.actions);
      setRules(modRes.rules);
      setMembers(memRes.members.filter((m) => !m.isOwner && !m.isBot));
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل بيانات الإشراف.', 'Failed to load moderation data.')
      );
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleIssueAction = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/moderation/actions', {
        method: 'POST',
        body: {
          targetUserId,
          actionType,
          reason,
          durationMinutes:
            actionType === 'timeout' || actionType === 'restrict' ? durationMinutes : undefined,
        },
      });
      setReason('');
      onNotify(
        'success',
        bi(
          language,
          `تم تنفيذ وتسجيل إجراء (${actionLabel(actionType)}) في سجل التدقيق.`,
          `Audited ${actionType} action recorded.`
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تنفيذ الإجراء الإشرافي.', 'Could not execute moderation action.')
      );
    }
  };

  const handleReverse = async (id: string) => {
    try {
      await apiRequest(`/api/moderation/actions/${id}/reverse`, { method: 'POST' });
      onNotify(
        'success',
        bi(language, 'تم رفع التقييد بأمان وتوثيقه في السجل.', 'Restriction safely reversed and logged.')
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر عكس الإجراء.', 'Reversal failed.')
      );
    }
  };

  const handleToggleRule = async (rule: AutoModRuleRow) => {
    try {
      await apiRequest(`/api/automod/rules/${rule.id}`, {
        method: 'PATCH',
        body: { enabled: !rule.enabled },
      });
      onNotify(
        'info',
        bi(
          language,
          `تم ${rule.enabled ? 'تعطيل' : 'تفعيل'} قاعدة "${rule.name}".`,
          `${rule.name} ${rule.enabled ? 'disabled' : 'enabled'}.`
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحديث قاعدة الإشراف التلقائي.', 'Could not update Auto-Mod rule.')
      );
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{
        matches: Array<{ ruleName: string; action: string; reason: string }>;
      }>('/api/automod/test', {
        method: 'POST',
        body: { content: testContent, mentionCount: testMentions },
      });
      setTestMatches(res.matches);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل اختبار القاعدة.', 'Rule test failed.')
      );
    }
  };

  return (
    <div className="space-y-6">
      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { id: 'actions', label: bi(language, 'إجراءات المشرفين', 'Staff Moderation'), count: actions.length },
          {
            id: 'automod',
            label: bi(language, 'الإشراف التلقائي', 'Auto-Moderation'),
            count: rules.filter((r) => r.enabled).length,
          },
        ]}
      />

      {tab === 'actions' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Panel
            className="lg:col-span-5 h-fit"
            icon={Shield}
            title={bi(language, 'إجراء إشرافي موثّق', 'Controlled Moderation Action')}
            subtitle={bi(
              language,
              'يتطلب كل تقييد صلاحية إشرافية، سبباً واضحاً، وتسجيلاً كاملاً مع إمكانية العكس الآمن.',
              'Every restriction requires staff permission, an explicit reason, and full audit logging.'
            )}
          >
            <form onSubmit={handleIssueAction} className="space-y-4">
              <div>
                <label htmlFor="mod-target" className="grab-label">
                  {bi(language, 'العضو المستهدف', 'Target Member')}
                </label>
                <select
                  id="mod-target"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="grab-select"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mod-type" className="grab-label">
                    {bi(language, 'نوع الإجراء', 'Action Type')}
                  </label>
                  <select
                    id="mod-type"
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value as typeof actionType)}
                    className="grab-select"
                  >
                    <option value="warn">{bi(language, 'تحذير', 'Warning')}</option>
                    <option value="timeout">{bi(language, 'إسكات مؤقت', 'Timeout')}</option>
                    <option value="restrict">{bi(language, 'تقييد قابل للعكس', 'Reversible Restriction')}</option>
                    <option value="kick">{bi(language, 'طرد', 'Kick')}</option>
                    <option value="ban">{bi(language, 'حظر', 'Ban')}</option>
                  </select>
                </div>
                {(actionType === 'timeout' || actionType === 'restrict') && (
                  <div>
                    <label htmlFor="mod-dur" className="grab-label">
                      {bi(language, 'المدة (بالدقائق)', 'Duration (min)')}
                    </label>
                    <input
                      id="mod-dur"
                      type="number"
                      min={1}
                      max={40320}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Number(e.target.value))}
                      className="grab-input font-mono tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="mod-reason" className="grab-label">
                  {bi(language, 'السبب الموثق (إلزامي)', 'Audited Reason (Required)')}
                </label>
                <textarea
                  id="mod-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={bi(language, 'اشرح سبب الإجراء بناءً على قواعد المجتمع...', 'Explain the policy basis clearly...')}
                  required
                  className="grab-textarea"
                />
              </div>

              <button type="submit" className="grab-btn-primary w-full">
                {bi(language, 'تنفيذ وتوثيق الإجراء', 'Execute Audited Action')}
              </button>
            </form>
          </Panel>

          <Panel
            className="lg:col-span-7"
            title={bi(
              language,
              `سجل الإجراءات الإشرافية (${actions.length})`,
              `Moderation History (${actions.length})`
            )}
          >
            {actions.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title={bi(language, 'لا توجد إجراءات إشرافية مسجلة.', 'No moderation actions recorded.')}
              />
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {actions.map((a) => (
                  <div key={a.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-medium text-[#F4F4F6]">
                        {a.targetName}{' '}
                        <span className="text-xs font-mono text-[#F87171]">
                          · {actionLabel(a.action_type)}
                        </span>
                        {a.duration_minutes ? (
                          <span className="text-xs font-mono text-[#71717A]" dir="ltr">
                            {' '}
                            ({a.duration_minutes}m)
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">{a.reason}</p>
                      <div className="text-[11px] text-[#71717A] font-mono tabular-nums">
                        {bi(language, 'بواسطة', 'By')} {a.moderatorName} ·{' '}
                        <span dir="ltr">{new Date(a.created_at).toLocaleString()}</span> ·{' '}
                        {bi(language, 'الحالة:', 'Status:')} {statusLabel(a.status)}
                      </div>
                    </div>
                    {a.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleReverse(a.id)}
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{bi(language, 'عكس الإجراء', 'Reverse')}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Panel
            className="lg:col-span-7"
            title={bi(language, 'قواعد الإشراف التلقائي', 'Auto-Moderation Rules')}
          >
            <div className="divide-y divide-white/[0.06]">
              {rules.map((r) => (
                <div key={r.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F4F4F6]">{r.name}</div>
                    <div className="text-xs text-[#71717A] font-mono tabular-nums mt-0.5">
                      {bi(language, 'الإجراء:', 'Action:')} {actionLabel(r.action)} ·{' '}
                      {bi(language, 'العتبة:', 'Threshold:')} {r.threshold} ·{' '}
                      {bi(language, 'التطابقات:', 'Hits:')} {r.hitsCount} ·{' '}
                      {bi(language, 'إنذارات كاذبة:', 'False Positives:')} {r.falsePositivesCount}
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={r.enabled}
                    onChange={() => handleToggleRule(r)}
                    label={
                      r.enabled
                        ? bi(language, 'مفعّلة', 'Enabled')
                        : bi(language, 'معطّلة', 'Disabled')
                    }
                  />
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            className="lg:col-span-5 h-fit"
            icon={TestTube2}
            title={bi(language, 'مختبر اختبار القواعد الفوري', 'Live Rule Sandbox Tester')}
          >
            <form onSubmit={handleRunTest} className="space-y-4">
              <div>
                <label htmlFor="am-test-msg" className="grab-label">
                  {bi(language, 'نص رسالة تجريبية', 'Sample Message Content')}
                </label>
                <textarea
                  id="am-test-msg"
                  rows={3}
                  value={testContent}
                  onChange={(e) => setTestContent(e.target.value)}
                  className="grab-textarea"
                />
              </div>
              <div>
                <label htmlFor="am-test-mentions" className="grab-label">
                  {bi(language, 'عدد الإشارات المحاكاة', 'Simulated Mention Count')}
                </label>
                <input
                  id="am-test-mentions"
                  type="number"
                  min={0}
                  max={30}
                  value={testMentions}
                  onChange={(e) => setTestMentions(Number(e.target.value))}
                  className="grab-input font-mono tabular-nums"
                />
              </div>
              <button type="submit" className="grab-btn-primary w-full">
                {bi(language, 'تقييم ضد القواعد المفعّلة', 'Evaluate Against Enabled Rules')}
              </button>

              {testMatches !== null && (
                <div className="pt-3.5 border-t border-white/[0.07] space-y-2 text-xs">
                  {testMatches.length === 0 ? (
                    <p className="text-[#34D399]">
                      {bi(
                        language,
                        'لم يتم تفعيل أي قاعدة — الرسالة آمنة وتمر بسلام.',
                        'No rules triggered — message passes cleanly.'
                      )}
                    </p>
                  ) : (
                    testMatches.map((m, i) => (
                      <div key={i} className="grab-well p-3 border-[#DC2626]/35">
                        <div className="font-medium text-[#F4F4F6]">
                          {m.ruleName} ←{' '}
                          <span className="text-[#F87171]">{actionLabel(m.action)}</span>
                        </div>
                        <div className="text-[#A1A1AA] mt-0.5">{m.reason}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
};
