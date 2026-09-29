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
import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie, Legend,
} from 'recharts';
import {
  ArrowLeft, RefreshCw, LayoutDashboard, AlertTriangle,
  CheckCircle2, Clock, Search,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useGDash } from '@/hooks/useGDash';
import type { ToolingCertRow } from '@/hooks/useGDash';
import { useRedTaggedTools } from '@/hooks/useRedTaggedTools';
import type { AircraftMetric } from '@/hooks/useMetrics';
import { gdash } from 'virtual:content';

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
  { key: 'Closed',      color: chartBlue      },
];
const NCR_STEPS_TOOLTIP = [...NCR_STEPS].reverse();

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
function NcrTooltip({ active, payload, label }: { active?: boolean; payload?: any[]; label?: string }) {
  if (!active) return null;
  const byKey: Record<string, number> = {};
  for (const p of (payload ?? [])) {
    const key = String(p.dataKey ?? p.name ?? '');
    if (key) byKey[key] = Number(Array.isArray(p.value) ? p.value[0] : p.value) || 0;
  }
  return (
    <div style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))', borderRadius: 6, padding: '8px 12px', fontSize: 12, fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }}>
      <div style={{ marginBottom: 4, fontWeight: 600, color: 'hsl(var(--foreground))' }}>{label}</div>
      {NCR_STEPS_TOOLTIP.map(({ key, color }) => {
        const val = byKey[key] ?? 0;
        return (
          <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
            <span style={{ color }}>{key}</span>
            <span style={{ marginLeft: 'auto', paddingLeft: 12, color: 'hsl(var(--foreground))' }}>{val}</span>
          </div>
        );
      })}
    </div>
  );
}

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
function ProductivityGauge({ actual, target }: { actual: number; target: number }) {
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
        <text x={cx - Ro - 4} y={cy + 14} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="hsl(var(--metrics-text-mid))">0</text>
        <text x={cx + Ro + 4} y={cy + 14} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="hsl(var(--metrics-text-mid))">100</text>
        <text x={tOuter.x + (tOuter.x > cx ? 7 : -7)} y={tOuter.y - 3} textAnchor={tOuter.x > cx ? 'start' : 'end'} fontSize={10} fontFamily="monospace" fill="hsl(var(--foreground))">{target}%</text>
      </svg>
      <div className="flex items-center gap-5 text-[11px] font-mono -mt-2">
        <span style={{ color: labelColor }} className="text-[22px] font-bold tabular-nums">{actual.toFixed(1)}%</span>
        <div className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--metrics-text-mid))' }}><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: chartGreen }} />≥ target</span>
          <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--metrics-text-mid))' }}><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: chartAmber }} />75 – {target}%</span>
          <span className="flex items-center gap-1.5" style={{ color: 'hsl(var(--metrics-text-mid))' }}><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: chartRed }} />&lt; 75%</span>
        </div>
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
    <div className="relative" style={{ minWidth: 180 }}>
      <button
        onClick={() => setOpen((p) => !p)}
        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-mono w-full"
        style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--metrics-select-border))', color: 'hsl(var(--metrics-select-text))' }}>
        <Search size={12} style={{ color: 'hsl(var(--muted-foreground))' }} />
        <span className="flex-1 text-left truncate">{value || '— All Aircraft —'}</span>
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
                {sn}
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


