import React, { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, ComposedChart, Line, Legend,
} from 'recharts';
import { RefreshCw, BarChart2, Users, Grid3X3, Clock, Wrench, AlertTriangle, CheckCircle2, Activity } from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────────────────
interface Kpis {
  totalLogs: number; completed: number; inProgress: number;
  reworkCount: number; reworkRate: number; totalDurationHrs: number;
  finishRate: number; avgHrsPerLog: number;
}
interface SnRow    { sn: string; tasks: number; hours: number; rework: number; }
interface TaskRow  { task: string; logs: number; rework: number; hours: number; }
interface TechRow  { name: string; logs: number; hours: number; rework: number; completed: number; }
interface QaBkd    { pending: number; approved: number; rejected: number; }
interface TrendRow { date: string; logs: number; hours: number; rework: number; }
interface GridRow  {
  id: number; name: string | null; stampNumber: string | null;
  aircraftNumber: string | null; taskNumber: string | null; workOrder: string | null;
  rework: number; status: string | null; qaStatus: string | null;
  totalHours: string | null; dateTimeIn: string | null; dateTimeOut: string | null;
}
interface DashData {
  kpis: Kpis; durationBySn: SnRow[]; topTasks: TaskRow[];
  techBreakdown: TechRow[]; qaBreakdown: QaBkd; dailyTrend: TrendRow[];
  rows: GridRow[]; uniqueSns: string[]; productLines: string[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmtHrs(h: number) {
  const hrs = Math.floor(h);
  const mins = Math.round((h - hrs) * 60);
  if (hrs === 0) return `${mins}m`;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}
function fmtDt(s: string | null) {
  if (!s) return '—';
  return new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

const PERIODS = [
  { id: 'daily',       label: 'Today' },
  { id: 'last7',       label: 'Last 7d' },
  { id: 'weekly',      label: 'This Week' },
  { id: 'cum-monthly', label: 'Cum Monthly' },
  { id: 'cum-yearly',  label: 'Cum Yearly' },
  { id: '',            label: 'All Time' },
] as const;

// ── Loading skeleton ──────────────────────────────────────────────────────────
function LoadingRow() {
  return (
    <div className="flex items-center justify-center py-16">
      <span className="text-[10px] font-mono animate-pulse" style={{ color: 'hsl(var(--muted-foreground))' }}>
        Loading timesheet data…
      </span>
    </div>
  );
}

// ── KPI card ──────────────────────────────────────────────────────────────────
function KpiCard({ label, value, sub, color, Icon }: {
  label: string; value: string | number; sub?: string;
  color?: string; Icon?: React.ElementType;
}) {
  const c = color ?? 'hsl(var(--primary))';
  return (
    <div className="flex flex-col gap-1 p-3 rounded-md"
      style={{ background: 'hsl(var(--card))', border: `1px solid ${c}22` }}>
      <div className="flex items-center gap-1.5">
        {Icon && <Icon size={10} style={{ color: c }} />}
        <span className="text-[8px] font-mono uppercase tracking-[0.15em] font-semibold"
          style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
      </div>
      <span className="text-[22px] font-bold leading-none" style={{ color: c }}>{value}</span>
      {sub && <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>}
    </div>
  );
}

// ── Horizontal bar row ────────────────────────────────────────────────────────
function HBar({ label, value, max, reworkPct, sub, badge }: {
  label: string; value: number; max: number; reworkPct?: number; sub?: string; badge?: string;
}) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div className="mb-2.5">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[9px] font-mono font-semibold truncate max-w-[140px]"
          style={{ color: 'hsl(var(--foreground))' }}>{label}</span>
        {badge && (
          <span className="text-[7px] font-mono px-1 py-0.5 rounded-sm shrink-0"
            style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }}>{badge}</span>
        )}
        <span className="ml-auto text-[8px] font-mono shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>
      </div>
      <div className="relative h-[5px] rounded-full overflow-hidden" style={{ background: 'hsl(var(--muted))' }}>
        <div className="absolute left-0 top-0 h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, background: 'hsl(var(--primary))' }} />
        {reworkPct != null && reworkPct > 0 && (
          <div className="absolute left-0 top-0 h-full rounded-full"
            style={{ width: `${Math.min(reworkPct, pct)}%`, background: 'hsl(var(--destructive) / 0.75)' }} />
        )}
      </div>
    </div>
  );
}

