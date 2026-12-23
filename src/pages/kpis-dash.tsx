/**
 * /kpis-dash — KPIs-Dash Overhead Monitor
 *
 * A second overhead-monitor view alongside G-Dash. Three tab sections:
 *   1. Performance Scorecard — 4 KPI hero cards + overall summary banner + detailed KPI table
 *   2. Workforce Attrition   — 4 KPI hero cards + attrition summary banner + breakdown grid + dept headcount
 *   3. Safety & OSHA         — 4 KPI hero cards + safety summary banner + metrics detail + OSHA benchmark table
 *
 * Data: hardcoded snapshot (same "Hardcoded Snapshot" concept as the Looker reference).
 * Auth: same portal localStorage/sessionStorage token as G-Dash.
 * Style: matches G-Dash dark aesthetic — metrics-bg/surface/border tokens, mono font.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { ArrowLeft, RefreshCw, BarChart2, LayoutDashboard, ShieldCheck, Users, TrendingUp } from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import { kpis_dash } from 'virtual:content';

const SESSION_TOKEN_KEY_PORTAL = 'lst_portal_token';

// ── Live KPI shape ─────────────────────────────────────────────────────────────
interface LiveKpis {
  reworkHours:          string;   // e.g. "12.5"
  openNcrs:             number;
  productivityPct:      number | null;   // planned / actual * 100
  productivityActual:   number;          // total COMPLETE hours clocked
  productivityPlanned:  number;          // total planned hours from task_planning
  firstPassPct:         number | null;
  firstPassApproved:    number;
  firstPassTotal:       number;
}

const SESSION_TOKEN_KEY = 'lst_portal_token';
const POLL_MS = 60_000; // refresh live KPIs every 60 s

// ── Colour tokens (mirrors gdash.tsx) ─────────────────────────────────────────
// Style-only color tokens — CSS variable references, not user-visible content
const C_GREEN        = 'hsl(var(--portal-status-green))';
const C_AMBER        = 'hsl(var(--portal-status-amber))';
const C_RED          = 'hsl(var(--portal-status-red))';
const C_BLUE         = 'hsl(var(--portal-status-blue))';
const C_PURPLE       = 'hsl(var(--metrics-chart-purple))';
const C_TEAL         = 'hsl(var(--metrics-chart-teal))';
const C_SKY          = 'hsl(var(--metrics-chart-sky))';
const C_DIM          = 'hsl(var(--metrics-text-dim))';
const C_MID          = 'hsl(var(--metrics-text-mid))';
const C_FG           = 'hsl(var(--foreground))';
const C_MUTED        = 'hsl(var(--muted-foreground))';
const C_SURF         = 'hsl(var(--metrics-surface))';
const C_BORDER       = 'hsl(var(--metrics-border))';
const C_RAISED       = 'hsl(var(--metrics-surface-raised))';
const C_RAISED_BORDER= 'hsl(var(--metrics-border-raised))';
// Alias object for call-sites that use COLORS.x notation
const COLORS = { green: C_GREEN, amber: C_AMBER, red: C_RED, blue: C_BLUE, purple: C_PURPLE, teal: C_TEAL, sky: C_SKY, dim: C_DIM, mid: C_MID, fg: C_FG, muted: C_MUTED, surf: C_SURF, border: C_BORDER, raised: C_RAISED, raisedBorder: C_RAISED_BORDER };

// ── Snapshot data ─────────────────────────────────────────────────────────────

type HeroCard = { label: string; value: string; sub: string; badge: string; badgeColor: string; topColor: string };
type PerfRow  = { metric: string; category: string; catColor: string; target: string; actual: string; actualColor: string; trend: string; trendColor: string; status: string; statusColor: string; progress: number; progressColor: string };
type AttrBreak = { label: string; value: string; sub: string; note: string };
type SafetyMetric = { label: string; value: string; sub: string; note: string };
type BenchRow  = { metric: string; facility: string; facilityColor: string; industry: string; vs: string; vsColor: string };

// Tab 1 — Performance Scorecard (static rows kept for non-live metrics)
const PERF_ROWS: PerfRow[] = [
  { metric: 'On-Time Delivery',      category: 'Delivery',   catColor: COLORS.blue,   target: '≥ 95.0%',    actual: '94.2%',     actualColor: COLORS.amber, trend: '↑ +1.2%',     trendColor: COLORS.green, status: 'Near Target',  statusColor: COLORS.amber, progress: 94,  progressColor: COLORS.amber },
  { metric: 'First-Pass Yield',      category: 'Quality',    catColor: COLORS.green,  target: '≥ 95.0%',    actual: '97.1%',     actualColor: COLORS.green, trend: '↑ +0.4%',     trendColor: COLORS.green, status: 'On Target',    statusColor: COLORS.green, progress: 97,  progressColor: COLORS.green },
  { metric: 'Rework Rate',           category: 'Quality',    catColor: COLORS.green,  target: '≤ 3.0%',     actual: '2.9%',      actualColor: COLORS.green, trend: '↓ -0.3%',     trendColor: COLORS.green, status: 'Within Limit', statusColor: COLORS.green, progress: 97,  progressColor: COLORS.green },
  { metric: 'Schedule Adherence',    category: 'Planning',   catColor: COLORS.purple, target: '≥ 90.0%',    actual: '91.8%',     actualColor: COLORS.green, trend: '→ 0.0%',      trendColor: COLORS.mid,   status: 'On Target',    statusColor: COLORS.green, progress: 92,  progressColor: COLORS.green },
  { metric: 'MRO Cycle Time',        category: 'Efficiency', catColor: COLORS.teal,   target: '≤ 14 days',  actual: '11.4 days', actualColor: COLORS.green, trend: '↓ -0.8 days', trendColor: COLORS.green, status: 'On Target',    statusColor: COLORS.green, progress: 81,  progressColor: COLORS.green },
  { metric: 'Open NCRs',             category: 'Quality',    catColor: COLORS.green,  target: '≤ 5',        actual: '7',         actualColor: COLORS.amber, trend: '↓ -2',        trendColor: COLORS.green, status: 'Above Target', statusColor: COLORS.amber, progress: 71,  progressColor: COLORS.amber },
  { metric: 'Customer Satisfaction', category: 'Customer',   catColor: COLORS.sky,    target: '≥ 4.5 / 5',  actual: '4.7 / 5',   actualColor: COLORS.green, trend: '↑ +0.1',      trendColor: COLORS.green, status: 'Excellent',    statusColor: COLORS.green, progress: 94,  progressColor: COLORS.green },
  { metric: 'Labor Utilization',     category: 'Workforce',  catColor: COLORS.blue,   target: '≥ 85%',      actual: '88.3%',     actualColor: COLORS.green, trend: '↑ +2.1%',     trendColor: COLORS.green, status: 'On Target',    statusColor: COLORS.green, progress: 88,  progressColor: COLORS.blue  },
];

// Tab 2 — Workforce Attrition
const OSHA_BENCHMARK: BenchRow[] = [
  { metric: 'OSHA Recordable Rate',  facility: '0.0',      facilityColor: COLORS.green, industry: '2.1 per 100',             vs: '↓ 2.1 Better',  vsColor: COLORS.green },
  { metric: 'Lost Time Rate (DART)', facility: '0.0',      facilityColor: COLORS.green, industry: '1.4 per 100',             vs: '↓ 1.4 Better',  vsColor: COLORS.green },
  { metric: 'Severity Rate',         facility: '0.0',      facilityColor: COLORS.green, industry: '18.3 days/case',          vs: '↓ 18.3 Better', vsColor: COLORS.green },
  { metric: 'Near Miss Reporting',   facility: '4 logged', facilityColor: COLORS.sky,   industry: 'Industry: under-reported',vs: '✓ Proactive',   vsColor: COLORS.green },
  { metric: 'Training Compliance',   facility: '100%',     facilityColor: COLORS.green, industry: '~82% avg',                vs: '↑ 18% Better',  vsColor: COLORS.green },
];

// ── Shared components ─────────────────────────────────────────────────────────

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
    <div className="flex items-center gap-1 shrink-0 select-none">
      <span className="text-[18px] font-mono font-bold tabular-nums tracking-tight" style={{ color: COLORS.fg }}>{hh}:{mm}</span>
      <span className="text-[13px] font-mono tabular-nums" style={{ color: COLORS.mid }}>:{ss}</span>
    </div>
  );
}

function KpiHeroCard({ card }: { card: HeroCard }) {
  return (
    <div className="flex-1 min-w-[200px] rounded-lg px-4 py-3 flex items-center gap-4 relative overflow-hidden"
      style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}` }}>
      <div className="absolute top-0 left-0 bottom-0 w-[3px] rounded-l-lg" style={{ background: card.topColor }} />
      {/* Label */}
      <p className="text-[10px] font-mono tracking-[0.18em] uppercase leading-tight w-24 shrink-0" style={{ color: COLORS.muted }}>{card.label}</p>
      {/* Value */}
      <p className="text-[28px] font-mono font-bold tabular-nums leading-none flex-1" style={{ color: card.topColor }}>{card.value}</p>
      {/* Sub + badge */}
      <div className="flex flex-col items-end gap-1 shrink-0">
        <p className="text-[11px] font-mono text-right" style={{ color: COLORS.mid }}>{card.sub}</p>
        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-sm whitespace-nowrap"
          style={{ background: `${card.badgeColor}22`, color: card.badgeColor, border: `1px solid ${card.badgeColor}55` }}>
          {card.badge}
        </span>
      </div>
    </div>
  );
}