// ── Main page ─────────────────────────────────────────────────────────────────
export default function GDashPage() {
  const navigate  = useNavigate();
  const [authed,   setAuthed]   = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [snFilter, setSnFilter] = useState('');

  useEffect(() => {
    setHydrated(true);
    if (sessionStorage.getItem(SESSION_TOKEN_KEY)) setAuthed(true);
  }, []);

  const { data, loading, error, lastUpdated, lastPolled, dataChanged } = useGDash(authed);
  const { tools: redTaggedTools }             = useRedTaggedTools(authed);

  if (!hydrated) return null;

  // ── Auth gate ────────────────────────────────────────────────────────────
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--metrics-bg))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}>
          <LayoutDashboard size={36} className="mx-auto mb-4" style={{ color: 'hsl(var(--primary))' }} />
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>Portal session required to view G-Dash.</p>
          <button onClick={() => navigate('/')}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Back to Portal
          </button>
        </div>
      </div>
    );
  }

  // ── Mock data — used when real data returns empty (preview / no live data) ─
  const MOCK_AIRCRAFT: AircraftMetric[] = [
    { sn: 'SN-001', productivity: 91, productivityLabel: '91%', plannedProductivity: 85,
      ncrCount: 3, qaInspector: 1, mfgEng: 1, mrbEng: 0, mfgEngPlan: 1, correctionBy: 0, qaApproval: 0, closedNcrs: 4,
      tasksCompleted: 28, tasksInProgress: 5, tasksNotStarted: 7,
      actualHours: 142, reworkHours: 8, plannedHours: 155,
      invInStock: 42, invTempUnavailable: 3, invRepurchaseNeeded: 1, invStockRoom: 12, invMovedToShop: 8, invQuarantine: 0,
      promiseDelivery: '2026-11-14' },
    { sn: 'SN-002', productivity: 78, productivityLabel: '78%', plannedProductivity: 85,
      ncrCount: 5, qaInspector: 2, mfgEng: 2, mrbEng: 1, mfgEngPlan: 0, correctionBy: 0, qaApproval: 0, closedNcrs: 6,
      tasksCompleted: 19, tasksInProgress: 8, tasksNotStarted: 13,
      actualHours: 98, reworkHours: 14, plannedHours: 125,
      invInStock: 31, invTempUnavailable: 5, invRepurchaseNeeded: 3, invStockRoom: 9, invMovedToShop: 6, invQuarantine: 1,
      promiseDelivery: '2026-12-01' },
    { sn: 'SN-003', productivity: 85, productivityLabel: '85%', plannedProductivity: 85,
      ncrCount: 1, qaInspector: 0, mfgEng: 1, mrbEng: 0, mfgEngPlan: 0, correctionBy: 0, qaApproval: 0, closedNcrs: 2,
      tasksCompleted: 34, tasksInProgress: 3, tasksNotStarted: 3,
      actualHours: 176, reworkHours: 4, plannedHours: 180,
      invInStock: 55, invTempUnavailable: 1, invRepurchaseNeeded: 0, invStockRoom: 14, invMovedToShop: 11, invQuarantine: 0,
      promiseDelivery: '2026-10-30' },
    { sn: 'SN-004', productivity: 62, productivityLabel: '62%', plannedProductivity: 85,
      ncrCount: 7, qaInspector: 3, mfgEng: 2, mrbEng: 2, mfgEngPlan: 0, correctionBy: 0, qaApproval: 0, closedNcrs: 3,
      tasksCompleted: 11, tasksInProgress: 9, tasksNotStarted: 20,
      actualHours: 67, reworkHours: 22, plannedHours: 108,
      invInStock: 18, invTempUnavailable: 7, invRepurchaseNeeded: 5, invStockRoom: 4, invMovedToShop: 3, invQuarantine: 2,
      promiseDelivery: '2027-01-15' },
  ];

  const MOCK_TECH_LOG: import('@/hooks/useGDash').TechLogRow[] = [
    { id: 1, logId: 'TL-001', name: 'J. Martinez',  stampNumber: 'S101', aircraftNumber: 'SN-001', taskNumber: 'T-1042', workOrder: 'WO-2201', taskRevLevel: 'B', rework: false, dateTimeIn: '2026-09-29T06:00:00', dateTimeOut: '2026-09-29T10:30:00', totalHours: '4.5',  status: 'COMPLETED'   },
    { id: 2, logId: 'TL-002', name: 'R. Thompson',  stampNumber: 'S102', aircraftNumber: 'SN-001', taskNumber: 'T-1043', workOrder: 'WO-2201', taskRevLevel: 'A', rework: false, dateTimeIn: '2026-09-29T07:00:00', dateTimeOut: '2026-09-29T12:00:00', totalHours: '5.0',  status: 'COMPLETED'   },
    { id: 3, logId: 'TL-003', name: 'A. Nguyen',    stampNumber: 'S103', aircraftNumber: 'SN-002', taskNumber: 'T-2011', workOrder: 'WO-2202', taskRevLevel: 'C', rework: true,  dateTimeIn: '2026-09-29T06:30:00', dateTimeOut: '2026-09-29T09:30:00', totalHours: '3.0',  status: 'COMPLETED'   },
    { id: 4, logId: 'TL-004', name: 'K. Patel',     stampNumber: 'S104', aircraftNumber: 'SN-002', taskNumber: 'T-2012', workOrder: null,       taskRevLevel: 'A', rework: false, dateTimeIn: '2026-09-29T08:00:00', dateTimeOut: null,                  totalHours: null,    status: 'IN PROGRESS' },
    { id: 5, logId: 'TL-005', name: 'D. Williams',  stampNumber: 'S105', aircraftNumber: 'SN-003', taskNumber: 'T-3005', workOrder: 'WO-2203', taskRevLevel: 'B', rework: false, dateTimeIn: '2026-09-29T06:00:00', dateTimeOut: '2026-09-29T14:00:00', totalHours: '8.0',  status: 'COMPLETED'   },
    { id: 6, logId: 'TL-006', name: 'J. Martinez',  stampNumber: 'S101', aircraftNumber: 'SN-003', taskNumber: 'T-3006', workOrder: 'WO-2203', taskRevLevel: 'A', rework: false, dateTimeIn: '2026-09-29T10:45:00', dateTimeOut: '2026-09-29T14:45:00', totalHours: '4.0',  status: 'COMPLETED'   },
    { id: 7, logId: 'TL-007', name: 'M. Chen',      stampNumber: 'S106', aircraftNumber: 'SN-004', taskNumber: 'T-4001', workOrder: 'WO-2204', taskRevLevel: 'D', rework: true,  dateTimeIn: '2026-09-29T07:00:00', dateTimeOut: '2026-09-29T13:30:00', totalHours: '6.5',  status: 'COMPLETED'   },
    { id: 8, logId: 'TL-008', name: 'R. Thompson',  stampNumber: 'S102', aircraftNumber: 'SN-004', taskNumber: 'T-4002', workOrder: 'WO-2204', taskRevLevel: 'B', rework: false, dateTimeIn: '2026-09-29T09:00:00', dateTimeOut: null,                  totalHours: null,    status: 'IN PROGRESS' },
    { id: 9, logId: 'TL-009', name: 'L. Garcia',    stampNumber: 'S107', aircraftNumber: 'SN-001', taskNumber: 'T-1044', workOrder: 'WO-2201', taskRevLevel: 'A', rework: false, dateTimeIn: '2026-09-29T11:00:00', dateTimeOut: '2026-09-29T15:00:00', totalHours: '4.0',  status: 'COMPLETED'   },
    { id: 10,logId: 'TL-010', name: 'A. Nguyen',    stampNumber: 'S103', aircraftNumber: 'SN-002', taskNumber: 'T-2013', workOrder: null,       taskRevLevel: 'C', rework: false, dateTimeIn: '2026-09-29T10:00:00', dateTimeOut: '2026-09-29T13:00:00', totalHours: '3.0',  status: 'COMPLETED'   },
  ];

  const MOCK_NCR_LOG: import('@/hooks/useGDash').NcrLogRow[] = [
    { id: 1, logId: 'NL-001', ncrNumber: 'NCR-0041', aircraftNumber: 'SN-001', taskNumber: 'T-1042', description: 'Surface finish non-conformance', step: 'Mfg Eng',     status: 'Open', createdAt: '2026-09-25T10:00:00' },
    { id: 2, logId: 'NL-002', ncrNumber: 'NCR-0042', aircraftNumber: 'SN-001', taskNumber: 'T-1043', description: 'Torque spec deviation',          step: 'Description', status: 'Open', createdAt: '2026-09-26T08:30:00' },
    { id: 3, logId: 'NL-003', ncrNumber: 'NCR-0043', aircraftNumber: 'SN-002', taskNumber: 'T-2011', description: 'Rework required on rib attach',  step: 'MRB Eng',     status: 'Open', createdAt: '2026-09-24T14:00:00' },
    { id: 4, logId: 'NL-004', ncrNumber: 'NCR-0044', aircraftNumber: 'SN-002', taskNumber: 'T-2012', description: 'Drill pattern offset',           step: 'Mfg Eng',     status: 'Open', createdAt: '2026-09-27T09:00:00' },
    { id: 5, logId: 'NL-005', ncrNumber: 'NCR-0045', aircraftNumber: 'SN-004', taskNumber: 'T-4001', description: 'Material cert missing',          step: 'Description', status: 'Open', createdAt: '2026-09-28T11:00:00' },
    { id: 6, logId: 'NL-006', ncrNumber: 'NCR-0046', aircraftNumber: 'SN-004', taskNumber: 'T-4001', description: 'Fastener wrong grade',           step: 'Mfg Plan',    status: 'Open', createdAt: '2026-09-28T13:00:00' },
    { id: 7, logId: 'NL-007', ncrNumber: 'NCR-0047', aircraftNumber: 'SN-004', taskNumber: 'T-4002', description: 'Sealant application gap',        step: 'Correction',  status: 'Open', createdAt: '2026-09-29T07:30:00' },
  ];

  const MOCK_QA_NCR: import('@/hooks/useGDash').QaNcrRow[] = [
    { id: 1, logId: 'QN-001', aircraftNumber: 'SN-001', taskNumber: 'T-1042', ncrNumber: 'QNCR-011', status: 'Open',   createdAt: '2026-09-25T10:00:00' },
    { id: 2, logId: 'QN-002', aircraftNumber: 'SN-001', taskNumber: 'T-1043', ncrNumber: 'QNCR-012', status: 'Closed', createdAt: '2026-09-22T08:00:00' },
    { id: 3, logId: 'QN-003', aircraftNumber: 'SN-002', taskNumber: 'T-2011', ncrNumber: 'QNCR-013', status: 'Open',   createdAt: '2026-09-26T09:00:00' },
    { id: 4, logId: 'QN-004', aircraftNumber: 'SN-002', taskNumber: 'T-2012', ncrNumber: 'QNCR-014', status: 'Open',   createdAt: '2026-09-27T11:00:00' },
    { id: 5, logId: 'QN-005', aircraftNumber: 'SN-003', taskNumber: 'T-3005', ncrNumber: 'QNCR-015', status: 'Closed', createdAt: '2026-09-20T14:00:00' },
    { id: 6, logId: 'QN-006', aircraftNumber: 'SN-004', taskNumber: 'T-4001', ncrNumber: 'QNCR-016', status: 'Open',   createdAt: '2026-09-28T10:00:00' },
    { id: 7, logId: 'QN-007', aircraftNumber: 'SN-004', taskNumber: 'T-4002', ncrNumber: 'QNCR-017', status: 'Open',   createdAt: '2026-09-29T08:00:00' },
  ];

  const MOCK_QA_ACTIVITIES: import('@/hooks/useGDash').QaActivityRow[] = [
    { id: 1, source: 'qa-task',        logId: 'QA-001', name: 'B. Foster',   stampNumber: 'Q201', aircraftNumber: 'SN-001', taskNumber: 'T-1042', workOrder: 'WO-2201', poNumber: null,     ncrNumber: null,      status: 'APPROVED', dateTime: '2026-09-29T09:00:00' },
    { id: 2, source: 'qa-task',        logId: 'QA-002', name: 'B. Foster',   stampNumber: 'Q201', aircraftNumber: 'SN-002', taskNumber: 'T-2011', workOrder: 'WO-2202', poNumber: null,     ncrNumber: 'QNCR-013',status: 'REJECTED', dateTime: '2026-09-29T10:15:00' },
    { id: 3, source: 'qa-task',        logId: 'QA-003', name: 'S. Okafor',   stampNumber: 'Q202', aircraftNumber: 'SN-003', taskNumber: 'T-3005', workOrder: 'WO-2203', poNumber: null,     ncrNumber: null,      status: 'APPROVED', dateTime: '2026-09-29T11:00:00' },
    { id: 4, source: 'qa-task',        logId: 'QA-004', name: 'S. Okafor',   stampNumber: 'Q202', aircraftNumber: 'SN-004', taskNumber: 'T-4001', workOrder: 'WO-2204', poNumber: null,     ncrNumber: 'QNCR-016',status: 'PENDING',  dateTime: '2026-09-29T12:30:00' },
    { id: 5, source: 'rec-inspection', logId: 'QA-005', name: 'B. Foster',   stampNumber: 'Q201', aircraftNumber: null,     taskNumber: null,     workOrder: null,      poNumber: 'PO-5501',ncrNumber: null,      status: 'APPROVED', dateTime: '2026-09-29T08:00:00' },
    { id: 6, source: 'rec-inspection', logId: 'QA-006', name: 'S. Okafor',   stampNumber: 'Q202', aircraftNumber: null,     taskNumber: null,     workOrder: null,      poNumber: 'PO-5502',ncrNumber: 'RNCR-003',status: 'REJECTED', dateTime: '2026-09-29T09:45:00' },
  ];

  const MOCK_REC_NCR: import('@/hooks/useGDash').RecNcrRow[] = [
    { id: 1, logId: 'RN-001', poNumber: 'PO-5501', description: 'Wrong part number received',     status: 'Open',   dateClosed: null,                  createdAt: '2026-09-27T10:00:00' },
    { id: 2, logId: 'RN-002', poNumber: 'PO-5502', description: 'Damaged packaging on delivery',  status: 'Closed', dateClosed: '2026-09-28T15:00:00', createdAt: '2026-09-26T14:00:00' },
    { id: 3, logId: 'RN-003', poNumber: 'PO-5503', description: 'Cert documentation missing',     status: 'Open',   dateClosed: null,                  createdAt: '2026-09-28T09:00:00' },
    { id: 4, logId: 'RN-004', poNumber: 'PO-5504', description: 'Quantity short — 3 of 10 rcvd', status: 'Closed', dateClosed: '2026-09-29T11:00:00', createdAt: '2026-09-25T11:00:00' },
    { id: 5, logId: 'RN-005', poNumber: 'PO-5505', description: 'Material cert expired',          status: 'Open',   dateClosed: null,                  createdAt: '2026-09-29T07:00:00' },
  ];

  const MOCK_TOOLING: import('@/hooks/useGDash').ToolingCertRow[] = [
    { id: 1,  toolId: 'TL-A01', description: 'Torque Wrench 50 ft-lb',    certStatus: 'Valid',         expiryDate: '2027-03-15', lastInspection: '2026-09-01' },
    { id: 2,  toolId: 'TL-A02', description: 'Torque Wrench 150 ft-lb',   certStatus: 'Expiring Soon', expiryDate: '2026-10-20', lastInspection: '2026-04-20' },
    { id: 3,  toolId: 'TL-B01', description: 'Rivet Gun Model 4X',        certStatus: 'Valid',         expiryDate: '2027-06-01', lastInspection: '2026-06-01' },
    { id: 4,  toolId: 'TL-B02', description: 'Drill Press #3',            certStatus: 'Expired',       expiryDate: '2026-08-31', lastInspection: '2026-02-28' },
    { id: 5,  toolId: 'TL-C01', description: 'Micrometer Set A',          certStatus: 'Valid',         expiryDate: '2027-01-10', lastInspection: '2026-07-10' },
    { id: 6,  toolId: 'TL-C02', description: 'Caliper Digital 6"',        certStatus: 'Valid',         expiryDate: '2027-02-28', lastInspection: '2026-08-28' },
    { id: 7,  toolId: 'TL-D01', description: 'Pressure Gauge 0-100 PSI',  certStatus: 'Red-Tagged',    expiryDate: null,         lastInspection: '2026-05-01' },
    { id: 8,  toolId: 'TL-D02', description: 'Hydraulic Jack 5T',         certStatus: 'Expiring Soon', expiryDate: '2026-10-31', lastInspection: '2026-04-30' },
    { id: 9,  toolId: 'TL-E01', description: 'Borescope Camera',          certStatus: 'Valid',         expiryDate: '2027-05-15', lastInspection: '2026-05-15' },
    { id: 10, toolId: 'TL-E02', description: 'NDT Ultrasonic Probe',      certStatus: 'Valid',         expiryDate: '2027-04-01', lastInspection: '2026-10-01' },
  ];

  // ── Use mock data when real data hasn't arrived yet or is empty ─────────
  // Covers: initial load (loading=true, data=null) AND post-load empty result.
  // The purple notice banner only shows when we're actively using mock data.
  const useMock = data === null || (data?.metrics.aircraft ?? []).length === 0;

  // ── Filtered aircraft ────────────────────────────────────────────────────
  const allAircraft = useMock ? MOCK_AIRCRAFT : (data?.metrics.aircraft ?? []);
  const aircraft    = snFilter ? allAircraft.filter((a) => a.sn === snFilter) : allAircraft;
  const snOptions   = allAircraft.map((a) => a.sn);

  // ── KPI totals ───────────────────────────────────────────────────────────
  const totalNcrs      = aircraft.reduce((s, a) => s + a.ncrCount, 0);
  const totalCompleted = aircraft.reduce((s, a) => s + a.tasksCompleted, 0);
  const totalTasks     = aircraft.reduce((s, a) => s + a.tasksCompleted + a.tasksInProgress + a.tasksNotStarted, 0);
  const avgProd        = aircraft.length > 0
    ? (aircraft.reduce((s, a) => s + a.productivity, 0) / aircraft.length).toFixed(1)
    : '—';

  const productivityGauge = aircraft.length > 0 ? {
    label:   snFilter || 'All Aircraft',
    actual:  parseFloat((aircraft.reduce((s, a) => s + a.productivity, 0) / aircraft.length).toFixed(1)),
    planned: parseFloat((aircraft.reduce((s, a) => s + a.plannedProductivity, 0) / aircraft.length).toFixed(1)),
  } : null;

  // ── Chart data ───────────────────────────────────────────────────────────
  const taskStatusData = aircraft.map((a) => ({
    sn: a.sn, Completed: a.tasksCompleted, 'In Progress': a.tasksInProgress, 'Not Started': a.tasksNotStarted,
  }));

  const ncrData = aircraft.map((a) => ({
    sn: a.sn,
    Description: a.qaInspector, 'Mfg Eng': a.mfgEng, 'MRB Eng': a.mrbEng,
    'Mfg Plan': a.mfgEngPlan, Correction: a.correctionBy, 'QA Appr': a.qaApproval, Closed: a.closedNcrs,
  }));

  const hoursData = aircraft.map((a) => ({
    sn: a.sn,
    Actual:  parseFloat((a.actualHours - a.reworkHours).toFixed(2)),
    Rework:  a.reworkHours,
    Planned: a.plannedHours,
  }));

  const invData = aircraft.map((a) => ({
    sn: a.sn,
    'In Stock': a.invInStock, 'Temp Unavail': a.invTempUnavailable,
    Repurchase: a.invRepurchaseNeeded, 'Stock Room': a.invStockRoom,
    'To Shop': a.invMovedToShop, Quarantine: a.invQuarantine,
  }));

  const taskDonutData = [
    { name: 'Completed',   value: totalCompleted,                                               fill: chartGreen },
    { name: 'In Progress', value: aircraft.reduce((s, a) => s + a.tasksInProgress, 0),         fill: chartAmber },
    { name: 'Not Started', value: aircraft.reduce((s, a) => s + a.tasksNotStarted, 0),         fill: chartSlate },
  ].filter((d) => d.value > 0);

  // ── Report arrays (real or mock) ────────────────────────────────────────
  const techLogRows      = useMock ? MOCK_TECH_LOG      : (data?.techLog      ?? []);
  const ncrLogRows       = useMock ? MOCK_NCR_LOG       : (data?.ncrLog       ?? []);
  const qaNcrRows        = useMock ? MOCK_QA_NCR        : (data?.qaNcr        ?? []);
  const qaActivityRows   = useMock ? MOCK_QA_ACTIVITIES : (data?.qaActivities ?? []);
  const recNcrRows       = useMock ? MOCK_REC_NCR       : (data?.recNcr       ?? []);
  const toolingCertRows  = useMock ? MOCK_TOOLING       : (data?.toolingCerts ?? []);

  // ── Chart data: Tech log — hours per technician (top 10) ─────────────────
  const techHoursData = (() => {
    const map: Record<string, number> = {};
    techLogRows.forEach((r) => {
      if (!snFilter || r.aircraftNumber === snFilter || r.aircraftNumber?.includes(snFilter.replace(/^S\/N\s*/i, ''))) {
        const hrs = parseFloat(r.totalHours ?? '0') || 0;
        const key = r.name || 'Unknown';
        map[key] = (map[key] ?? 0) + hrs;
      }
    });
    return Object.entries(map)
      .map(([name, hours]) => ({ name, hours: parseFloat(hours.toFixed(2)) }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 10);
  })();

  // ── Chart data: WO Timesheet — hours per Work Order (top 10) ────────────
  const woHoursData = (() => {
    const map: Record<string, number> = {};
    techLogRows.forEach((r) => {
      if (!r.workOrder || r.workOrder.trim() === '') return;
      if (snFilter && !r.aircraftNumber?.includes(snFilter.replace(/^S\/N\s*/i, ''))) return;
      const hrs = parseFloat(r.totalHours ?? '0') || 0;
      map[r.workOrder] = (map[r.workOrder] ?? 0) + hrs;
    });
    return Object.entries(map)
      .map(([wo, hours]) => ({ wo, hours: parseFloat(hours.toFixed(2)) }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 10);
  })();

  // ── Chart data: NCR log — open NCRs by step ───────────────────────────────
  const ncrLogStepData = (() => {
    const stepOrder = ['Description', 'Mfg Eng', 'MRB Eng', 'Mfg Plan', 'Correction', 'QA Appr'];
    const stepColors: Record<string, string> = {
      'Description': chartRed, 'Mfg Eng': chartOrange, 'MRB Eng': chartAmber,
      'Mfg Plan': chartTeal, 'Correction': chartPurple, 'QA Appr': chartGreen,
    };
    const map: Record<string, number> = {};
    ncrLogRows.filter((r) =>
      !snFilter || r.aircraftNumber === snFilter || r.aircraftNumber?.includes(snFilter.replace(/^S\/N\s*/i, ''))
    ).forEach((r) => {
      const step = r.step ?? 'Description';
      map[step] = (map[step] ?? 0) + 1;
    });
    return stepOrder
      .filter((s) => (map[s] ?? 0) > 0)
      .map((s) => ({ name: s, value: map[s] ?? 0, fill: stepColors[s] ?? chartSlate }));
  })();

  // ── Chart data: QA live — status breakdown ────────────────────────────────
  const qaStatusData = (() => {
    const map: Record<string, number> = {};
    qaActivityRows.filter((r) =>
      !snFilter || !r.aircraftNumber || r.aircraftNumber === snFilter || r.aircraftNumber?.includes(snFilter.replace(/^S\/N\s*/i, ''))
    ).forEach((r) => {
      const s = r.status ?? 'Unknown';
      map[s] = (map[s] ?? 0) + 1;
    });
    const colorMap: Record<string, string> = { APPROVED: chartGreen, REJECTED: chartRed, PENDING: chartAmber };
    return Object.entries(map).map(([name, value]) => ({ name, value, fill: colorMap[name] ?? chartSlate }));
  })();

  // ── Chart data: QA NCR — open vs closed by S/N ───────────────────────────
  const qaNcrSnData = (() => {
    const map: Record<string, { Open: number; Closed: number }> = {};
    qaNcrRows.filter((r) =>
      !snFilter || r.aircraftNumber === snFilter || r.aircraftNumber?.includes(snFilter.replace(/^S\/N\s*/i, ''))
    ).forEach((r) => {
      const sn = r.aircraftNumber ?? 'Unknown';
      if (!map[sn]) map[sn] = { Open: 0, Closed: 0 };
      const closed = (r.status ?? '').toLowerCase().includes('closed');
      if (closed) map[sn].Closed++; else map[sn].Open++;
    });
    return Object.entries(map).map(([sn, v]) => ({ sn, ...v }));
  })();

  // ── Chart data: Rec NCR — open vs closed donut ───────────────────────────
  const recNcrDonutData = (() => {
    let open = 0; let closed = 0;
    recNcrRows.forEach((r) => {
      if (r.dateClosed) closed++; else open++;
    });
    return [
      { name: 'Open',   value: open,   fill: chartAmber },
      { name: 'Closed', value: closed, fill: chartGreen },
    ].filter((d) => d.value > 0);
  })();

  // ── Chart data: Tooling cert status breakdown ─────────────────────────────
  const toolingStatusData = (() => {
    const map: Record<string, number> = { Valid: 0, 'Expiring Soon': 0, Expired: 0, 'Red-Tagged': 0, Uncertified: 0 };
    toolingCertRows.forEach((r) => {
      const { label } = certStatus(r);
      if (label in map) map[label]++;
      else map['Uncertified']++;
    });
    const colorMap: Record<string, string> = {
      Valid: chartGreen, 'Expiring Soon': chartAmber, Expired: chartRed,
      'Red-Tagged': chartOrange, Uncertified: chartSlate,
    };
    return Object.entries(map)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value, fill: colorMap[name] ?? chartSlate }));
  })();

  // ── Shared chart config ──────────────────────────────────────────────────
  const CHART_H   = 260;
  const tickStyle = { fontSize: 11, fill: 'hsl(var(--metrics-text-mid))', fontFamily: 'monospace' } as const;
  const tickDim   = { fontSize: 11, fill: 'hsl(var(--metrics-text-dim))', fontFamily: 'monospace' } as const;
  const gridColor = 'hsl(var(--metrics-border))';

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>G-Dash — ShopTrack 360</title>
        <meta name="description" content="G-Dash overhead monitor dashboard — live production metrics, task status, NCR workflow, QA activity, inventory, and tooling status across all active aircraft." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">G-Dash Overhead Monitor</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-20 flex items-center justify-between px-6 py-3 gap-4"
        style={{ background: 'hsl(var(--metrics-header))', borderBottom: '1px solid hsl(var(--metrics-border-header))' }}>

        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-1.5 text-[12px] font-mono transition-colors shrink-0"
          style={{ color: 'hsl(var(--muted-foreground))' }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'hsl(var(--foreground))')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'hsl(var(--muted-foreground))')}>
          <ArrowLeft size={14} />
          Workspace
        </button>

        <div className="flex items-center gap-2">
          <LayoutDashboard size={16} style={{ color: 'hsl(var(--primary))' }} />
          <span className="text-[14px] font-mono font-bold tracking-[0.1em]" style={{ color: 'hsl(var(--foreground))' }}>
            <span>{gdash.header.title}</span>
          </span>
        </div>

        {/* Searchable S/N selector */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-widest shrink-0" style={{ color: 'hsl(var(--metrics-text-mid))' }}>S/N</span>
          <SnDropdown value={snFilter} onChange={setSnFilter} options={snOptions} />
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

        {/* Empty state — only if mock data itself somehow has no aircraft (shouldn't happen) */}
        {!loading && aircraft.length === 0 && !useMock && (
          <div className="text-center py-24">
            <LayoutDashboard size={40} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noAircraft}</span></p>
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

            {/* ── Row 1: Productivity gauge + Task donut ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.productivity}</span>}>
                <div className="flex flex-col items-center justify-center py-2 gap-1">
                  {productivityGauge ? (
                    <>
                      <span className="text-[10px] font-mono tracking-widest uppercase" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                        {productivityGauge.label}
                      </span>
                      <ProductivityGauge actual={productivityGauge.actual} target={productivityGauge.planned} />
                    </>
                  ) : (
                    <span className="text-[12px] font-mono py-10" style={{ color: 'hsl(var(--metrics-text-mid))' }}>No data</span>
                  )}
                </div>
              </Panel>

              <Panel titleNode={<span>{gdash.panels.taskDonut}</span>}>
                <div style={{ width: '100%', height: CHART_H }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={taskDonutData} cx="50%" cy="45%" innerRadius={65} outerRadius={95} paddingAngle={3} dataKey="value">
                        {taskDonutData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                      </Pie>
                      <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'transparent' }} />
                      <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            {/* ── Row 4: Task status per S/N ── */}
            <Panel titleNode={<span>{gdash.panels.taskPerSn}</span>}>
              <div style={{ width: '100%', height: CHART_H }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={taskStatusData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="sn" tick={tickStyle} />
                    <YAxis tick={tickDim} />
                    <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'transparent' }} />
                    <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                    <Bar dataKey="Completed"   stackId="a" fill={chartGreen} maxBarSize={40} />
                    <Bar dataKey="In Progress" stackId="a" fill={chartAmber} maxBarSize={40} />
                    <Bar dataKey="Not Started" stackId="a" fill={chartSlate} maxBarSize={40} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            {/* ── Row 3: NCR Workflow ── */}
            <Panel titleNode={<span>{gdash.panels.ncrWorkflow}</span>}>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mb-1">
                {([
                  ['Description', chartRed], ['Mfg Eng', chartOrange], ['MRB Eng', chartAmber],
                  ['Mfg Plan', chartTeal], ['Correction', chartLightBlue], ['QA Appr', chartGreen], ['Closed', chartBlue],
                ] as [string, string][]).map(([label, color]) => (
                  <span key={label} className="flex items-center gap-1.5 text-[11px] font-mono" style={{ color: 'hsl(var(--metrics-text-mid))' }}>
                    <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: color }} />{label}
                  </span>
                ))}
              </div>
              <div style={{ width: '100%', height: CHART_H }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ncrData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="sn" tick={tickStyle} />
                    <YAxis tick={tickDim} />
                    <Tooltip content={(p) => <NcrTooltip active={p.active} payload={p.payload ? [...p.payload] : undefined} label={String(p.label ?? '')} />} cursor={{ fill: 'hsl(var(--metrics-border) / 0.3)' }} />
                    <Bar dataKey="Description" stackId="b" fill={chartRed}       maxBarSize={40} />
                    <Bar dataKey="Mfg Eng"     stackId="b" fill={chartOrange}    maxBarSize={40} />
                    <Bar dataKey="MRB Eng"     stackId="b" fill={chartAmber}     maxBarSize={40} />
                    <Bar dataKey="Mfg Plan"    stackId="b" fill={chartTeal}      maxBarSize={40} />
                    <Bar dataKey="Correction"  stackId="b" fill={chartPurple}    maxBarSize={40} />
                    <Bar dataKey="QA Appr"     stackId="b" fill={chartGreen}     maxBarSize={40} />
                    <Bar dataKey="Closed"      stackId="b" fill={chartBlue}      maxBarSize={40} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            {/* ── Row 5: Hours + Inventory side by side ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.hours}</span>}>
                <div style={{ width: '100%', height: CHART_H }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hoursData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="sn" tick={tickStyle} />
                      <YAxis tick={tickDim} />
                      <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'transparent' }} formatter={(v) => [`${(v as number).toFixed(1)} hrs`]} />
                      <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      <Bar dataKey="Rework"  stackId="a" fill={chartRed}   maxBarSize={28} />
                      <Bar dataKey="Actual"  stackId="a" fill={chartBlue}  maxBarSize={28} radius={[3, 3, 0, 0]} />
                      <Bar dataKey="Planned" fill={chartSlate} maxBarSize={28} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>

              <Panel titleNode={<span>{gdash.panels.inventory}</span>}>
                <div style={{ width: '100%', height: CHART_H }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={invData} margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="sn" tick={tickStyle} />
                      <YAxis tick={tickDim} />
                      <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'transparent' }} />
                      <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      <Bar dataKey="In Stock"     stackId="c" fill={chartGreen}  maxBarSize={40} />
                      <Bar dataKey="Temp Unavail" stackId="c" fill={chartAmber}  maxBarSize={40} />
                      <Bar dataKey="Repurchase"   stackId="c" fill={chartRed}    maxBarSize={40} />
                      <Bar dataKey="Stock Room"   stackId="c" fill={chartTeal}   maxBarSize={40} />
                      <Bar dataKey="To Shop"      stackId="c" fill={chartBlue}   maxBarSize={40} />
                      <Bar dataKey="Quarantine"   stackId="c" fill={chartPurple} maxBarSize={40} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
            </div>

            {/* ── Row 6: Tech Hours + WO Hours + NCR Log by Step ── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <Panel titleNode={<span>{gdash.panels.techLog}</span>}>
                {techHoursData.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noEntries}</span></span>
                  </div>
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={techHoursData} layout="vertical" margin={{ left: 8, right: 28, top: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                        <XAxis type="number" tick={tickDim} unit=" hrs" />
                        <YAxis type="category" dataKey="name" tick={tickStyle} width={90} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v) => [`${v} hrs`, 'Hours']} />
                        <Bar dataKey="hours" fill={chartBlue} maxBarSize={20} radius={[0, 3, 3, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              <Panel titleNode={<span>{gdash.panels.woLog}</span>}>
                {woHoursData.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noEntries}</span></span>
                  </div>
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

              <Panel titleNode={<span>{gdash.panels.ncrLog}</span>}>
                {ncrLogStepData.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noNcrs}</span></span>
                  </div>
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={ncrLogStepData} cx="50%" cy="45%" innerRadius={60} outerRadius={90} paddingAngle={3} dataKey="value">
                          {ncrLogStepData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                        </Pie>
                        <Tooltip contentStyle={makeTooltipStyle()} />
                        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 7: QA Activity status donut + QA NCR open/closed by S/N ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.qaLive}</span>}>
                {qaStatusData.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noQaActivity}</span></span>
                  </div>
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={qaStatusData} cx="50%" cy="45%" innerRadius={60} outerRadius={90} paddingAngle={3} dataKey="value">
                          {qaStatusData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                        </Pie>
                        <Tooltip contentStyle={makeTooltipStyle()} />
                        <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              <Panel titleNode={<span>{gdash.panels.qaNcr}</span>}>
                {qaNcrSnData.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noQaNcrs}</span></span>
                  </div>
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={qaNcrSnData} layout="vertical" margin={{ left: 8, right: 28, top: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                        <XAxis type="number" tick={tickDim} allowDecimals={false} />
                        <YAxis type="category" dataKey="sn" tick={tickStyle} width={70} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} />
                        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                        <Bar dataKey="Open"   stackId="d" fill={chartRed}   maxBarSize={22} />
                        <Bar dataKey="Closed" stackId="d" fill={chartGreen} maxBarSize={22} radius={[0, 3, 3, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 8: Rec NCR open/closed donut + Tooling cert status bar ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel titleNode={<span>{gdash.panels.recNcr}</span>}>
                {recNcrDonutData.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noRecNcrs}</span></span>
                  </div>
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={recNcrDonutData} cx="50%" cy="45%" innerRadius={60} outerRadius={90} paddingAngle={3} dataKey="value">
                          {recNcrDonutData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                        </Pie>
                        <Tooltip contentStyle={makeTooltipStyle()} />
                        <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: '12px', fontFamily: 'monospace', color: 'hsl(var(--metrics-text-mid))' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>

              <Panel titleNode={<span>{gdash.panels.tooling}</span>}>
                {toolingStatusData.length === 0 ? (
                  <div className="flex items-center justify-center py-10">
                    <span className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}><span>{gdash.empty.noTooling}</span></span>
                  </div>
                ) : (
                  <div style={{ width: '100%', height: CHART_H }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={toolingStatusData} layout="vertical" margin={{ left: 8, right: 32, top: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                        <XAxis type="number" tick={tickDim} allowDecimals={false} />
                        <YAxis type="category" dataKey="name" tick={tickStyle} width={90} />
                        <Tooltip contentStyle={makeTooltipStyle()} cursor={{ fill: 'hsl(var(--metrics-border) / 0.2)' }} formatter={(v) => [`${v} tool${(v as number) !== 1 ? 's' : ''}`, 'Count']} />
                        <Bar dataKey="value" maxBarSize={22} radius={[0, 3, 3, 0]}>
                          {toolingStatusData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Panel>
            </div>

            {/* ── Row 9: S/N Delivery Overview ── */}
            <Panel titleNode={<span>{gdash.panels.delivery}</span>}>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {aircraft.map((a) => <DeliveryCard key={a.sn} metric={a} />)}
              </div>
            </Panel>

            {/* ── Mock data notice ── */}
            {useMock && (
              <div className="rounded-md px-4 py-2 text-center text-[11px] font-mono"
                style={{ background: 'hsl(var(--metrics-chart-purple) / 0.1)', border: '1px solid hsl(var(--metrics-chart-purple) / 0.3)', color: 'hsl(var(--metrics-chart-purple))' }}>
                Preview mode — showing sample data. Live data will appear once aircraft records are active.
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Footer ── */}
      <div className="text-center py-4 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
        <span>{gdash.header.footer}</span>
      </div>
    </div>
  );
}
