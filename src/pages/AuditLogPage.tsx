import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSearch,
  Lock,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { GRAB_ASSETS } from '../lib/assets';
import {
  EmptyState,
  KpiCard,
  PageBanner,
  SegmentedControl,
  SkeletonTableRows,
} from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

export type AuditCategoryFilter = 'all' | 'roles' | 'config' | 'moderation' | 'security';

interface AuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  targetUserId: string | null;
  targetUserName: string | null;
  targetUsername: string | null;
  targetLabel: string;
  action: string;
  category: 'roles' | 'config' | 'moderation' | 'security' | 'other';
  descriptionAr: string;
  descriptionEn: string;
  resourceType: string;
  resourceId: string;
  result: 'success' | 'denied' | 'failed';
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
}

interface AuditSummary {
  total: number;
  roles: number;
  config: number;
  moderation: number;
  security: number;
}

interface AuditLogPageProps {
  language: Language;
  isOwner: boolean;
  refreshSignal: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const AuditLogPage: React.FC<AuditLogPageProps> = ({
  language,
  isOwner,
  refreshSignal,
  onNotify,
}) => {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [summary, setSummary] = useState<AuditSummary>({
    total: 0,
    roles: 0,
    config: 0,
    moderation: 0,
    security: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AuditCategoryFilter>('all');
  const [resultFilter, setResultFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (resultFilter) qs.set('result', resultFilter);
      if (category !== 'all') qs.set('category', category);
      const res = await apiRequest<{ logs: AuditEntry[]; summary: AuditSummary }>(
        `/api/audit?${qs.toString()}`
      );
      setLogs(res.logs);
      setSummary(res.summary);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل سجل التدقيق الحصري للمالك.', 'Failed to load owner audit logs.');
      setError(msg);
      onNotify('error', msg);
    } finally {
      setLoading(false);
    }
  }, [isOwner, search, resultFilter, category, language, onNotify]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  if (!isOwner) {
    return (
      <section className="grab-surface p-10 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-[#B91C1C]/15 border border-[#DC2626]/35 mx-auto flex items-center justify-center">
          <Lock className="w-5 h-5 text-[#F87171]" />
        </div>
        <h2 className="text-lg font-bold font-display text-[#F4F4F6]">
          {bi(language, 'سجل التدقيق محصور بمالك السيرفر فقط', 'Owner-Only Access Restricted')}
        </h2>
        <p className="text-sm text-[#8E8E98] leading-relaxed">
          {bi(
            language,
            'تتبع التغييرات الحساسة مثل تعديل الرتب، تحديث الإعدادات، وطرد الأعضاء متاح حصرياً لحساب المالك لحماية سرية الإدارة.',
            'Sensitive operational history—including role changes, configuration updates, and member kicks—is strictly restricted to the Server Owner.'
          )}
        </p>
      </section>
    );
  }

  const categoryLabel = (cat: AuditEntry['category']) => {
    const labels: Record<AuditEntry['category'], [string, string]> = {
      roles: ['تغيير رتب وصلاحيات', 'Role & Access'],
      config: ['تحديث إعدادات', 'Configuration'],
      moderation: ['طرد وإشراف', 'Moderation'],
      security: ['أمان وجلسات', 'Security'],
      other: ['نظام', 'System'],
    };
    const pair = labels[cat] || labels.other;
    return bi(language, pair[0], pair[1]);
  };

  const resultLabel = (res: AuditEntry['result']) => {
    if (res === 'success') return bi(language, 'نجاح', 'Success');
    if (res === 'denied') return bi(language, 'مرفوض', 'Denied');
    return bi(language, 'فشل', 'Failed');
  };

  const exportAudit = (format: 'json' | 'csv') => {
    const content =
      format === 'json'
        ? JSON.stringify(logs, null, 2)
        : [
            'timestamp,actor,target_user,category,action,description,result',
            ...logs.map((l) => {
              const desc = language === 'ar' ? l.descriptionAr : l.descriptionEn;
              const target = l.targetUserName || l.targetLabel;
              return [
                l.timestamp,
                l.actorName,
                target,
                l.category,
                l.action,
                desc,
                l.result,
              ]
                .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
                .join(',');
            }),
          ].join('\n');

    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghrab-owner-audit-log.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Owner-Only Brand Hero Banner */}
      <PageBanner
        imageSrc={GRAB_ASSETS.governanceBanner}
        imageAlt={bi(language, 'بانر سجل التدقيق الحصري للمالك', 'Ghrab Owner Audit Trail Banner')}
        language={language}
        icon={ShieldCheck}
        meta={bi(language, 'حصري للمالك فقط · سجل غير قابل للتعديل', 'Owner Only · Immutable Audit Trail')}
        title={bi(language, 'سجل التدقيق والعمليات الحساسة', 'Sensitive Operations Audit Log')}
        subtitle={bi(
          language,
          'تتبع فوري لتغييرات الرتب، تحديثات الإعدادات، طرد الأعضاء، وتعديلات القنوات مع الوقت والمنفّذ والمستهدف.',
          'Track role changes, configuration updates, member kicks, and channel moderation with actor and target accountability.'
        )}
      />

      {/* Summary KPI Row */}
      <section aria-label={bi(language, 'ملخص سجل التدقيق', 'Audit log summary')} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={bi(language, 'إجمالي الأحداث المسجلة', 'Total Audited Events')}
          value={summary.total.toLocaleString()}
          icon={FileSearch}
        />
        <KpiCard
          label={bi(language, 'تغييرات الرتب والصلاحيات', 'Role & Access Changes')}
          value={summary.roles.toLocaleString()}
          icon={Shield}
        />
        <KpiCard
          label={bi(language, 'تحديثات الإعدادات', 'Configuration Updates')}
          value={summary.config.toLocaleString()}
          icon={Settings}
        />
        <KpiCard
          label={bi(language, 'الطرد وإجراءات الإشراف', 'Member Kicks & Mod')}
          value={summary.moderation.toLocaleString()}
          icon={UserX}
          accent="crimson"
        />
      </section>

      {/* Category Filter Bar + Search + Export */}
      <section className="grab-surface p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            value={category}
            onChange={setCategory}
            options={[
              { id: 'all', label: bi(language, 'الكل', 'All Events'), count: summary.total },
              { id: 'roles', label: bi(language, 'تغييرات الرتب', 'Role Changes'), count: summary.roles },
              { id: 'config', label: bi(language, 'تحديثات الإعدادات', 'Config Updates'), count: summary.config },
              { id: 'moderation', label: bi(language, 'الطرد والإشراف', 'Member Kicks & Mod'), count: summary.moderation },
              { id: 'security', label: bi(language, 'الأمان والوصول', 'Security & Access'), count: summary.security },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={load} className="grab-btn-secondary grab-btn-sm">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{bi(language, 'تحديث', 'Refresh')}</span>
            </button>
            <button type="button" onClick={() => exportAudit('csv')} className="grab-btn-secondary grab-btn-sm">
              <Download className="w-3.5 h-3.5" />
              <span>{bi(language, 'تصدير CSV', 'Export CSV')}</span>
            </button>
            <button type="button" onClick={() => exportAudit('json')} className="grab-btn-secondary grab-btn-sm">
              <Download className="w-3.5 h-3.5" />
              <span>{bi(language, 'تصدير JSON', 'Export JSON')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-3 border-t border-white/[0.06]">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi(
                language,
                'ابحث بالمنفّذ أو المستخدم المستهدف أو وصف الإجراء...',
                'Search actor, target user, or action description...'
              )}
              aria-label={bi(language, 'البحث في سجل التدقيق', 'Search audit logs')}
              className="grab-input ps-9"
            />
          </div>

          <select
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value)}
            aria-label={bi(language, 'تصفية حسب النتيجة', 'Filter by result')}
            className="grab-select sm:w-48 shrink-0"
          >
            <option value="">{bi(language, 'كل النتائج', 'All Results')}</option>
            <option value="success">{bi(language, 'نجاح', 'Success')}</option>
            <option value="denied">{bi(language, 'مرفوض', 'Denied')}</option>
            <option value="failed">{bi(language, 'فشل', 'Failed')}</option>
          </select>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-xl bg-[#1D1215] border border-[#DC2626]/45 text-xs text-[#FECACA] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={load} className="grab-btn-primary grab-btn-sm">
            {bi(language, 'إعادة المحاولة', 'Retry')}
          </button>
        </div>
      )}

