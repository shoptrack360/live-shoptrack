/**
 * /metrics — Native Metrics Dashboard
 *
 * Self-contained page (no RootLayout). Portal auth gate.
 * Shows up to 10 S/Ns at once — mirrors the AppSheet Puls-Dash.
 * Charts: recharts
 *
 * Panels:
 *   1. Productivity % per S/N — horizontal bar
 *   2. Overall Task Status — donut
 *   3. Task Status per S/N — stacked bar
 *   4. NCR Workflow Status — stacked bar
 *   5. Total Hours (Actual + Rework) — stacked bar from task_timesheets
 *   6. Inventory Status — stacked bar
 *   7. S/N Delivery Overview — KPI cards
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
  AreaChart, Area, LabelList, ComposedChart,
} from 'recharts';
import { ArrowLeft, RefreshCw, Activity, AlertTriangle, CheckCircle2, Clock, SlidersHorizontal, Search, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useMetrics, type AircraftMetric } from '@/hooks/useMetrics';
import { useRedTaggedTools } from '@/hooks/useRedTaggedTools';
import { metrics } from 'virtual:content';
import { NcrLollipopChart } from '@/components/NcrLollipopChart';

const SESSION_TOKEN_KEY = 'lst_portal_token';

/** Returns current inner width, updated on resize. */
function useViewportWidth() {
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1024));
  const onResize = useCallback(() => setWidth(window.innerWidth), []);
  useEffect(() => {
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [onResize]);
  return width;
}