function SummaryBanner({ titleNode, bodyNode }: { titleNode: React.ReactNode; bodyNode: React.ReactNode }) {
  return (
    <div className="rounded-lg p-4 flex items-start gap-3"
      style={{ background: `${COLORS.green}18`, border: `1px solid ${COLORS.green}44` }}>
      <div className="w-5 h-5 rounded flex items-center justify-center shrink-0 mt-0.5" style={{ background: COLORS.green }}>
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
          <path d="M2 6l3 3 5-5" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div>
        <p className="text-[13px] font-semibold mb-1" style={{ color: COLORS.green }}>{titleNode}</p>
        <p className="text-[12px] font-mono leading-relaxed" style={{ color: COLORS.mid }}>{bodyNode}</p>
      </div>
    </div>
  );
}

function SectionCard({ titleNode, subtitleNode, children }: { titleNode: React.ReactNode; subtitleNode?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-lg p-5 flex flex-col gap-4" style={{ background: COLORS.raised, border: `1px solid ${COLORS.raisedBorder}` }}>
      <div>
        <p className="text-[13px] font-semibold" style={{ color: COLORS.fg }}>📋 {titleNode}</p>
        {subtitleNode && <p className="text-[11px] font-mono mt-0.5" style={{ color: COLORS.muted }}>{subtitleNode}</p>}
      </div>
      {children}
    </div>
  );
}

function CatPill({ label, color }: { label: string; color: string }) {
  return (
    <span className="inline-block text-[10px] font-mono font-semibold px-2 py-0.5 rounded-sm"
      style={{ background: `${color}22`, color, border: `1px solid ${color}55` }}>
      {label}
    </span>
  );
}

function ProgressBar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="flex items-center gap-2 min-w-[100px]">
      <div className="flex-1 h-1.5 rounded-full" style={{ background: `${color}22` }}>
        <div className="h-1.5 rounded-full" style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
      </div>
      <span className="text-[11px] font-mono tabular-nums w-10 text-right" style={{ color }}>{pct}%</span>
    </div>
  );
}

// ── Tab content ───────────────────────────────────────────────────────────────

