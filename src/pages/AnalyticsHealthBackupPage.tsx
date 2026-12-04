import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  BookOpen,
  Database,
  DatabaseBackup,
  Download,
  Eye,
  MessageSquare,
  RotateCcw,
  Ticket,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  EmptyState,
  KpiCard,
  Panel,
  SegmentedControl,
  SkeletonCards,
} from '../components/ui';
import { bi } from '../i18n/translations';
import type { ConfirmDialogState, Language } from '../types/grab';

interface AnalyticsRow {
  date: string;
  total_members: number;
  online_members: number;
  voice_participants: number;
  messages_count: number;
  study_minutes: number;
  tickets_opened: number;
  moderation_actions: number;
  event_participants: number;
}

interface HealthData {
  status: string;
  uptimeSeconds: number;
  database: { healthy: boolean; engine: string; latencyMs: number; migrationsApplied: number };
  bot: {
    status: string;
    botTag: string | null;
    guildCount: number;
    wsPingMs: number | null;
    intents: string[];
  };
  ai: { activeProvider: string; model: string; configured: boolean };
  realtime: { transport: string; connectedClients: number };
  memory: { rssMb: number; heapUsedMb: number };
}

interface BackupRow {
  id: string;
  label: string;
  scope: 'full' | 'config';
  file_name: string;
  checksum: string;
  size_bytes: number;
  created_by: string;
  created_at: string;
}

interface AnalyticsHealthBackupPageProps {
  language: Language;
  mode: 'analytics' | 'health' | 'backups';
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onConfirm: (dialog: ConfirmDialogState) => void;
}

