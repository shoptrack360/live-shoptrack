/**
 * /mro-dashboard — MRO Dashboard
 *
 * 5-tab dark dashboard matching G-Dash style.
 * Auth: same portal session token as G-Dash (sessionStorage → localStorage fallback).
 * Data: polled every 60 s.
 *
 * Tab 1 — Overview:   4 KPI hero cards + charts from /api/mro/summary
 * Tab 2 — Timesheet:  pivot table from /api/timesheet/pivot
 * Tab 3 — QA:         inspections table from /api/reports/qa-wo
 * Tab 4 — WO Tracker: per-WO pivot from /api/wo-tracker/pivot
 * Tab 5 — Users:      user list from /api/admin/users
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import {
  ArrowLeft, RefreshCw, LayoutDashboard, Activity,
  ClipboardList, Clock, Users, CheckCircle2, AlertTriangle,
  Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { mro_dashboard } from 'virtual:content';

const SESSION_TOKEN_KEY = 'lst_portal_token';

// ── Colour tokens (same as G-Dash) ───────────────────────────────────────────
const cGreen  = 'hsl(var(--portal-status-green))';
const cAmber  = 'hsl(var(--portal-status-amber))';
const cRed    = 'hsl(var(--portal-status-red))';
const cBlue   = 'hsl(var(--portal-status-blue))';
const cPurple = 'hsl(var(--metrics-chart-purple))';
const cTeal   = 'hsl(var(--metrics-chart-teal))';
const cSlate  = 'hsl(var(--metrics-text-dim))';
const cSky    = 'hsl(var(--metrics-chart-sky))';

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'hsl(var(--metrics-surface))',
  border: '1px solid hsl(var(--metrics-border))',
  borderRadius: 6,
  color: 'hsl(var(--foreground))',
  fontSize: 12,
  fontFamily: 'monospace',
};

// ── Period options ────────────────────────────────────────────────────────────
const PERIODS = [
  { value: 'daily',   label: 'Today'   },
  { value: 'weekly',  label: 'Week'    },
  { value: 'monthly', label: 'Month'   },
  { value: '',        label: 'All Time'},
] as const;
type Period = typeof PERIODS[number]['value'];

// ── Tab definitions ───────────────────────────────────────────────────────────
const TABS = [
  { id: 'overview',   label: 'Overview',   icon: LayoutDashboard },
  { id: 'timesheet',  label: 'Timesheet',  icon: Clock           },
  { id: 'qa',         label: 'QA',         icon: CheckCircle2    },
  { id: 'wo-tracker', label: 'WO Tracker', icon: Wrench          },
  { id: 'users',      label: 'Users',      icon: Users           },
] as const;
type TabId = typeof TABS[number]['id'];

// ── Shared panel ──────────────────────────────────────────────────────────────
function Panel({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-xl p-5 flex flex-col gap-3 ${className}`}
      style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
      <p className="text-[11px] font-mono tracking-[0.14em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {title}
      </p>
      {children}
    </div>
  );
}

// ── KPI hero card ─────────────────────────────────────────────────────────────
function KpiCard({
  label, value, sub, colorVar, icon: Icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  colorVar: string;
  icon: React.ElementType;
}) {
  return (
    <div
      className="rounded-xl p-5 flex flex-col gap-3"
      style={{
        background: `hsl(var(${colorVar}) / 0.08)`,
        border: `1px solid hsl(var(${colorVar}) / 0.25)`,
      }}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {label}
        </span>
        <Icon size={16} style={{ color: `hsl(var(${colorVar}))` }} />
      </div>
      <span className="text-[36px] font-mono font-bold tabular-nums leading-none" style={{ color: `hsl(var(${colorVar}))` }}>
        {value}
      </span>
      {sub && (
        <span className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>
      )}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────
function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3">
      <div
        className="w-10 h-10 rounded-full flex items-center justify-center animate-pulse"
        style={{ background: 'hsl(var(--metrics-border))', color: 'hsl(var(--muted-foreground))' }}>
        <Activity size={18} />
      </div>
      <p className="text-[12px] font-mono text-center max-w-[200px] leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {message}
      </p>
    </div>
  );
}

// ── Data types ────────────────────────────────────────────────────────────────
interface MroSummary {
  totalStepsLogged: number;
  firstPassYield: number | null;
  reworkRate: number;
  activeHolds: number;
  totalInspections: number;
  approvedCount: number;
  reworkCount: number;
  period: string;
}

interface TimesheetPivotRow {
  aircraftNumber: string;
  taskNumber: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

interface TimesheetPivotResponse {
  rows: TimesheetPivotRow[];
  totals: { hoursNo: number; hoursYes: number; grandTotal: number };
  recordCount: number;
}

interface QaRow {
  id: number;
  inspectionId: string;
  inspectorName: string;
  inspectorStamp: string;
  workOrderNumber: string | null;
  stepNumber: string | null;
  result: string | null;
  ncrRequired: boolean | null;
  notes: string | null;
  createdAt: string;
}

interface WoPivotStep {
  workOrderNumber: string;
  stepNumber: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

interface WoPivotWo {
  workOrderNumber: string;
  steps: WoPivotStep[];
  subtotalNo: number;
  subtotalYes: number;
  subtotal: number;
}

interface WoPivotResponse {
  wos: WoPivotWo[];
  grandTotalNo: number;
  grandTotalYes: number;
  grandTotal: number;
  recordCount: number;
}

interface UserRow {
  id: number;
  username: string;
  badgeNumber: string;
  stampNumber: string;
  role: string;
  active: boolean;
  createdAt: string;
}

// ── Fetch helper ──────────────────────────────────────────────────────────────
async function apiFetch<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

// ── Overview Tab ──────────────────────────────────────────────────────────────
function OverviewTab({ period, token }: { period: Period; token: string }) {
  const [data, setData]     = useState<MroSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState('');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = period ? `?period=${period}` : '';
      const d = await apiFetch<MroSummary>(`/api/mro/summary${qs}`, token);
      setData(d);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [period, token]);

  useEffect(() => {
    load();
    intervalRef.current = setInterval(load, 60_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [load]);

  const CHART_H = 240;
  const tickStyle = { fontSize: 11, fill: 'hsl(var(--metrics-text-mid))', fontFamily: 'monospace' } as const;

  const yieldData = data ? [
    { name: 'Approved', value: data.approvedCount, fill: cGreen },
    { name: 'Other',    value: data.totalInspections - data.approvedCount, fill: cSlate },
  ].filter(d => d.value > 0) : [];

  const reworkData = data ? [
    { name: 'Standard', value: data.totalStepsLogged - data.reworkCount, fill: cBlue  },
    { name: 'Rework',   value: data.reworkCount,                         fill: cAmber },
  ].filter(d => d.value > 0) : [];

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <div className="rounded-md px-4 py-2 text-[12px] font-mono"
          style={{ background: 'hsl(var(--portal-status-red) / 0.1)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}>
          {error}
        </div>
      )}

      {/* KPI hero cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Total Steps Logged"
          value={loading ? '…' : (data?.totalStepsLogged ?? '—')}
          sub="WO tracker entries"
          colorVar="--portal-status-blue"
          icon={ClipboardList}
        />
        <KpiCard
          label="First-Pass Yield"
          value={loading ? '…' : (data?.firstPassYield != null ? `${data.firstPassYield}%` : '—')}
          sub={`${data?.approvedCount ?? 0} of ${data?.totalInspections ?? 0} inspections`}
          colorVar="--portal-status-green"
          icon={CheckCircle2}
        />
        <KpiCard
          label="Shop Rework Rate"
          value={loading ? '…' : (data ? `${data.reworkRate}%` : '—')}
          sub={`${data?.reworkCount ?? 0} rework steps`}
          colorVar="--portal-status-amber"
          icon={Activity}
        />
        <KpiCard
          label="Active Quality Holds"
          value={loading ? '…' : (data?.activeHolds ?? '—')}
          sub="Open NCRs (no close date)"
          colorVar="--portal-status-red"
          icon={AlertTriangle}
        />
      </div>

      {/* Charts row */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Panel title="QA First-Pass Yield breakdown">
            {yieldData.length === 0 ? (
              <EmptyState message="No QA inspection data for this period" />
            ) : (
              <div style={{ width: '100%', height: CHART_H }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={yieldData} cx="50%" cy="45%" innerRadius={60} outerRadius={90} paddingAngle={3} dataKey="value">
                      {yieldData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel title="Rework vs Standard steps">
            {reworkData.length === 0 ? (
              <EmptyState message="No WO tracker data for this period" />
            ) : (
              <div style={{ width: '100%', height: CHART_H }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={reworkData} cx="50%" cy="45%" innerRadius={60} outerRadius={90} paddingAngle={3} dataKey="value">
                      {reworkData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* Summary bar — steps per period label */}
      {data && (
        <Panel title="Period summary">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Steps logged',    value: data.totalStepsLogged, color: cBlue   },
              { label: 'Rework steps',    value: data.reworkCount,      color: cAmber  },
              { label: 'QA inspections',  value: data.totalInspections, color: cPurple },
              { label: 'Active holds',    value: data.activeHolds,      color: cRed    },
            ].map(({ label, value, color }) => (
              <div key={label} className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
                <span className="text-[24px] font-mono font-bold tabular-nums" style={{ color }}>{value}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* Bar chart — steps by type */}
      {data && data.totalStepsLogged > 0 && (
        <Panel title="Steps breakdown">
          <div style={{ width: '100%', height: CHART_H }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[
                  { name: 'Standard', value: data.totalStepsLogged - data.reworkCount },
                  { name: 'Rework',   value: data.reworkCount },
                  { name: 'QA Insp.', value: data.totalInspections },
                  { name: 'Approved', value: data.approvedCount },
                  { name: 'Holds',    value: data.activeHolds },
                ]}
                margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--metrics-border))" vertical={false} />
                <XAxis dataKey="name" tick={tickStyle} />
                <YAxis tick={{ ...tickStyle, fill: 'hsl(var(--metrics-text-dim))' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} />
                <Bar dataKey="value" maxBarSize={48} radius={[3, 3, 0, 0]}>
                  {[cBlue, cAmber, cPurple, cGreen, cRed].map((fill, i) => (
                    <Cell key={i} fill={fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      )}
    </div>
  );
}

// ── Timesheet Tab ─────────────────────────────────────────────────────────────
function TimesheetTab({ period, token }: { period: Period; token: string }) {
  const [data, setData]       = useState<TimesheetPivotResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [search, setSearch]   = useState('');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = period ? `?period=${period}` : '';
      const d = await apiFetch<TimesheetPivotResponse>(`/api/timesheet/pivot${qs}`, token);
      setData(d);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [period, token]);

  useEffect(() => {
    load();
    intervalRef.current = setInterval(load, 60_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [load]);

  const filtered = (data?.rows ?? []).filter((r) => {
    const q = search.toLowerCase();
    return !q || r.aircraftNumber.toLowerCase().includes(q) || r.taskNumber.toLowerCase().includes(q);
  });

  const thStyle: React.CSSProperties = {
    padding: '8px 12px',
    textAlign: 'left',
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: 600,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: 'hsl(var(--muted-foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border))',
    whiteSpace: 'nowrap',
  };

  const tdStyle: React.CSSProperties = {
    padding: '7px 12px',
    fontSize: 12,
    fontFamily: 'monospace',
    color: 'hsl(var(--foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
    whiteSpace: 'nowrap',
  };

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="rounded-md px-4 py-2 text-[12px] font-mono"
          style={{ background: 'hsl(var(--portal-status-red) / 0.1)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}>
          {error}
        </div>
      )}

      {/* Totals strip */}
      {data && (
        <div className="flex flex-wrap gap-4">
          {[
            { label: 'Records',     value: data.recordCount,          color: cBlue  },
            { label: 'Standard hrs', value: data.totals.hoursNo.toFixed(2),  color: cGreen },
            { label: 'Rework hrs',  value: data.totals.hoursYes.toFixed(2), color: cAmber },
            { label: 'Grand total', value: data.totals.grandTotal.toFixed(2), color: cPurple },
          ].map(({ label, value, color }) => (
            <div key={label}
              className="rounded-lg px-4 py-2 flex flex-col gap-0.5"
              style={{ background: 'hsl(var(--metrics-surface-raised))', border: '1px solid hsl(var(--metrics-border-raised))' }}>
              <span className="text-[10px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
              <span className="text-[20px] font-mono font-bold tabular-nums" style={{ color }}>{value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Search */}
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filter by Aircraft # or Task #…"
        className="rounded-md px-3 py-2 text-[13px] font-mono outline-none w-full max-w-sm"
        style={{
          background: 'hsl(var(--metrics-select-bg))',
          border: '1px solid hsl(var(--metrics-select-border))',
          color: 'hsl(var(--metrics-select-text))',
        }}
      />

      {loading && !data && <EmptyState message="Loading timesheet pivot…" />}

      {data && filtered.length === 0 && (
        <EmptyState message={search ? 'No rows match your filter' : 'No timesheet data for this period'} />
      )}

      {filtered.length > 0 && (
        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full">
            <thead style={{ background: 'hsl(var(--metrics-surface))' }}>
              <tr>
                <th style={thStyle}>Aircraft #</th>
                <th style={thStyle}>Task #</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Standard hrs</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Rework hrs</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Grand total</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? 'hsl(var(--metrics-surface))' : 'hsl(var(--metrics-surface-raised))' }}>
                  <td style={tdStyle}>{row.aircraftNumber}</td>
                  <td style={tdStyle}>{row.taskNumber}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: cGreen }}>{row.hoursNo.toFixed(2)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: cAmber }}>{row.hoursYes.toFixed(2)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: cBlue, fontWeight: 600 }}>{row.grandTotal.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            {data && (
              <tfoot>
                <tr style={{ background: 'hsl(var(--metrics-surface))' }}>
                  <td colSpan={2} style={{ ...tdStyle, fontWeight: 700, color: 'hsl(var(--muted-foreground))', borderTop: '1px solid hsl(var(--metrics-border))' }}>
                    TOTALS ({filtered.length} rows)
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: cGreen, fontWeight: 700, borderTop: '1px solid hsl(var(--metrics-border))' }}>
                    {filtered.reduce((s, r) => s + r.hoursNo, 0).toFixed(2)}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: cAmber, fontWeight: 700, borderTop: '1px solid hsl(var(--metrics-border))' }}>
                    {filtered.reduce((s, r) => s + r.hoursYes, 0).toFixed(2)}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: cBlue, fontWeight: 700, borderTop: '1px solid hsl(var(--metrics-border))' }}>
                    {filtered.reduce((s, r) => s + r.grandTotal, 0).toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}

// ── QA Tab ────────────────────────────────────────────────────────────────────
function QaTab({ period, token }: { period: Period; token: string }) {
  const [rows, setRows]       = useState<QaRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [search, setSearch]   = useState('');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = period ? `?period=${period}` : '';
      const d = await apiFetch<QaRow[]>(`/api/reports/qa-wo${qs}`, token);
      setRows(d);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [period, token]);

  useEffect(() => {
    load();
    intervalRef.current = setInterval(load, 60_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [load]);

  const filtered = rows.filter((r) => {
    const q = search.toLowerCase();
    return !q
      || (r.workOrderNumber ?? '').toLowerCase().includes(q)
      || (r.inspectorName ?? '').toLowerCase().includes(q)
      || (r.result ?? '').toLowerCase().includes(q);
  });

  const resultColor = (result: string | null) => {
    const r = (result ?? '').toUpperCase();
    if (r === 'APPROVED') return cGreen;
    if (r === 'REJECTED') return cRed;
    return cAmber;
  };

  const thStyle: React.CSSProperties = {
    padding: '8px 12px',
    textAlign: 'left',
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: 600,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: 'hsl(var(--muted-foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border))',
    whiteSpace: 'nowrap',
  };

  const tdStyle: React.CSSProperties = {
    padding: '7px 12px',
    fontSize: 12,
    fontFamily: 'monospace',
    color: 'hsl(var(--foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
    whiteSpace: 'nowrap',
  };

  // Status summary
  const approved = rows.filter(r => (r.result ?? '').toUpperCase() === 'APPROVED').length;
  const rejected = rows.filter(r => (r.result ?? '').toUpperCase() === 'REJECTED').length;
  const pending  = rows.length - approved - rejected;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="rounded-md px-4 py-2 text-[12px] font-mono"
          style={{ background: 'hsl(var(--portal-status-red) / 0.1)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}>
          {error}
        </div>
      )}

      {/* Status strip */}
      {rows.length > 0 && (
        <div className="flex flex-wrap gap-4">
          {[
            { label: 'Total',    value: rows.length, color: cBlue  },
            { label: 'Approved', value: approved,    color: cGreen },
            { label: 'Rejected', value: rejected,    color: cRed   },
            { label: 'Pending',  value: pending,     color: cAmber },
          ].map(({ label, value, color }) => (
            <div key={label}
              className="rounded-lg px-4 py-2 flex flex-col gap-0.5"
              style={{ background: 'hsl(var(--metrics-surface-raised))', border: '1px solid hsl(var(--metrics-border-raised))' }}>
              <span className="text-[10px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
              <span className="text-[20px] font-mono font-bold tabular-nums" style={{ color }}>{value}</span>
            </div>
          ))}
        </div>
      )}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filter by WO #, inspector, or result…"
        className="rounded-md px-3 py-2 text-[13px] font-mono outline-none w-full max-w-sm"
        style={{
          background: 'hsl(var(--metrics-select-bg))',
          border: '1px solid hsl(var(--metrics-select-border))',
          color: 'hsl(var(--metrics-select-text))',
        }}
      />

      {loading && rows.length === 0 && <EmptyState message="Loading QA inspections…" />}
      {!loading && filtered.length === 0 && (
        <EmptyState message={search ? 'No rows match your filter' : 'No QA WO inspections for this period'} />
      )}

      {filtered.length > 0 && (
        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full">
            <thead style={{ background: 'hsl(var(--metrics-surface))' }}>
              <tr>
                <th style={thStyle}>Inspection ID</th>
                <th style={thStyle}>Inspector</th>
                <th style={thStyle}>Stamp</th>
                <th style={thStyle}>WO #</th>
                <th style={thStyle}>Step</th>
                <th style={thStyle}>Result</th>
                <th style={thStyle}>NCR?</th>
                <th style={thStyle}>Date</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => (
                <tr key={row.id} style={{ background: i % 2 === 0 ? 'hsl(var(--metrics-surface))' : 'hsl(var(--metrics-surface-raised))' }}>
                  <td style={{ ...tdStyle, color: cSky }}>{row.inspectionId}</td>
                  <td style={tdStyle}>{row.inspectorName}</td>
                  <td style={{ ...tdStyle, color: 'hsl(var(--muted-foreground))' }}>{row.inspectorStamp}</td>
                  <td style={{ ...tdStyle, color: cTeal }}>{row.workOrderNumber ?? '—'}</td>
                  <td style={tdStyle}>{row.stepNumber ?? '—'}</td>
                  <td style={{ ...tdStyle, color: resultColor(row.result), fontWeight: 600 }}>
                    {row.result ?? 'PENDING'}
                  </td>
                  <td style={{ ...tdStyle, color: row.ncrRequired ? cRed : cGreen }}>
                    {row.ncrRequired ? 'Yes' : 'No'}
                  </td>
                  <td style={{ ...tdStyle, color: 'hsl(var(--muted-foreground))' }}>
                    {row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── WO Tracker Tab ────────────────────────────────────────────────────────────
function WoTrackerTab({ period, token }: { period: Period; token: string }) {
  const [data, setData]       = useState<WoPivotResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = period ? `?period=${period}` : '';
      const d = await apiFetch<WoPivotResponse>(`/api/wo-tracker/pivot${qs}`, token);
      setData(d);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [period, token]);

  useEffect(() => {
    load();
    intervalRef.current = setInterval(load, 60_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [load]);

  const toggleWo = (wo: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(wo)) next.delete(wo); else next.add(wo);
      return next;
    });
  };

  const thStyle: React.CSSProperties = {
    padding: '8px 12px',
    textAlign: 'left',
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: 600,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: 'hsl(var(--muted-foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border))',
    whiteSpace: 'nowrap',
  };

  const tdStyle: React.CSSProperties = {
    padding: '7px 12px',
    fontSize: 12,
    fontFamily: 'monospace',
    color: 'hsl(var(--foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
    whiteSpace: 'nowrap',
  };

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="rounded-md px-4 py-2 text-[12px] font-mono"
          style={{ background: 'hsl(var(--portal-status-red) / 0.1)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}>
          {error}
        </div>
      )}

      {/* Grand total strip */}
      {data && (
        <div className="flex flex-wrap gap-4">
          {[
            { label: 'Work orders',  value: data.wos.length,                  color: cBlue   },
            { label: 'Records',      value: data.recordCount,                  color: cPurple },
            { label: 'Standard hrs', value: data.grandTotalNo.toFixed(2),      color: cGreen  },
            { label: 'Rework hrs',   value: data.grandTotalYes.toFixed(2),     color: cAmber  },
            { label: 'Grand total',  value: data.grandTotal.toFixed(2),        color: cBlue   },
          ].map(({ label, value, color }) => (
            <div key={label}
              className="rounded-lg px-4 py-2 flex flex-col gap-0.5"
              style={{ background: 'hsl(var(--metrics-surface-raised))', border: '1px solid hsl(var(--metrics-border-raised))' }}>
              <span className="text-[10px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
              <span className="text-[20px] font-mono font-bold tabular-nums" style={{ color }}>{value}</span>
            </div>
          ))}
        </div>
      )}

      {loading && !data && <EmptyState message="Loading WO tracker pivot…" />}
      {data && data.wos.length === 0 && <EmptyState message="No WO tracker data for this period" />}

      {data && data.wos.length > 0 && (
        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full">
            <thead style={{ background: 'hsl(var(--metrics-surface))' }}>
              <tr>
                <th style={thStyle}>Work Order</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Standard hrs</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Rework hrs</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Subtotal</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>Steps</th>
              </tr>
            </thead>
            <tbody>
              {data.wos.map((wo, i) => (
                <>
                  {/* WO row */}
                  <tr
                    key={wo.workOrderNumber}
                    onClick={() => toggleWo(wo.workOrderNumber)}
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    style={{ background: i % 2 === 0 ? 'hsl(var(--metrics-surface))' : 'hsl(var(--metrics-surface-raised))' }}>
                    <td style={{ ...tdStyle, color: cTeal, fontWeight: 600 }}>
                      <span className="mr-2 text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {expanded.has(wo.workOrderNumber) ? '▼' : '▶'}
                      </span>
                      {wo.workOrderNumber}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: cGreen }}>{wo.subtotalNo.toFixed(2)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: cAmber }}>{wo.subtotalYes.toFixed(2)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: cBlue, fontWeight: 700 }}>{wo.subtotal.toFixed(2)}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', color: 'hsl(var(--muted-foreground))' }}>{wo.steps.length}</td>
                  </tr>
                  {/* Step rows */}
                  {expanded.has(wo.workOrderNumber) && wo.steps.map((step) => (
                    <tr key={`${wo.workOrderNumber}-${step.stepNumber}`}
                      style={{ background: 'hsl(var(--metrics-surface) / 0.5)' }}>
                      <td style={{ ...tdStyle, paddingLeft: 32, color: 'hsl(var(--muted-foreground))' }}>
                        ↳ Step {step.stepNumber}
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right', color: cGreen, opacity: 0.8 }}>{step.hoursNo.toFixed(4)}</td>
                      <td style={{ ...tdStyle, textAlign: 'right', color: cAmber, opacity: 0.8 }}>{step.hoursYes.toFixed(4)}</td>
                      <td style={{ ...tdStyle, textAlign: 'right', color: cBlue, opacity: 0.8 }}>{step.grandTotal.toFixed(4)}</td>
                      <td style={tdStyle} />
                    </tr>
                  ))}
                </>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: 'hsl(var(--metrics-surface))' }}>
                <td style={{ ...tdStyle, fontWeight: 700, color: 'hsl(var(--muted-foreground))', borderTop: '1px solid hsl(var(--metrics-border))' }}>
                  GRAND TOTAL
                </td>
                <td style={{ ...tdStyle, textAlign: 'right', color: cGreen, fontWeight: 700, borderTop: '1px solid hsl(var(--metrics-border))' }}>
                  {data.grandTotalNo.toFixed(2)}
                </td>
                <td style={{ ...tdStyle, textAlign: 'right', color: cAmber, fontWeight: 700, borderTop: '1px solid hsl(var(--metrics-border))' }}>
                  {data.grandTotalYes.toFixed(2)}
                </td>
                <td style={{ ...tdStyle, textAlign: 'right', color: cBlue, fontWeight: 700, borderTop: '1px solid hsl(var(--metrics-border))' }}>
                  {data.grandTotal.toFixed(2)}
                </td>
                <td style={{ ...tdStyle, borderTop: '1px solid hsl(var(--metrics-border))' }} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Users Tab ─────────────────────────────────────────────────────────────────
function UsersTab({ token }: { token: string }) {
  const [rows, setRows]       = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [search, setSearch]   = useState('');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await apiFetch<UserRow[]>('/api/admin/users', token);
      setRows(d);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
    intervalRef.current = setInterval(load, 60_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [load]);

  const filtered = rows.filter((r) => {
    const q = search.toLowerCase();
    return !q
      || r.username.toLowerCase().includes(q)
      || r.badgeNumber.toLowerCase().includes(q)
      || r.role.toLowerCase().includes(q);
  });

  const roleColor = (role: string) => {
    const r = (role ?? '').toLowerCase();
    if (r === 'admin')   return cRed;
    if (r === 'qa')      return cPurple;
    if (r === 'manager') return cAmber;
    return cBlue;
  };

  const thStyle: React.CSSProperties = {
    padding: '8px 12px',
    textAlign: 'left',
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: 600,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: 'hsl(var(--muted-foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border))',
    whiteSpace: 'nowrap',
  };

  const tdStyle: React.CSSProperties = {
    padding: '7px 12px',
    fontSize: 12,
    fontFamily: 'monospace',
    color: 'hsl(var(--foreground))',
    borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
    whiteSpace: 'nowrap',
  };

  const active  = rows.filter(r => r.active).length;
  const inactive = rows.length - active;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="rounded-md px-4 py-2 text-[12px] font-mono"
          style={{ background: 'hsl(var(--portal-status-red) / 0.1)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}>
          {error}
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-4">
          {[
            { label: 'Total users', value: rows.length, color: cBlue  },
            { label: 'Active',      value: active,      color: cGreen },
            { label: 'Inactive',    value: inactive,    color: cSlate },
          ].map(({ label, value, color }) => (
            <div key={label}
              className="rounded-lg px-4 py-2 flex flex-col gap-0.5"
              style={{ background: 'hsl(var(--metrics-surface-raised))', border: '1px solid hsl(var(--metrics-border-raised))' }}>
              <span className="text-[10px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
              <span className="text-[20px] font-mono font-bold tabular-nums" style={{ color }}>{value}</span>
            </div>
          ))}
        </div>
      )}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filter by username, badge #, or role…"
        className="rounded-md px-3 py-2 text-[13px] font-mono outline-none w-full max-w-sm"
        style={{
          background: 'hsl(var(--metrics-select-bg))',
          border: '1px solid hsl(var(--metrics-select-border))',
          color: 'hsl(var(--metrics-select-text))',
        }}
      />

      {loading && rows.length === 0 && <EmptyState message="Loading users…" />}
      {!loading && filtered.length === 0 && (
        <EmptyState message={search ? 'No users match your filter' : 'No users found'} />
      )}

      {filtered.length > 0 && (
        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full">
            <thead style={{ background: 'hsl(var(--metrics-surface))' }}>
              <tr>
                <th style={thStyle}>Username</th>
                <th style={thStyle}>Badge #</th>
                <th style={thStyle}>Stamp #</th>
                <th style={thStyle}>Role</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Created</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => (
                <tr key={row.id} style={{ background: i % 2 === 0 ? 'hsl(var(--metrics-surface))' : 'hsl(var(--metrics-surface-raised))' }}>
                  <td style={{ ...tdStyle, fontWeight: 600 }}>{row.username}</td>
                  <td style={{ ...tdStyle, color: cSky }}>{row.badgeNumber}</td>
                  <td style={{ ...tdStyle, color: 'hsl(var(--muted-foreground))' }}>{row.stampNumber}</td>
                  <td style={{ ...tdStyle }}>
                    <span
                      className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold"
                      style={{
                        background: `${roleColor(row.role)}22`,
                        color: roleColor(row.role),
                        border: `1px solid ${roleColor(row.role)}44`,
                      }}>
                      {row.role}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <span style={{ color: row.active ? cGreen : cSlate }}>
                      {row.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ ...tdStyle, color: 'hsl(var(--muted-foreground))' }}>
                    {row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Live clock ────────────────────────────────────────────────────────────────
function LiveClock() {
  const [time, setTime] = useState(() => new Date());
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let last = -1;
    function tick() {
      const now = new Date();
      if (now.getSeconds() !== last) {
        last = now.getSeconds();
        setTime(new Date(now));
      }
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current !== null) cancelAnimationFrame(rafRef.current); };
  }, []);

  const hh = String(time.getHours()).padStart(2, '0');
  const mm = String(time.getMinutes()).padStart(2, '0');
  const ss = String(time.getSeconds()).padStart(2, '0');

  return (
    <div className="flex items-center gap-1 shrink-0 select-none" aria-label="Current time">
      <span className="text-[18px] font-mono font-bold tabular-nums tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
        {hh}:{mm}
      </span>
      <span className="text-[13px] font-mono tabular-nums" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
        :{ss}
      </span>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function MroDashboardPage() {
  const navigate   = useNavigate();
  const [authed,   setAuthed]   = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [token,    setToken]    = useState('');
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [period,   setPeriod]   = useState<Period>('monthly');

  useEffect(() => {
    setHydrated(true);
    const t = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY) ?? '';
    if (t) { setToken(t); setAuthed(true); }
  }, []);

  if (!hydrated) return null;

  // ── Auth gate ────────────────────────────────────────────────────────────
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--metrics-bg))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
          <LayoutDashboard size={36} className="mx-auto mb-4" style={{ color: 'hsl(var(--primary))' }} />
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>
            Portal session required to view MRO Dashboard.
          </p>
          <button
            onClick={() => navigate('/')}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Workspace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>MRO Dashboard — ShopTrack 360</title>
        <meta name="description" content="MRO Dashboard — 5-tab dark dashboard for shop operations, QA, WO tracking, and team management." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">MRO Dashboard</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-20 flex items-center justify-between px-6 py-3 gap-4 flex-wrap"
        style={{ background: 'hsl(var(--metrics-header))', borderBottom: '1px solid hsl(var(--metrics-border-header))' }}>

        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-1.5 text-[12px] font-mono transition-colors shrink-0"
          style={{ color: 'hsl(var(--muted-foreground))' }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'hsl(var(--foreground))')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'hsl(var(--muted-foreground))')}>
          <ArrowLeft size={14} />
          {mro_dashboard.header.backLabel}
        </button>

        <div className="flex items-center gap-3">
          <img
            src="/airo-assets/images/logo/horizontal"
            alt="ShopTrack MRO"
            className="h-auto w-auto object-contain"
            style={{ maxHeight: '28px' }}
          />
          <div
            className="w-px self-stretch"
            style={{ background: 'hsl(var(--metrics-border-header))' }}
          />
          <div className="flex flex-col justify-center leading-tight">
            <div className="flex items-baseline gap-2">
              <span className="text-[14px] font-bold" style={{ color: 'hsl(var(--foreground))' }}>
                {mro_dashboard.header.title}
              </span>
              <span className="text-[13px] font-medium" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {mro_dashboard.header.subtitle}
              </span>
            </div>
            <span className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))', opacity: 0.7 }}>
              {mro_dashboard.header.tagline}
            </span>
          </div>
        </div>

        <LiveClock />

        {/* Period selector */}
        <div className="flex items-center gap-1 rounded-lg p-1" style={{ background: 'hsl(var(--metrics-surface))' }}>
          {PERIODS.map((p) => (
            <button
              key={p.value}
              onClick={() => setPeriod(p.value)}
              className="px-3 py-1 rounded-md text-[11px] font-mono transition-all"
              style={
                period === p.value
                  ? { background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }
                  : { background: 'transparent', color: 'hsl(var(--muted-foreground))' }
              }>
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <RefreshCw size={13} className="opacity-30" style={{ color: 'hsl(var(--muted-foreground))' }} />
          <span className="text-[10px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {mro_dashboard.header.pollLabel}
          </span>
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div
        className="flex gap-0 px-4 pt-0 overflow-x-auto"
        style={{ background: 'hsl(var(--metrics-header))', borderBottom: '1px solid hsl(var(--metrics-border-header))' }}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className="flex items-center gap-2 px-5 py-3 text-[13px] font-mono font-medium border-b-2 transition-all shrink-0"
            style={
              activeTab === id
                ? { borderColor: 'hsl(var(--primary))', color: 'hsl(var(--primary))' }
                : { borderColor: 'transparent', color: 'hsl(var(--muted-foreground))' }
            }>
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* ── Content ── */}
      <div className="px-4 py-5 max-w-[1600px] mx-auto">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}>
          {activeTab === 'overview'   && <OverviewTab   period={period} token={token} />}
          {activeTab === 'timesheet'  && <TimesheetTab  period={period} token={token} />}
          {activeTab === 'qa'         && <QaTab         period={period} token={token} />}
          {activeTab === 'wo-tracker' && <WoTrackerTab  period={period} token={token} />}
          {activeTab === 'users'      && <UsersTab      token={token} />}
        </motion.div>
      </div>
    </div>
  );
}