      {/* Clean Audit Log Table */}
      <section className="grab-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="grab-table" data-testid="owner-audit-table">
            <thead>
              <tr>
                <th className="text-start">{bi(language, 'الوقت', 'Timestamp')}</th>
                <th className="text-start">{bi(language, 'المنفّذ', 'Actor')}</th>
                <th className="text-start">{bi(language, 'المستخدم المستهدف', 'Target User')}</th>
                <th className="text-start">{bi(language, 'وصف الإجراء', 'Action Description')}</th>
                <th className="text-end">{bi(language, 'النتيجة', 'Result')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonTableRows rows={5} cols={5} />
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      icon={FileSearch}
                      title={bi(language, 'لا توجد سجلات مطابقة لمعايير البحث الحالية.', 'No audit entries match the current filters.')}
                      description={bi(
                        language,
                        'سيتم تسجيل كل تغيير للرتب أو تحديث للإعدادات أو طرد عضو تلقائياً هنا.',
                        'Every role change, configuration update, or member kick is automatically recorded here.'
                      )}
                    />
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  const hasDiff = Boolean(entry.previousValue || entry.newValue);
                  return (
                    <React.Fragment key={entry.id}>
                      <tr>
                        <td
                          className={`tabular-nums text-[#8E8E98] text-xs whitespace-nowrap align-top ${
                            language === 'en' ? 'font-mono' : ''
                          }`}
                          dir={language === 'en' ? 'ltr' : 'rtl'}
                        >
                          {new Date(entry.timestamp).toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="font-medium text-[#F4F4F6] text-xs whitespace-nowrap align-top">
                          {entry.actorName}
                        </td>
                        <td className="align-top whitespace-nowrap text-xs">
                          {entry.targetUserName ? (
                            <div>
                              <div className="font-medium text-[#F4F4F6]">{entry.targetUserName}</div>
                              {entry.targetUsername && (
                                <div className="text-[11px] text-[#71717A] font-mono" dir="ltr">
                                  @{entry.targetUsername}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span
                              className={`text-[#A1A1AA] text-xs ${
                                /^[\x00-\x7F#𖤍・_-]+$/.test(entry.targetLabel) ? 'font-mono text-[11px]' : ''
                              }`}
                              dir={/^[\x00-\x7F#𖤍・_-]+$/.test(entry.targetLabel) ? 'ltr' : undefined}
                            >
                              {entry.targetLabel}
                            </span>
                          )}
                        </td>
                        <td className="align-top min-w-[260px] text-xs">
                          <div className="text-[#F4F4F6] leading-relaxed">
                            {language === 'ar' ? entry.descriptionAr : entry.descriptionEn}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#71717A]">
                            <span>{categoryLabel(entry.category)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono" dir="ltr">
                              {entry.action}
                            </span>
                            {hasDiff && (
                              <>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                                  className="inline-flex items-center gap-0.5 text-[#A1A1AA] hover:text-[#F4F4F6] underline underline-offset-2 cursor-pointer"
                                >
                                  {isExpanded
                                    ? bi(language, 'إخفاء التفاصيل', 'Hide details')
                                    : bi(language, 'عرض التغييرات', 'Inspect diff')}
                                  {isExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="text-end align-top whitespace-nowrap text-xs">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              entry.result === 'success'
                                ? 'text-[#34D399]'
                                : entry.result === 'denied'
                                  ? 'text-[#FBBF24]'
                                  : 'text-[#F87171]'
                            }`}
                          >
                            {entry.result === 'success' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : entry.result === 'denied' ? (
                              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{resultLabel(entry.result)}</span>
                          </span>
                        </td>
                      </tr>
                      {isExpanded && hasDiff && (
                        <tr className="bg-[#0B0B0F]">
                          <td colSpan={5} className="px-4 py-3.5">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono" dir="ltr">
                              <div>
                                <div className="text-[#71717A] mb-1.5">
                                  {bi(language, 'القيمة السابقة (Previous)', 'Previous Value')}
                                </div>
                                <pre className="p-3 rounded-lg bg-[#121217] border border-white/[0.07] text-[#A1A1AA] overflow-x-auto max-h-36">
                                  {entry.previousValue ? JSON.stringify(entry.previousValue, null, 2) : '—'}
                                </pre>
                              </div>
                              <div>
                                <div className="text-[#71717A] mb-1.5">
                                  {bi(language, 'القيمة الجديدة (New)', 'New Value')}
                                </div>
                                <pre className="p-3 rounded-lg bg-[#121217] border border-white/[0.07] text-[#F4F4F6] overflow-x-auto max-h-36">
                                  {entry.newValue ? JSON.stringify(entry.newValue, null, 2) : '—'}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