export const AnalyticsHealthBackupPage: React.FC<AnalyticsHealthBackupPageProps> = ({
  language,
  mode,
  onNotify,
  onConfirm,
}) => {
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [analytics, setAnalytics] = useState<AnalyticsRow[]>([]);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [backupLabel, setBackupLabel] = useState('نسخة احتياطية قبل التحديث');
  const [backupScope, setBackupScope] = useState<'full' | 'config'>('full');
  const [preview, setPreview] = useState<{
    backupId: string;
    valid: boolean;
    checksumMatch: boolean;
    error?: string;
    summary: Array<{ table: string; backupRows: number; currentRows: number }>;
  } | null>(null);

  const rangeLabel = (r: 'daily' | 'weekly' | 'monthly') => {
    if (r === 'daily') return bi(language, 'يومي', 'Daily');
    if (r === 'weekly') return bi(language, 'أسبوعي', 'Weekly');
    return bi(language, 'شهري', 'Monthly');
  };

  const healthStatusLabel = (status: string) => {
    if (status === 'healthy') return bi(language, 'سليم', 'Healthy');
    if (status === 'degraded') return bi(language, 'أداء منخفض', 'Degraded');
    return status;
  };

  const botStatusLabel = (status: string) => {
    if (status === 'connected') return bi(language, 'متصل', 'Connected');
    if (status === 'standby_no_token')
      return bi(language, 'استعداد (بانتظار التوكن)', 'Standby (No Token)');
    return status;
  };

  const load = async () => {
    try {
      if (mode === 'analytics') {
        const res = await apiRequest<{ data: AnalyticsRow[] }>(`/api/analytics?range=${range}`);
        setAnalytics(res.data);
      } else if (mode === 'health') {
        const res = await apiRequest<HealthData>('/api/health');
        setHealth(res);
      } else {
        const res = await apiRequest<{ backups: BackupRow[] }>('/api/backups');
        setBackups(res.backups);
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
  }, [mode, range]);

  const exportAnalyticsCsv = () => {
    const csv = [
      'date,total_members,online_members,voice_participants,messages,study_minutes,tickets_opened,mod_actions',
      ...analytics.map(
        (r) =>
          `${r.date},${r.total_members},${r.online_members},${r.voice_participants},${r.messages_count},${r.study_minutes},${r.tickets_opened},${r.moderation_actions}`
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghrab-analytics-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/backups', {
        method: 'POST',
        body: { label: backupLabel, scope: backupScope },
      });
      onNotify(
        'success',
        bi(
          language,
          'تم إنشاء نسخة احتياطية موثقة ببصمة SHA-256.',
          'Checksum-verified backup snapshot created.'
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل إنشاء النسخة الاحتياطية.', 'Backup creation failed.')
      );
    }
  };

  const handlePreviewRestore = async (id: string) => {
    try {
      const res = await apiRequest<{
        valid: boolean;
        checksumMatch: boolean;
        error?: string;
        summary: Array<{ table: string; backupRows: number; currentRows: number }>;
      }>(`/api/backups/${id}/preview`);
      setPreview({ backupId: id, ...res });
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل تحميل معاينة الاستعادة.', 'Restore preview failed.')
      );
    }
  };

  const handleRequestRestore = (backupId: string) => {
    onConfirm({
      title: bi(language, 'تأكيد استعادة النسخة الاحتياطية', 'Confirm Backup Restoration'),
      message: bi(
        language,
        'ستؤدي استعادة هذه النسخة إلى استبدال الإعدادات الحالية وقواعد الإشراف التلقائي ومسارات الأتمتة بالنسخة الموثّقة. يتم توثيق هذا الإجراء ويتطلب صلاحية المالك.',
        'Restoring this snapshot will overwrite current configuration, Auto-Mod rules, and automation workflows with the verified backup payload. This action is audited and requires Owner privileges.'
      ),
      confirmLabel: bi(language, 'استعادة النسخة الموثّقة', 'Restore Verified Snapshot'),
      danger: true,
      onConfirm: async () => {
        try {
          const res = await apiRequest<{ restoredTables: string[] }>(
            `/api/backups/${backupId}/restore`,
            { method: 'POST', body: { confirm: true } }
          );
          onNotify(
            'success',
            bi(
              language,
              `تمت استعادة الجداول: ${res.restoredTables.join('، ')}`,
              `Restored tables: ${res.restoredTables.join(', ')}`
            )
          );
          setPreview(null);
          await load();
        } catch (err) {
          onNotify(
            'error',
            err instanceof Error
              ? err.message
              : bi(language, 'فشلت عملية الاستعادة.', 'Restore failed.')
          );
        }
      },
    });
  };

  if (mode === 'analytics') {
    const totalMsgs = analytics.reduce((s, r) => s + r.messages_count, 0);
    const totalStudy = analytics.reduce((s, r) => s + r.study_minutes, 0);
    const totalTickets = analytics.reduce((s, r) => s + r.tickets_opened, 0);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            value={range}
            onChange={setRange}
            options={[
              { id: 'daily', label: bi(language, 'يومي', 'Daily') },
              { id: 'weekly', label: bi(language, 'أسبوعي', 'Weekly') },
              { id: 'monthly', label: bi(language, 'شهري', 'Monthly') },
            ]}
          />
          <button
            type="button"
            onClick={exportAnalyticsCsv}
            className="grab-btn-secondary grab-btn-sm"
          >
            <Download className="w-3.5 h-3.5" />
            {bi(language, 'تصدير CSV', 'Export CSV')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiCard
            label={bi(language, 'رسائل الفترة', 'Period Messages')}
            value={totalMsgs.toLocaleString()}
            icon={MessageSquare}
          />
          <KpiCard
            label={bi(language, 'ساعات الدراسة خلال الفترة', 'Period Study Hours')}
            value={`${(totalStudy / 60).toFixed(1)}h`}
            icon={BookOpen}
            accent="crimson"
          />
          <KpiCard
            label={bi(language, 'التذاكر المفتوحة', 'Tickets Opened')}
            value={totalTickets}
            icon={Ticket}
          />
        </div>

        <Panel
          title={bi(
            language,
            `دقائق الدراسة وحجم الرسائل (${rangeLabel(range)})`,
            `Study Minutes & Message Volume (${rangeLabel(range)})`
          )}
          icon={BarChart3}
        >
          <div className="h-72 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics} barGap={4}>
                <defs>
                  <linearGradient id="studyBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#DC2626" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#991B1B" stopOpacity={0.75} />
                  </linearGradient>
                  <linearGradient id="msgBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#71717A" stopOpacity={0.85} />
                    <stop offset="100%" stopColor="#3F3F46" stopOpacity={0.55} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#71717A"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => String(v).slice(5)}
                />
                <YAxis stroke="#71717A" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                  contentStyle={{
                    backgroundColor: '#0B0B0F',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#F4F4F6',
                  }}
                />
                <Bar
                  dataKey="study_minutes"
                  name={bi(language, 'دقائق الدراسة', 'Study Minutes')}
                  fill="url(#studyBarGrad)"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="messages_count"
                  name={bi(language, 'الرسائل', 'Messages')}
                  fill="url(#msgBarGrad)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    );
  }

  if (mode === 'health') {
    if (!health) {
      return <SkeletonCards count={2} cols="grid-cols-1 md:grid-cols-2" />;
    }
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        <Panel
          title={bi(language, 'قاعدة البيانات وبيئة الخادم', 'Database & Backend Runtime')}
          icon={Database}
          noPadding
        >
          <div className="divide-y divide-white/[0.055] text-xs">
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">{bi(language, 'الحالة', 'Status')}</span>
              <span className="inline-flex items-center gap-1.5 text-[#34D399] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
                {healthStatusLabel(health.status)}
              </span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">{bi(language, 'محرك التخزين', 'Storage Engine')}</span>
              <span className="font-mono text-[#F4F4F6]" dir="ltr">
                {health.database.engine}
              </span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">{bi(language, 'زمن الاستعلام', 'Query Latency')}</span>
              <span className="font-mono tabular-nums text-[#F4F4F6]" dir="ltr">
                {health.database.latencyMs} ms
              </span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">
                {bi(language, 'الترحيلات المطبّقة', 'Migrations Applied')}
              </span>
              <span className="font-mono tabular-nums text-[#F4F4F6]">
                {health.database.migrationsApplied}
              </span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">
                {bi(language, 'مدة تشغيل الخادم', 'Server Uptime')}
              </span>
              <span className="font-mono tabular-nums text-[#F4F4F6]" dir="ltr">
                {health.uptimeSeconds}s
              </span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">
                {bi(language, 'الذاكرة (Heap / RSS)', 'Memory (Heap / RSS)')}
              </span>
              <span className="font-mono tabular-nums text-[#F4F4F6]" dir="ltr">
                {health.memory.heapUsedMb} MB / {health.memory.rssMb} MB
              </span>
            </div>
          </div>
        </Panel>

        <Panel
          title={bi(
            language,
            'بوابة ديسكورد، التحديث الفوري، والذكاء الاصطناعي',
            'Discord Gateway, Realtime & AI'
          )}
          icon={Activity}
          noPadding
        >
          <div className="divide-y divide-white/[0.055] text-xs">
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">
                {bi(language, 'حالة بوت ديسكورد', 'Discord Bot Status')}
              </span>
              <span className="font-mono text-[#F4F4F6]">{botStatusLabel(health.bot.status)}</span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">
                {bi(language, 'استجابة اتصال ديسكورد', 'Discord WS Ping')}
              </span>
              <span className="font-mono tabular-nums text-[#F4F4F6]" dir="ltr">
                {health.bot.wsPingMs !== null
                  ? `${health.bot.wsPingMs} ms`
                  : bi(language, 'غير متصل', 'Not connected')}
              </span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">{bi(language, 'البث اللحظي', 'Realtime Stream')}</span>
              <span className="font-mono tabular-nums text-[#F4F4F6]">
                {health.realtime.transport} (
                {bi(
                  language,
                  `${health.realtime.connectedClients} عملاء`,
                  `${health.realtime.connectedClients} clients`
                )}
                )
              </span>
            </div>
            <div className="px-5 py-3 flex justify-between items-center">
              <span className="text-[#8E8E98]">
                {bi(language, 'مزوّد المساعد الدراسي', 'Study AI Provider')}
              </span>
              <span className="font-mono text-[#F4F4F6]" dir="ltr">
                {health.ai.model}
              </span>
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Panel
        title={bi(language, 'إنشاء نسخة احتياطية موثّقة', 'Create Verified Backup Snapshot')}
        icon={DatabaseBackup}
      >
        <form onSubmit={handleCreateBackup} className="flex flex-col md:flex-row md:items-end gap-4">
          <div className="flex-1">
            <label htmlFor="bkp-label" className="grab-label">
              {bi(language, 'تسمية النسخة الاحتياطية', 'Backup Snapshot Label')}
            </label>
            <input
              id="bkp-label"
              type="text"
              value={backupLabel}
              onChange={(e) => setBackupLabel(e.target.value)}
              required
              className="grab-input"
            />
          </div>
          <div className="md:w-64">
            <label htmlFor="bkp-scope" className="grab-label">
              {bi(language, 'نطاق النسخ', 'Scope')}
            </label>
            <select
              id="bkp-scope"
              value={backupScope}
              onChange={(e) => setBackupScope(e.target.value as 'full' | 'config')}
              className="grab-select"
            >
              <option value="full">{bi(language, 'كامل جداول المنظومة', 'Full Ecosystem Tables')}</option>
              <option value="config">
                {bi(language, 'الإعدادات والقواعد فقط', 'Configuration & Rules Only')}
              </option>
            </select>
          </div>
          <button type="submit" className="grab-btn-primary shrink-0">
            <DatabaseBackup className="w-3.5 h-3.5" />
            {bi(language, 'إنشاء نسخة احتياطية', 'Create Backup')}
          </button>
        </form>
      </Panel>

      {preview && (
        <Panel
          className="border-[#DC2626]/45"
          title={bi(language, 'معاينة التحقق قبل الاستعادة', 'Restore Validation Preview')}
          subtitle={
            <span>
              {bi(language, 'بصمة التحقق SHA-256:', 'SHA-256 Checksum:')}{' '}
              <span className={preview.checksumMatch ? 'text-[#34D399]' : 'text-[#F87171]'}>
                {preview.checksumMatch
                  ? bi(language, 'متطابقة وموثّقة', 'Verified Match')
                  : bi(language, 'غير متطابقة', 'Mismatch')}
              </span>
            </span>
          }
          action={
            preview.valid ? (
              <button
                type="button"
                onClick={() => handleRequestRestore(preview.backupId)}
                className="grab-btn-primary grab-btn-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {bi(language, 'استعادة النسخة', 'Restore Snapshot')}
              </button>
            ) : undefined
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
            {preview.summary.map((s) => (
              <div key={s.table} className="grab-well p-3">
                <div className="font-mono text-[#F4F4F6] truncate" dir="ltr">
                  {s.table}
                </div>
                <div className="text-[#71717A] font-mono tabular-nums mt-1">
                  {bi(language, 'النسخة:', 'Backup:')} {s.backupRows} ·{' '}
                  {bi(language, 'الحالي:', 'Now:')} {s.currentRows}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <Panel
        title={bi(
          language,
          `سجل النسخ الاحتياطية (${backups.length})`,
          `Backup History (${backups.length})`
        )}
        icon={DatabaseBackup}
        noPadding
      >
        {backups.length === 0 ? (
          <EmptyState
            icon={DatabaseBackup}
            title={bi(language, 'لم يتم إنشاء نسخ احتياطية بعد', 'No backups created yet')}
            description={bi(
              language,
              'أنشئ لقطة موثّقة قبل إجراء تغييرات كبيرة على إعدادات السيرفر.',
              'Create a verified snapshot before major server configuration updates.'
            )}
          />
        ) : (
          <div className="divide-y divide-white/[0.055]">
            {backups.map((b) => (
              <div
                key={b.id}
                className="px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-white/[0.015] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F4F4F6]">
                    {b.label}{' '}
                    <span className="text-xs font-mono text-[#71717A]">
                      · {b.scope === 'full' ? bi(language, 'كامل', 'FULL') : bi(language, 'إعدادات', 'CONFIG')}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[#71717A] mt-0.5 truncate">
                    <span dir="ltr">{(b.size_bytes / 1024).toFixed(1)} KB</span> ·{' '}
                    <span dir="ltr">SHA-256 {b.checksum.slice(0, 12)}…</span> ·{' '}
                    {bi(language, 'بواسطة', 'By')} {b.created_by} ·{' '}
                    <span dir="ltr">{new Date(b.created_at).toLocaleString()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handlePreviewRestore(b.id)}
                  className="grab-btn-secondary grab-btn-sm shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {bi(language, 'معاينة الاستعادة', 'Preview Restore')}
                </button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
};