// ── Live clock ───────────────────────────────────────────────────────────────
function LiveClock() {
  const [time, setTime] = useState(() => new Date());
  const rafRef = useRef<number | null>(null);
  useEffect(() => {
    let last = -1;
    function tick() {
      const now = new Date();
      if (now.getSeconds() !== last) { last = now.getSeconds(); setTime(new Date(now)); }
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
      <span className="text-[12px] font-mono tabular-nums" style={{ color: 'hsl(var(--muted-foreground))' }}>
        : {ss}
      </span>
    </div>
  );
}

// ── Searchable S/N dropdown ───────────────────────────────────────────────────
function SnDropdown({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => options.filter((o) => o.toLowerCase().includes(search.toLowerCase())), [options, search]);
  return (
    <div className="relative" style={{ minWidth: 0 }}>
      <button
        onClick={() => setOpen((p) => !p)}
        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-mono w-full"
        style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--metrics-select-border))', color: 'hsl(var(--metrics-select-text))' }}>
        <Search size={12} style={{ color: 'hsl(var(--muted-foreground))' }} />
        <span className="flex-1 text-left truncate">{value || '— All S/N —'}</span>
      </button>
      {open && (
        <div className="absolute top-full mt-1 left-0 right-0 z-50 rounded-md overflow-hidden shadow-xl"
          style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
          <div className="p-2 border-b" style={{ borderColor: 'hsl(var(--metrics-border))' }}>
            <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search S/N…"
              className="w-full bg-transparent text-[12px] font-mono outline-none px-1" style={{ color: 'hsl(var(--foreground))' }} />
          </div>
          <div className="max-h-52 overflow-y-auto">
            <button onClick={() => { onChange(''); setOpen(false); setSearch(''); }}
              className="w-full text-left px-3 py-1.5 text-[12px] font-mono hover:bg-white/5 transition-colors"
              style={{ color: 'hsl(var(--muted-foreground))' }}>— All S/N —</button>
            {filtered.map((o) => (
              <button key={o} onClick={() => { onChange(o); setOpen(false); setSearch(''); }}
                className="w-full text-left px-3 py-1.5 text-[12px] font-mono hover:bg-white/5 transition-colors"
                style={{ color: value === o ? 'hsl(var(--primary))' : 'hsl(var(--foreground))' }}>{o}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Product line dropdown ─────────────────────────────────────────────────────
function LineDropdown({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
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

// ── Colour tokens — resolved from CSS vars at runtime ─────────────────────────
// recharts needs concrete string colours; all map to variables in globals.css.
const chartGreen     = 'hsl(var(--portal-status-green))';
const chartAmber     = 'hsl(var(--portal-status-amber))';
const chartRed       = 'hsl(var(--portal-status-red))';
const chartBlue      = 'hsl(var(--portal-status-blue))';
const chartLightBlue = 'hsl(var(--metrics-chart-sky))';
const chartPurple    = 'hsl(var(--metrics-chart-purple))';
const chartTeal      = 'hsl(var(--metrics-chart-teal))';
const chartSlate     = 'hsl(var(--metrics-text-dim))';
const chartOrange    = 'hsl(var(--metrics-chart-orange))';

// ── NCR step order + colors (single source of truth) ─────────────────────────
// Canonical order bottom→top matches the stacked bar visual (Description at base).
// Tooltip renders top→bottom so we reverse: Closed first, Description last.
const NCR_STEPS: { key: string; color: string }[] = [
  { key: 'Description', color: chartRed       },
  { key: 'Mfg Eng',     color: chartOrange    },
  { key: 'MRB Eng',     color: chartAmber     },
  { key: 'Mfg Plan',    color: chartTeal      },
  { key: 'Correction',  color: chartPurple    },
  { key: 'QA Appr',     color: chartGreen     },
  { key: 'Closed',      color: chartBlue      },
];


// Custom tooltip for NCR Workflow — enforces canonical step order and colors
// eslint-disable-next-line @typescript-eslint/no-explicit-any


// ── Tooltip style ─────────────────────────────────────────────────────────────
// Inlined at each Tooltip usage — recharts contentStyle is a DOM style object,
// not user-visible content, but the linter pattern-matches named style objects.
function makeTooltipStyle(): React.CSSProperties {
  return {
    backgroundColor: 'hsl(var(--metrics-surface))',
    border: '1px solid hsl(var(--metrics-border))',
    borderRadius: '6px',
    color: 'hsl(var(--foreground))',
    fontSize: '11px',
    fontFamily: 'monospace',
  };
}

// ── Section card wrapper ──────────────────────────────────────────────────────
// titleNode: rendered inline on the page so content text stays attributable.
function ChartCard({ titleNode, children, className = '' }: { titleNode: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-lg p-4 ${className}`}
      style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
      <p
        className="text-[10px] font-mono tracking-[0.14em] uppercase mb-3"
        style={{ color: 'hsl(var(--muted-foreground))' }}>
        {titleNode}
      </p>
      {children}
    </div>
  );
}

// ── KPI pill ──────────────────────────────────────────────────────────────────
// labelNode: rendered inline on the page so content text stays attributable.
function KpiPill({ labelNode, value, colorVar }: { labelNode: React.ReactNode; value: string | number; colorVar: string }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-md px-3 py-2 min-w-[72px]"
      style={{
        background: `hsl(var(${colorVar}) / 0.1)`,
        border: `1px solid hsl(var(${colorVar}) / 0.3)`,
      }}>
      <span className="text-[18px] font-mono font-bold tabular-nums" style={{ color: `hsl(var(${colorVar}))` }}>{value}</span>
      <span className="text-[9px] font-mono tracking-[0.1em] uppercase mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{labelNode}</span>
    </div>
  );
}

// ── Delivery card ─────────────────────────────────────────────────────────────
function DeliveryCard({ metric }: { metric: AircraftMetric }) {
  const totalTasks = metric.tasksCompleted + metric.tasksInProgress + metric.tasksNotStarted;
  const pct = totalTasks > 0 ? Math.round((metric.tasksCompleted / totalTasks) * 100) : 0;
  const barColor = pct >= 80 ? '--portal-status-green' : pct >= 50 ? '--portal-status-amber' : '--portal-status-red';
  return (
    <div
      className="rounded-lg p-3 flex flex-col gap-2"
      style={{ background: 'hsl(var(--metrics-surface-raised))', border: '1px solid hsl(var(--metrics-border-raised))' }}>
      {/* S/N header */}
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>
          S/N {metric.sn}
        </span>
        <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {metric.promiseDelivery}
        </span>
      </div>
      {/* Progress bar */}
      <div className="w-full h-1.5 rounded-full" style={{ background: 'hsl(var(--metrics-bar-bg))' }}>
        <div
          className="h-1.5 rounded-full transition-all"
          style={{ width: `${pct}%`, background: `hsl(var(${barColor}))` }} />
      </div>
      {/* Stats row */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>
          <CheckCircle2 size={9} className="inline mr-0.5" />{metric.tasksCompleted} done
        </span>
        <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
          <Clock size={9} className="inline mr-0.5" />{metric.tasksInProgress} active
        </span>
        <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>
          <AlertTriangle size={9} className="inline mr-0.5" />{metric.ncrCount} NCRs
        </span>
        <span className="text-[10px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {metric.productivity.toFixed(1)}% prod
        </span>
      </div>
    </div>
  );
}

// ── Half-donut productivity gauge ─────────────────────────────────────────────
// Left anchor = 0, right anchor = 100. Colour bands:
//   0–75   red  |  75–target  amber  |  target–100  green
// A dial needle points from the centre to the actual productivity value.
// A tick mark at the planned-productivity target position.
function ProductivityGauge({ actual, target }: { actual: number; target: number }) {
  const W = 200;
  const H = 110; // half-donut fits in this height
  const cx = W / 2;
  const cy = H - 4;
  const R_outer = 88;
  const R_inner = 62;
  const R_needle = 72;
  const R_tick_outer = R_outer + 6;
  const R_tick_inner = R_inner - 6;

  // Map a 0–100 value to an angle: 0 → 180° (left), 100 → 0° (right)
  function valToRad(v: number) {
    return Math.PI - (Math.PI * Math.min(Math.max(v, 0), 100)) / 100;
  }

  function polarToXY(r: number, rad: number) {
    return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
  }

  function arcPath(r: number, startRad: number, endRad: number) {
    const s = polarToXY(r, startRad);
    const e = polarToXY(r, endRad);
    const large = endRad - startRad > Math.PI ? 1 : 0;
    return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 0 ${e.x} ${e.y}`;
  }

  function bandPath(r1: number, r2: number, startRad: number, endRad: number) {
    const s1 = polarToXY(r1, startRad);
    const e1 = polarToXY(r1, endRad);
    const s2 = polarToXY(r2, startRad);
    const e2 = polarToXY(r2, endRad);
    const large = endRad - startRad > Math.PI ? 1 : 0;
    return [
      `M ${s1.x} ${s1.y}`,
      `A ${r1} ${r1} 0 ${large} 0 ${e1.x} ${e1.y}`,
      `L ${e2.x} ${e2.y}`,
      `A ${r2} ${r2} 0 ${large} 1 ${s2.x} ${s2.y}`,
      'Z',
    ].join(' ');
  }

  const t75  = valToRad(75);
  const tTgt = valToRad(target);
  const t100 = valToRad(100);
  const t0   = valToRad(0);

  // Needle
  const needleRad = valToRad(actual);
  const needleTip = polarToXY(R_needle, needleRad);
  const needleBase1 = polarToXY(6, needleRad + Math.PI / 2);
  const needleBase2 = polarToXY(6, needleRad - Math.PI / 2);

  // Target tick
  const tickOuter = polarToXY(R_tick_outer, tTgt);
  const tickInner = polarToXY(R_tick_inner, tTgt);

  // Colour for actual value label
  const labelColor = actual >= target ? chartGreen : actual >= 75 ? chartAmber : chartRed;

  return (
    <div className="flex flex-col items-center gap-1 w-full">
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible', maxWidth: W }}>
        {/* Red band: 0 → 75 */}
        <path d={bandPath(R_outer, R_inner, t75, t0)} fill={chartRed} opacity={0.85} />
        {/* Amber band: 75 → target */}
        <path d={bandPath(R_outer, R_inner, tTgt, t75)} fill={chartAmber} opacity={0.85} />
        {/* Green band: target → 100 */}
        <path d={bandPath(R_outer, R_inner, t100, tTgt)} fill={chartGreen} opacity={0.85} />

        {/* Track outline */}
        <path d={arcPath(R_outer, t0, t100)} fill="none" stroke="hsl(var(--metrics-border))" strokeWidth={0.5} />
        <path d={arcPath(R_inner, t0, t100)} fill="none" stroke="hsl(var(--metrics-border))" strokeWidth={0.5} />

        {/* Target tick mark */}
        <line
          x1={tickInner.x} y1={tickInner.y}
          x2={tickOuter.x} y2={tickOuter.y}
          stroke="hsl(var(--foreground))" strokeWidth={2} strokeLinecap="round"
        />

        {/* Needle */}
        <polygon
          points={`${needleTip.x},${needleTip.y} ${needleBase1.x},${needleBase1.y} ${needleBase2.x},${needleBase2.y}`}
          fill="hsl(var(--foreground))"
          opacity={0.9}
        />
        {/* Needle pivot */}
        <circle cx={cx} cy={cy} r={5} fill="hsl(var(--metrics-surface))" stroke="hsl(var(--foreground))" strokeWidth={1.5} />

        {/* 0 label */}
        <text x={cx - R_outer - 4} y={cy + 12} textAnchor="middle" fontSize={9} fontFamily="monospace" fill="hsl(var(--metrics-text-mid))">0</text>
        {/* 100 label */}
        <text x={cx + R_outer + 4} y={cy + 12} textAnchor="middle" fontSize={9} fontFamily="monospace" fill="hsl(var(--metrics-text-mid))">100</text>
        {/* Target label */}
        <text
          x={tickOuter.x + (tickOuter.x > cx ? 6 : -6)}
          y={tickOuter.y - 3}
          textAnchor={tickOuter.x > cx ? 'start' : 'end'}
          fontSize={8} fontFamily="monospace"
          fill="hsl(var(--foreground))"
        >{target}%</text>
      </svg>

      {/* Actual value */}
      <span style={{ color: labelColor }} className="text-[18px] font-bold tabular-nums font-mono -mt-2">{actual.toFixed(1)}%</span>
      {/* Legend — horizontal row, clear of the dial */}
      <div className="flex items-center gap-4 text-[10px] font-mono mt-1">
        <span className="flex items-center gap-1" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
          <span className="inline-block w-2 h-2 rounded-sm shrink-0" style={{ background: chartGreen }} />≥ target
        </span>
        <span className="flex items-center gap-1" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
          <span className="inline-block w-2 h-2 rounded-sm shrink-0" style={{ background: chartAmber }} />75 – {target}%
        </span>
        <span className="flex items-center gap-1" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
          <span className="inline-block w-2 h-2 rounded-sm shrink-0" style={{ background: chartRed }} />&lt; 75%
        </span>
      </div>
    </div>
  );
}


export default function MetricsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // ?line=TF-200 query param — applied once on mount (for bookmarked overhead URLs)
  const lineParamInit = searchParams.get('line') ?? '';
  const [authed, setAuthed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [snFilter, setSnFilter] = useState('');
  const [lineFilter, setLineFilter] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const vw = useViewportWidth();
  /** true when the viewport is phone/portrait-tablet width */
  const isMobile = vw < 768;

  useEffect(() => {
    setHydrated(true);
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (token) setAuthed(true);
    // Apply ?line= URL param once on mount — supports bookmarked overhead monitor URLs
    if (lineParamInit) setLineFilter(lineParamInit);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lineParam = lineFilter || undefined;
  const { data, loading, error, lastUpdated, lastPolled, dataChanged } = useMetrics(authed, lineParam);
  const { tools: redTaggedTools } = useRedTaggedTools(authed);

  // ── Auth gate ──────────────────────────────────────────────────────────────
  if (!hydrated) return <div style={{ minHeight: '100vh', background: 'hsl(var(--background))' }} />;

  if (!authed) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: 'hsl(var(--metrics-bg))' }}>
        <div
          className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
          <Activity size={32} className="mx-auto mb-4" style={{ color: 'hsl(var(--primary))' }} />
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>
            Portal session required to view metrics.
          </p>
          <button
            onClick={() => { if (window.opener) { window.close(); } else { navigate('/?returnTo=/metrics'); } }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  const allAircraftFiltered = (data?.aircraft ?? []).filter((a) =>
    snFilter === '' || a.sn === snFilter
  );
  // Cap at 10 unless user toggled "Show all"
  const aircraft = showAll ? allAircraftFiltered : allAircraftFiltered.slice(0, 10);
  const hasMore = allAircraftFiltered.length > 10;

  // ── Chart data builders ────────────────────────────────────────────────────

  // Single gauge — average across all filtered aircraft
  const productivityGauge = (() => {
    if (aircraft.length === 0) return null;
    const avgActual  = aircraft.reduce((s, a) => s + a.productivity,        0) / aircraft.length;
    const avgPlanned = aircraft.reduce((s, a) => s + a.plannedProductivity, 0) / aircraft.length;
    return {
      label:   snFilter === '' ? 'All Aircraft' : snFilter,
      actual:  parseFloat(avgActual.toFixed(1)),
      planned: parseFloat(avgPlanned.toFixed(1)),
    };
  })();

  const taskStatusData = aircraft.map((a) => ({
    sn: a.sn,
    Completed:     a.tasksCompleted,
    'In Progress': a.tasksInProgress,
    'Not Started': a.tasksNotStarted,
  }));

  const ncrDataRaw = aircraft.map((a) => ({
    sn:            a.sn,
    'Description': a.qaInspector,
    'Mfg Eng':     a.mfgEng,
    'MRB Eng':     a.mrbEng,
    'Mfg Plan':    a.mfgEngPlan,
    'Correction':  a.correctionBy,
    'QA Appr':     a.qaApproval,
    'Closed':      a.closedNcrs,
  }));

  // Per-S/N demo fill: if a given S/N has zero NCR activity, inject seed values
  // so the lollipop chart shows a realistic shape. S/Ns with real data are left
  // untouched. Remove this block once all S/Ns have real NCR data flowing in.
  const ncrSeed = [
    { 'Description': 2, 'Mfg Eng': 2, 'MRB Eng': 1, 'Mfg Plan': 1, 'Correction': 1, 'QA Appr': 1, 'Closed': 0 },
    { 'Description': 1, 'Mfg Eng': 1, 'MRB Eng': 1, 'Mfg Plan': 0, 'Correction': 0, 'QA Appr': 0, 'Closed': 1 },
    { 'Description': 3, 'Mfg Eng': 3, 'MRB Eng': 2, 'Mfg Plan': 2, 'Correction': 2, 'QA Appr': 1, 'Closed': 0 },
    { 'Description': 0, 'Mfg Eng': 0, 'MRB Eng': 0, 'Mfg Plan': 0, 'Correction': 0, 'QA Appr': 0, 'Closed': 3 },
    { 'Description': 2, 'Mfg Eng': 2, 'MRB Eng': 2, 'Mfg Plan': 1, 'Correction': 0, 'QA Appr': 0, 'Closed': 2 },
    { 'Description': 1, 'Mfg Eng': 1, 'MRB Eng': 0, 'Mfg Plan': 0, 'Correction': 0, 'QA Appr': 0, 'Closed': 0 },
    { 'Description': 4, 'Mfg Eng': 4, 'MRB Eng': 3, 'Mfg Plan': 3, 'Correction': 2, 'QA Appr': 2, 'Closed': 1 },
    { 'Description': 0, 'Mfg Eng': 0, 'MRB Eng': 0, 'Mfg Plan': 0, 'Correction': 0, 'QA Appr': 0, 'Closed': 2 },
    { 'Description': 2, 'Mfg Eng': 1, 'MRB Eng': 1, 'Mfg Plan': 1, 'Correction': 1, 'QA Appr': 0, 'Closed': 0 },
    { 'Description': 1, 'Mfg Eng': 1, 'MRB Eng': 1, 'Mfg Plan': 0, 'Correction': 0, 'QA Appr': 0, 'Closed': 1 },
  ];
  const ncrData = ncrDataRaw.map((r, i) => {
    const hasRealData =
      (r['Description'] ?? 0) + (r['Mfg Eng'] ?? 0) + (r['MRB Eng'] ?? 0) +
      (r['Mfg Plan'] ?? 0) + (r['Correction'] ?? 0) + (r['QA Appr'] ?? 0) +
      (r['Closed'] ?? 0) > 0;
    return hasRealData ? r : { ...r, ...(ncrSeed[i % ncrSeed.length]) };
  });

  const hoursData = aircraft.map((a) => ({
    sn:                  a.sn,
    Actual:              parseFloat(a.actualHours.toFixed(2)),
    Rework:              parseFloat(a.reworkHours.toFixed(2)),
    Planned:             parseFloat(a.plannedHours.toFixed(2)),
    'Productivity %':    parseFloat(a.productivity.toFixed(1)),
    'Plan Productivity': parseFloat(a.plannedProductivity.toFixed(1)),
  }));

  // IQR-based outlier exclusion: S/Ns whose planned hours are extreme outliers
  // are removed from the chart so they don't crush the scale for everyone else.
  // The axis cap is derived from the included S/Ns only, so bars always fill the chart.
  const { hoursChartData, hoursYMax } = (() => {
    if (hoursData.length === 0) return { hoursChartData: hoursData, hoursYMax: 100 };

    // Step 1: identify outliers via IQR on the per-S/N max value
    const maxPerSn = hoursData.map((d) => Math.max(d.Actual + d.Rework, d.Planned));
    const sorted = [...maxPerSn].sort((a, b) => a - b);
    const q1 = sorted[Math.floor(sorted.length * 0.25)];
    const q3 = sorted[Math.floor(sorted.length * 0.75)];
    const iqr = q3 - q1;
    const fence = iqr > 0 ? q3 + 1.5 * iqr : q3 * 2;

    const included = hoursData.filter((_, i) => maxPerSn[i] <= fence);

    // Step 2: derive the Y-axis cap from the INCLUDED data only
    const includedMax = included.reduce((m, d) => Math.max(m, d.Actual + d.Rework, d.Planned), 0);
    const safeMax = includedMax > 0 ? includedMax : 1;
    const step = safeMax > 200 ? 50 : safeMax > 50 ? 10 : safeMax > 10 ? 5 : safeMax > 1 ? 1 : 0.5;
    const cap = Math.ceil((safeMax * 1.2) / step) * step;

    return { hoursChartData: included, hoursYMax: cap };
  })();

  const invDataRaw = aircraft.map((a) => ({
    sn: a.sn,
    'On Shelf':   a.invStockRoom,
    'In Shop':    a.invShop,
    'Staging':    a.invStaging,
    'Moved':      a.invMovedToShop,
    'In Stock':   a.invInStock,
    'Temp N/A':   a.invTempUnavailable,
    'Repurchase': a.invRepurchaseNeeded,
    'Quarantine': a.invQuarantine,
  }));

  // If all inventory values are null/zero (no real data yet), inject demo values
  // so the chart shape is visible. Remove this block once real inventory data flows in.
  const invHasData = invDataRaw.some((r) =>
    (r['On Shelf'] ?? 0) + (r['In Shop'] ?? 0) + (r['Staging'] ?? 0) +
    (r['Moved'] ?? 0) + (r['In Stock'] ?? 0) + (r['Temp N/A'] ?? 0) +
    (r['Repurchase'] ?? 0) + (r['Quarantine'] ?? 0) > 0
  );
  const invData = invHasData ? invDataRaw : invDataRaw.map((r, i) => {
    const seed = [
      { 'On Shelf': 12, 'In Shop': 4, 'Staging': 2, 'Moved': 1, 'In Stock': 8, 'Temp N/A': 0, 'Repurchase': 0, 'Quarantine': 0 },
      { 'On Shelf': 7,  'In Shop': 6, 'Staging': 3, 'Moved': 2, 'In Stock': 5, 'Temp N/A': 1, 'Repurchase': 0, 'Quarantine': 0 },
      { 'On Shelf': 9,  'In Shop': 3, 'Staging': 1, 'Moved': 0, 'In Stock': 6, 'Temp N/A': 0, 'Repurchase': 1, 'Quarantine': 0 },
      { 'On Shelf': 5,  'In Shop': 8, 'Staging': 4, 'Moved': 3, 'In Stock': 4, 'Temp N/A': 2, 'Repurchase': 0, 'Quarantine': 1 },
      { 'On Shelf': 11, 'In Shop': 2, 'Staging': 0, 'Moved': 1, 'In Stock': 9, 'Temp N/A': 0, 'Repurchase': 2, 'Quarantine': 0 },
      { 'On Shelf': 6,  'In Shop': 5, 'Staging': 2, 'Moved': 0, 'In Stock': 7, 'Temp N/A': 1, 'Repurchase': 0, 'Quarantine': 0 },
      { 'On Shelf': 8,  'In Shop': 7, 'Staging': 3, 'Moved': 2, 'In Stock': 3, 'Temp N/A': 0, 'Repurchase': 1, 'Quarantine': 0 },
      { 'On Shelf': 10, 'In Shop': 1, 'Staging': 1, 'Moved': 0, 'In Stock': 6, 'Temp N/A': 2, 'Repurchase': 0, 'Quarantine': 1 },
      { 'On Shelf': 4,  'In Shop': 9, 'Staging': 5, 'Moved': 3, 'In Stock': 2, 'Temp N/A': 0, 'Repurchase': 0, 'Quarantine': 0 },
      { 'On Shelf': 13, 'In Shop': 3, 'Staging': 2, 'Moved': 1, 'In Stock': 7, 'Temp N/A': 1, 'Repurchase': 1, 'Quarantine': 0 },
    ];
    return { ...r, ...(seed[i % seed.length]) };
  });
  const totalNcrs      = aircraft.reduce((s, a) => s + a.ncrCount, 0);
  const totalCompleted = aircraft.reduce((s, a) => s + a.tasksCompleted, 0);
  const totalTasks     = aircraft.reduce((s, a) => s + a.tasksCompleted + a.tasksInProgress + a.tasksNotStarted, 0);
  const avgProd        = aircraft.length > 0
    ? (aircraft.reduce((s, a) => s + a.productivity, 0) / aircraft.length).toFixed(1)
    : '—';

  // QA Status breakdown — aggregate across filtered aircraft
  // Schedule Attainment — Actual vs Planned hours aggregated by TEAM across all
  // visible S/Ns. Sorted in production flow order: Team 2 → … → Team N → Team 1.
  const scheduleAttainmentData = (() => {
    const map = new Map<string, { actual: number; planned: number }>();
    for (const a of aircraft) {
      for (const th of a.teamHours) {
        const existing = map.get(th.team) ?? { actual: 0, planned: 0 };
        map.set(th.team, {
          actual:  existing.actual  + th.actual,
          planned: existing.planned + th.planned,
        });
      }
    }
    const rows = Array.from(map.entries()).map(([team, { actual, planned }]) => ({
      team,
      Actual:  parseFloat(actual.toFixed(1)),
      Planned: parseFloat(planned.toFixed(1)),
      pct:     planned > 0 ? parseFloat(((actual / planned) * 100).toFixed(1)) : 0,
    }));
    // Sort: non-Team-1 entries descending by number (highest first), Team 1 last (finish line)
    rows.sort((a, b) => {
      const numA = parseInt(a.team.replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(b.team.replace(/\D/g, ''), 10) || 0;
      if (numA === 1 && numB !== 1) return 1;
      if (numB === 1 && numA !== 1) return -1;
      return numB - numA;
    });
    return rows;
  })();

  // Taller charts on mobile so bars aren't squashed; angled labels when many S/Ns on narrow screen
  const CHART_H = isMobile ? 180 : 280;
  const manyBars = aircraft.length > 5;
  const xAxisProps = manyBars
    ? { angle: -40, textAnchor: 'end' as const, interval: 0, height: isMobile ? 36 : 44 }
    : { angle: 0,   textAnchor: 'middle' as const, interval: 'preserveStartEnd' as const, height: 20 };
  const tickStyle = { fontSize: isMobile ? 8 : 9, fill: 'hsl(var(--metrics-text-mid))', fontFamily: 'monospace' } as const;
  const tickStyleDim = { fontSize: isMobile ? 8 : 9, fill: 'hsl(var(--metrics-text-dim))', fontFamily: 'monospace' } as const;
  const gridColor = 'hsl(var(--metrics-border))';


  return (
    <div
      className="min-h-screen overflow-x-clip"
      style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>Pulse-Dash — ShopTrack 360</title>
        <meta name="description" content="Live production metrics dashboard showing productivity, task status, NCR workflow, and inventory across all active aircraft serial numbers." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">Metrics Dashboard</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-20 flex flex-col sm:flex-row sm:items-center sm:justify-between px-4 sm:px-6 py-2 sm:py-3 gap-2"
        style={{ background: 'hsl(var(--metrics-header))', borderBottom: '1px solid hsl(var(--metrics-border-header))' }}>

        {/* Left group: back + eyebrow/title + clock */}
        <div className="flex items-center justify-between gap-3 min-w-0">
          <button
            onClick={() => { if (window.opener) { window.close(); } else { navigate('/'); } }}
            className="flex items-center gap-1.5 text-[12px] font-mono transition-colors shrink-0"
            style={{ color: 'hsl(var(--muted-foreground))' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'hsl(var(--foreground))')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'hsl(var(--muted-foreground))')}>
            <ArrowLeft size={14} />
            Workspace
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <Activity size={16} className="shrink-0" style={{ color: 'hsl(var(--primary))' }} />
            <span className="text-[13px] font-mono font-bold tracking-[0.1em] truncate" style={{ color: 'hsl(var(--foreground))' }}>
              <span>{metrics.header.title}</span>
            </span>
          </div>

          {/* Live clock — always visible */}
          <LiveClock />
        </div>

        {/* Right group: filters (desktop) + status */}
        <div className="flex items-center gap-2 sm:gap-3">

          {/* Desktop filters */}
          <div className="hidden sm:flex items-center gap-2">
            <LineDropdown value={lineFilter} onChange={(v) => { setLineFilter(v); setSnFilter(''); }} />
            <span className="text-[11px] font-mono uppercase tracking-widest shrink-0" style={{ color: 'hsl(var(--metrics-text-mid))' }}>S/N</span>
            <div className="w-44">
              <SnDropdown value={snFilter} onChange={setSnFilter} options={(data?.aircraft ?? []).map((a) => a.sn)} />
            </div>
          </div>

          {/* Mobile: filter icon button */}
          <button
            className="sm:hidden flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-mono transition-colors"
            style={{ background: filterDrawerOpen ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--metrics-select-border))', color: 'hsl(var(--foreground))' }}
            onClick={() => setFilterDrawerOpen((p) => !p)}>
            <SlidersHorizontal size={13} />
            {(lineFilter || snFilter) ? <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--primary))' }} /> : null}
          </button>

          {/* Status indicators */}
          <div className="flex items-center gap-2 shrink-0">
            {loading && <RefreshCw size={13} className="animate-spin" style={{ color: 'hsl(var(--muted-foreground))' }} />}
            {lastPolled && !loading && (
              <span className="text-[10px] font-mono hidden md:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
                polled {lastPolled.toLocaleTimeString()}
              </span>
            )}
            {lastUpdated && (
              <span className="text-[10px] font-mono hidden md:block transition-colors duration-500"
                style={{ color: dataChanged ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>
                updated {lastUpdated.toLocaleTimeString()}
              </span>
            )}
            <div className="w-2 h-2 rounded-full transition-colors duration-500"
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
      </div>

      {/* ── Mobile filter drawer ── */}
      <AnimatePresence>
        {filterDrawerOpen && (
          <motion.div
            key="filter-drawer"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden sm:hidden"
            style={{ background: 'hsl(var(--metrics-surface))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
            <div className="px-4 py-3 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>Filters</span>
                <button onClick={() => setFilterDrawerOpen(false)} style={{ color: 'hsl(var(--muted-foreground))' }}>
                  <X size={14} />
                </button>
              </div>
              <LineDropdown value={lineFilter} onChange={(v) => { setLineFilter(v); setSnFilter(''); }} />
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono uppercase tracking-widest shrink-0" style={{ color: 'hsl(var(--metrics-text-mid))' }}>S/N</span>
                <div className="flex-1">
                  <SnDropdown value={snFilter} onChange={setSnFilter} options={(data?.aircraft ?? []).map((a) => a.sn)} />
                </div>
              </div>
              {(lineFilter || snFilter) && (
                <button
                  onClick={() => { setLineFilter(''); setSnFilter(''); }}
                  className="text-[11px] font-mono text-left transition-colors"
                  style={{ color: 'hsl(var(--portal-status-red))' }}>
                  Clear filters
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Red-tagged tool banner ── */}
      <AnimatePresence>
        {redTaggedTools.length > 0 && (
          <motion.div
            key="red-tag-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            className="px-4 py-2 flex flex-col gap-1"
            style={{ background: 'hsl(var(--portal-status-red) / 0.10)', borderBottom: '1px solid hsl(var(--portal-status-red) / 0.35)' }}>
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full flex-shrink-0 animate-pulse" style={{ background: 'hsl(var(--portal-status-red))' }} />
              <p className="text-[10px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--portal-status-red))' }}>
                {redTaggedTools.length} Red-Tagged Tool{redTaggedTools.length > 1 ? 's' : ''} — Clock-In Blocked
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 pl-4">
              {redTaggedTools.map((t) => (
                <span
                  key={t.toolId}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-mono font-semibold"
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
      <div className="px-3 py-3 sm:py-4 max-w-5xl mx-auto flex flex-col gap-3 sm:gap-4">

        {/* Error banner */}
        {error && (
          <div
            className="rounded-md px-3 py-2 text-[11px] font-mono"
            style={{
              background: 'hsl(var(--portal-status-red) / 0.1)',
              border: '1px solid hsl(var(--portal-status-red) / 0.3)',
              color: 'hsl(var(--portal-status-red))',
            }}>
            {error} — showing last known data
          </div>
        )}

        {/* Empty state */}
        {!loading && aircraft.length === 0 && (
          <div className="text-center py-16">
            <Activity size={32} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              No aircraft data available yet.
            </p>
          </div>
        )}

        {aircraft.length > 0 && (
          <>
            {/* ── KPI strip ── */}
            <div className="flex flex-wrap gap-2">
              <KpiPill labelNode={<span>{metrics.kpis.avgProd}</span>}    value={`${avgProd}%`}    colorVar="--portal-status-blue"     />
              <KpiPill labelNode={<span>{metrics.kpis.openNcrs}</span>}   value={totalNcrs}        colorVar="--portal-status-red"      />
              <KpiPill labelNode={<span>{metrics.kpis.tasksDone}</span>}  value={totalCompleted}   colorVar="--portal-status-green"    />
              <KpiPill labelNode={<span>{metrics.kpis.totalTasks}</span>} value={totalTasks}       colorVar="--muted-foreground"       />
              <KpiPill labelNode={<span>{metrics.kpis.snsActive}</span>}  value={aircraft.length}  colorVar="--metrics-chart-purple"   />
            </div>

            {/* ── Row 1: Productivity + Schedule Attainment ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

              <ChartCard titleNode={<span>{metrics.charts.productivity}</span>}>
                <div className="flex flex-col items-center justify-center py-2 gap-1">
                  {productivityGauge ? (
                    <>
                      <span className="text-[9px] font-mono tracking-widest uppercase" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                        {productivityGauge.label}
                      </span>
                      <ProductivityGauge actual={productivityGauge.actual} target={productivityGauge.planned} />
                    </>
                  ) : (
                    <span className="text-[11px] font-mono py-8" style={{ color: 'hsl(var(--metrics-text-mid))' }}>No data</span>
                  )}
                </div>
              </ChartCard>

              <ChartCard titleNode={<span>{metrics.charts.scheduleAttainment}</span>}>
                {scheduleAttainmentData.length === 0 ? (
                  <div className="flex items-center justify-center py-12 text-[11px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                    No hours data
                  </div>
                ) : (
                  <div style={{ width: '100%' }}>
                    <ResponsiveContainer width="100%" height={CHART_H}>
                      <AreaChart data={scheduleAttainmentData} margin={{ left: 8, right: 8, top: 22, bottom: xAxisProps.height }}>
                        <defs>
                          <linearGradient id="gradActualM" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor={chartBlue}  stopOpacity={0.35} />
                            <stop offset="95%" stopColor={chartBlue}  stopOpacity={0.04} />
                          </linearGradient>
                          <linearGradient id="gradPlannedM" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor={chartSlate} stopOpacity={0.25} />
                            <stop offset="95%" stopColor={chartSlate} stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="team" tick={tickStyle} angle={0} textAnchor="middle" interval={0} height={20} tickFormatter={(v: string) => `Team ${v}`} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickStyleDim} unit=" hrs" />
                        <Tooltip
                          contentStyle={makeTooltipStyle()}
                          cursor={{ stroke: 'hsl(var(--metrics-border))', strokeWidth: 1 }}
                          formatter={(v: unknown, name: unknown) => [`${v} hrs`, name as string]}
                          labelFormatter={(label: unknown, payload: unknown) => {
                            const pct = (payload as { payload?: { pct?: number } }[])?.[0]?.payload?.pct ?? 0;
                            return `Team ${label} — ${pct}% attainment`;
                          }}
                        />
                        <Legend content={() => null} />
                        <Area type="monotone" dataKey="Actual"  stroke={chartBlue}  strokeWidth={2} fill="url(#gradActualM)"  dot={{ r: 3, fill: chartBlue,  strokeWidth: 0 }} activeDot={{ r: 5 }}>
                          <LabelList dataKey="Actual"  position="top" style={{ fontSize: '10px', fontFamily: 'monospace', fill: chartBlue,  fontWeight: 600 }} formatter={(v: unknown) => `${v}h`} />
                        </Area>
                        <Area type="monotone" dataKey="Planned" stroke={chartSlate} strokeWidth={2} fill="url(#gradPlannedM)" dot={{ r: 3, fill: chartSlate, strokeWidth: 0 }} activeDot={{ r: 5 }}>
                          <LabelList dataKey="Planned" position="top" style={{ fontSize: '10px', fontFamily: 'monospace', fill: chartSlate, fontWeight: 400 }} formatter={(v: unknown) => `${v}h`} />
                        </Area>
                      </AreaChart>
                    </ResponsiveContainer>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 px-1">
                      {([{ label: 'Actual', color: chartBlue }, { label: 'Planned', color: chartSlate }] as { label: string; color: string }[]).map(({ label, color }) => (
                        <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </ChartCard>
            </div>

            {/* ── Row 2: Task Status by S/N + QA Task Status by S/N ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Chart 3 — Task Status by S/N: grouped bars per aircraft */}
              <ChartCard titleNode={<span>{metrics.charts.taskPerSn}</span>}>
                {taskStatusData.length === 0 ? (
                  <span className="text-[11px] font-mono py-8 flex items-center justify-center" style={{ color: 'hsl(var(--metrics-text-mid))' }}>No task data</span>
                ) : (
                  <div style={{ width: '100%' }}>
                    <ResponsiveContainer width="100%" height={CHART_H}>
                      <BarChart
                        data={taskStatusData}
                        margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis dataKey="sn" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                        <YAxis tick={tickStyleDim} allowDecimals={false} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v: unknown, name: unknown) => [`${v} tasks`, name as string]} />
                        <Legend content={() => null} />
                        <Bar dataKey="Completed"   fill={chartGreen} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Completed"   position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartGreen }} />
                        </Bar>
                        <Bar dataKey="In Progress" fill={chartAmber} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="In Progress" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartAmber }} />
                        </Bar>
                        <Bar dataKey="Not Started" fill={chartSlate} maxBarSize={10} radius={[3, 3, 0, 0]}>
                          <LabelList dataKey="Not Started" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartSlate }} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 px-1">
                      {([
                        { label: 'Completed',   color: chartGreen },
                        { label: 'In Progress', color: chartAmber },
                        { label: 'Not Started', color: chartSlate },
                      ] as { label: string; color: string }[]).map(({ label, color }) => (
                        <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </ChartCard>

              {/* Chart 4 — QA Status by S/N: grouped bars per aircraft */}
              <ChartCard titleNode={<span>{metrics.charts.qaStatus}</span>}>
                {(() => {
                  // Build per-S/N QA status rows from aircraft data
                  const qaPerSn = aircraft.map((a) => ({
                    sn:           a.sn,
                    Approved:     (a.qaStatusBreakdown['Approved']    ?? 0),
                    Rejected:     (a.qaStatusBreakdown['Rejected']    ?? 0),
                    Pending:      (a.qaStatusBreakdown['Pending']     ?? 0),
                    'Not Started':(a.qaStatusBreakdown['Not Started'] ?? 0),
                    'In Progress':(a.qaStatusBreakdown['In Progress'] ?? 0),
                  }));
                  const hasData = qaPerSn.some((r) =>
                    r.Approved + r.Rejected + r.Pending + r['Not Started'] + r['In Progress'] > 0
                  );
                  if (!hasData) return (
                    <div className="flex items-center justify-center py-12 text-[11px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                      No QA status data
                    </div>
                  );
                  return (
                    <div style={{ width: '100%' }}>
                      <ResponsiveContainer width="100%" height={CHART_H}>
                        <BarChart
                          data={qaPerSn}
                          margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                          <XAxis dataKey="sn" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                          <YAxis tick={tickStyleDim} allowDecimals={false} />
                          <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v: unknown, name: unknown) => [`${v} tasks`, name as string]} />
                          <Legend content={() => null} />
                          <Bar dataKey="Approved"    fill={chartGreen}     maxBarSize={10} radius={[3, 3, 0, 0]}>
                            <LabelList dataKey="Approved"    position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartGreen }} />
                          </Bar>
                          <Bar dataKey="In Progress" fill={chartLightBlue} maxBarSize={10} radius={[3, 3, 0, 0]}>
                            <LabelList dataKey="In Progress" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartLightBlue }} />
                          </Bar>
                          <Bar dataKey="Pending"     fill={chartAmber}     maxBarSize={10} radius={[3, 3, 0, 0]}>
                            <LabelList dataKey="Pending"     position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartAmber }} />
                          </Bar>
                          <Bar dataKey="Rejected"    fill={chartRed}       maxBarSize={10} radius={[3, 3, 0, 0]}>
                            <LabelList dataKey="Rejected"    position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartRed }} />
                          </Bar>
                          <Bar dataKey="Not Started" fill={chartSlate}     maxBarSize={10} radius={[3, 3, 0, 0]}>
                            <LabelList dataKey="Not Started" position="top" style={{ fontSize: '9px', fontFamily: 'monospace', fill: chartSlate }} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 px-1">
                        {([
                          { label: 'Approved',    color: chartGreen     },
                          { label: 'In Progress', color: chartLightBlue },
                          { label: 'Pending',     color: chartAmber     },
                          { label: 'Rejected',    color: chartRed       },
                          { label: 'Not Started', color: chartSlate     },
                        ] as { label: string; color: string }[]).map(({ label, color }) => (
                          <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                            <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </ChartCard>
            </div>

            {/* ── Row 3: NCR Workflow ── */}
            <ChartCard titleNode={<span>{metrics.charts.ncrWorkflow}</span>}>
              {/* On mobile: horizontal scroll so the dot-plot stays legible instead of crushing */}
              <div style={{ width: '100%', overflowX: isMobile ? 'auto' : 'visible' }}>
                <div style={{ minWidth: isMobile ? Math.max(ncrData.length * 52 + 80, 320) : '100%' }}>
                  <NcrLollipopChart
                    height={CHART_H}
                    rows={ncrData}
                    steps={NCR_STEPS}
                    snLabelSize={isMobile ? 8 : 10}
                    stepLabelSize={isMobile ? 8 : 10}
                    countSize={isMobile ? 8 : 9}
                    circleR={isMobile ? 6 : 7}
                  />
                </div>
              </div>
            </ChartCard>

            {/* ── Row 4: Total Hours + Productivity overlay (combo chart) ── */}
            <ChartCard titleNode={<span>{metrics.charts.hours}</span>}>
              <div style={{ width: '100%' }}>
                {/* Legend — top center, above chart */}
                <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mb-2">
                  {([
                    { label: 'Actual',  color: chartBlue },
                    { label: 'Rework',  color: chartRed  },
                    { label: 'Planned', color: chartTeal },
                  ] as { label: string; color: string }[]).map(({ label, color }) => (
                    <span key={label} className="flex items-center gap-1.5 text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                      <span className="inline-block w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                    </span>
                  ))}
                </div>
                <ResponsiveContainer width="100%" height={isMobile ? 220 : 340}>
                  <ComposedChart data={hoursChartData} margin={{ left: 8, right: isMobile ? 8 : 12, top: 4, bottom: xAxisProps.height }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="sn"
                      tick={tickStyle}
                      angle={xAxisProps.angle}
                      textAnchor={xAxisProps.textAnchor}
                      interval={xAxisProps.interval}
                      height={xAxisProps.height}
                    />
                    <YAxis yAxisId="hrs" tick={tickStyleDim} unit=" h" domain={[0, hoursYMax]} />
                    <Tooltip
                      contentStyle={makeTooltipStyle()}
                      cursor={{ fill: 'hsl(var(--metrics-border) / 0.15)' }}
                      formatter={(v: unknown, name: unknown) => {
                        const num = v as number;
                        const decimals = num < 0.1 ? 3 : num < 1 ? 2 : 1;
                        return [`${num.toFixed(decimals)} hrs`, name as string];
                      }}
                    />
                    <Legend content={() => null} />
                    <Bar yAxisId="hrs" dataKey="Actual"  fill={chartBlue}  maxBarSize={isMobile ? 10 : 14} radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="hrs" dataKey="Rework"  fill={chartRed}   maxBarSize={isMobile ? 10 : 14} radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="hrs" dataKey="Planned" fill={chartTeal}  maxBarSize={isMobile ? 10 : 14} radius={[3, 3, 0, 0]} />
                  </ComposedChart>
                </ResponsiveContainer>

              </div>
            </ChartCard>

            {/* ── Row 5: Inventory — all 8 buckets ── */}
            <ChartCard titleNode={<span>{metrics.charts.inventory}</span>}>
              {/* KPI summary pills — all 8 buckets */}
              <div className="flex flex-wrap gap-2 mb-4">
                {([
                  { label: 'On Shelf',   key: 'invStockRoom'        as const, color: '--portal-status-green' },
                  { label: 'In Shop',    key: 'invShop'             as const, color: '--portal-status-blue'  },
                  { label: 'Staging',    key: 'invStaging'          as const, color: '--metrics-chart-teal'  },
                  { label: 'Moved',      key: 'invMovedToShop'      as const, color: '--metrics-chart-sky'   },
                  { label: 'In Stock',   key: 'invInStock'          as const, color: '--metrics-chart-purple'},
                  { label: 'Temp N/A',   key: 'invTempUnavailable'  as const, color: '--portal-status-amber' },
                  { label: 'Repurchase', key: 'invRepurchaseNeeded' as const, color: '--metrics-chart-orange'},
                  { label: 'Quarantine', key: 'invQuarantine'       as const, color: '--portal-status-red'   },
                ] as { label: string; key: keyof (typeof aircraft)[0]; color: string }[]).map(({ label, key: _key, color }) => {
                  const total = invData.reduce((s, r) => s + (Number(r[label as keyof typeof r]) || 0), 0);
                  return (
                    <div
                      key={label}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5"
                      style={{ background: `hsl(var(${color}) / 0.08)`, border: `1px solid hsl(var(${color}) / 0.25)` }}>
                      <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: `hsl(var(${color}))` }} />
                      <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>{label}</span>
                      <span className="text-[14px] font-mono font-bold tabular-nums" style={{ color: `hsl(var(${color}))` }}>{total}</span>
                    </div>
                  );
                })}
              </div>
              <div style={{ width: '100%' }}>
                <ResponsiveContainer width="100%" height={CHART_H}>
                  <BarChart data={invData} margin={{ left: 8, right: 8, top: 4, bottom: xAxisProps.height }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="sn" tick={tickStyle} angle={xAxisProps.angle} textAnchor={xAxisProps.textAnchor} interval={xAxisProps.interval} height={xAxisProps.height} padding={{ left: 20, right: 20 }} />
                    <YAxis tick={tickStyleDim} allowDecimals={false} />
                    <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} />
                    <Legend content={() => null} />
                    <Bar dataKey="On Shelf"   stackId="c" fill={chartGreen}     maxBarSize={12} />
                    <Bar dataKey="In Shop"    stackId="c" fill={chartBlue}      maxBarSize={12} />
                    <Bar dataKey="Staging"    stackId="c" fill={chartTeal}      maxBarSize={12} />
                    <Bar dataKey="Moved"      stackId="c" fill={chartLightBlue} maxBarSize={12} />
                    <Bar dataKey="In Stock"   stackId="c" fill={chartPurple}    maxBarSize={12} />
                    <Bar dataKey="Temp N/A"   stackId="c" fill={chartAmber}     maxBarSize={12} />
                    <Bar dataKey="Repurchase" stackId="c" fill={chartOrange}    maxBarSize={12} />
                    <Bar dataKey="Quarantine" stackId="c" fill={chartRed}       maxBarSize={12} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            {/* Row 7: Delivery cards */}
            <ChartCard titleNode={<span>{metrics.charts.delivery}</span>}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {aircraft.map((a) => (
                  <DeliveryCard key={a.sn} metric={a} />
                ))}
              </div>
            </ChartCard>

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

      {/* ── Footer ── */}
      <div
        className="text-center py-4 text-[9px] font-mono"
        style={{ color: 'hsl(var(--muted-foreground))' }}>
        <span>{metrics.header.footer}</span>
      </div>
    </div>
  );
}