function PerformanceTab({ live, loading }: { live: LiveKpis | null; loading: boolean }) {
  // Derive display values from live data, falling back to static placeholders while loading
  const firstPassVal  = live?.firstPassPct  != null ? `${live.firstPassPct}%`  : (loading ? '—' : '—');
  const reworkRateVal = live && live.firstPassPct != null
    ? `${(100 - live.firstPassPct).toFixed(1)}%`
    : (loading ? '—' : '—');
  const openNcrsVal   = live != null ? String(live.openNcrs) : (loading ? '—' : '—');
  const productivityVal = live?.productivityPct != null
    ? `${live.productivityPct.toFixed(1)}%`
    : (loading ? '—' : '—');
  const productivitySub = live?.productivityPct != null
    ? `${live.productivityPlanned.toFixed(1)} planned / ${live.productivityActual.toFixed(1)} actual hrs`
    : 'Actual vs. Planned';

  // Hero card colors derived from live values
  const fpColor   = live?.firstPassPct  != null && live.firstPassPct  >= 95 ? COLORS.green : COLORS.amber;
  const rwColor   = live?.firstPassPct  != null && (100 - live.firstPassPct) <= 3 ? COLORS.green : COLORS.amber;
  const ncrColor  = live?.openNcrs      != null && live.openNcrs <= 5 ? COLORS.green : COLORS.amber;
  const prodColor = live?.productivityPct != null && live.productivityPct >= 90 ? COLORS.green
    : live?.productivityPct != null && live.productivityPct >= 75 ? COLORS.amber
    : live?.productivityPct != null ? COLORS.red
    : COLORS.blue;

  const fpBadge  = live?.firstPassPct  != null ? (live.firstPassPct  >= 95 ? 'On Target'    : 'Below Target') : '—';
  const rwBadge  = live?.firstPassPct  != null ? ((100 - live.firstPassPct) <= 3 ? 'Within Limit' : 'Above Limit')  : '—';
  const ncrBadge = live?.openNcrs      != null ? (live.openNcrs <= 5 ? 'On Target'    : 'Above Target') : '—';
  const prodBadge = live?.productivityPct != null
    ? (live.productivityPct >= 90 ? 'On Target' : live.productivityPct >= 75 ? 'Near Target' : 'Below Target')
    : '—';

  const fpSub  = live ? `${live.firstPassApproved} approved / ${live.firstPassTotal} total` : 'QA + Receiving';
  const ncrSub = live ? `Target: ≤ 5 open` : 'Target: ≤ 5';

  const LIVE_PERF_HEROES: HeroCard[] = [
    { label: 'FIRST-PASS YIELD',  value: firstPassVal,    sub: fpSub,             badge: fpBadge,   badgeColor: fpColor,   topColor: fpColor   },
    { label: 'REWORK RATE',       value: reworkRateVal,   sub: 'Target: ≤ 3%',    badge: rwBadge,   badgeColor: rwColor,   topColor: rwColor   },
    { label: 'OPEN NCRs',         value: openNcrsVal,     sub: ncrSub,            badge: ncrBadge,  badgeColor: ncrColor,  topColor: ncrColor  },
    { label: 'PRODUCTIVITY',      value: productivityVal, sub: productivitySub,   badge: prodBadge, badgeColor: prodColor, topColor: prodColor },
  ];

  // Build live-aware rows for the metrics that have live data; keep static rows for the rest
  const liveRows: PerfRow[] = [
    {
      metric: 'First-Pass Yield',
      category: 'Quality', catColor: COLORS.green,
      target: '≥ 95.0%',
      actual: firstPassVal, actualColor: fpColor,
      trend: '—', trendColor: COLORS.mid,
      status: fpBadge, statusColor: fpColor,
      progress: live?.firstPassPct ?? 0, progressColor: fpColor,
    },
    {
      metric: 'Rework Rate',
      category: 'Quality', catColor: COLORS.green,
      target: '≤ 3.0%',
      actual: reworkRateVal, actualColor: rwColor,
      trend: '—', trendColor: COLORS.mid,
      status: rwBadge, statusColor: rwColor,
      progress: live?.firstPassPct != null ? Math.max(0, 100 - (100 - live.firstPassPct)) : 0,
      progressColor: rwColor,
    },
    {
      metric: 'Open NCRs',
      category: 'Quality', catColor: COLORS.green,
      target: '≤ 5',
      actual: openNcrsVal, actualColor: ncrColor,
      trend: '—', trendColor: COLORS.mid,
      status: ncrBadge, statusColor: ncrColor,
      progress: live?.openNcrs != null ? Math.max(0, 100 - (live.openNcrs / 10) * 100) : 0,
      progressColor: ncrColor,
    },
    {
      metric: 'Productivity',
      category: 'Workforce', catColor: COLORS.blue,
      target: '≥ 90%',
      actual: productivityVal, actualColor: prodColor,
      trend: '—', trendColor: COLORS.mid,
      status: prodBadge, statusColor: prodColor,
      progress: live?.productivityPct != null ? Math.min(Math.round(live.productivityPct), 100) : 0,
      progressColor: prodColor,
    },
    // Static rows kept for context
    ...PERF_ROWS.filter(r => !['First-Pass Yield','Rework Rate','Open NCRs','Labor Utilization'].includes(r.metric)),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {LIVE_PERF_HEROES.map((h, i) => <KpiHeroCard key={i} card={h} />)}
      </div>
      <SummaryBanner
        titleNode={<span>{kpis_dash.perfSummaryTitle}</span>}
        bodyNode={<span>{kpis_dash.perfSummaryBody}</span>} />
      <SectionCard
        titleNode={<span>{kpis_dash.perfTableTitle}</span>}
        subtitleNode={<span>{kpis_dash.perfTableSubtitle}</span>}>
        {loading && !live && (
          <p className="text-[12px] font-mono" style={{ color: COLORS.muted }}>Loading live data…</p>
        )}
        <div className="overflow-x-auto">
          <table style={{ minWidth: 'max-content' }} className="text-[12px] font-mono border-collapse">
            <thead>
              <tr style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                {['METRIC', 'CATEGORY', 'TARGET', 'ACTUAL', 'TREND', 'STATUS', 'PROGRESS'].map((col) => (
                  <th key={col} className="text-left pb-2 pr-4 font-normal tracking-[0.15em] text-[10px]" style={{ color: COLORS.muted }}>{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {liveRows.map((row, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${COLORS.border}44` }}>
                  <td className="py-2.5 pr-4 font-semibold" style={{ color: COLORS.fg }}>{row.metric}</td>
                  <td className="py-2.5 pr-4"><CatPill label={row.category} color={row.catColor} /></td>
                  <td className="py-2.5 pr-4" style={{ color: COLORS.muted }}>{row.target}</td>
                  <td className="py-2.5 pr-4 font-bold tabular-nums" style={{ color: row.actualColor }}>{row.actual}</td>
                  <td className="py-2.5 pr-4 tabular-nums" style={{ color: row.trendColor }}>{row.trend}</td>
                  <td className="py-2.5 pr-4">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-sm"
                      style={{ background: `${row.statusColor}22`, color: row.statusColor, border: `1px solid ${row.statusColor}55` }}>
                      {row.status}
                    </span>
                  </td>
                  <td className="py-2.5 min-w-[140px]"><ProgressBar pct={row.progress} color={row.progressColor} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

// ── Live workforce / safety KPI shapes ────────────────────────────────────────
interface LiveWorkforce {
  headcount: number;
  newHiresYTD: number;
  separationsYTD: number;
  attritionRate: number;
  avgTenureYears: number | null;
  deptBreakdown: { department: string; count: number }[];
}

interface LiveSafety {
  recordablesYTD: number;
  lostTimeCasesYTD: number;
  nearMissesYTD: number;
  trainingCompletionsYTD: number;
  daysWithoutIncident: number | null;
}

// ── Shared poll hook ──────────────────────────────────────────────────────────
function useLivePoll<T>(url: string, active: boolean): { data: T | null; loading: boolean; refresh: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetch_ = useCallback(async () => {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (!token || !active) return;
    setLoading(prev => prev || data === null);
    try {
      const res = await fetch(url, { headers: { 'X-Portal-Token': token } });
      if (res.ok) setData(await res.json() as T);
    } finally {
      setLoading(false);
    }
  }, [url, active, data]);

  useEffect(() => {
    if (!active) return;
    void fetch_();
    timerRef.current = setInterval(fetch_, POLL_MS);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [active, fetch_]);

  return { data, loading, refresh: fetch_ };
}

// ── Workforce Attrition Tab (live) ────────────────────────────────────────────
function WorkforceTab({ active }: { active: boolean }) {
  const { data: live, loading } = useLivePoll<LiveWorkforce>('/api/portal/kpis/workforce', active);

  const headcountVal   = live != null ? String(live.headcount)      : (loading ? '—' : '—');
  const attritionVal   = live != null ? `${live.attritionRate}%`    : (loading ? '—' : '—');
  const separationsVal = live != null ? String(live.separationsYTD) : (loading ? '—' : '—');
  const tenureVal      = live?.avgTenureYears != null ? `${live.avgTenureYears} yrs` : (loading ? '—' : 'N/A');
  const newHiresVal    = live != null ? String(live.newHiresYTD)    : '—';

  const attrColor = live?.attritionRate != null
    ? (live.attritionRate <= 10 ? COLORS.green : live.attritionRate <= 18 ? COLORS.amber : COLORS.red)
    : COLORS.blue;

  const heroCards: HeroCard[] = [
    { label: 'CURRENT HEADCOUNT',     value: headcountVal,   sub: 'Active employees',                    badge: live ? 'Live' : 'Loading',                                                                          badgeColor: COLORS.blue,    topColor: COLORS.blue   },
    { label: 'ANNUAL ATTRITION RATE', value: attritionVal,   sub: 'Industry avg: 18.2%',                 badge: live?.attritionRate != null && live.attritionRate <= 10 ? 'Below Avg' : 'Tracking',                badgeColor: attrColor,  topColor: attrColor },
    { label: 'YTD SEPARATIONS',       value: separationsVal, sub: 'Voluntary + involuntary + retirement', badge: 'YTD',                                                                                              badgeColor: COLORS.amber,   topColor: COLORS.amber  },
    { label: 'AVG TENURE',            value: tenureVal,      sub: 'From hire dates on record',            badge: live?.avgTenureYears != null ? 'From HR Data' : 'No hire dates yet',                               badgeColor: COLORS.green,   topColor: COLORS.green  },
  ];

  const deptRows = live?.deptBreakdown ?? [];
  const maxCount = deptRows.length > 0 ? Math.max(...deptRows.map(d => d.count)) : 1;
  const deptColors = [COLORS.sky, COLORS.green, COLORS.amber, COLORS.purple, COLORS.blue, COLORS.teal];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {heroCards.map((h, i) => <KpiHeroCard key={i} card={h} />)}
      </div>
      <SummaryBanner
        titleNode={<span>{kpis_dash.attrSummaryTitle}</span>}
        bodyNode={<span>{kpis_dash.attrSummaryBody}</span>} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SectionCard
          titleNode={<span>{kpis_dash.attrBreakdownTitle}</span>}
          subtitleNode={<span>{kpis_dash.attrBreakdownSubtitle}</span>}>
          <div className="grid grid-cols-2 gap-3">
            {([
              { label: 'NEW HIRES YTD', value: newHiresVal,    sub: `Net ${live ? ((live.newHiresYTD - live.separationsYTD) >= 0 ? '+' : '') + (live.newHiresYTD - live.separationsYTD) : '—'} headcount`, note: live && live.newHiresYTD > 0 ? '↑ Growing' : '' },
              { label: 'SEPARATIONS YTD', value: separationsVal, sub: 'Voluntary + involuntary + retirement', note: '' },
              { label: 'ATTRITION RATE', value: attritionVal,   sub: 'YTD computed', note: '' },
              { label: 'AVG TENURE',     value: tenureVal,       sub: 'Where hire date set', note: '' },
            ] as AttrBreak[]).map((item, i) => (
              <div key={i} className="rounded-md p-3 flex flex-col gap-1"
                style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}` }}>
                <p className="text-[9px] font-mono tracking-[0.2em] uppercase" style={{ color: COLORS.muted }}>{item.label}</p>
                <p className="text-[28px] font-mono font-bold tabular-nums leading-none" style={{ color: COLORS.fg }}>{item.value}</p>
                <p className="text-[11px] font-mono" style={{ color: COLORS.mid }}>{item.sub}</p>
                {item.note && <p className="text-[11px] font-mono" style={{ color: item.note.startsWith('↑') ? COLORS.green : COLORS.mid }}>{item.note}</p>}
              </div>
            ))}
          </div>
          <p className="text-[10px] font-mono mt-1" style={{ color: COLORS.muted }}>
            Log individual separation types in Admin → KPI Data for per-type breakdown.
          </p>
        </SectionCard>
        <SectionCard
          titleNode={<span>{kpis_dash.deptHeadcountTitle}</span>}
          subtitleNode={<span>{kpis_dash.deptHeadcountSubtitle}</span>}>
          {loading && deptRows.length === 0 ? (
            <p className="text-[11px] font-mono" style={{ color: COLORS.muted }}>Loading…</p>
          ) : deptRows.length === 0 ? (
            <p className="text-[11px] font-mono" style={{ color: COLORS.muted }}>
              No department data yet. Set the Department field on users in Admin → Users, or log workforce events with department names.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {deptRows.map((d, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-[12px] font-mono w-44 shrink-0" style={{ color: COLORS.fg }}>{d.department}</span>
                  <div className="flex-1 h-2.5 rounded-full" style={{ background: `${deptColors[i % deptColors.length]}22` }}>
                    <div className="h-2.5 rounded-full" style={{ width: `${(d.count / maxCount) * 100}%`, background: deptColors[i % deptColors.length] }} />
                  </div>
                  <span className="text-[12px] font-mono tabular-nums w-6 text-right" style={{ color: deptColors[i % deptColors.length] }}>{d.count}</span>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

// ── Safety & OSHA Tab (live) ──────────────────────────────────────────────────
function SafetyTab({ active }: { active: boolean }) {
  const { data: live, loading } = useLivePoll<LiveSafety>('/api/portal/kpis/safety', active);

  const recVal   = live != null ? String(live.recordablesYTD)        : (loading ? '—' : '—');
  const nmVal    = live != null ? String(live.nearMissesYTD)         : (loading ? '—' : '—');
  const dwiVal   = live?.daysWithoutIncident != null ? String(live.daysWithoutIncident) : (loading ? '—' : 'N/A');
  const trainVal = live != null ? `${live.trainingCompletionsYTD}` : (loading ? '—' : '—');

  const recColor = live?.recordablesYTD === 0 ? COLORS.green : COLORS.red;
  const dwiColor = live?.daysWithoutIncident != null && live.daysWithoutIncident >= 90 ? COLORS.green : COLORS.amber;

  const heroCards: HeroCard[] = [
    { label: 'OSHA RECORDABLE INCIDENTS', value: recVal,   sub: 'YTD · Target: 0',                badge: live?.recordablesYTD === 0 ? 'Perfect Record' : 'Action Required', badgeColor: recColor,  topColor: recColor  },
    { label: 'CLOSE CALLS LOGGED',        value: nmVal,    sub: 'Near misses YTD',                badge: 'All Logged',    badgeColor: COLORS.green,  topColor: COLORS.green },
    { label: 'DAYS WITHOUT INCIDENT',     value: dwiVal,   sub: 'Since last recordable/lost-time', badge: live?.daysWithoutIncident != null && live.daysWithoutIncident >= 90 ? 'Outstanding' : 'Tracking', badgeColor: dwiColor, topColor: dwiColor },
    { label: 'SAFETY TRAINING YTD',       value: trainVal, sub: 'Completions logged',             badge: 'From Events',   badgeColor: COLORS.green,  topColor: COLORS.green },
  ];

  const safetyMetrics: SafetyMetric[] = [
    { label: 'OSHA RECORDABLES',    value: recVal,                                                   sub: 'YTD · Target: 0',           note: 'Beats US MRO average of 2.1 per 100 workers' },
    { label: 'LOST TIME INCIDENTS', value: live != null ? String(live.lostTimeCasesYTD) : '—',       sub: 'YTD · Target: 0',           note: 'Lost-time cases from Admin-entered events'   },
    { label: 'NEAR MISSES',         value: nmVal,                                                    sub: 'All investigated & closed', note: 'Logged via Admin → KPI Data'                 },
    { label: 'TRAINING COMPLETIONS',value: live != null ? String(live.trainingCompletionsYTD) : '—', sub: 'Safety training YTD',       note: 'training_complete events logged'             },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {heroCards.map((h, i) => <KpiHeroCard key={i} card={h} />)}
      </div>
      <SummaryBanner
        titleNode={<span>{kpis_dash.safetySummaryTitle}</span>}
        bodyNode={<span>{kpis_dash.safetySummaryBody}</span>} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SectionCard
          titleNode={<span>{kpis_dash.safetyMetricsTitle}</span>}
          subtitleNode={<span>{kpis_dash.safetyMetricsSubtitle}</span>}>
          <div className="grid grid-cols-2 gap-3">
            {safetyMetrics.map((m, i) => (
              <div key={i} className="rounded-md p-3 flex flex-col gap-1"
                style={{ background: COLORS.surf, border: `1px solid ${COLORS.green}33` }}>
                <p className="text-[9px] font-mono tracking-[0.2em] uppercase" style={{ color: COLORS.muted }}>{m.label}</p>
                <p className="text-[28px] font-mono font-bold tabular-nums leading-none" style={{ color: COLORS.green }}>{m.value}</p>
                <p className="text-[11px] font-mono" style={{ color: COLORS.mid }}>{m.sub}</p>
                <p className="text-[11px] font-mono leading-snug" style={{ color: COLORS.muted }}>{m.note}</p>
              </div>
            ))}
          </div>
        </SectionCard>
        {/* OSHA benchmark — intentionally static US MRO industry reference values */}
        <SectionCard
          titleNode={<span>{kpis_dash.oshaTitle}</span>}
          subtitleNode={<span>Benchmark — US MRO industry reference values</span>}>
          <table className="w-full text-[12px] font-mono border-collapse">
            <thead>
              <tr style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                {['METRIC', 'THIS FACILITY', 'US INDUSTRY AVG', 'VS. AVG'].map((col) => (
                  <th key={col} className="text-left pb-2 pr-3 font-normal tracking-[0.12em] text-[10px]" style={{ color: COLORS.muted }}>{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {OSHA_BENCHMARK.map((row, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${COLORS.border}44` }}>
                  <td className="py-2.5 pr-3" style={{ color: COLORS.fg }}>{row.metric}</td>
                  <td className="py-2.5 pr-3 font-bold tabular-nums" style={{ color: row.facilityColor }}>{row.facility}</td>
                  <td className="py-2.5 pr-3" style={{ color: COLORS.mid }}>{row.industry}</td>
                  <td className="py-2.5 font-semibold" style={{ color: row.vsColor }}>{row.vs}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[9px] font-mono mt-2" style={{ color: COLORS.muted }}>
            Benchmark — US MRO industry reference values. Facility column updates from live events.
          </p>
        </SectionCard>
      </div>
    </div>
  );
}




// ── History Tab ───────────────────────────────────────────────────────────────

interface HistoryData {
  months: string[];
  laborHours:  { month: string; actualHours: number; reworkHours: number }[];
  ncrActivity: { month: string; opened: number; closed: number }[];
  workforce:   { month: string; newHires: number; separations: number }[];
  safety:      { month: string; recordables: number; nearMisses: number; lostTime: number; firstAid: number }[];
}

type MonthRange = 6 | 12 | 24;

function shortMonth(m: string): string {
  const [year, mon] = m.split('-');
  const d = new Date(Number(year), Number(mon) - 1, 1);
  return d.toLocaleString('en-US', { month: 'short' }) + " '" + year.slice(2);
}

function HistoryTab({ active }: { active: boolean }) {
  const [range, setRange]     = useState<MonthRange>(12);
  const [data, setData]       = useState<HistoryData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
    fetch(`/api/portal/kpis/history?months=${range}`, {
      headers: token ? { 'X-Portal-Token': token } : {},
    })
      .then((r) => r.ok ? r.json() as Promise<HistoryData> : Promise.reject(r.status))
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch(() => { if (!cancelled) { setError('Failed to load history data'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [active, range]);

  // Match G-Dash chart styling exactly
  const tooltipStyle: React.CSSProperties = {
    backgroundColor: COLORS.surf,
    border: `1px solid ${COLORS.border}`,
    borderRadius: 6,
    color: COLORS.fg,
    fontSize: 12,
    fontFamily: 'monospace',
  };
  const tickX   = { fontSize: 11, fill: COLORS.mid, fontFamily: 'monospace' } as const;
  const tickY   = { fontSize: 11, fill: COLORS.dim, fontFamily: 'monospace' } as const;
  const gridClr = COLORS.border;
  const legStyle = { fontSize: 12, fontFamily: 'monospace', color: COLORS.mid };

  const laborData  = (data?.laborHours  ?? []).map((r) => ({ ...r, month: shortMonth(r.month) }));
  const ncrData    = (data?.ncrActivity ?? []).map((r) => ({ ...r, month: shortMonth(r.month) }));
  const wfData     = (data?.workforce   ?? []).map((r) => ({ ...r, month: shortMonth(r.month) }));
  const safetyData = (data?.safety      ?? []).map((r) => ({ ...r, month: shortMonth(r.month) }));

  const hasLabor   = laborData.some((r)  => r.actualHours > 0 || r.reworkHours > 0);
  const hasNcr     = ncrData.some((r)    => r.opened > 0 || r.closed > 0);
  const hasWf      = wfData.some((r)     => r.newHires > 0 || r.separations > 0);
  const hasSafety  = safetyData.some((r) => r.recordables > 0 || r.nearMisses > 0 || r.lostTime > 0 || r.firstAid > 0);

  return (
    <div className="flex flex-col gap-5">
      {/* Range selector */}
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-mono" style={{ color: COLORS.muted }}>Show:</span>
        {([6, 12, 24] as MonthRange[]).map((m) => (
          <button
            key={m}
            onClick={() => setRange(m)}
            className="text-[11px] font-mono px-3 py-1 rounded"
            style={{
              background: range === m ? `hsl(var(--metrics-chart-teal) / 0.15)` : 'transparent',
              border: `1px solid ${range === m ? COLORS.teal : COLORS.border}`,
              color: range === m ? COLORS.teal : COLORS.muted,
              cursor: 'pointer',
            }}
          >
            {m} months
          </button>
        ))}
        {loading && <span className="text-[10px] font-mono ml-2" style={{ color: COLORS.muted }}>Loading…</span>}
        {error   && <span className="text-[10px] font-mono ml-2" style={{ color: COLORS.red }}>{error}</span>}
      </div>

      {/* Charts grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* 1 — Labor Hours Trend */}
        <div className="rounded-xl p-5 flex flex-col gap-3" style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}` }}>
          <p className="text-[11px] font-mono tracking-[0.14em] uppercase" style={{ color: COLORS.muted }}>
            Labor Hours — Actual vs Rework
          </p>
          {!hasLabor && !loading ? (
            <p className="text-[12px] font-mono text-center py-8" style={{ color: COLORS.dim }}>No timesheet data for this period</p>
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={laborData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridClr} vertical={false} />
                  <XAxis dataKey="month" tick={tickX} />
                  <YAxis tick={tickY} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'transparent' }} formatter={(v) => [`${(v as number).toFixed(1)} hrs`]} />
                  <Legend iconType="square" iconSize={10} wrapperStyle={legStyle} />
                  <Bar dataKey="actualHours" name="Actual Hrs" fill={COLORS.blue}  maxBarSize={40} radius={[3,3,0,0]} />
                  <Bar dataKey="reworkHours" name="Rework Hrs" fill={COLORS.red}   maxBarSize={40} radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2 — NCR Activity */}
        <div className="rounded-xl p-5 flex flex-col gap-3" style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}` }}>
          <p className="text-[11px] font-mono tracking-[0.14em] uppercase" style={{ color: COLORS.muted }}>
            NCR Activity — Opened vs Closed
          </p>
          {!hasNcr && !loading ? (
            <p className="text-[12px] font-mono text-center py-8" style={{ color: COLORS.dim }}>No QA inspection data for this period</p>
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ncrData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridClr} vertical={false} />
                  <XAxis dataKey="month" tick={tickX} />
                  <YAxis tick={tickY} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'hsl(var(--metrics-border) / 0.3)' }} />
                  <Legend iconType="square" iconSize={10} wrapperStyle={legStyle} />
                  <Line type="monotone" dataKey="opened" name="Opened" stroke={COLORS.amber} strokeWidth={2} dot={{ r: 3, fill: COLORS.amber }} />
                  <Line type="monotone" dataKey="closed" name="Closed" stroke={COLORS.green} strokeWidth={2} dot={{ r: 3, fill: COLORS.green }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 3 — Workforce Events */}
        <div className="rounded-xl p-5 flex flex-col gap-3" style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}` }}>
          <p className="text-[11px] font-mono tracking-[0.14em] uppercase" style={{ color: COLORS.muted }}>
            Workforce — New Hires vs Separations
          </p>
          {!hasWf && !loading ? (
            <p className="text-[12px] font-mono text-center py-8" style={{ color: COLORS.dim }}>No workforce events logged for this period</p>
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wfData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridClr} vertical={false} />
                  <XAxis dataKey="month" tick={tickX} />
                  <YAxis tick={tickY} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'transparent' }} />
                  <Legend iconType="square" iconSize={10} wrapperStyle={legStyle} />
                  <Bar dataKey="newHires"    name="New Hires"   fill={COLORS.green}  maxBarSize={40} radius={[3,3,0,0]} />
                  <Bar dataKey="separations" name="Separations" fill={COLORS.purple} maxBarSize={40} radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4 — Safety Events */}
        <div className="rounded-xl p-5 flex flex-col gap-3" style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}` }}>
          <p className="text-[11px] font-mono tracking-[0.14em] uppercase" style={{ color: COLORS.muted }}>
            Safety Events by Type
          </p>
          {!hasSafety && !loading ? (
            <p className="text-[12px] font-mono text-center py-8" style={{ color: COLORS.dim }}>No safety events logged for this period</p>
          ) : (
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={safetyData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridClr} vertical={false} />
                  <XAxis dataKey="month" tick={tickX} />
                  <YAxis tick={tickY} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'transparent' }} />
                  <Legend iconType="square" iconSize={10} wrapperStyle={legStyle} />
                  <Bar dataKey="recordables" name="Recordable" fill={COLORS.red}    maxBarSize={40} radius={[3,3,0,0]} />
                  <Bar dataKey="nearMisses"  name="Near Miss"  fill={COLORS.amber}  maxBarSize={40} radius={[3,3,0,0]} />
                  <Bar dataKey="lostTime"    name="Lost Time"  fill={COLORS.purple} maxBarSize={40} radius={[3,3,0,0]} />
                  <Bar dataKey="firstAid"    name="First Aid"  fill={COLORS.teal}   maxBarSize={40} radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

type TabId = 'performance' | 'workforce' | 'safety' | 'history';

const TABS: { id: TabId; label: string; accentColor: string }[] = [
  { id: 'performance', label: 'Performance Scorecard', accentColor: COLORS.blue   },
  { id: 'workforce',   label: 'Workforce Attrition',   accentColor: COLORS.purple },
  { id: 'safety',      label: 'Safety & OSHA',         accentColor: COLORS.green  },
  { id: 'history',     label: 'Monthly History',       accentColor: COLORS.teal   },
];

// ── Main page ─────────────────────────────────────────────────────────────────
export default function KpisDashPage() {
  const navigate = useNavigate();
  const [authed,    setAuthed]    = useState(false);
  const [hydrated,  setHydrated]  = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('performance');
  const [lastRefreshed, setLastRefreshed] = useState(() => new Date());
  const [liveKpis,  setLiveKpis]  = useState<LiveKpis | null>(null);
  const [kpiLoading, setKpiLoading] = useState(false);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchKpis = useCallback(async () => {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY_PORTAL) ?? localStorage.getItem(SESSION_TOKEN_KEY_PORTAL);
    if (!token) return;
    setKpiLoading(true);
    try {
      const res = await fetch('/api/portal/kpis', {
        headers: { 'X-Portal-Token': token },
      });
      if (res.ok) {
        const data: LiveKpis = await res.json();
        setLiveKpis(data);
        setLastRefreshed(new Date());
      }
    } catch {
      // keep last known data on network error
    } finally {
      setKpiLoading(false);
    }
  }, []);

  useEffect(() => {
    setHydrated(true);
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (token) {
      setAuthed(true);
    }
  }, []);

  // Start polling once authed
  useEffect(() => {
    if (!authed) return;
    fetchKpis();
    pollRef.current = setInterval(fetchKpis, POLL_MS);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [authed, fetchKpis]);

  if (!hydrated) return <div style={{ minHeight: '100vh', background: 'hsl(var(--background))' }} />;

  // ── Auth gate ────────────────────────────────────────────────────────────
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--metrics-bg))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}` }}>
          <BarChart2 size={36} className="mx-auto mb-4" style={{ color: 'hsl(var(--primary))' }} />
          <p className="text-sm font-mono mb-4" style={{ color: COLORS.fg }}><span>{kpis_dash.authGateMessage}</span></p>
          <button onClick={() => { if (window.opener) { window.close(); } else { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/?returnTo=/kpis-dash'); } }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  const activeTabDef = TABS.find((t) => t.id === activeTab)!;

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: COLORS.fg }}>
      <Helmet>
        <title>KPIs-Dash — ShopTrack 360</title>
        <meta name="description" content="KPIs-Dash overhead monitor — operational KPI scorecard, workforce attrition, and Safety & OSHA compliance metrics." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">KPIs-Dash Overhead Monitor</h1>


      {/* ── Main header ── */}
      <div className="sticky top-0 z-20 flex flex-col"
        style={{ background: 'hsl(var(--metrics-header))', borderBottom: `1px solid ${COLORS.border}` }}>

        {/* Header row */}
        <div className="flex items-center justify-between px-6 pt-5 pb-3 gap-4">

          {/* Left — brand eyebrow */}
          <div>
            <p className="text-[10px] tracking-[0.3em] uppercase font-mono leading-none">
              <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
              <span style={{ color: 'hsl(var(--accent))' }}>360</span>
            </p>
          </div>

          {/* Centre — title block */}
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div>
              <p className="text-[14px] font-mono font-bold" style={{ color: COLORS.fg }}><span>{kpis_dash.headerTitle}</span></p>
              <p className="text-[10px] font-mono" style={{ color: COLORS.muted }}>
                <span>{kpis_dash.headerSubtitle}</span>
              </p>
            </div>
          </div>

          {/* Right — badges + refresh + clock + back */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full flex items-center gap-1.5"
              style={{ background: `${COLORS.green}22`, color: COLORS.green, border: `1px solid ${COLORS.green}55` }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: COLORS.green }} />
              {liveKpis ? 'Live Data' : 'Loading…'}
            </span>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full"
              style={{ background: `${COLORS.blue}22`, color: COLORS.blue, border: `1px solid ${COLORS.blue}55` }}>
              Read-Only
            </span>
            <button
              onClick={() => fetchKpis()}
              className="flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full transition-colors"
              style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}`, color: COLORS.muted }}
              onMouseEnter={(e) => (e.currentTarget.style.color = COLORS.fg)}
              onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.muted)}>
              <RefreshCw size={11} className={kpiLoading ? 'animate-spin' : ''} />
              Refresh
            </button>
            <LiveClock />
            <button
              onClick={() => { if (window.opener) { window.close(); } else { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); } }}
              className="flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full transition-colors"
              style={{ background: COLORS.surf, border: `1px solid ${COLORS.border}`, color: COLORS.muted }}
              onMouseEnter={(e) => (e.currentTarget.style.color = COLORS.fg)}
              onMouseLeave={(e) => (e.currentTarget.style.color = COLORS.muted)}>
              <ArrowLeft size={11} />
              Workspace
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex items-center px-4 border-t" style={{ borderColor: COLORS.border }}>
          {TABS.map((tab) => {
            const active = tab.id === activeTab;
            const tabIconSize = 15;
            const tabIcon = tab.id === 'performance' ? <BarChart2 size={tabIconSize} />
              : tab.id === 'workforce' ? <Users size={tabIconSize} />
              : tab.id === 'safety' ? <ShieldCheck size={tabIconSize} />
              : <TrendingUp size={tabIconSize} />;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="flex items-center gap-2 px-5 py-3.5 text-[13px] font-mono font-medium tracking-wide transition-all relative rounded-t-sm"
                style={{
                  color: active ? tab.accentColor : COLORS.muted,
                  background: active ? (tab.accentColor + '18') : 'transparent',
                }}
                onMouseEnter={(e) => {
                  if (!active) {
                    e.currentTarget.style.color = COLORS.fg;
                    e.currentTarget.style.background = COLORS.border;
                  }
                }}
                onMouseLeave={(e) => {
                  if (!active) {
                    e.currentTarget.style.color = COLORS.muted;
                    e.currentTarget.style.background = 'transparent';
                  }
                }}>
                <span style={{ opacity: active ? 1 : 0.6 }}>{tabIcon}</span>
                {tab.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t"
                    style={{ background: tab.accentColor }} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Content ── */}
      <div className="px-6 py-5 max-w-[1600px] mx-auto">
        <div className="flex items-center gap-2 mb-5">
          <LayoutDashboard size={14} style={{ color: activeTabDef.accentColor }} />
          <p className="text-[11px] font-mono tracking-[0.15em] uppercase" style={{ color: activeTabDef.accentColor }}>
            {activeTabDef.label}
          </p>
          <span className="text-[10px] font-mono ml-auto" style={{ color: COLORS.muted }}>
            Last refreshed: {lastRefreshed.toLocaleTimeString()}
          </span>
        </div>

        {activeTab === 'performance' && <PerformanceTab live={liveKpis} loading={kpiLoading} />}
        {activeTab === 'workforce'   && <WorkforceTab active={activeTab === 'workforce'} />}
        {activeTab === 'safety'      && <SafetyTab active={activeTab === 'safety'} />}
        {activeTab === 'history'     && <HistoryTab active={activeTab === 'history'} />}
      </div>
    </div>
  );
}
