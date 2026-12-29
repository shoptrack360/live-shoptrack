/**
 * /gdash — G-Dash Overhead Monitor
 *
 * Full-width self-contained dark dashboard purpose-built for shop floor
 * overhead monitors and demo displays.
 *
 * Data sources (all polled every 60 s via useGDash):
 *   • /api/metrics/summary        — productivity, tasks, NCR, hours, inventory
 *   • /api/timesheet/tech-log     — today's task timesheet entries
 *   • /api/reports/ncr-log        — open NCR log
 *   • /api/reports/qa-ncr         — QA-raised NCR reports
 *   • /api/reports/qa-activities  — QA live data (daily)
 *   • /api/reports/rec-ncr        — receiving NCR log (daily)
 *   • /api/admin/tooling-certs    — tooling certification status
 *
 * Layout: full-width, no max-w cap. Panels arranged in a responsive grid
 * designed to fill a 1080p/4K monitor without scrolling.
 *
 * Auth: same portal session token as Pulse-Dash (/metrics).
 * Pulse-Dash is NOT modified.
 */
import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie, Legend,
  AreaChart, Area, LabelList,
} from 'recharts';
import {
  ArrowLeft, RefreshCw, LayoutDashboard, AlertTriangle,
  CheckCircle2, Clock, Search, Activity,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useGDash } from '@/hooks/useGDash';
import type { ToolingCertRow, TeamTaskStatusRow } from '@/hooks/useGDash';
import { useRedTaggedTools } from '@/hooks/useRedTaggedTools';
import type { AircraftMetric } from '@/hooks/useMetrics';
import { gdash } from 'virtual:content';
import { NcrLollipopChart } from '@/components/NcrLollipopChart';

const SESSION_TOKEN_KEY = 'lst_portal_token';

// ── Colour tokens ─────────────────────────────────────────────────────────────
const chartGreen     = 'hsl(var(--portal-status-green))';
const chartAmber     = 'hsl(var(--portal-status-amber))';
const chartRed       = 'hsl(var(--portal-status-red))';
const chartBlue      = 'hsl(var(--portal-status-blue))';
const chartLightBlue = 'hsl(var(--metrics-chart-sky))';
const chartPurple    = 'hsl(var(--metrics-chart-purple))';
const chartTeal      = 'hsl(var(--metrics-chart-teal))';
const chartSlate     = 'hsl(var(--metrics-text-dim))';
const chartOrange    = 'hsl(var(--metrics-chart-orange))';

// ── NCR step colours ──────────────────────────────────────────────────────────
const NCR_STEPS: { key: string; color: string }[] = [
  { key: 'Description', color: chartRed       },
  { key: 'Mfg Eng',     color: chartOrange    },
  { key: 'MRB Eng',     color: chartAmber     },
  { key: 'Mfg Plan',    color: chartTeal      },
  { key: 'Correction',  color: chartPurple    },
  { key: 'QA Appr',     color: chartGreen     },
];


