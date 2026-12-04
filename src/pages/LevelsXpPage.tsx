import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Coins,
  FileClock,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Sliders,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { EmptyState, Panel, SkeletonTableRows } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface ProgressionMember {
  id: string;
  discordId: string;
  username: string;
  displayName: string;
  isOwner: boolean;
  status: string;
  xp: number;
  points: number;
  level: number;
  levelProgressPercent: number;
  messageCount: number;
  studyMinutes: number;
}

interface ProgressionLogRow {
  id: string;
  actorId: string;
  actorName: string;
  targetUserId: string;
  targetName: string;
  metric: 'xp' | 'points' | 'level';
  operation: 'add' | 'deduct' | 'set';
  amount: number;
  beforeValue: number;
  afterValue: number;
  reason: string;
  createdAt: string;
}

interface LevelsXpPageProps {
  language: Language;
  refreshSignal: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

function previewAdjustedValue(
  current: number,
  metric: 'xp' | 'points' | 'level',
  operation: 'add' | 'deduct' | 'set',
  amount: number
): number {
  const safeAmt = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  const raw = operation === 'add' ? current + safeAmt : operation === 'deduct' ? current - safeAmt : safeAmt;
  if (metric === 'level') return Math.max(1, Math.min(200, raw));
  return Math.max(0, Math.min(10_000_000, raw));
}

export const LevelsXpPage: React.FC<LevelsXpPageProps> = ({ language, refreshSignal, onNotify }) => {
  const [members, setMembers] = useState<ProgressionMember[]>([]);
  const [logs, setLogs] = useState<ProgressionLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);

  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [metric, setMetric] = useState<'xp' | 'points' | 'level'>('xp');
  const [operation, setOperation] = useState<'add' | 'deduct' | 'set'>('add');
  const [amount, setAmount] = useState<number>(100);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [logFilterMetric, setLogFilterMetric] = useState<'all' | 'xp' | 'points' | 'level'>('all');
  const [logSearch, setLogSearch] = useState('');