// ── Tooltip ───────────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md px-3 py-2 text-[9px] font-mono"
      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}>
      <p className="font-bold mb-1" style={{ color: 'hsl(var(--primary))' }}>{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }}>{p.name}: {typeof p.value === 'number' && p.value < 10 ? p.value.toFixed(2) : p.value}</p>
      ))}
    </div>
  );
}

// ── Status badge ──────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string | null }) {
  const s = (status ?? '').toUpperCase();
  const cfg =
    s === 'COMPLETE'    ? { bg: 'hsl(var(--success) / 0.15)',     text: 'hsl(var(--success))',     label: 'Complete' } :
    s === 'IN PROGRESS' ? { bg: 'hsl(var(--warning) / 0.15)',     text: 'hsl(var(--warning))',     label: 'In Progress' } :
                          { bg: 'hsl(var(--muted-foreground) / 0.1)', text: 'hsl(var(--muted-foreground))', label: status ?? '—' };
  return (
    <span className="text-[7px] font-mono px-1.5 py-0.5 rounded-sm"
      style={{ background: cfg.bg, color: cfg.text }}>{cfg.label}</span>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function TimesheetDashboardPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'analytics' | 'technicians' | 'grid'>('analytics');
  const [period, setPeriod]       = useState('cum-monthly');
  const [lineFilter, setLineFilter] = useState('');
  const [snFilter, setSnFilter]   = useState('');
  const [searchText, setSearchText] = useState('');
  const [data, setData]           = useState<DashData | null>(null);
  const [loading, setLoading]     = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchData = useCallback(async () => {
    const params = new URLSearchParams();
    if (period)     params.set('period', period);
    if (lineFilter) params.set('line', lineFilter);
    if (snFilter)   params.set('sn', snFilter);
    try {
      const res = await fetch(`/api/reports/timesheet-dashboard?${params}`);
      if (res.ok) {
        setData(await res.json() as DashData);
        setLastUpdated(new Date());
      }
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  }, [period, lineFilter, snFilter]);

  useEffect(() => {
    setLoading(true);
    fetchData();
    const id = setInterval(fetchData, 60_000);
    return () => clearInterval(id);
  }, [fetchData]);

  const kpis = data?.kpis;
  const maxSnHours  = (data?.durationBySn ?? []).reduce((m, r) => Math.max(m, r.hours), 0);
  const maxTaskLogs = (data?.topTasks ?? []).reduce((m, r) => Math.max(m, r.logs), 0);
  const maxTechHrs  = (data?.techBreakdown ?? []).reduce((m, r) => Math.max(m, r.hours), 0);

  // Client-side S/N + search filter on grid rows
  const gridRows = (data?.rows ?? []).filter((r) => {
    // S/N filter is applied server-side; only search text is client-side
    if (searchText) {
      const q = searchText.toLowerCase();
      const hay = [r.name, r.taskNumber, r.workOrder, r.aircraftNumber, r.stampNumber]
        .map((v) => (v ?? '').toLowerCase()).join(' ');
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const hasFilter = !!(snFilter || lineFilter || searchText);
  const clearAll  = () => { setSnFilter(''); setLineFilter(''); setSearchText(''); };

  return (
    <div className="flex flex-col h-screen overflow-hidden"
      style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>Task Timesheet Dashboard - ShopTrack 360</title>
        <meta name="description" content="Live task timesheet analytics — hours by employee, task distribution, rework rates, and time trends for ShopTrack 360 MRO operations." />
      </Helmet>
      <h1 style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 }}>
        Task Timesheet Dashboard
      </h1>

      {/* ── Header ── */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <div className="flex items-center gap-2">
          <button onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="text-[9px] font-mono transition-colors hover:opacity-70"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', cursor: 'pointer' }}>
            ← Workspace
          </button>
          <span style={{ color: 'hsl(var(--border))', opacity: 0.4 }}>|</span>
          <span className="text-[13px] font-bold" style={{ color: 'hsl(var(--foreground))' }}>
            Task Timesheet Dashboard
          </span>
          {data && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded"
              style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
              {data.kpis.totalLogs} Logs
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>
            ● Live Sync{lastUpdated ? ` · ${lastUpdated.toLocaleTimeString()}` : ''}
          </span>
          <button onClick={() => { setLoading(true); fetchData(); }}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded transition-colors"
            style={{ background: 'hsl(var(--card))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
            <RefreshCw size={11} />
            Refresh
          </button>
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-2 pb-2 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
        <div className="flex items-center rounded-md overflow-hidden"
          style={{ border: '1px solid hsl(var(--primary) / 0.25)', background: 'hsl(var(--card))' }}>
          {([
            { id: 'analytics',   label: 'Analytics & Trends', Icon: BarChart2 },
            { id: 'technicians', label: 'Technician View',    Icon: Users },
            { id: 'grid',        label: 'Data Grid',          Icon: Grid3X3 },
          ] as const).map(({ id, label, Icon }, idx) => (
            <button key={id} type="button" onClick={() => setActiveTab(id)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold transition-colors"
              style={{
                background: activeTab === id ? 'hsl(var(--primary))' : 'transparent',
                color: activeTab === id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                borderRight: idx < 2 ? '1px solid hsl(var(--primary) / 0.2)' : 'none',
                letterSpacing: '0.01em',
              }}>
              <Icon size={12} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Filter bar ── */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--primary) / 0.08)', background: 'hsl(var(--card) / 0.4)' }}>
        {/* Period pills */}
        <div className="flex items-center gap-1 flex-wrap">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" onClick={() => setPeriod(p.id)}
              className="text-[9px] font-mono px-2 py-1 rounded-sm transition-colors"
              style={{
                background: period === p.id ? 'hsl(var(--primary))' : 'hsl(var(--card))',
                color: period === p.id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                border: `1px solid ${period === p.id ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.2)'}`,
              }}>
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ width: 1, height: 16, background: 'hsl(var(--primary) / 0.2)' }} />
        {/* S/N filter */}
        <select value={snFilter} onChange={(e) => setSnFilter(e.target.value)}
          className="text-[9px] font-mono px-2 py-1 rounded-sm outline-none"
          style={{ background: snFilter ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--card))', color: snFilter ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))', border: `1px solid ${snFilter ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary) / 0.2)'}` }}>
          <option value="">All Aircraft</option>
          {(data?.uniqueSns ?? []).map((sn) => <option key={sn} value={sn}>{sn}</option>)}
        </select>
        {/* Product line filter */}
        {(data?.productLines ?? []).length > 0 && (
          <select value={lineFilter} onChange={(e) => setLineFilter(e.target.value)}
            className="text-[9px] font-mono px-2 py-1 rounded-sm outline-none"
            style={{ background: lineFilter ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--card))', color: lineFilter ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))', border: `1px solid ${lineFilter ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary) / 0.2)'}` }}>
            <option value="">All Product Lines</option>
            {(data?.productLines ?? []).map((l) => <option key={l} value={l ?? ''}>{l}</option>)}
          </select>
        )}
        {/* Search (grid tab) */}
        {activeTab === 'grid' && (
          <div className="relative flex items-center">
            <svg className="absolute left-2 w-3 h-3 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
            </svg>
            <input type="text" value={searchText} onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search name, task, WO…"
              className="text-[9px] font-mono pl-6 pr-2 py-1 rounded-sm outline-none"
              style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))', width: '180px' }} />
          </div>
        )}
        {hasFilter && (
          <button type="button" onClick={clearAll}
            className="text-[9px] font-mono px-2 py-1 rounded-sm transition-colors"
            style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
            Clear
          </button>
        )}
      </div>

      {/* ── Body ── */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {loading && !data ? <LoadingRow /> : data && (
          <>
            {/* ══ ANALYTICS TAB ══ */}
            {activeTab === 'analytics' && (
              <div className="flex flex-col gap-4">

                {/* KPI strip */}
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
                  <KpiCard label="Total Logs"    value={kpis!.totalLogs}                       Icon={Activity}      color="hsl(var(--primary))" />
                  <KpiCard label="Total Hours"   value={fmtHrs(kpis!.totalDurationHrs)}        Icon={Clock}         color="hsl(var(--info))"    sub={`${kpis!.totalDurationHrs.toFixed(2)}h`} />
                  <KpiCard label="Completed"     value={kpis!.completed}                       Icon={CheckCircle2}  color="hsl(var(--success))" sub={`${kpis!.finishRate}% rate`} />
                  <KpiCard label="In Progress"   value={kpis!.inProgress}                      Icon={Wrench}        color="hsl(var(--warning))" />
                  <KpiCard label="Rework"        value={kpis!.reworkCount}                     Icon={AlertTriangle} color="hsl(var(--destructive))" sub={`${kpis!.reworkRate}% rate`} />
                  <KpiCard label="Avg Hrs/Log"   value={fmtHrs(kpis!.avgHrsPerLog)}            Icon={Clock}         color="hsl(var(--secondary))" />
                  <KpiCard label="QA Approved"   value={data.qaBreakdown.approved}             Icon={CheckCircle2}  color="hsl(var(--success))" sub={`${data.qaBreakdown.pending} pending`} />
                  <KpiCard label="QA Rejected"   value={data.qaBreakdown.rejected}             Icon={AlertTriangle} color="hsl(var(--destructive))" />
                </div>

                {/* Daily trend chart */}
                <div className="p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                  <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold mb-3"
                    style={{ color: 'hsl(var(--primary))' }}>Daily Activity Trend</p>
                  {data.dailyTrend.length === 0
                    ? <p className="text-[10px] font-mono py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No trend data for this period.</p>
                    : (
                      <ResponsiveContainer width="100%" height={160}>
                        <ComposedChart data={data.dailyTrend} margin={{ left: 8, right: 8, top: 4, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--primary) / 0.08)" />
                          <XAxis dataKey="date" tick={{ fontSize: 8, fontFamily: 'monospace', fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                          <YAxis yAxisId="left"  tick={{ fontSize: 8, fontFamily: 'monospace', fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                          <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 8, fontFamily: 'monospace', fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                          <Tooltip content={<ChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: 9, fontFamily: 'monospace' }} />
                          <Area yAxisId="left" type="monotone" dataKey="logs" name="Logs" fill="hsl(var(--primary) / 0.15)" stroke="hsl(var(--primary))" strokeWidth={2} />
                          <Bar  yAxisId="left" dataKey="rework" name="Rework" fill="hsl(var(--destructive) / 0.75)" radius={[2,2,0,0]} barSize={8} />
                          <Line yAxisId="right" type="monotone" dataKey="hours" name="Hours" stroke="hsl(var(--success))" strokeWidth={1.5} dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    )
                  }
                </div>

                {/* Two-column: S/N bars + Task distribution */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

                  {/* Duration by Aircraft S/N */}
                  <div className="p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                    <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold mb-3"
                      style={{ color: 'hsl(var(--primary))' }}>Hours by Aircraft S/N</p>
                    {data.durationBySn.length === 0
                      ? <p className="text-[10px] font-mono py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No data.</p>
                      : data.durationBySn.map((r) => (
                        <HBar key={r.sn} label={`S/N ${r.sn}`}
                          value={r.hours} max={maxSnHours}
                          reworkPct={maxSnHours > 0 ? (r.rework / r.tasks) * r.hours / maxSnHours * 100 : 0}
                          badge={r.rework > 0 ? `${r.rework} rework` : undefined}
                          sub={`${fmtHrs(r.hours)} · ${r.tasks} tasks`} />
                      ))
                    }
                  </div>

                  {/* Top tasks */}
                  <div className="p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold"
                        style={{ color: 'hsl(var(--primary))' }}>Top Tasks by Log Count</p>
                      <div className="flex items-center gap-3">
                        <span className="text-[8px] font-mono flex items-center gap-1" style={{ color: 'hsl(var(--primary))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: 'hsl(var(--primary))' }} /> Logs
                        </span>
                        <span className="text-[8px] font-mono flex items-center gap-1" style={{ color: 'hsl(var(--destructive))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: 'hsl(var(--destructive) / 0.75)' }} /> Rework
                        </span>
                      </div>
                    </div>
                    {data.topTasks.length === 0
                      ? <p className="text-[10px] font-mono py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No data.</p>
                      : data.topTasks.map((r) => (
                        <HBar key={r.task} label={r.task}
                          value={r.logs} max={maxTaskLogs}
                          reworkPct={maxTaskLogs > 0 ? (r.rework / maxTaskLogs) * 100 : 0}
                          badge={r.rework > 0 ? `${r.rework} rework` : undefined}
                          sub={`${r.logs} logs · ${fmtHrs(r.hours)}`} />
                      ))
                    }
                  </div>
                </div>

                {/* QA status bar */}
                <div className="p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                  <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold mb-3"
                    style={{ color: 'hsl(var(--portal-status-green))' }}>QA Sign-Off Status</p>
                  <div className="grid grid-cols-3 gap-3 mb-3">
                    {[
                      { label: 'Pending QA',   value: data.qaBreakdown.pending,  color: 'hsl(var(--warning))' },
                      { label: 'Approved',      value: data.qaBreakdown.approved, color: 'hsl(var(--success))' },
                      { label: 'Rejected',      value: data.qaBreakdown.rejected, color: 'hsl(var(--destructive))' },
                    ].map((item) => (
                      <div key={item.label} className="flex flex-col items-center gap-1 p-2 rounded-md"
                        style={{ background: 'hsl(var(--muted) / 0.5)' }}>
                        <span className="text-[20px] font-bold" style={{ color: item.color }}>{item.value}</span>
                        <span className="text-[8px] font-mono uppercase tracking-[0.1em]" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.label}</span>
                      </div>
                    ))}
                  </div>
                  {/* Rework rate bar */}
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Rework Rate</span>
                      <span className="text-[8px] font-mono font-bold"
                        style={{ color: kpis!.reworkRate > 20 ? 'hsl(var(--destructive))' : 'hsl(var(--warning))' }}>
                        {kpis!.reworkRate}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full overflow-hidden" style={{ background: 'hsl(var(--muted))' }}>
                      <div className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(kpis!.reworkRate, 100)}%`, background: kpis!.reworkRate > 20 ? 'hsl(var(--destructive))' : 'hsl(var(--warning))' }} />
                    </div>
                    <div className="flex justify-between mt-1">
                      <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>0%</span>
                      <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Target &lt;15%</span>
                      <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>100%</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ══ TECHNICIANS TAB ══ */}
            {activeTab === 'technicians' && (
              <div className="flex flex-col gap-4">
                {/* Recharts horizontal bar */}
                <div className="p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                  <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold mb-3"
                    style={{ color: 'hsl(var(--primary))' }}>Hours by Technician</p>
                  {data.techBreakdown.length === 0
                    ? <p className="text-[10px] font-mono py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No data for this period.</p>
                    : (
                      <ResponsiveContainer width="100%" height={Math.max(160, data.techBreakdown.length * 34)}>
                        <BarChart data={data.techBreakdown} layout="vertical"
                          margin={{ left: 8, right: 16, top: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--primary) / 0.08)" horizontal={false} />
                          <XAxis type="number" tick={{ fontSize: 8, fontFamily: 'monospace', fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                          <YAxis type="category" dataKey="name" width={90}
                            tick={{ fontSize: 9, fontFamily: 'monospace', fill: 'hsl(var(--foreground))' }} axisLine={false} tickLine={false} />
                          <Tooltip content={<ChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: 9, fontFamily: 'monospace' }} />
                          <Bar dataKey="hours"  name="Hours"  fill="hsl(var(--primary))"        radius={[0,3,3,0]} barSize={12} />
                          <Bar dataKey="rework" name="Rework" fill="hsl(var(--destructive) / 0.75)" radius={[0,3,3,0]} barSize={12} />
                        </BarChart>
                      </ResponsiveContainer>
                    )
                  }
                </div>

                {/* Tech cards grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {data.techBreakdown.map((t) => {
                    const reworkPct = t.logs > 0 ? Math.round((t.rework / t.logs) * 100) : 0;
                    const completePct = t.logs > 0 ? Math.round((t.completed / t.logs) * 100) : 0;
                    return (
                      <div key={t.name} className="flex flex-col gap-2 p-3 rounded-md"
                        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{t.name}</p>
                            <p className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{t.logs} logs · {fmtHrs(t.hours)}</p>
                          </div>
                          <span className="text-[8px] font-mono px-1.5 py-0.5 rounded-sm shrink-0"
                            style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
                            {fmtHrs(t.hours)}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { label: 'Complete', value: t.completed, color: 'hsl(var(--success))' },
                            { label: 'Rework',   value: t.rework,    color: 'hsl(var(--destructive))' },
                            { label: 'Total',    value: t.logs,      color: 'hsl(var(--primary))' },
                          ].map((item) => (
                            <div key={item.label} className="text-center">
                              <p className="text-[14px] font-bold" style={{ color: item.color }}>{item.value}</p>
                              <p className="text-[7px] font-mono uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.label}</p>
                            </div>
                          ))}
                        </div>
                        {/* Completion bar */}
                        <div>
                          <div className="flex justify-between mb-0.5">
                            <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Completion</span>
                            <span className="text-[7px] font-mono font-bold" style={{ color: 'hsl(var(--success))' }}>{completePct}%</span>
                          </div>
                          <div className="h-1 rounded-full overflow-hidden" style={{ background: 'hsl(var(--muted))' }}>
                            <div className="h-full rounded-full" style={{ width: `${completePct}%`, background: 'hsl(var(--success))' }} />
                          </div>
                        </div>
                        {reworkPct > 0 && (
                          <div>
                            <div className="flex justify-between mb-0.5">
                              <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Rework Rate</span>
                              <span className="text-[7px] font-mono font-bold" style={{ color: 'hsl(var(--destructive))' }}>{reworkPct}%</span>
                            </div>
                            <div className="h-1 rounded-full overflow-hidden" style={{ background: 'hsl(var(--muted))' }}>
                              <div className="h-full rounded-full" style={{ width: `${reworkPct}%`, background: 'hsl(var(--destructive))' }} />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ══ DATA GRID TAB ══ */}
            {activeTab === 'grid' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold"
                    style={{ color: 'hsl(var(--primary))' }}>
                    Timesheet Log ({gridRows.length} records)
                  </p>
                </div>
                {gridRows.length === 0
                  ? <p className="text-[10px] font-mono py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No records match the current filters.</p>
                  : (
                    <div className="rounded-md overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.15)' }}>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[9px] font-mono" style={{ borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background: 'hsl(var(--muted) / 0.6)', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
                              {['Technician', 'Stamp', 'Aircraft', 'Task #', 'Work Order', 'Clock In', 'Clock Out', 'Hours', 'Status', 'QA', 'Rework'].map((h) => (
                                <th key={h} className="px-2 py-2 text-left font-semibold uppercase tracking-[0.1em]"
                                  style={{ color: 'hsl(var(--muted-foreground))', whiteSpace: 'nowrap' }}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {gridRows.map((r, i) => (
                              <tr key={r.id}
                                style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--muted) / 0.2)', borderBottom: '1px solid hsl(var(--primary) / 0.06)' }}>
                                <td className="px-2 py-1.5 font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{r.name ?? '—'}</td>
                                <td className="px-2 py-1.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.stampNumber ?? '—'}</td>
                                <td className="px-2 py-1.5" style={{ color: 'hsl(var(--primary))' }}>{(r.aircraftNumber ?? '—').replace(/^S\/N\s*/i, '')}</td>
                                <td className="px-2 py-1.5" style={{ color: 'hsl(var(--foreground))' }}>{r.taskNumber ?? '—'}</td>
                                <td className="px-2 py-1.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{r.workOrder ?? '—'}</td>
                                <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{fmtDt(r.dateTimeIn)}</td>
                                <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{fmtDt(r.dateTimeOut)}</td>
                                <td className="px-2 py-1.5 font-bold" style={{ color: 'hsl(var(--info))' }}>
                                  {r.totalHours ? fmtHrs(Number(r.totalHours)) : '—'}
                                </td>
                                <td className="px-2 py-1.5"><StatusBadge status={r.status} /></td>
                                <td className="px-2 py-1.5">
                                  {r.qaStatus === 'APPROVED'   && <span className="text-[7px] font-mono px-1 py-0.5 rounded-sm" style={{ background: 'hsl(var(--success) / 0.15)', color: 'hsl(var(--success))' }}>Approved</span>}
                                  {r.qaStatus === 'PENDING_QA' && <span className="text-[7px] font-mono px-1 py-0.5 rounded-sm" style={{ background: 'hsl(var(--warning) / 0.15)', color: 'hsl(var(--warning))' }}>Pending</span>}
                                  {r.qaStatus === 'REJECTED'   && <span className="text-[7px] font-mono px-1 py-0.5 rounded-sm" style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }}>Rejected</span>}
                                  {!r.qaStatus && <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}
                                </td>
                                <td className="px-2 py-1.5">
                                  {r.rework === 1
                                    ? <span className="text-[7px] font-mono px-1 py-0.5 rounded-sm" style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }}>Rework</span>
                                    : <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )
                }
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Footer ── */}
      <div className="shrink-0 px-4 py-1.5 flex items-center justify-between"
        style={{ borderTop: '1px solid hsl(var(--primary) / 0.08)', background: 'hsl(var(--card) / 0.4)' }}>
        <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Auto-refreshes every 60s · task_timesheets · <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}<span style={{ color: 'hsl(var(--accent))' }}>360</span> v3.4.0
        </span>
        <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {data ? `${data.kpis.totalLogs} logs · ${data.uniqueSns.length} aircraft` : ''}
        </span>
      </div>
    </div>
  );
}
