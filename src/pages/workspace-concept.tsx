/**
 * CONCEPT PAGE — ISOLATED STATIC PREVIEW
 * Route: /workspace-concept
 * This file is NOT wired to any live data, auth, or navigation.
 * Delete this file and its route entry when the review is done.
 */

import { Helmet } from '@dr.pogodin/react-helmet';
import { workspace_concept } from 'virtual:content';
import { useRef, useEffect, useState } from 'react';
import {
  Zap, FilePen, Coffee, Wrench, GraduationCap,
  ShieldCheck, AlertTriangle, ClipboardCheck, Warehouse, Package,
  ClipboardList, BarChart2, Timer, FileWarning, Truck, Clock,
  CheckSquare, LayoutDashboard, MonitorDot, Activity, TrendingUp,
  LogOut, Fingerprint, ChevronRight, Settings2, BookOpen,
  UserCog, BookMarked,
} from 'lucide-react';

// ── Clock ─────────────────────────────────────────────────────────────────────
const DAYS   = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function pad(n: number) { return String(n).padStart(2,'0'); }
function getClockParts() {
  const now = new Date();
  const day = DAYS[now.getDay()];
  const month = MONTHS[now.getMonth()];
  const date = pad(now.getDate());
  const year = String(now.getFullYear()).slice(2);
  let h = now.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const time = `${pad(h)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  return { day, month, date, year, time, ampm };
}
function LiveClock() {
  const [parts, setParts] = useState(getClockParts);
  const ref = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    ref.current = setInterval(() => setParts(getClockParts()), 1000);
    return () => { if (ref.current) clearInterval(ref.current); };
  }, []);
  return (
    <div className="flex items-center gap-3 leading-none">
      <div className="flex flex-col gap-0.5">
        <span className="text-[9px] tracking-[0.18em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Local Time</span>
        <span className="text-[15px] tracking-[0.1em] font-mono tabular-nums" style={{ color: 'hsl(var(--primary))' }}>
          {parts.time}
          <span className="text-[10px] tracking-[0.18em] ml-1" style={{ color: 'hsl(var(--foreground))' }}>{parts.ampm}</span>
        </span>
      </div>
      <div className="self-stretch py-1 w-px" style={{ background: 'hsl(var(--border) / 0.4)' }} />
      <div className="flex flex-col gap-0.5">
        <span className="text-[9px] tracking-[0.18em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{parts.day}</span>
        <span className="text-[15px] tracking-[0.08em] font-mono tabular-nums" style={{ color: 'hsl(var(--foreground))' }}>
          {parts.month} {parts.date} <span className="text-[11px]">'{parts.year}</span>
        </span>
      </div>
    </div>
  );
}

// ── Tiny status dot ────────────────────────────────────────────────────────────
function Dot({ color }: { color: string }) {
  return <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />;
}

// ── KPI gauge card ─────────────────────────────────────────────────────────────
function KpiGauge({ label, value, sub, status }: { label: string; value: string; sub?: string; status: 'green' | 'amber' | 'red' | 'blue' }) {
  const colors: Record<string, string> = {
    green: 'hsl(var(--portal-status-green))',
    amber: 'hsl(var(--portal-status-amber))',
    red:   'hsl(var(--destructive))',
    blue:  'hsl(var(--primary))',
  };
  const col = colors[status];
  return (
    <div
      className="flex flex-col gap-0 px-3 py-1.5 rounded-sm"
      style={{ border: `1px solid ${col}33`, background: `${col}08` }}>
      <span className="text-[8px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
      <span className="text-base font-bold font-mono leading-tight tabular-nums" style={{ color: col }}>{value}</span>
      {sub && <span className="text-[8px] font-mono leading-tight" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>}
    </div>
  );
}

// ── Section header ─────────────────────────────────────────────────────────────
function SectionLabel({ label, accent = 'hsl(var(--primary))' }: { label: string; accent?: string }) {
  return (
    <div className="flex items-center gap-2 mb-1.5">
      <div className="w-0.5 h-3 rounded-full shrink-0" style={{ background: accent }} />
      <span className="text-[9px] tracking-[0.28em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
    </div>
  );
}

// ── Module tile ────────────────────────────────────────────────────────────────
function Tile({
  Icon, label, desc, accent = 'hsl(var(--primary))', wide = false,
}: {
  Icon: React.ElementType; label: string; desc: string; accent?: string; wide?: boolean;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      type="button"
      className={`group flex items-center gap-2.5 px-3 py-2 rounded-sm text-left transition-all duration-150${wide ? ' col-span-2' : ''}`}
      style={{
        border: `1px solid ${hov ? accent : accent + '40'}`,
        background: hov ? accent + '0d' : 'transparent',
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}>
      <div
        className="shrink-0 flex items-center justify-center w-6 h-6 rounded-sm"
        style={{ background: accent + '18', border: `1px solid ${accent}50`, color: accent }}>
        <Icon size={11} strokeWidth={2} />
      </div>
      <div className="flex flex-col gap-0 min-w-0 flex-1">
        <span className="text-[9px] tracking-[0.14em] uppercase font-mono font-semibold leading-tight truncate" style={{ color: accent }}>{label}</span>
        <span className="text-[8px] font-mono leading-tight truncate" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>{desc}</span>
      </div>
      <ChevronRight size={9} className="shrink-0 ml-auto opacity-40 group-hover:opacity-80 group-hover:translate-x-0.5 transition-all duration-150" style={{ color: accent }} />
    </button>
  );
}

// ── Report chip ────────────────────────────────────────────────────────────────
function ReportChip({ Icon, label }: { Icon: React.ElementType; label: string }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      type="button"
      className="rounded-sm font-mono flex items-center gap-1.5 py-2 px-2.5 text-left transition-all duration-150"
      style={{
        border: `1px solid hsl(var(--primary) / ${hov ? '1' : '0.25'})`,
        background: hov ? 'hsl(var(--primary) / 0.08)' : 'transparent',
        color: `hsl(var(--primary) / ${hov ? '1' : '0.65'})`,
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}>
      <Icon size={12} strokeWidth={2} className="shrink-0" />
      <span className="text-[9px] tracking-[0.1em] uppercase font-semibold truncate">{label}</span>
    </button>
  );
}

// ── Status bar item ────────────────────────────────────────────────────────────
function StatusItem({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  const col = ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-amber))';
  return (
    <div className="flex items-center gap-1.5">
      <Dot color={col} />
      <span className="text-[8px] font-mono tracking-[0.1em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
      <span className="text-[8px] font-mono font-semibold" style={{ color: col }}>{value}</span>
    </div>
  );
}

// ── Main concept page ──────────────────────────────────────────────────────────
export default function WorkspaceConceptPage() {
  return (
    <>
      <Helmet>
        <title>{workspace_concept.title}</title>
        <meta name="description" content={workspace_concept.description} />
        <meta name="robots" content="noindex" />
      </Helmet>
      <h1 className="sr-only">{workspace_concept.title}</h1>
      <div className="w-full min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>

        {/* ── CONCEPT BANNER ── */}
        <div
          className="w-full flex items-center justify-center gap-3 px-4 py-1.5 text-[10px] font-mono tracking-[0.15em] uppercase"
          style={{ background: 'hsl(var(--accent) / 0.12)', borderBottom: '1px solid hsl(var(--accent) / 0.35)', color: 'hsl(var(--accent))' }}>
          <span className="font-bold">⚠ {workspace_concept.bannerLabel}</span>
          <span style={{ opacity: 0.7 }}>— {workspace_concept.bannerNote}</span>
        </div>

        {/* ── WORKSPACE SHELL ── */}
        <div className="flex-1 w-full max-w-6xl mx-auto px-6 py-4 flex flex-col gap-3">

          {/* ══ HEADER CARD ══════════════════════════════════════════════════════ */}
          <div
            className="rounded-sm overflow-hidden"
            style={{ border: '1px solid hsl(var(--primary) / 0.2)', background: 'hsl(var(--card))' }}>

            {/* Top bar: logo · clock · status items · actions */}
            <div
              className="flex items-center gap-4 px-5 py-2.5"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>

              <img src="/airo-assets/images/logo/horizontal" alt="ShopTrack 360" className="h-9 w-auto object-contain shrink-0" />
              <div className="w-px self-stretch" style={{ background: 'hsl(var(--border) / 0.4)' }} />
              <LiveClock />
              <div className="w-px self-stretch" style={{ background: 'hsl(var(--border) / 0.4)' }} />

              {/* Inline status items — content-layer values rendered directly */}
              <div className="flex items-center gap-4 flex-1">
                <div className="flex items-center gap-1.5">
                  <Dot color="hsl(var(--portal-status-green))" />
                  <span className="text-[8px] font-mono tracking-[0.1em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{workspace_concept.statusSessionLabel}</span>
                  <span className="text-[8px] font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>{workspace_concept.statusSessionValue}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Dot color="hsl(var(--portal-status-green))" />
                  <span className="text-[8px] font-mono tracking-[0.1em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{workspace_concept.statusTenantLabel}</span>
                  <span className="text-[8px] font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>{workspace_concept.statusTenantValue}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Dot color="hsl(var(--portal-status-green))" />
                  <span className="text-[8px] font-mono tracking-[0.1em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{workspace_concept.statusDbLabel}</span>
                  <span className="text-[8px] font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>{workspace_concept.statusDbValue}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Dot color="hsl(var(--portal-status-amber))" />
                  <span className="text-[8px] font-mono tracking-[0.1em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{workspace_concept.statusNcrLabel}</span>
                  <span className="text-[8px] font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-amber))' }}>{workspace_concept.statusNcrValue}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  className="flex items-center gap-1.5 text-[10px] tracking-[0.12em] uppercase font-mono font-semibold px-3 py-1.5 rounded-sm transition-all duration-150"
                  style={{ border: '1px solid hsl(var(--primary) / 0.35)', color: 'hsl(var(--primary))', background: 'transparent' }}>
                  <Fingerprint size={11} strokeWidth={2} />
                  {workspace_concept.passkeyButtonLabel}
                </button>
                <button
                  type="button"
                  className="flex items-center gap-1.5 text-[10px] tracking-[0.12em] uppercase font-mono font-semibold px-3 py-1.5 rounded-sm transition-all duration-150"
                  style={{ border: '1px solid hsl(var(--destructive) / 0.4)', color: 'hsl(var(--destructive))', background: 'transparent' }}>
                  <LogOut size={11} strokeWidth={2} />
                  {workspace_concept.logoutButtonLabel}
                </button>
              </div>
            </div>

            {/* Secondary nav bar */}
            <div
              className="flex items-stretch"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
              {([
                { icon: Settings2, label: workspace_concept.adminLabel,         accent: 'hsl(var(--portal-status-amber))' },
              ] as { icon: React.ElementType; label: string; accent: string }[]).map(({ icon: Icon, label, accent }) => (
                <button
                  key={label}
                  type="button"
                  className="group flex items-center gap-2 px-4 py-2 text-left transition-all duration-150"
                  style={{ borderRight: '1px solid hsl(var(--primary) / 0.1)', background: 'transparent' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = accent + '0d'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                  <Icon size={11} strokeWidth={1.8} style={{ color: accent }} />
                  <span className="text-[9px] tracking-[0.18em] uppercase font-mono font-semibold" style={{ color: accent }}>{label}</span>
                  <ChevronRight size={9} className="ml-1 opacity-30 group-hover:opacity-70 group-hover:translate-x-0.5 transition-all duration-150" style={{ color: accent }} />
                </button>
              ))}
              <div className="ml-auto flex items-center gap-1.5 px-4">
                <Dot color="hsl(var(--primary))" />
                <span className="text-[8px] font-mono tracking-[0.12em] whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {workspace_concept.liveBadgeLabel}
                </span>
              </div>
            </div>

            {/* KPI gauge bar */}
            <div
              className="flex items-stretch gap-0"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.08)' }}>
              <div className="flex items-center gap-2 px-4 py-2 flex-1">
                <KpiGauge label="Rework Hrs"   value="2.5"   sub="this period"         status="amber" />
                <KpiGauge label="Open NCRs"    value="3"     sub="active"              status="red"   />
                <KpiGauge label="Productivity" value="94.2%" sub="112.0 pl / 118.9 ac" status="green" />
                <KpiGauge label="QA 1st Pass"  value="97%"   sub="34 / 35 tasks"       status="green" />
              </div>
              <div className="w-px self-stretch" style={{ background: 'hsl(var(--primary) / 0.1)' }} />
              <div className="flex flex-col justify-center gap-0.5 px-4 py-2 shrink-0">
                <span className="text-[8px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>System</span>
                <span className="text-[9px] font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>● {workspace_concept.systemNominalLabel}</span>
                <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{workspace_concept.systemVersionLabel}</span>
              </div>
            </div>
          </div>

          {/* ══ MODULE GRID ══════════════════════════════════════════════════════ */}
          <div className="grid grid-cols-5 gap-3">

            {/* Manufacturing (2 cols) */}
            <div
              className="col-span-2 rounded-sm p-3 flex flex-col"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.22)' }}>
              <SectionLabel label="Manufacturing" />
              <div className="grid grid-cols-2 gap-1.5">
                <Tile Icon={Zap}           label="Task Timesheet"    desc="Log task hours by S/N"         />
                <Tile Icon={FilePen}       label="WO Timesheet"      desc="Track hours per work order"    />
                <Tile Icon={Coffee}        label="Indirect Hours"    desc="Log non-task labor time"       />
                <Tile Icon={Wrench}        label="Tooling Database"  desc="Certifications & tool records" />
                <Tile Icon={GraduationCap} label="Training Database" desc="Employee training & certs"     wide />
              </div>
            </div>

            {/* Quality Assurance (2 cols) */}
            <div
              className="col-span-2 rounded-sm p-3 flex flex-col"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.22)' }}>
              <SectionLabel label="Quality Assurance" accent="hsl(var(--portal-status-green))" />
              <div className="grid grid-cols-2 gap-1.5">
                <Tile Icon={ShieldCheck}    label="QA Tracker"        desc="Inspection records & results" accent="hsl(var(--portal-status-green))" />
                <Tile Icon={AlertTriangle}  label="NCR Process"       desc="Non-conformance workflow"     accent="hsl(var(--portal-status-green))" />
                <Tile Icon={ClipboardCheck} label="Rec Inspection"    desc="Incoming parts & materials"   accent="hsl(var(--portal-status-green))" />
                <Tile Icon={Warehouse}      label="Stockroom"         desc="Stockroom inventory access"   accent="hsl(var(--portal-status-green))" />
                <Tile Icon={Package}        label="Inventory Tracker" desc="Parts & materials inventory"  accent="hsl(var(--portal-status-green))" wide />
              </div>
            </div>

            {/* Dashboards (1 col) */}
            <div
              className="col-span-1 rounded-sm p-3 flex flex-col"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.22)' }}>
              <SectionLabel label="Dashboards" accent="hsl(var(--accent))" />
              <div className="flex flex-col gap-1.5">
                <Tile Icon={MonitorDot} label="G-Dash"     desc="Live overhead monitor"       accent="hsl(var(--accent))" />
                <Tile Icon={Activity}   label="Pulse Dash" desc="Hours & schedule attainment"  accent="hsl(var(--accent))" />
                <Tile Icon={TrendingUp} label="KPIs Dash"  desc="Key performance indicators"  accent="hsl(var(--accent))" />
              </div>
            </div>

            {/* Planning (1 col) */}
            <div
              className="col-span-1 rounded-sm p-3 flex flex-col"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.22)' }}>
              <SectionLabel label="Planning" />
              <div className="flex flex-col gap-1.5">
                <Tile Icon={ClipboardList} label="Product Planning" desc="Aircraft task planning board" />
                <Tile Icon={FilePen}       label="WO Planning"      desc="Work order template builder"  />
              </div>
            </div>

            {/* ── Bottom row: Reports (3 cols) + Admin (1 col) + Instructions (1 col) ── */}

            {/* Reports — 3-col grid, 12 shortcuts (4 rows × 3 cols), matching live site */}
            <div
              className="col-span-3 rounded-sm p-3 flex flex-col"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.22)' }}>
              <SectionLabel label="Reports" />
              <div className="grid grid-cols-3 gap-1.5 mt-0.5">
                {([
                  { Icon: BarChart2,        label: 'All Reports'    },
                  { Icon: Zap,             label: 'Task Timesheet' },
                  { Icon: Timer,           label: 'WO Timesheet'   },
                  { Icon: Coffee,          label: 'Indirect Hours' },
                  { Icon: ShieldCheck,     label: 'QA Task Report' },
                  { Icon: ClipboardList,   label: 'QA NCR Report'  },
                  { Icon: FileWarning,     label: 'NCR Log'        },
                  { Icon: Truck,           label: 'Rec NCR Log'    },
                  { Icon: Clock,           label: 'Actual Hours'   },
                  { Icon: CheckSquare,     label: 'QA Live Data'   },
                  { Icon: Package,         label: 'Rec Inspection' },
                  { Icon: LayoutDashboard, label: 'MRO Report'     },
                ] as { Icon: React.ElementType; label: string }[]).map(({ Icon, label }) => (
                  <ReportChip key={label} Icon={Icon} label={label} />
                ))}
              </div>
            </div>

            {/* Admin — 1 col */}
            <div
              className="col-span-1 rounded-sm p-3 flex flex-col"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.22)' }}>
              <SectionLabel label="Admin" accent="hsl(var(--portal-status-amber))" />
              <div className="flex flex-col gap-1.5">
                <Tile Icon={UserCog}    label="User Management"  desc="Accounts, roles & access"     accent="hsl(var(--portal-status-amber))" />
                <Tile Icon={Settings2}  label="System Settings"  desc="Tenant config & preferences"  accent="hsl(var(--portal-status-amber))" />
                <Tile Icon={BarChart2}  label="Audit Log"        desc="All system activity records"  accent="hsl(var(--portal-status-amber))" />
              </div>
            </div>

            {/* Instructions — 1 col */}
            <div
              className="col-span-1 rounded-sm p-3 flex flex-col"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.22)' }}>
              <SectionLabel label="Instructions" accent="hsl(var(--muted-foreground))" />
              <div className="flex flex-col gap-1.5">
                <Tile Icon={BookOpen}    label="Visitor Guide"    desc="New user orientation & tips"  accent="hsl(var(--muted-foreground))" />
                <Tile Icon={BookMarked}  label="Platform Guide"   desc="Full feature documentation"   accent="hsl(var(--muted-foreground))" />
              </div>
            </div>

          </div>

          {/* ══ FOOTER STATUS BAR ════════════════════════════════════════════════ */}
          <div
            className="rounded-sm flex items-center justify-between px-4 py-1.5"
            style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
            <div className="flex items-center gap-4">
              <StatusItem label="Auth"    value="Operator" ok={true} />
              <StatusItem label="Audit"   value="Logging"  ok={true} />
              <StatusItem label="Encrypt" value="TLS 1.3"  ok={true} />
            </div>
            <span className="text-[8px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
              {workspace_concept.footerAuditNote}
            </span>
            <a
              href="/"
              className="text-[8px] font-mono tracking-[0.12em] uppercase transition-colors duration-150"
              style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--muted-foreground) / 0.5)'; }}>
              {workspace_concept.footerBackLink}
            </a>
          </div>

        </div>
      </div>
    </>
  );
}
