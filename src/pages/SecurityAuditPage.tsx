import React, { useEffect, useState } from 'react';
import { Download, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { EmptyState, Panel } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface IncidentRow {
  id: string;
  threat_type: string;
  risk_level: string;
  status: string;
  title: string;
  details: string;
  containment_action: string;
  requires_owner_confirmation: number;
  owner_confirmed: number;
  created_at: string;
}

interface AuditRow {
  id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  resource_type: string;
  resource_id: string;
  previous_value_json: string | null;
  new_value_json: string | null;
  result: string;
  created_at: string;
}

interface SecurityAuditPageProps {
  language: Language;
  mode: 'security' | 'audit';
  refreshSignal: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const SecurityAuditPage: React.FC<SecurityAuditPageProps> = ({
  language,
  mode,
  refreshSignal,
  onNotify,
}) => {
  const [incidents, setIncidents] = useState<IncidentRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('');

  const [threatType, setThreatType] = useState<
    'raid_pattern' | 'suspicious_joins' | 'spam_attack' | 'unusual_role_change' | 'webhook_misuse'
  >('raid_pattern');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');

  const auditResultLabel = (result: string) => {
    if (result === 'success') return bi(language, 'نجاح', 'Success');
    if (result === 'denied') return bi(language, 'مرفوض', 'Denied');
    if (result === 'failed') return bi(language, 'فشل', 'Failed');
    return result;
  };

  const riskLabel = (risk: string) => {
    const map: Record<string, [string, string]> = {
      low: ['منخفض', 'Low'],
      medium: ['متوسط', 'Medium'],
      high: ['مرتفع', 'High'],
      critical: ['حرج', 'Critical'],
    };
    const pair = map[risk];
    return pair ? bi(language, pair[0], pair[1]) : risk;
  };

  const incStatusLabel = (status: string) => {
    if (status === 'open') return bi(language, 'مفتوح', 'Open');
    if (status === 'contained') return bi(language, 'مُحتوى', 'Contained');
    if (status === 'resolved') return bi(language, 'تم الحل', 'Resolved');
    return status;
  };

  const load = async () => {
    try {
      if (mode === 'security') {
        const res = await apiRequest<{ incidents: IncidentRow[] }>('/api/security/incidents');
        setIncidents(res.incidents);
      } else {
        const qs = new URLSearchParams();
        if (search.trim()) qs.set('search', search.trim());
        if (resultFilter) qs.set('result', resultFilter);
        const res = await apiRequest<{ logs: AuditRow[] }>(`/api/audit?${qs.toString()}`);
        setLogs(res.logs);
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل سجلات الحوكمة والأمان.', 'Failed to load governance records.')
      );
    }
  };

  useEffect(() => {
    load();
  }, [mode, refreshSignal, search, resultFilter]);

  const handleRecordIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/security/incidents', {
        method: 'POST',
        body: { threatType, title, details, eventCount: 10 },
      });
      setTitle('');
      setDetails('');
      onNotify(
        'success',
        bi(
          language,
          'تم تقييم التهديد وتوثيقه مع توصية احتواء آمنة.',
          'Threat assessed and recorded with safe containment recommendation.'
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تسجيل الحادث الأمني.', 'Could not log incident.')
      );
    }
  };

  const handleIncidentAction = async (
    id: string,
    action: 'contain' | 'owner_confirm' | 'resolve'
  ) => {
    try {
      await apiRequest(`/api/security/incidents/${id}`, {
        method: 'PATCH',
        body: { action },
      });
      onNotify(
        'success',
        bi(language, 'تم تحديث حالة الحادث الأمني بنجاح.', `Incident updated (${action}).`)
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل تنفيذ الإجراء الأمني.', 'Security action failed.')
      );
    }
  };

  const exportAudit = (format: 'json' | 'csv') => {
    const content =
      format === 'json'
        ? JSON.stringify(logs, null, 2)
        : [
            'id,timestamp,actor,action,resource_type,resource_id,result',
            ...logs.map(
              (l) =>
                `"${l.id}","${l.created_at}","${l.actor_name.replace(/"/g, '""')}","${l.action}","${l.resource_type}","${l.resource_id}","${l.result}"`
            ),
          ].join('\n');
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghrab-audit-logs.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === 'audit') {
    return (
      <div className="space-y-5">
        <div className="grab-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#6B6B76] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={bi(language, 'ابحث بالمنفّذ أو الإجراء أو المورد...', 'Search actor, action, resource...')}
                aria-label={bi(language, 'البحث في سجل التدقيق', 'Search audit logs')}
                className="grab-input ps-9"
              />
            </div>
            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              aria-label={bi(language, 'تصفية حسب نتيجة التدقيق', 'Filter by audit result')}
              className="grab-select w-auto min-w-[140px]"
            >
              <option value="">{bi(language, 'كل النتائج', 'All Results')}</option>
              <option value="success">{bi(language, 'نجاح', 'Success')}</option>
              <option value="denied">{bi(language, 'مرفوض', 'Denied')}</option>
              <option value="failed">{bi(language, 'فشل', 'Failed')}</option>
            </select>
          </div>
          <div className="flex items-center gap-2 shrink-0">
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

        <div className="grab-surface overflow-x-auto">
          <table className="grab-table">
            <thead>
              <tr>
                <th className="text-start">{bi(language, 'الوقت', 'Timestamp')}</th>
                <th className="text-start">{bi(language, 'المنفّذ', 'Actor')}</th>
                <th className="text-start">{bi(language, 'الإجراء والمورد', 'Action & Resource')}</th>
                <th className="text-start">{bi(language, 'التغييرات', 'Changes')}</th>
                <th className="text-end">{bi(language, 'النتيجة', 'Result')}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono tabular-nums text-[#71717A] text-xs whitespace-nowrap" dir="ltr">
                    {new Date(l.created_at).toLocaleString()}
                  </td>
                  <td className="font-medium text-[#F4F4F6] text-xs whitespace-nowrap">
                    {l.actor_name}
                  </td>
                  <td className="text-xs" dir="ltr">
                    <div className="font-mono text-[#F4F4F6]">{l.action}</div>
                    <div className="text-[#71717A] font-mono text-[11px]">
                      {l.resource_type} · {l.resource_id}
                    </div>
                  </td>
                  <td className="font-mono text-[11px] text-[#A1A1AA] max-w-xs truncate" dir="ltr">
                    {l.new_value_json || '—'}
                  </td>
                  <td className="text-end font-medium text-xs">
                    <span
                      className={
                        l.result === 'success'
                          ? 'text-[#34D399]'
                          : l.result === 'denied'
                            ? 'text-[#FBBF24]'
                            : 'text-[#F87171]'
                      }
                    >
                      {auditResultLabel(l.result)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grab-surface px-5 py-4 text-xs text-[#8E8E98] flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium text-[#F4F4F6]">
          {bi(
            language,
            'مسار الاستجابة الأمنية: رصد التهديد ← تقييم المخاطر ← تنبيه ← احتواء آمن ← تدقيق وتقرير',
            'Response Pipeline: Threat Detection → Risk Assessment → Alert → Safe Containment → Audit & Report'
          )}
        </div>
        <span>
          {bi(
            language,
            'تتطلب إجراءات الاحتواء الحرجة أو تعديل الرتب الإدارية تأكيداً صريحاً من المالك.',
            'Destructive or critical role containment requires explicit Owner confirmation.'
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Panel
          className="lg:col-span-5 h-fit"
          icon={ShieldAlert}
          title={bi(language, 'تسجيل وتقييم إشارة أمنية', 'Log / Assess Security Signal')}
        >
          <form onSubmit={handleRecordIncident} className="space-y-4">
            <div>
              <label htmlFor="sec-type" className="grab-label">
                {bi(language, 'نوع التهديد', 'Threat Vector')}
              </label>
              <select
                id="sec-type"
                value={threatType}
                onChange={(e) => setThreatType(e.target.value as typeof threatType)}
                className="grab-select"
              >
                <option value="raid_pattern">{bi(language, 'نمط هجوم / تدفق انضمامات مفاجئ', 'Raid Pattern / Join Flood')}</option>
                <option value="suspicious_joins">{bi(language, 'انضمام حسابات مشبوهة حديثة', 'Suspicious Newcomer Joins')}</option>
                <option value="spam_attack">{bi(language, 'هجوم رسائل مزعجة منسق', 'Coordinated Spam Attack')}</option>
                <option value="unusual_role_change">{bi(language, 'تغيير غير اعتيادي للرتب الإدارية (بوابة المالك)', 'Unusual Role / Admin Change (Owner Gate)')}</option>
                <option value="webhook_misuse">{bi(language, 'إساءة استخدام روابط Webhook', 'Webhook Misuse')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="sec-title" className="grab-label">
                {bi(language, 'ملخص الحادث', 'Incident Summary')}
              </label>
              <input
                id="sec-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder={bi(language, 'مثال: ارتفاع مفاجئ في انضمام حسابات جديدة', 'e.g. Spike in rapid joins from fresh accounts')}
                className="grab-input"
              />
            </div>
            <div>
              <label htmlFor="sec-details" className="grab-label">
                {bi(language, 'الأدلة المرصودة', 'Observed Evidence')}
              </label>
              <textarea
                id="sec-details"
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                required
                placeholder={bi(language, 'القنوات المتأثرة، روابط الدعوة، أو تغييرات الرتب...', 'Affected channels, invite links, or role changes...')}
                className="grab-textarea"
              />
            </div>
            <button type="submit" className="grab-btn-primary w-full">
              {bi(language, 'تقييم التهديد وإنشاء حادث أمني', 'Assess Threat & Create Incident')}
            </button>
          </form>
        </Panel>

        <Panel
          className="lg:col-span-7"
          title={bi(
            language,
            `سجل الحوادث الأمنية (${incidents.length})`,
            `Security Incident History (${incidents.length})`
          )}
        >
          {incidents.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title={bi(language, 'لا توجد حوادث أمنية مسجلة حالياً.', 'No security incidents logged.')}
            />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {incidents.map((inc) => (
                <div key={inc.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[#F4F4F6]">{inc.title}</div>
                      <div className="text-[11px] text-[#71717A] font-mono mt-0.5">
                        {bi(language, 'الخطورة:', 'Risk:')} {riskLabel(inc.risk_level)} ·{' '}
                        {bi(language, 'الحالة:', 'Status:')} {incStatusLabel(inc.status)} ·{' '}
                        <span dir="ltr">{new Date(inc.created_at).toLocaleString()}</span>
                      </div>
                    </div>
                    {inc.requires_owner_confirmation ? (
                      <span className="text-[11px] font-medium text-[#F87171] shrink-0">
                        {inc.owner_confirmed
                          ? bi(language, 'مؤكد من المالك', 'Owner Confirmed')
                          : bi(language, 'يتطلب تأكيد المالك', 'Needs Owner Confirm')}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">{inc.details}</p>
                  <div className="grab-well px-3 py-2.5 text-xs text-[#D4D4D8]">
                    {bi(language, 'إجراء الاحتواء:', 'Containment:')} {inc.containment_action}
                  </div>
                  {inc.status !== 'resolved' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {inc.requires_owner_confirmation && !inc.owner_confirmed ? (
                        <button
                          type="button"
                          onClick={() => handleIncidentAction(inc.id, 'owner_confirm')}
                          className="grab-btn-primary grab-btn-sm"
                        >
                          {bi(language, 'تأكيد المالك وتطبيق الاحتواء', 'Owner Confirm & Contain')}
                        </button>
                      ) : inc.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => handleIncidentAction(inc.id, 'contain')}
                          className="grab-btn-secondary grab-btn-sm"
                        >
                          {bi(language, 'تطبيق الاحتواء الآمن', 'Apply Safe Containment')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleIncidentAction(inc.id, 'resolve')}
                        className="grab-btn-ghost text-[#34D399]"
                      >
                        {bi(language, 'تم الحل', 'Mark Resolved')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