  const load = async () => {
    try {
      setAccessDenied(null);
      const res = await apiRequest<{ members: ProgressionMember[]; logs: ProgressionLogRow[] }>(
        '/api/progression/members'
      );
      setMembers(res.members);
      setLogs(res.logs);
      if (!selectedMemberId && res.members.length > 0) {
        setSelectedMemberId(res.members[0].id);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : bi(language, 'لا تملك صلاحية إدارة الليفلات والنقاط.', 'Access denied for Levels & XP management.');
      setAccessDenied(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshSignal]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.discordId.includes(q)
    );
  }, [members, memberSearch]);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) ?? members[0] ?? null,
    [members, selectedMemberId]
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((l) => {
      if (logFilterMetric !== 'all' && l.metric !== logFilterMetric) return false;
      if (!q) return true;
      return (
        l.actorName.toLowerCase().includes(q) ||
        l.targetName.toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q)
      );
    });
  }, [logs, logFilterMetric, logSearch]);

  const currentMetricVal = selectedMember
    ? metric === 'xp'
      ? selectedMember.xp
      : metric === 'points'
        ? selectedMember.points
        : selectedMember.level
    : 0;
  const previewAfterVal = previewAdjustedValue(currentMetricVal, metric, operation, amount);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        member: { id: string; xp: number; points: number; level: number; levelProgressPercent: number };
        log: ProgressionLogRow;
      }>('/api/progression/adjust', {
        method: 'POST',
        body: {
          targetUserId: selectedMember.id,
          metric,
          operation,
          amount: Math.max(0, Math.floor(amount || 0)),
          reason: reason.trim(),
        },
      });
      setMembers((prev) =>
        prev.map((m) =>
          m.id === res.member.id
            ? {
                ...m,
                xp: res.member.xp,
                points: res.member.points,
                level: res.member.level,
                levelProgressPercent: res.member.levelProgressPercent,
              }
            : m
        )
      );
      setLogs((prev) => [res.log, ...prev]);
      setReason('');
      onNotify(
        'success',
        bi(
          language,
          `تم تعديل ${metricLabel(metric)} للعضو ${selectedMember.displayName} وتوثيق العملية في السجل.`,
          `Updated ${metric.toUpperCase()} for ${selectedMember.displayName} and logged the operation.`
        )
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تنفيذ التعديل.', 'Adjustment failed.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const metricLabel = (m: 'xp' | 'points' | 'level') => {
    if (m === 'xp') return bi(language, 'نقاط الخبرة (XP)', 'XP');
    if (m === 'points') return bi(language, 'النقاط (Points)', 'Points');
    return bi(language, 'الليفل (Level)', 'Level');
  };

  const opLabel = (op: 'add' | 'deduct' | 'set') => {
    if (op === 'add') return bi(language, 'إضافة', 'Add');
    if (op === 'deduct') return bi(language, 'خصم', 'Deduct');
    return bi(language, 'تعيين', 'Set');
  };

  const DirectionArrow = language === 'ar' ? ArrowLeft : ArrowRight;

  if (accessDenied) {
    return (
      <div
        data-testid="levels-xp-denied"
        className="grab-surface p-8 border-[#DC2626]/40 text-center space-y-2"
      >
        <ShieldCheck className="w-8 h-8 text-[#F87171] mx-auto" />
        <div className="text-base font-bold text-[#FFFFFF]">
          {bi(language, 'وصول محظور — صلاحية محمية', 'Access Denied — Protected Module')}
        </div>
        <p className="text-xs text-[#A1A1AA]">{accessDenied}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="levels-xp-page">
      {/* Main Workbench: Member Picker + Adjustment Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Member Selector List */}
        <Panel
          className="lg:col-span-5"
          title={bi(language, `أعضاء السيرفر (${members.length})`, `Server Members (${members.length})`)}
          icon={TrendingUp}
        >
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={bi(language, 'ابحث عن عضو بالاسم أو اليوزر...', 'Search member by name or username...')}
                className="grab-input ps-9"
              />
            </div>

            <div className="space-y-1.5 max-h-[430px] overflow-y-auto pe-1">
              {loading ? (
                <div className="text-xs text-[#71717A] py-8 text-center">
                  {bi(language, 'جارٍ تحميل قائمة الأعضاء...', 'Loading members...')}
                </div>
              ) : filteredMembers.length === 0 ? (
                <div className="text-xs text-[#71717A] py-8 text-center">
                  {bi(language, 'لا يوجد أعضاء مطابقون.', 'No matching members.')}
                </div>
              ) : (
                filteredMembers.map((m) => {
                  const active = selectedMember?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`progression-member-${m.id}`}
                      onClick={() => setSelectedMemberId(m.id)}
                      className={`w-full p-3 rounded-xl border text-start transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        active
                          ? 'bg-[#B91C1C]/15 border-[#DC2626]/70 text-[#FFFFFF]'
                          : 'bg-[#0B0B0F] border-white/[0.06] text-[#A1A1AA] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#FFFFFF] truncate">{m.displayName}</div>
                        <div className="text-[11px] font-mono text-[#71717A] truncate" dir="ltr">
                          @{m.username}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums" dir="ltr">
                        <span className="px-2 py-0.5 rounded bg-white/[0.06] text-[#FFFFFF]">
                          Lv.{m.level}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24]">
                          {m.points.toLocaleString()} pts
                        </span>
                        <span className="text-[#F87171]">{m.xp.toLocaleString()} XP</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </Panel>

        {/* Adjustment Form */}
        <Panel
          className="lg:col-span-7"
          title={bi(language, 'تعديل الليفل والنقاط والـ XP', 'Adjust Level, Points & XP')}
          icon={Sliders}
          action={
            <span className="graffiti-badge">
              <ShieldCheck className="w-3 h-3 text-[#F87171]" />
              <span>{bi(language, 'محمي بالصلاحيات', 'RBAC Protected')}</span>
            </span>
          }
        >
          {!selectedMember ? (
            <EmptyState
              icon={TrendingUp}
              title={bi(language, 'اختر عضواً للبدء بالتعديل', 'Select a member to manage progression')}
            />
          ) : (
            <form onSubmit={handleAdjust} className="space-y-5">
              {/* Selected Member Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 grab-well p-4">
                <div className="sm:col-span-1 flex flex-col justify-center">
                  <div className="text-[11px] text-[#71717A]">{bi(language, 'العضو المحدد', 'Target Member')}</div>
                  <div className="text-sm font-bold text-[#FFFFFF] truncate mt-0.5">
                    {selectedMember.displayName}
                  </div>
                </div>
                <div className="rounded-lg bg-[#08080A] border border-white/[0.06] px-3 py-2">
                  <div className="text-[11px] text-[#71717A]">{bi(language, 'الليفل الحالي', 'Level')}</div>
                  <div
                    data-testid="selected-member-level"
                    className="text-lg font-bold font-mono tabular-nums text-[#FFFFFF]"
                    dir="ltr"
                  >
                    Lv.{selectedMember.level}
                  </div>
                </div>
                <div className="rounded-lg bg-[#08080A] border border-white/[0.06] px-3 py-2">
                  <div className="text-[11px] text-[#71717A]">{bi(language, 'النقاط الحالية', 'Points')}</div>
                  <div
                    data-testid="selected-member-points"
                    className="text-lg font-bold font-mono tabular-nums text-[#FBBF24]"
                    dir="ltr"
                  >
                    {selectedMember.points.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg bg-[#08080A] border border-white/[0.06] px-3 py-2">
                  <div className="text-[11px] text-[#71717A]">{bi(language, 'الخبرة الحالية', 'XP')}</div>
                  <div
                    data-testid="selected-member-xp"
                    className="text-lg font-bold font-mono tabular-nums text-[#F87171]"
                    dir="ltr"
                  >
                    {selectedMember.xp.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Metric & Operation Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="grab-label">{bi(language, 'العنصر المراد تعديله', 'Target Metric')}</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'xp' as const, label: 'XP', icon: Zap },
                        { id: 'points' as const, label: bi(language, 'النقاط', 'Points'), icon: Coins },
                        { id: 'level' as const, label: bi(language, 'الليفل', 'Level'), icon: TrendingUp },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const active = metric === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`metric-btn-${item.id}`}
                          onClick={() => {
                            setMetric(item.id);
                            setAmount(item.id === 'level' ? 1 : 100);
                          }}
                          className={`px-2.5 py-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            active
                              ? 'bg-[#B91C1C]/20 border-[#DC2626] text-[#FFFFFF]'
                              : 'bg-[#0B0B0F] border-white/[0.08] text-[#9A9AA6] hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 text-[#F87171]" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="grab-label">{bi(language, 'نوع العملية', 'Operation')}</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'add' as const, label: bi(language, 'إضافة', 'Add'), icon: Plus, accent: 'border-[#34D399] bg-[#34D399]/15' },
                        { id: 'deduct' as const, label: bi(language, 'خصم', 'Deduct'), icon: Minus, accent: 'border-[#EF4444] bg-[#EF4444]/15' },
                        { id: 'set' as const, label: bi(language, 'تعيين', 'Set'), icon: Sliders, accent: 'border-[#F59E0B] bg-[#F59E0B]/15' },
                      ] as const
                    ).map((op) => {
                      const Icon = op.icon;
                      const active = operation === op.id;
                      return (
                        <button
                          key={op.id}
                          type="button"
                          data-testid={`op-btn-${op.id}`}
                          onClick={() => setOperation(op.id)}
                          className={`px-2.5 py-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            active
                              ? `${op.accent} text-[#FFFFFF]`
                              : 'bg-[#0B0B0F] border-white/[0.08] text-[#9A9AA6] hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{op.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Amount + Quick Presets + Reason */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-5 space-y-2">
                  <label className="grab-label">{bi(language, 'القيمة', 'Amount')}</label>
                  <input
                    type="number"
                    min={0}
                    max={metric === 'level' ? 200 : 1_000_000}
                    required
                    data-testid="progression-amount-input"
                    value={amount}
                    onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="grab-input font-mono tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {(metric === 'level' ? [1, 2, 5, 10] : [50, 100, 500, 1000]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmount(preset)}
                        className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-mono text-[#D4D4D8] cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-7">
                  <label className="grab-label">{bi(language, 'سبب التعديل (يُحفظ في سجل اللوجات)', 'Adjustment Reason (Recorded in Audit Log)')}</label>
                  <input
                    type="text"
                    maxLength={300}
                    data-testid="progression-reason-input"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={bi(language, 'مثال: مكافأة فوز بمسابقة السيرفر', 'e.g. Tournament winner bonus')}
                    className="grab-input"
                  />
                </div>
              </div>

              {/* Before -> After Preview + Submit */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-white/[0.07]">
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-[#8E8E98]">{metricLabel(metric)}:</span>
                  <span className="font-mono tabular-nums text-[#A1A1AA] px-2 py-1 rounded bg-[#08080A] border border-white/[0.07]" dir="ltr">
                    {currentMetricVal.toLocaleString()}
                  </span>
                  <DirectionArrow className="w-4 h-4 text-[#DC2626]" />
                  <span className="font-mono tabular-nums font-bold text-[#FFFFFF] px-2.5 py-1 rounded bg-[#B91C1C]/20 border border-[#DC2626]/50" dir="ltr">
                    {previewAfterVal.toLocaleString()}
                  </span>
                </div>

                <button
                  type="submit"
                  data-testid="progression-submit-btn"
                  disabled={submitting}
                  className="graffiti-btn h-10 px-6 text-sm"
                >
                  <span>
                    {submitting
                      ? bi(language, 'جارٍ التنفيذ...', 'Applying...')
                      : bi(language, 'تطبيق التعديل وتوثيقه', 'Apply & Log Adjustment')}
                  </span>
                </button>
              </div>
            </form>
          )}
        </Panel>
      </div>

      {/* Dedicated Audit Log Panel for Level / Points / XP Operations */}
      <Panel
        title={bi(language, 'سجل عمليات تعديل الليفلات والنقاط والـ XP', 'Levels, Points & XP Audit Log')}
        icon={FileClock}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={logFilterMetric}
              onChange={(e) => setLogFilterMetric(e.target.value as typeof logFilterMetric)}
              className="grab-select h-8 text-xs w-auto min-w-[120px]"
            >
              <option value="all">{bi(language, 'جميع العناصر', 'All Metrics')}</option>
              <option value="xp">XP</option>
              <option value="points">{bi(language, 'النقاط', 'Points')}</option>
              <option value="level">{bi(language, 'الليفل', 'Level')}</option>
            </select>
            <input
              type="search"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder={bi(language, 'تصفية السجل...', 'Filter logs...')}
              className="grab-input h-8 text-xs w-44"
            />
          </div>
        }
        noPadding
      >
        <div className="overflow-x-auto" data-testid="progression-audit-table">
          <table className="grab-table">
            <thead>
              <tr>
                <th className="text-start">{bi(language, 'المشرف المنفّذ', 'Admin')}</th>
                <th className="text-start">{bi(language, 'العضو المستهدف', 'Target Member')}</th>
                <th className="text-start">{bi(language, 'نوع التعديل', 'Adjustment')}</th>
                <th className="text-start">{bi(language, 'قبل ← بعد', 'Before → After')}</th>
                <th className="text-start">{bi(language, 'السبب', 'Reason')}</th>
                <th className="text-end">{bi(language, 'التاريخ والوقت', 'Date & Time')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonTableRows rows={4} cols={6} />
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={FileClock}
                      title={bi(language, 'لا توجد عمليات تعديل مسجّلة بعد', 'No progression adjustments logged yet')}
                    />
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} data-testid="progression-audit-row">
                    <td className="text-xs font-semibold text-[#FFFFFF]">{log.actorName}</td>
                    <td className="text-xs text-[#E4E4E9]">{log.targetName}</td>
                    <td className="text-xs">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                          log.operation === 'add'
                            ? 'bg-[#34D399]/12 border-[#34D399]/40 text-[#34D399]'
                            : log.operation === 'deduct'
                              ? 'bg-[#EF4444]/12 border-[#EF4444]/40 text-[#F87171]'
                              : 'bg-[#F59E0B]/12 border-[#F59E0B]/40 text-[#FBBF24]'
                        }`}
                      >
                        <span>{opLabel(log.operation)}</span>
                        <span>·</span>
                        <span>{metricLabel(log.metric)}</span>
                        <span className="font-mono" dir="ltr">
                          ({log.operation === 'add' ? '+' : log.operation === 'deduct' ? '-' : '='}
                          {log.amount.toLocaleString()})
                        </span>
                      </span>
                    </td>
                    <td className="text-xs font-mono tabular-nums" dir="ltr">
                      <span className="text-[#8E8E98]">{log.beforeValue.toLocaleString()}</span>
                      <span className="mx-1.5 text-[#DC2626]">→</span>
                      <span className="text-[#FFFFFF] font-bold">{log.afterValue.toLocaleString()}</span>
                    </td>
                    <td className="text-xs text-[#9A9AA6] max-w-[220px] truncate">
                      {log.reason || '—'}
                    </td>
                    <td className="text-end text-[11px] font-mono text-[#71717A] tabular-nums whitespace-nowrap" dir="ltr">
                      {new Date(log.createdAt).toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