// ── Tooltip helpers ───────────────────────────────────────────────────────────
function makeTooltipStyle(): React.CSSProperties {
  return {
    backgroundColor: 'hsl(var(--metrics-surface))',
    border: '1px solid hsl(var(--metrics-border))',
    borderRadius: '6px',
    color: 'hsl(var(--foreground))',
    fontSize: '12px',
    fontFamily: 'monospace',
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any


// ── Shared panel card ─────────────────────────────────────────────────────────
function Panel({ titleNode, children, className = '' }: { titleNode: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-xl p-5 flex flex-col gap-3 ${className}`}
      style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
      <p className="text-[11px] font-mono tracking-[0.14em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {titleNode}
      </p>
      {children}
    </div>
  );
}

// ── KPI pill ──────────────────────────────────────────────────────────────────
function KpiPill({ labelNode, value, colorVar }: { labelNode: React.ReactNode; value: string | number; colorVar: string }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-lg px-4 py-3 min-w-[88px]"
      style={{ background: `hsl(var(${colorVar}) / 0.1)`, border: `1px solid hsl(var(${colorVar}) / 0.3)` }}>
      <span className="text-[22px] font-mono font-bold tabular-nums" style={{ color: `hsl(var(${colorVar}))` }}>{value}</span>
      <span className="text-[10px] font-mono tracking-[0.1em] uppercase mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{labelNode}</span>
    </div>
  );
}

// ── Delivery card ─────────────────────────────────────────────────────────────
function DeliveryCard({ metric }: { metric: AircraftMetric }) {
  const total = metric.tasksCompleted + metric.tasksInProgress + metric.tasksNotStarted;
  const pct   = total > 0 ? Math.round((metric.tasksCompleted / total) * 100) : 0;
  const barColor = pct >= 80 ? '--portal-status-green' : pct >= 50 ? '--portal-status-amber' : '--portal-status-red';
  return (
    <div
      className="rounded-lg p-4 flex flex-col gap-2"
      style={{ background: 'hsl(var(--metrics-surface-raised))', border: '1px solid hsl(var(--metrics-border-raised))' }}>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>S/N {metric.sn}</span>
        <span className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{metric.promiseDelivery}</span>
      </div>
      <div className="w-full h-2 rounded-full" style={{ background: 'hsl(var(--metrics-bar-bg))' }}>
        <div className="h-2 rounded-full transition-all" style={{ width: `${pct}%`, background: `hsl(var(${barColor}))` }} />
      </div>
      <div className="flex items-center gap-3 flex-wrap text-[11px] font-mono">
        <span style={{ color: 'hsl(var(--portal-status-green))' }}><CheckCircle2 size={10} className="inline mr-0.5" />{metric.tasksCompleted} done</span>
        <span style={{ color: 'hsl(var(--portal-status-amber))' }}><Clock size={10} className="inline mr-0.5" />{metric.tasksInProgress} active</span>
        <span style={{ color: 'hsl(var(--portal-status-red))' }}><AlertTriangle size={10} className="inline mr-0.5" />{metric.ncrCount} NCRs</span>
        <span className="ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>{metric.productivity.toFixed(1)}% prod</span>
      </div>
    </div>
  );
}

// ── Productivity half-donut gauge ─────────────────────────────────────────────
function ProductivityGauge({ actual, target, tasksDone, totalTasks, snsActive }: {
  actual: number; target: number; tasksDone: number; totalTasks: number; snsActive: number;
}) {
  const W = 240; const H = 130;
  const cx = W / 2; const cy = H - 4;
  const Ro = 104; const Ri = 74;
  const Rn = 86; const Rto = Ro + 7; const Rti = Ri - 7;

  function valToRad(v: number) { return Math.PI - (Math.PI * Math.min(Math.max(v, 0), 100)) / 100; }
  function polarXY(r: number, rad: number) { return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) }; }
  function arcPath(r: number, s: number, e: number) {
    const sp = polarXY(r, s); const ep = polarXY(r, e);
    return `M ${sp.x} ${sp.y} A ${r} ${r} 0 ${e - s > Math.PI ? 1 : 0} 0 ${ep.x} ${ep.y}`;
  }
  function bandPath(r1: number, r2: number, s: number, e: number) {
    const s1 = polarXY(r1, s); const e1 = polarXY(r1, e);
    const s2 = polarXY(r2, s); const e2 = polarXY(r2, e);
    const lg = e - s > Math.PI ? 1 : 0;
    return `M ${s1.x} ${s1.y} A ${r1} ${r1} 0 ${lg} 0 ${e1.x} ${e1.y} L ${e2.x} ${e2.y} A ${r2} ${r2} 0 ${lg} 1 ${s2.x} ${s2.y} Z`;
  }

  const t75 = valToRad(75); const tTgt = valToRad(target);
  const t100 = valToRad(100); const t0 = valToRad(0);
  const nRad = valToRad(actual);
  const nTip = polarXY(Rn, nRad);
  const nB1  = polarXY(7, nRad + Math.PI / 2);
  const nB2  = polarXY(7, nRad - Math.PI / 2);
  const tOuter = polarXY(Rto, tTgt); const tInner = polarXY(Rti, tTgt);
  const labelColor = actual >= target ? chartGreen : actual >= 75 ? chartAmber : chartRed;

  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible' }}>
        <path d={bandPath(Ro, Ri, t75, t0)}   fill={chartRed}   opacity={0.85} />
        <path d={bandPath(Ro, Ri, tTgt, t75)} fill={chartAmber} opacity={0.85} />
        <path d={bandPath(Ro, Ri, t100, tTgt)} fill={chartGreen} opacity={0.85} />
        <path d={arcPath(Ro, t0, t100)} fill="none" stroke="hsl(var(--metrics-border))" strokeWidth={0.5} />
        <path d={arcPath(Ri, t0, t100)} fill="none" stroke="hsl(var(--metrics-border))" strokeWidth={0.5} />
        <line x1={tInner.x} y1={tInner.y} x2={tOuter.x} y2={tOuter.y} stroke="hsl(var(--foreground))" strokeWidth={2.5} strokeLinecap="round" />
        <polygon points={`${nTip.x},${nTip.y} ${nB1.x},${nB1.y} ${nB2.x},${nB2.y}`} fill="hsl(var(--foreground))" opacity={0.9} />
        <circle cx={cx} cy={cy} r={6} fill="hsl(var(--metrics-surface))" stroke="hsl(var(--foreground))" strokeWidth={1.5} />
        <text x={cx - Ro - 4} y={cy - 4} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="hsl(var(--metrics-text-mid))">0</text>
        <text x={cx + Ro + 4} y={cy - 4} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="hsl(var(--metrics-text-mid))">100</text>
        <text x={tOuter.x + (tOuter.x > cx ? 7 : -7)} y={Math.max(tOuter.y - 3, 12)} textAnchor={tOuter.x > cx ? 'start' : 'end'} fontSize={10} fontFamily="monospace" fill="hsl(var(--foreground))">{target}%</text>
      </svg>
      <div className="mt-10 grid grid-cols-4 gap-x-10 gap-y-0 text-[12px] font-mono w-full px-0">
        <div className="flex flex-col items-center gap-1">
          <span style={{ color: 'hsl(var(--metrics-text-mid))' }}>Actual</span>
          <span style={{ color: labelColor }} className="text-[20px] font-bold tabular-nums leading-none">{actual.toFixed(1)}%</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <span style={{ color: 'hsl(var(--metrics-text-mid))' }}>Target</span>
          <span style={{ color: 'hsl(var(--foreground))' }} className="text-[20px] font-bold tabular-nums leading-none">{target}%</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <span style={{ color: 'hsl(var(--metrics-text-mid))' }}>Tasks</span>
          <span style={{ color: 'hsl(var(--foreground))' }} className="text-[18px] font-bold tabular-nums leading-none">{tasksDone}/{totalTasks}</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <span style={{ color: 'hsl(var(--metrics-text-mid))' }}>S/Ns</span>
          <span style={{ color: 'hsl(var(--foreground))' }} className="text-[20px] font-bold tabular-nums leading-none">{snsActive}</span>
        </div>
      </div>
      {/* Legend — horizontal row, clear of the dial */}
      <div className="flex items-center gap-4 text-[11px] font-mono mt-2">
        <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
          <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: chartGreen }} />≥ target
        </span>
        <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
          <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: chartAmber }} />75 – {target}%
        </span>
        <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
          <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: chartRed }} />&lt; 75%
        </span>
      </div>
    </div>
  );
}

// ── Tooling cert status helper ────────────────────────────────────────────────
function certStatus(row: ToolingCertRow): { label: string; color: string } {
  const s = (row.certStatus ?? '').toLowerCase();
  if (s === 'red-tagged' || s === 'red tagged') return { label: 'RED-TAGGED', color: chartRed };
  if (!row.expiryDate) return { label: row.certStatus || 'Unknown', color: chartSlate };
  const daysLeft = Math.ceil((new Date(row.expiryDate).getTime() - Date.now()) / 86_400_000);
  if (daysLeft < 0)  return { label: 'EXPIRED',    color: chartRed   };
  if (daysLeft <= 30) return { label: `${daysLeft}d left`, color: chartAmber };
  return { label: 'Current', color: chartGreen };
}

// ── Searchable S/N dropdown ───────────────────────────────────────────────────
function SnDropdown({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  const [open,   setOpen]   = useState(false);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() =>
    options.filter((o) => o.toLowerCase().includes(search.toLowerCase())),
    [options, search]
  );

  return (
    <div className="relative" style={{ minWidth: 0 }}>
      <button
        onClick={() => setOpen((p) => !p)}
        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-mono w-full"
        style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--metrics-select-border))', color: 'hsl(var(--metrics-select-text))' }}>
        <Search size={12} style={{ color: 'hsl(var(--muted-foreground))' }} />
        <span className="flex-1 text-left truncate">{value ? value.replace(/^S\/N\s*/i, '') : '— All Aircraft —'}</span>
      </button>
      {open && (
        <div
          className="absolute top-full mt-1 left-0 right-0 z-50 rounded-md overflow-hidden shadow-xl"
          style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
          <div className="p-2 border-b" style={{ borderColor: 'hsl(var(--metrics-border))' }}>
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search S/N…"
              className="w-full bg-transparent text-[12px] font-mono outline-none px-1"
              style={{ color: 'hsl(var(--foreground))' }}
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            <button
              onClick={() => { onChange(''); setOpen(false); setSearch(''); }}
              className="w-full text-left px-3 py-1.5 text-[12px] font-mono hover:bg-white/5 transition-colors"
              style={{ color: 'hsl(var(--muted-foreground))' }}>
              — All Aircraft —
            </button>
            {filtered.map((sn) => (
              <button
                key={sn}
                onClick={() => { onChange(sn); setOpen(false); setSearch(''); }}
                className="w-full text-left px-3 py-1.5 text-[12px] font-mono hover:bg-white/5 transition-colors"
                style={{ color: sn === value ? 'hsl(var(--primary))' : 'hsl(var(--foreground))' }}>
                {sn.replace(/^S\/N\s*/i, '')}
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="px-3 py-2 text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>No match</p>
            )}
          </div>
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

// ── Enhanced empty state ──────────────────────────────────────────────────────
function EmptyState({ message, icon: Icon = Activity }: { message: string; icon?: React.ElementType }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-3">
      <div
        className="w-10 h-10 rounded-full flex items-center justify-center animate-pulse"
        style={{ background: 'hsl(var(--metrics-border))', color: 'hsl(var(--muted-foreground))' }}>
        <Icon size={18} />
      </div>
      <p className="text-[12px] font-mono text-center max-w-[180px] leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {message}
      </p>
    </div>
  );
}

// ── Product line dropdown ────────────────────────────────────────────────────
function LineDropdown({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    fetch('/api/portal/product-lines', { headers: token ? { 'X-Portal-Token': token } : {} })
      .then((r) => r.ok ? r.json() as Promise<{ id: number; name: string }[]> : Promise.resolve([]))
      .then((rows) => setLines(rows.map((r) => r.name)))
      .catch(() => {});
  }, []);
  if (lines.length === 0) return null;
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] font-mono uppercase tracking-widest shrink-0" style={{ color: 'hsl(var(--metrics-text-mid))' }}>Line</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="text-[12px] font-mono rounded-md px-2.5 py-1.5 outline-none cursor-pointer"
        style={{ background: 'hsl(var(--metrics-select-bg))', color: 'hsl(var(--metrics-select-text))', border: '1px solid hsl(var(--metrics-select-border))', minWidth: '110px' }}>
        <option value="" style={{ background: 'hsl(var(--metrics-select-option-bg))' }}>— All Lines —</option>
        {lines.map((l) => (
          <option key={l} value={l} style={{ background: 'hsl(var(--metrics-select-option-bg))' }}>{l}</option>
        ))}
      </select>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function GDashPage() {
  const navigate  = useNavigate();
  const [searchParams] = useSearchParams();
  // ?line=TF-200 query param — applied once on mount (for bookmarked overhead URLs)
  const lineParamInit = searchParams.get('line') ?? '';
  const [authed,       setAuthed]       = useState(false);
  const [hydrated,     setHydrated]     = useState(false);
  const [snFilter,     setSnFilter]     = useState('');
  const [lineFilter,   setLineFilter]   = useState('');
  const [showAll,      setShowAll]      = useState(false);
  // teamTaskRows: fetched locally so snFilter + lineFilter changes apply immediately
  const [teamTaskRows, setTeamTaskRows] = useState<TeamTaskStatusRow[]>([]);

  useEffect(() => {
    setHydrated(true);
    // Check sessionStorage first, then localStorage (G-Dash runs as a persistent
    // overhead monitor — localStorage survives tab/browser restarts)
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (token) setAuthed(true);
    // Apply ?line= URL param once on mount — supports bookmarked overhead monitor URLs
    if (lineParamInit) setLineFilter(lineParamInit);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lineParam = lineFilter || undefined;
  const { data, loading, error, lastUpdated, lastPolled, dataChanged } = useGDash(authed, lineParam);
  const { tools: redTaggedTools }             = useRedTaggedTools(authed);

  // ── Team task status — fetched locally so snFilter + lineFilter changes apply immediately ──
  useEffect(() => {
    if (!authed) return;
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    const headers: Record<string, string> = token ? { 'x-portal-token': token } : {};
    const params = new URLSearchParams();
    if (lineFilter) params.set('line', lineFilter);
    if (snFilter)   params.set('sn',   snFilter.replace(/^S\/N\s*/i, ''));
    const qs = params.toString();
    fetch('/api/reports/team-task-status' + (qs ? '?' + qs : ''), { headers })
      .then((r) => r.ok ? r.json() as Promise<{ teams: TeamTaskStatusRow[] }> : Promise.resolve({ teams: [] }))
      .then((d) => setTeamTaskRows(d.teams))
      .catch(() => {});
  }, [authed, snFilter, lineFilter]);

  if (!hydrated) return <div style={{ minHeight: '100vh', background: 'hsl(var(--background))' }} />;

  // ── Auth gate ────────────────────────────────────────────────────────────
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--metrics-bg))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
          <LayoutDashboard size={36} className="mx-auto mb-4" style={{ color: 'hsl(var(--primary))' }} />
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>Portal session required to view G-Dash.</p>
          <button onClick={() => { if (window.opener) { window.close(); } else { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); } }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  // ── Filtered aircraft ────────────────────────────────────────────────────
  const allAircraft        = data?.metrics.aircraft ?? [];
  const allAircraftFiltered = snFilter ? allAircraft.filter((a) => a.sn === snFilter) : allAircraft;
  // Cap at 10 unless user toggled "Show all"
  const aircraft  = showAll ? allAircraftFiltered : allAircraftFiltered.slice(0, 10);
  const hasMore   = allAircraftFiltered.length > 10;
  const snOptions = (lineFilter ? allAircraftFiltered : allAircraft).map((a) => a.sn);

  // ── KPI totals ───────────────────────────────────────────────────────────
  const totalNcrs      = aircraft.reduce((s, a) => s + Math.max(0, a.ncrCount - (a.closedNcrs ?? 0)), 0);
  const totalCompleted = aircraft.reduce((s, a) => s + a.tasksCompleted, 0);
  const totalTasks     = aircraft.reduce((s, a) => s + a.tasksCompleted + a.tasksInProgress + a.tasksNotStarted, 0);
  const avgProd        = aircraft.length > 0
    ? (aircraft.reduce((s, a) => s + a.productivity, 0) / aircraft.length).toFixed(1)
    : '—';

  const productivityGauge = aircraft.length > 0 ? {
    label:   snFilter ? snFilter.replace(/^S\/N\s*/i, '') : 'All Aircraft',
    actual:  parseFloat((aircraft.reduce((s, a) => s + a.productivity, 0) / aircraft.length).toFixed(1)),
    planned: parseFloat((aircraft.reduce((s, a) => s + a.plannedProductivity, 0) / aircraft.length).toFixed(1)),
  } : null;

  // ── Chart data ───────────────────────────────────────────────────────────
  const taskStatusData = aircraft.map((a) => ({
    sn: a.sn.replace(/^S\/N\s*/i, ''), Completed: a.tasksCompleted, 'In Progress': a.tasksInProgress, 'Not Started': a.tasksNotStarted,
  }));

  const ncrDataRaw = aircraft.map((a) => ({
    sn: a.sn.replace(/^S\/N\s*/i, ''),
    Description: a.qaInspector, 'Mfg Eng': a.mfgEng, 'MRB Eng': a.mrbEng,
    'Mfg Plan': a.mfgEngPlan, Correction: a.correctionBy, 'QA Appr': a.qaApproval,
  }));
  const ncrData = ncrDataRaw;

  const hoursData = aircraft.map((a) => ({
    sn:                  a.sn.replace(/^S\/N\s*/i, ''),
    Actual:              parseFloat(a.actualHours.toFixed(2)),
    Rework:              parseFloat(a.reworkHours.toFixed(2)),
    Planned:             parseFloat(a.plannedHours.toFixed(2)),
    'Productivity %':    parseFloat(a.productivity.toFixed(1)),
    'Plan Productivity': parseFloat(a.plannedProductivity.toFixed(1)),
  }));

  const invData = aircraft.map((a) => ({
    sn: a.sn.replace(/^S\/N\s*/i, ''),
    'On Shelf':    a.invStockRoom,
    'In Shop':     a.invShop,
    'Staging':     a.invStaging,
    'Moved':       a.invMovedToShop,
    'In Stock':    a.invInStock,
    'Temp N/A':    a.invTempUnavailable,
    'Repurchase':  a.invRepurchaseNeeded,
    'Quarantine':  a.invQuarantine,
  }));

  // Schedule Attainment — Actual vs Planned hours per S/N
  const scheduleAttainmentData = aircraft.map((a) => ({
    sn:      a.sn.replace(/^S\/N\s*/i, ''),
    Actual:  parseFloat(a.actualHours.toFixed(1)),
    Planned: parseFloat(a.plannedHours.toFixed(1)),
    pct:     a.plannedHours > 0 ? parseFloat(((a.actualHours / a.plannedHours) * 100).toFixed(1)) : 0,
  }));

  // ── Report arrays ────────────────────────────────────────────────────────
  const techLogRows     = data?.techLog      ?? [];
  const qaActivityRows  = data?.qaActivities ?? [];
  const recNcrRows      = data?.recNcr       ?? [];
  const toolingCertRows  = data?.toolingCerts    ?? [];

  // ── Chart data: WO Timesheet — hours per Work Order (top 10) ────────────
  // Falls back to top tasks by hours when no WO-linked entries exist
  const woHoursData = (() => {
    const woMap: Record<string, number> = {};
    const taskMap: Record<string, number> = {};
    techLogRows.forEach((r) => {
      if (snFilter && !r.aircraftNumber?.includes(snFilter.replace(/^S\/N\s*/i, ''))) return;
      const hrs = parseFloat(r.totalHours ?? '0') || 0;
      if (r.workOrder && r.workOrder.trim() !== '') {
        woMap[r.workOrder] = (woMap[r.workOrder] ?? 0) + hrs;
      } else if (r.taskNumber && r.taskNumber.trim() !== '') {
        taskMap[r.taskNumber] = (taskMap[r.taskNumber] ?? 0) + hrs;
      }
    });
    const woEntries = Object.entries(woMap);
    if (woEntries.length > 0) {
      return woEntries
        .map(([wo, hours]) => ({ wo, hours: parseFloat(hours.toFixed(2)) }))
        .sort((a, b) => b.hours - a.hours)
        .slice(0, 10);
    }
    return Object.entries(taskMap)
      .map(([wo, hours]) => ({ wo, hours: parseFloat(hours.toFixed(2)) }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 10);
  })();

  // ── Chart data: Team Hours — actual + rework per S/N, aggregated across teams ──
  // Team Hours chart: group by team name (from task_planning.team assignment);
  // actual + rework come from task_timesheets (completed rows) joined to task_planning;
  // planned comes from task_planning.plannedHours summed per team.
  // Falls back to per-S/N actual/rework from aircraft-level fields when no team data exists.
  const teamHoursData = (() => {
    const actualMap: Record<string, number> = {};
    const reworkMap: Record<string, number> = {};
    const plannedMap: Record<string, number> = {};
    aircraft.forEach((a) => {
      a.teamHours.forEach((th) => {
        const key = th.team && th.team.trim() ? th.team.trim() : null;
        if (!key) return;
        // eslint-disable-next-line security/detect-object-injection
        actualMap[key]  = (actualMap[key]  ?? 0) + th.actual;
        // eslint-disable-next-line security/detect-object-injection
        reworkMap[key]  = (reworkMap[key]  ?? 0) + th.rework;
        // eslint-disable-next-line security/detect-object-injection
        plannedMap[key] = (plannedMap[key] ?? 0) + th.planned;
      });
    });
    if (Object.keys(actualMap).length > 0) {
      // Sort in production flow order: Team N → Team N-1 → … → Team 2 → Team 1 (Team 1 is always the finish line)
      const teamKeys = Object.keys(actualMap).sort((a, b) => {
        const numA = parseInt(a.replace(/\D/g, ''), 10) || 0;
        const numB = parseInt(b.replace(/\D/g, ''), 10) || 0;
        // Production flow: highest team number first, Team 1 always last (finish line)
        const adjA = numA === 1 ? -Infinity : numA;
        const adjB = numB === 1 ? -Infinity : numB;
        return adjB - adjA;
      });
      return teamKeys.map((team) => ({
        label:   /^\d+$/.test(team.trim()) ? `Team ${team.trim()}` : team,
        // eslint-disable-next-line security/detect-object-injection
        Actual:  parseFloat((actualMap[team]  ?? 0).toFixed(2)),
        // eslint-disable-next-line security/detect-object-injection
        Rework:  parseFloat((reworkMap[team]  ?? 0).toFixed(2)),
        // eslint-disable-next-line security/detect-object-injection
        Planned: parseFloat((plannedMap[team] ?? 0).toFixed(2)),
      }));
    }
    // Fallback: per-S/N actual + rework from aircraft-level timesheet totals
    return aircraft.map((a) => ({
      label:   a.sn.replace(/^S\/N\s*/i, ''),
      Actual:  parseFloat(a.actualHours.toFixed(2)),
      Rework:  parseFloat(a.reworkHours.toFixed(2)),
      Planned: parseFloat(a.plannedHours.toFixed(2)),
    }));
  })();

  // ── Chart data: Rec NCR — count per PO number (top 15) ──────────────────
  const recNcrPoData = (() => {
    const map: Record<string, { open: number; closed: number }> = {};
    recNcrRows.forEach((r) => {
      const po = r.poNumber?.trim() || 'Unknown';
      // eslint-disable-next-line security/detect-object-injection
      if (!map[po]) map[po] = { open: 0, closed: 0 };
      // eslint-disable-next-line security/detect-object-injection
      if ((r.ncrStatus ?? '').toUpperCase() === 'CLOSED') map[po].closed++; else map[po].open++;
    });
    return Object.entries(map)
      .map(([po, v]) => ({ po, Open: v.open, Closed: v.closed, total: v.open + v.closed }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 15);
  })();

  // ── Chart data: QA Task Approvals — status breakdown ─────────────────────
  const qaStampData = (() => {
    const map: Record<string, number> = {};
    qaActivityRows.filter((r) =>
      (r.source === 'qa-task' || r.source === 'qa-inspect') &&
      (!snFilter || !r.aircraftNumber || r.aircraftNumber === snFilter || r.aircraftNumber?.includes(snFilter.replace(/^S\/N\s*/i, '')))
    ).forEach((r) => {
      const s = r.status ?? 'Unknown';
      // eslint-disable-next-line security/detect-object-injection
      map[s] = (map[s] ?? 0) + 1;
    });
    const colorMap: Record<string, string> = { APPROVED: chartGreen, REJECTED: chartRed, PENDING: chartAmber };
    // eslint-disable-next-line security/detect-object-injection
    return Object.entries(map).map(([name, value]) => ({ name, value, fill: colorMap[name] ?? chartSlate }));
  })();

  // ── Chart data: Rec Inspection — status breakdown ─────────────────────────
  const recInspData = (() => {
    const map: Record<string, number> = {};
    qaActivityRows.filter((r) => r.source === 'rec-inspection').forEach((r) => {
      const s = r.status ?? 'Unknown';
      // eslint-disable-next-line security/detect-object-injection
      map[s] = (map[s] ?? 0) + 1;
    });
    const colorMap: Record<string, string> = { APPROVED: chartGreen, REJECTED: chartRed, PENDING: chartAmber };
    // eslint-disable-next-line security/detect-object-injection
    return Object.entries(map).map(([name, value]) => ({ name, value, fill: colorMap[name] ?? chartSlate }));
  })();

  // ── Chart data: Tooling cert status breakdown ─────────────────────────────
  const toolingStatusData = (() => {
    const map: Record<string, number> = { Valid: 0, 'Expiring Soon': 0, Expired: 0, 'Red-Tagged': 0, Uncertified: 0 };
    toolingCertRows.forEach((r) => {
      const { label } = certStatus(r);
      // eslint-disable-next-line security/detect-object-injection
      if (label in map) map[label]++;
      else map['Uncertified']++;
    });
    const colorMap: Record<string, string> = {
      Valid: chartGreen, 'Expiring Soon': chartAmber, Expired: chartRed,
      'Red-Tagged': chartOrange, Uncertified: chartSlate,
    };
    return Object.entries(map)
      .filter(([, v]) => v > 0)
      // eslint-disable-next-line security/detect-object-injection
      .map(([name, value]) => ({ name, value, fill: colorMap[name] ?? chartSlate }));
  })();

  // ── Shared chart config ──────────────────────────────────────────────────
  const CHART_H   = 260;
  const tickStyle    = { fontSize: 10, fill: 'hsl(var(--metrics-text-mid))', fontFamily: 'monospace' } as const;
  const tickDim      = { fontSize: 10, fill: 'hsl(var(--metrics-text-dim))', fontFamily: 'monospace' } as const;
  const tickStyleDim = { fontSize: 10, fill: 'hsl(var(--metrics-text-dim))', fontFamily: 'monospace' } as const;
  const manyBars     = aircraft.length > 6;
  const xAxisAngle   = manyBars ? -40 : 0;
  const xAxisAnchor  = manyBars ? ('end' as const) : ('middle' as const);
  const xAxisHeight  = manyBars ? 44 : 20;
  const xAxisProps   = manyBars
    ? { angle: -40, textAnchor: 'end' as const, interval: 0 as const, height: 44 }
    : { angle: 0,   textAnchor: 'middle' as const, interval: 'preserveStartEnd' as const, height: 20 };
  const gridColor = 'hsl(var(--metrics-border))';

  return (
    <div className="min-h-screen overflow-x-hidden" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>G-Dash — ShopTrack 360</title>
        <meta name="description" content="G-Dash overhead monitor dashboard — live production metrics, task status, NCR workflow, QA activity, inventory, and tooling status across all active aircraft." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">G-Dash Overhead Monitor</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-20 flex flex-col sm:flex-row sm:items-center sm:justify-between px-4 sm:px-6 py-2 sm:py-3 gap-2"
        style={{ background: 'hsl(var(--metrics-header))', borderBottom: '1px solid hsl(var(--metrics-border-header))' }}>

        {/* Row 1 on mobile: back + title + clock */}
        <div className="flex items-center justify-between gap-3 min-w-0">
          <button
            onClick={() => { if (window.opener) { window.close(); } else { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); } }}
            className="flex items-center gap-1.5 text-[12px] font-mono transition-colors shrink-0"
            style={{ color: 'hsl(var(--muted-foreground))' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'hsl(var(--foreground))')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'hsl(var(--muted-foreground))')}>
            <ArrowLeft size={14} />
            Workspace
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <LayoutDashboard size={16} className="shrink-0" style={{ color: 'hsl(var(--primary))' }} />
            <span className="text-[13px] font-mono font-bold tracking-[0.1em] truncate" style={{ color: 'hsl(var(--foreground))' }}>
              <span>{gdash.header.title}</span>
            </span>
          </div>

          {/* Live clock — always visible */}
          <LiveClock />
        </div>

        {/* Row 2 on mobile: filters full-width */}
        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          <LineDropdown value={lineFilter} onChange={(v) => { setLineFilter(v); setSnFilter(''); }} />
          <span className="text-[11px] font-mono uppercase tracking-widest shrink-0" style={{ color: 'hsl(var(--metrics-text-mid))' }}>S/N</span>
          <div className="flex-1 sm:flex-none sm:w-44">
            <SnDropdown value={snFilter} onChange={setSnFilter} options={snOptions} />
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {loading && <RefreshCw size={13} className="animate-spin" style={{ color: 'hsl(var(--muted-foreground))' }} />}

          {/* Last polled — ticks every 60 s regardless of data change */}
          {lastPolled && !loading && (
            <span className="text-[10px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
              polled {lastPolled.toLocaleTimeString()}
            </span>
          )}

          {/* Last data update — only advances when tracker modules produce new data */}
          {lastUpdated && (
            <span
              className="text-[10px] font-mono hidden sm:block transition-colors duration-500"
              style={{ color: dataChanged ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>
              updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}

          {/* Status dot — pulses green only when new data just arrived; steady dim when idle */}
          <div
            className="w-2 h-2 rounded-full transition-colors duration-500"
            style={{
              background: error
                ? 'hsl(var(--portal-status-red))'
                : dataChanged
                  ? 'hsl(var(--portal-status-green))'
                  : 'hsl(var(--muted-foreground) / 0.4)',
              animation: (dataChanged || error) ? 'pulse 1s cubic-bezier(0.4,0,0.6,1) 3' : 'none',
            }} />
        </div>
      </div>

      {/* ── Red-tag banner ── */}
      <AnimatePresence>
        {redTaggedTools.length > 0 && (
          <motion.div
            key="red-tag"
            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            className="px-6 py-2 flex flex-col gap-1"
            style={{ background: 'hsl(var(--portal-status-red) / 0.10)', borderBottom: '1px solid hsl(var(--portal-status-red) / 0.35)' }}>
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full flex-shrink-0 animate-pulse" style={{ background: 'hsl(var(--portal-status-red))' }} />
              <p className="text-[11px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--portal-status-red))' }}>
                {redTaggedTools.length} Red-Tagged Tool{redTaggedTools.length > 1 ? 's' : ''} — Clock-In Blocked
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 pl-4">
              {redTaggedTools.map((t) => (
                <span key={t.toolId}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-mono font-semibold"
                  style={{ background: 'hsl(var(--portal-status-red) / 0.12)', color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.3)' }}>
                  {t.toolId}
                  {t.expiryDate && <span className="font-normal opacity-70">exp {t.expiryDate}</span>}
                </span>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Content ── */}
      <div className="px-4 py-5 flex flex-col gap-5">

        {/* Error banner */}
        {error && (
          <div className="rounded-md px-4 py-2 text-[12px] font-mono"
            style={{ background: 'hsl(var(--portal-status-red) / 0.1)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}>
            {error} — showing last known data
          </div>
        )}

        {/* Empty state — no aircraft data yet */}
        {!loading && aircraft.length === 0 && (
          <div className="flex flex-col items-center justify-center py-32 gap-4">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center animate-pulse"
              style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
              <LayoutDashboard size={28} style={{ color: 'hsl(var(--muted-foreground))' }} />
            </div>
            <div className="text-center">
              <p className="text-[14px] font-mono font-semibold mb-1" style={{ color: 'hsl(var(--foreground))' }}>Waiting for data</p>
              <p className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noAircraft}</span></p>
            </div>
          </div>
        )}

        {aircraft.length > 0 && (
          <>
            {/* ── KPI strip ── */}
            <div className="flex flex-wrap gap-3">
              <KpiPill labelNode={<span>{gdash.kpis.avgProd}</span>}    value={`${avgProd}%`}   colorVar="--portal-status-blue"   />
              <KpiPill labelNode={<span>{gdash.kpis.openNcrs}</span>}   value={totalNcrs}       colorVar="--portal-status-red"    />
              <KpiPill labelNode={<span>{gdash.kpis.tasksDone}</span>}  value={totalCompleted}  colorVar="--portal-status-green"  />
              <KpiPill labelNode={<span>{gdash.kpis.totalTasks}</span>} value={totalTasks}      colorVar="--muted-foreground"     />
              <KpiPill labelNode={<span>{gdash.kpis.snsActive}</span>}  value={aircraft.length} colorVar="--metrics-chart-purple" />
            </div>

            {/* ── Row 2: Productivity + Schedule Attainment ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.productivity}</span>}>
                <div className="flex flex-col items-center justify-center py-2 gap-1">
                  {productivityGauge ? (
                    <>
                      <span className="text-[10px] font-mono tracking-widest uppercase" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                        {productivityGauge.label}
                      </span>
                      <ProductivityGauge actual={productivityGauge.actual} target={productivityGauge.planned} tasksDone={totalCompleted} totalTasks={totalTasks} snsActive={aircraft.length} />
                    </>
                  ) : (
                    <EmptyState message="No productivity data" icon={Activity} />
                  )}
                </div>
              </Panel>

              <Panel titleNode={<span>{gdash.panels.scheduleAttainment}</span>}>
                {scheduleAttainmentData.length === 0 ? (
                  <EmptyState message="No hours data" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={scheduleAttainmentData} margin={{ left: 8, right: 8, top: 22, bottom: 4 }}>
                        <defs>
                          <linearGradient id="gradActual" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor={chartBlue}  stopOpacity={0.35} />
                            <stop offset="95%" stopColor={chartBlue}  stopOpacity={0.04} />
                          </linearGradient>
                          <linearGradient id="gradPlanned" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor={chartSlate} stopOpacity={0.25} />
                            <stop offset="95%" stopColor={chartSlate} stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="sn" tick={tickStyle} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickDim} unit=" hrs" />
                        <Tooltip
                          contentStyle={makeTooltipStyle()}
                          cursor={{ stroke: 'hsl(var(--metrics-border))', strokeWidth: 1 }}
                          formatter={(v, name) => [`${v} hrs`, name as string]}
                          labelFormatter={(label, payload) => {
                            const pct = (payload as unknown as { payload?: { pct?: number } }[])?.[0]?.payload?.pct ?? 0;
                            return `S/N ${label} — ${pct}% attainment`;
                          }}
                        />
                        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                        <Area type="monotone" dataKey="Actual"  stroke={chartBlue}  strokeWidth={2} fill="url(#gradActual)"  dot={{ r: 3, fill: chartBlue,  strokeWidth: 0 }} activeDot={{ r: 5 }}>
                          <LabelList dataKey="Actual"  position="top" style={{ fontSize: '11px', fontFamily: 'monospace', fill: chartBlue,  fontWeight: 600 }} formatter={(v: unknown) => `${v}h`} />
                        </Area>
                        <Area type="monotone" dataKey="Planned" stroke={chartSlate} strokeWidth={2} fill="url(#gradPlanned)" dot={{ r: 3, fill: chartSlate, strokeWidth: 0 }} activeDot={{ r: 5 }}>
                          <LabelList dataKey="Planned" position="top" style={{ fontSize: '11px', fontFamily: 'monospace', fill: chartSlate, fontWeight: 400 }} formatter={(v: unknown) => `${v}h`} />
                        </Area>
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 4: Task Status by S/N + QA Task Status by S/N ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.taskPerSn}</span>}>
                {taskStatusData.length === 0 ? (
                  <EmptyState message="No task data" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={taskStatusData.map((r) => ({
                          sn:          r.sn,
                          Planned:     r.Completed + r['In Progress'] + r['Not Started'],
                          'In Progress': r['In Progress'],
                          Completed:   r.Completed,
                        }))}
                        margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="sn" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickStyleDim} allowDecimals={false} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v: unknown, name: unknown) => [`${v} tasks`, name as string]} />
                        <Legend content={() => null} />
                        <Bar dataKey="Planned"     fill={chartSlate}     maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Planned"     position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartSlate }} />
                        </Bar>
                        <Bar dataKey="In Progress" fill={chartAmber}     maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="In Progress" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartAmber }} />
                        </Bar>
                        <Bar dataKey="Completed"   fill={chartGreen}     maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Completed"   position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartGreen }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 px-1">
                      {([
                        { label: 'Planned',     color: chartSlate },
                        { label: 'In Progress', color: chartAmber },
                        { label: 'Completed',   color: chartGreen },
                      ] as { label: string; color: string }[]).map(({ label, color }) => (
                        <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>

              <Panel titleNode={<span>{gdash.panels.qaStatus}</span>}>
                {aircraft.length === 0 ? (
                  <EmptyState message="No QA status data" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={aircraft.map((a) => {
                          const bd = a.qaStatusBreakdown;
                          const planned = Object.values(bd).reduce((s, v) => s + v, 0);
                          const snLabel = a.sn.startsWith('S/N ') ? a.sn.slice(4) : a.sn;
                          return {
                            sn:            snLabel,
                            Planned:       planned,
                            'In Progress': (bd['In Progress'] ?? 0) + (bd['Pending'] ?? 0),
                            Approved:      bd['Approved'] ?? 0,
                          };
                        })}
                        margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="sn" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickStyleDim} allowDecimals={false} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v: unknown, name: unknown) => [`${v} tasks`, name as string]} />
                        <Legend content={() => null} />
                        <Bar dataKey="Planned"     fill={chartSlate} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Planned"     position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartSlate }} />
                        </Bar>
                        <Bar dataKey="In Progress" fill={chartAmber} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="In Progress" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartAmber }} />
                        </Bar>
                        <Bar dataKey="Approved"    fill={chartGreen} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Approved"    position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartGreen }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 px-1">
                      {([
                        { label: 'Planned',     color: chartSlate },
                        { label: 'In Progress', color: chartAmber },
                        { label: 'Approved',    color: chartGreen },
                      ] as { label: string; color: string }[]).map(({ label, color }) => (
                        <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 5: Team Task Progress + Team Hours Actual vs Planned ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Chart 5 — Team Task Progress */}
              <Panel titleNode={<span>Team Task Progress</span>}>
                {teamTaskRows.length === 0 ? (
                  <EmptyState message="No team task data" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={teamTaskRows.map((r) => ({
                          team:          /^\d+$/.test(r.team.trim()) ? `Team ${r.team.trim()}` : r.team,
                          Planned:       r.planned,
                          'In Progress': r.inProgress,
                          Completed:     r.completed,
                        }))}
                        margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="team" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickStyleDim} allowDecimals={false} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v: unknown, name: unknown) => [`${v} tasks`, name as string]} />
                        <Legend content={() => null} />
                        <Bar dataKey="Planned"     fill={chartSlate} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Planned"     position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartSlate }} />
                        </Bar>
                        <Bar dataKey="In Progress" fill={chartAmber} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="In Progress" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartAmber }} />
                        </Bar>
                        <Bar dataKey="Completed"   fill={chartGreen} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Completed"   position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartGreen }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 px-1">
                      {([
                        { label: 'Planned',     color: chartSlate },
                        { label: 'In Progress', color: chartAmber },
                        { label: 'Completed',   color: chartGreen },
                      ] as { label: string; color: string }[]).map(({ label, color }) => (
                        <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>

              {/* Chart 6 — Team Hours Actual vs Planned */}
              <Panel titleNode={<span>Team Hours — Actual vs Planned</span>}>
                {teamHoursData.length === 0 ? (
                  <EmptyState message="No team hours data" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={teamHoursData}
                        margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="label" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickStyleDim} unit=" h" />
                        <Tooltip
                          contentStyle={makeTooltipStyle()}
                          cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }}
                          formatter={(v: unknown, name: unknown) => [`${(v as number).toFixed(1)} hrs`, name as string]}
                        />
                        <Legend content={() => null} />
                        <Bar dataKey="Planned" fill={chartTeal}  maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Planned" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartTeal }} />
                        </Bar>
                        <Bar dataKey="Actual"  fill={chartBlue}  maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Actual"  position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartBlue }} />
                        </Bar>
                        <Bar dataKey="Rework"  fill={chartRed}   maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Rework"  position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartRed }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 px-1">
                      {([
                        { label: 'Planned', color: chartTeal },
                        { label: 'Actual',  color: chartBlue },
                        { label: 'Rework',  color: chartRed  },
                      ] as { label: string; color: string }[]).map(({ label, color }) => (
                        <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 6: NCR Workflow ── */}
            <Panel titleNode={<span>{gdash.panels.ncrWorkflow}</span>}>
              <NcrLollipopChart
                height={CHART_H}
                rows={ncrData}
                steps={NCR_STEPS}
                snLabelSize={11}
                stepLabelSize={11}
                countSize={9}
                circleR={7}
              />
            </Panel>

            {/* ── Row 7: Hours + NCR per S/N side by side ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.hours}</span>}>
                <div style={{ width: '100%', height: CHART_H }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hoursData} layout="vertical" margin={{ left: 4, right: 28, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                      <XAxis type="number" tick={tickDim} unit=" h" />
                      <YAxis type="category" dataKey="sn" tick={tickStyle} width={56} />
                      <Tooltip
                        contentStyle={makeTooltipStyle()}
                        cursor={{ fill: 'hsl(var(--metrics-border) / 0.15)' }}
                        formatter={(v: unknown, name: unknown) => [`${(v as number).toFixed(1)} hrs`, name as string]}
                      />
                      <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      <Bar dataKey="Actual"  fill={chartBlue}  maxBarSize={10} radius={[0, 3, 3, 0]} />
                      <Bar dataKey="Rework"  fill={chartRed}   maxBarSize={10} radius={[0, 3, 3, 0]} />
                      <Bar dataKey="Planned" fill={chartTeal}  maxBarSize={10} radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel titleNode={<span>{gdash.panels.ncrPerSn}</span>}>
                {aircraft.length === 0 ? (
                  <EmptyState message="No NCR data" icon={AlertTriangle} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={aircraft.map((a) => ({ sn: a.sn.replace(/^S\/N\s*/i, ''), NCRs: Math.max(0, a.ncrCount - (a.closedNcrs ?? 0)) }))} layout="vertical" margin={{ left: 8, right: 28, top: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                        <XAxis type="number" tick={tickDim} allowDecimals={false} />
                        <YAxis type="category" dataKey="sn" tick={tickStyle} width={64} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v) => [`${v} NCR${(v as number) !== 1 ? 's' : ''}`, 'Open NCRs']} />
                        <Bar dataKey="NCRs" fill={chartRed} maxBarSize={14} radius={[0, 3, 3, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 8: WO Hours + Team Hours — side by side ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.woLog}</span>}>
                {woHoursData.length === 0 ? (
                  <EmptyState message="No timesheet entries" icon={Clock} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={woHoursData} layout="vertical" margin={{ left: 8, right: 28, top: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                        <XAxis type="number" tick={tickDim} unit=" hrs" />
                        <YAxis type="category" dataKey="wo" tick={tickStyle} width={90} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v) => [`${v} hrs`, 'Hours']} />
                        <Bar dataKey="hours" fill={chartTeal} maxBarSize={20} radius={[0, 3, 3, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              {/* Rework Rate per S/N — rework hours as % of actual hours */}
              <Panel titleNode={<span>Rework Rate per S/N</span>}>
                {hoursData.filter((d) => d.Actual > 0).length === 0 ? (
                  <EmptyState message="No hours data" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={hoursData.filter((d) => d.Actual > 0).map((d) => ({
                          sn: d.sn,
                          'Rework %': parseFloat(((d.Rework / d.Actual) * 100).toFixed(1)),
                        }))}
                        margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="sn" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickStyleDim} unit="%" domain={[0, 'auto']} />
                        <Tooltip
                          contentStyle={makeTooltipStyle()}
                          cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }}
                          formatter={(v: unknown) => [`${v as number}%`, 'Rework Rate']}
                        />
                        <Bar dataKey="Rework %" fill={chartRed} maxBarSize={28} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Rework %" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartRed }} formatter={(v: unknown) => `${v as number}%`} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 9: Rec NCR by PO — full width ── */}
            <Panel titleNode={<span>{gdash.panels.recNcr}</span>}>
              {recNcrPoData.length === 0 ? (
                <EmptyState message="No receiving NCRs" icon={AlertTriangle} />
              ) : (
                <div style={{ width: '100%', height: Math.max(CHART_H, recNcrPoData.length * 28 + 40) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={recNcrPoData} layout="vertical" margin={{ left: 8, right: 32, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                      <XAxis type="number" tick={tickDim} allowDecimals={false} />
                      <YAxis type="category" dataKey="po" tick={tickStyle} width={110} />
                      <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v, name) => [`${v} NCR${(v as number) !== 1 ? 's' : ''}`, name as string]} />
                      <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      <Bar dataKey="Open"   stackId="po" fill={chartAmber} maxBarSize={22} />
                      <Bar dataKey="Closed" stackId="po" fill={chartGreen} maxBarSize={22} radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>

            {/* ── Row 10: QA Stamp Approvals + Inventory ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.qaLive}</span>}>
                {qaStampData.length === 0 ? (
                  <EmptyState message="No QA stamp activity today" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={qaStampData}
                          cx="50%" cy="45%"
                          outerRadius={90}
                          paddingAngle={3}
                          dataKey="value"
                          label={({ name, value, percent }: { name: string; value: number; percent: number }) =>
                            `${value} (${(percent * 100).toFixed(0)}%)`
                          }
                          labelLine={true}
                        >
                          {qaStampData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                        </Pie>
                        <Tooltip contentStyle={makeTooltipStyle()} formatter={(v: unknown, name: unknown) => [`${v} approvals`, name]} />
                        <Legend
                          iconType="circle"
                          iconSize={10}
                          formatter={(value: string) => {
                            const entry = qaStampData.find((d) => d.name === value);
                            return `${value}  (${entry?.value ?? 0})`;
                          }}
                          wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              <Panel titleNode={<span>{gdash.panels.inventory}</span>}>
                <div style={{ width: '100%', height: CHART_H }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={invData} margin={{ left: 8, right: 8, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="sn" tick={tickStyle} padding={{ left: 20, right: 20 }} />
                      <YAxis tick={tickDim} />
                      <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'transparent' }} />
                      <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      <Bar dataKey="On Shelf"   stackId="c" fill={chartGreen}     maxBarSize={40} />
                      <Bar dataKey="In Shop"    stackId="c" fill={chartBlue}      maxBarSize={40} />
                      <Bar dataKey="Staging"    stackId="c" fill={chartTeal}      maxBarSize={40} />
                      <Bar dataKey="Moved"      stackId="c" fill={chartLightBlue} maxBarSize={40} />
                      <Bar dataKey="In Stock"   stackId="c" fill={chartPurple}    maxBarSize={40} />
                      <Bar dataKey="Temp N/A"   stackId="c" fill={chartAmber}     maxBarSize={40} />
                      <Bar dataKey="Repurchase" stackId="c" fill={chartOrange}    maxBarSize={40} />
                      <Bar dataKey="Quarantine" stackId="c" fill={chartRed}       maxBarSize={40} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            {/* ── Row 11: Rec Inspection Status (both charts, same size, side by side) ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.recInsp}</span>}>
                {recInspData.length === 0 ? (
                  <EmptyState message="No receiving inspection activity today" icon={Activity} />
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={recInspData}
                          cx="50%" cy="45%"
                          outerRadius={90}
                          paddingAngle={3}
                          dataKey="value"
                          label={({ name, value, percent }: { name: string; value: number; percent: number }) =>
                            `${value} (${(percent * 100).toFixed(0)}%)`
                          }
                          labelLine={true}
                        >
                          {recInspData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                        </Pie>
                        <Tooltip contentStyle={makeTooltipStyle()} formatter={(v: unknown, name: unknown) => [`${v} inspections`, name]} />
                        <Legend
                          iconType="circle"
                          iconSize={10}
                          formatter={(value: string) => {
                            const entry = recInspData.find((d) => d.name === value);
                            return `${value}  (${entry?.value ?? 0})`;
                          }}
                          wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              {/* Rec NCR by Description — top 10 open receiving NCRs */}
              <Panel titleNode={<span>Open Rec NCRs by NC Type</span>}>
                {recNcrRows.filter((r) => (r.ncrStatus ?? '').toUpperCase() !== 'CLOSED').length === 0 ? (
                  <EmptyState message="No open receiving NCRs" icon={AlertTriangle} />
                ) : (() => {
                  const descMap: Record<string, number> = {};
                  recNcrRows.filter((r) => (r.ncrStatus ?? '').toUpperCase() !== 'CLOSED').forEach((r) => {
                    const desc = (r.ncDescription?.trim() || r.description?.trim() || r.poNumber?.trim() || 'Unknown').slice(0, 32);
                    // eslint-disable-next-line security/detect-object-injection
                    descMap[desc] = (descMap[desc] ?? 0) + 1;
                  });
                  const descData = Object.entries(descMap)
                    .map(([desc, count]) => ({ desc, count }))
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 10);
                  return (
                    <div style={{ width: '100%', height: Math.max(CHART_H, descData.length * 28 + 40) }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={descData} layout="vertical" margin={{ left: 8, right: 32, top: 4, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                          <XAxis type="number" tick={tickDim} allowDecimals={false} />
                          <YAxis type="category" dataKey="desc" tick={tickStyle} width={130} />
                          <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v: unknown) => [`${v} NCR${(v as number) !== 1 ? 's' : ''}`, 'Open']} />
                          <Bar dataKey="count" name="Open" fill={chartAmber} maxBarSize={22} radius={[0, 3, 3, 0]}>
                            <LabelList dataKey="count" position="right" style={{ fontSize: '10px', fontFamily: 'monospace', fill: chartAmber }} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  );
                })()}
              </Panel>
            </div>

            {/* ── Row 12: Tooling cert status — full width ── */}
            <Panel titleNode={<span>{gdash.panels.tooling}</span>}>
              {toolingStatusData.length === 0 ? (
                <EmptyState message="No tooling records" icon={Activity} />
              ) : (
                <div style={{ width: '100%', height: CHART_H }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={toolingStatusData} layout="vertical" margin={{ left: 8, right: 32, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                      <XAxis type="number" tick={tickDim} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" tick={tickStyle} width={110} />
                      <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v) => [`${v} tool${(v as number) !== 1 ? 's' : ''}`, 'Count']} />
                      <Bar dataKey="value" maxBarSize={22} radius={[0, 3, 3, 0]}>
                        {toolingStatusData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>

            {/* Bottom: S/N Delivery Overview */}
            <Panel titleNode={<span>{gdash.panels.delivery}</span>}>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {aircraft.map((a) => <DeliveryCard key={a.sn} metric={a} />)}
              </div>
            </Panel>

            {/* Show all toggle */}
            {hasMore && (
              <div className="flex justify-center pt-1 pb-2">
                <button
                  onClick={() => setShowAll((p) => !p)}
                  className="text-[11px] font-mono px-4 py-1.5 rounded-md transition-colors"
                  style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))', color: 'hsl(var(--muted-foreground))' }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = 'hsl(var(--foreground))')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = 'hsl(var(--muted-foreground))')}>
                  {showAll
                    ? `Show first 10 of ${allAircraftFiltered.length}`
                    : `Show all ${allAircraftFiltered.length} aircraft`}
                </button>
              </div>
            )}

          </>
        )}
      </div>
    </div>
  );
}
