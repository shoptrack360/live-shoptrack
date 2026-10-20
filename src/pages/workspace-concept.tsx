/**
 * CONCEPT PAGE — PROGRAM FRONT PAGE LAYOUT
 * Route: /workspace-concept
 * Isolated static preview — no live data, no auth, no navigation wiring.
 * Delete this file and its route entry after review.
 */

import { Helmet } from '@dr.pogodin/react-helmet';
import { workspace_concept } from 'virtual:content';
import { useRef, useEffect, useState } from 'react';
import {
  Zap, FilePen, Coffee, Wrench, GraduationCap,
  ShieldCheck, AlertTriangle, ClipboardCheck, Warehouse, Package,
  ClipboardList, BarChart2, Clock, CheckSquare,
  MonitorDot, Activity, TrendingUp,
  LogOut, Fingerprint, Settings2, BookOpen,
  UserCog, BookMarked, LayoutGrid, HelpCircle,
  ChevronRight, User, Building2, Database,
  Cpu, Shield, Gauge,
} from 'lucide-react';

// ── Live clock ─────────────────────────────────────────────────────────────────
const DAYS   = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function pad(n: number) { return String(n).padStart(2,'0'); }
function getClockParts() {
  const now = new Date();
  let h = now.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return {
    day:   DAYS[now.getDay()],
    month: MONTHS[now.getMonth()],
    date:  pad(now.getDate()),
    year:  String(now.getFullYear()).slice(2),
    time:  `${pad(h)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
    ampm,
  };
}
function LiveClock() {
  const [p, setP] = useState(getClockParts);
  const ref = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    ref.current = setInterval(() => setP(getClockParts()), 1000);
    return () => { if (ref.current) clearInterval(ref.current); };
  }, []);
  return (
    <div className="flex flex-col items-center gap-0.5 tabular-nums">
      <span className="text-[22px] font-mono font-bold tracking-widest leading-none" style={{ color: 'hsl(var(--primary))' }}>
        {p.time}
      </span>
      <span className="text-[10px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {p.ampm} · {p.day} {p.month} {p.date} '{p.year}
      </span>
    </div>
  );
}

// ── Section band ───────────────────────────────────────────────────────────────
// Each section is a full-width horizontal band with a bold left label column
// and a tile row on the right — reads like a program region, not a nav group.
function SectionBand({
  label, moduleCount, accent, children,
}: {
  label: string; moduleCount: number; accent: string; children: React.ReactNode;
}) {
  return (
    <div
      className="flex items-stretch rounded overflow-hidden"
      style={{ border: `1px solid ${accent}30`, background: 'hsl(var(--card))' }}>

      {/* Left: section identity column */}
      <div
        className="flex flex-col items-center justify-center gap-1 px-3 py-2 shrink-0 w-[64px]"
        style={{ background: `${accent}12`, borderRight: `2px solid ${accent}` }}>
        <span
          className="text-[9px] font-mono font-bold tracking-[0.22em] uppercase leading-tight text-center"
          style={{ color: accent, writingMode: 'vertical-rl', transform: 'rotate(180deg)', letterSpacing: '0.22em' }}>
          {label}
        </span>
        <span
          className="text-[8px] font-mono px-1.5 py-0.5 rounded-full"
          style={{ background: `${accent}20`, color: accent, border: `1px solid ${accent}40` }}>
          {moduleCount}
        </span>
      </div>

      {/* Right: tile grid */}
      <div className="flex-1 p-2">
        {children}
      </div>
    </div>
  );
}

// ── Module tile ────────────────────────────────────────────────────────────────
function Tile({
  Icon, label, desc, accent = 'hsl(var(--primary))',
}: {
  Icon: React.ElementType; label: string; desc?: string; accent?: string;
}) {
  return (
    <button
      type="button"
      className="st2-tile flex items-center gap-2 px-2.5 py-1.5 rounded text-left"
      style={{ '--ta': accent } as React.CSSProperties}>
      <div className="st2-tile-icon shrink-0 flex items-center justify-center w-5 h-5 rounded">
        <Icon size={11} strokeWidth={2} />
      </div>
      <div className="flex flex-col gap-0 min-w-0 flex-1">
        <span className="st2-tile-label text-[9.5px] tracking-[0.08em] uppercase font-mono font-semibold leading-tight truncate">{label}</span>
        {desc && <span className="text-[7.5px] font-mono leading-tight truncate" style={{ color: 'hsl(var(--muted-foreground) / 0.65)' }}>{desc}</span>}
      </div>
      <ChevronRight size={9} className="st2-tile-chevron shrink-0 ml-auto opacity-30" />
    </button>
  );
}

// ── Tile CSS ───────────────────────────────────────────────────────────────────
const TILE_CSS = `
  .st2-tile {
    border: 1px solid color-mix(in srgb, var(--ta) 20%, transparent);
    background: transparent;
    transition: border-color 140ms ease, background 140ms ease;
  }
  .st2-tile:hover {
    border-color: color-mix(in srgb, var(--ta) 70%, transparent);
    background: color-mix(in srgb, var(--ta) 8%, transparent);
  }
  .st2-tile-icon {
    background: color-mix(in srgb, var(--ta) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--ta) 30%, transparent);
    color: var(--ta);
  }
  .st2-tile-label { color: var(--ta); }
  .st2-tile-chevron {
    color: var(--ta);
    transition: opacity 140ms ease, transform 140ms ease;
  }
  .st2-tile:hover .st2-tile-chevron {
    opacity: 0.75;
    transform: translateX(2px);
  }
`;

// ── Accent palette ─────────────────────────────────────────────────────────────
const accentMfg   = 'hsl(var(--primary))';
const accentQa    = 'hsl(var(--portal-status-green))';
const accentDash  = 'hsl(var(--portal-status-purple))';
const accentPlan  = 'hsl(var(--portal-status-rose))';
const accentRep   = 'hsl(var(--portal-status-neon-green))';
const accentAdmin = 'hsl(var(--portal-status-amber))';
const accentInst  = 'hsl(var(--portal-status-cyan))';

// ── Page ───────────────────────────────────────────────────────────────────────
export default function WorkspaceConceptPage() {
  return (
    <>
      <Helmet>
        <title>{workspace_concept.title}</title>
        <meta name="description" content={workspace_concept.description} />
        <meta name="robots" content="noindex" />
        <style>{TILE_CSS}</style>
      </Helmet>
      <h1 className="sr-only">{workspace_concept.title}</h1>

      <div className="w-full min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>

        {/* ── CONCEPT BANNER ── */}
        <div
          className="w-full flex items-center justify-center gap-3 px-4 py-1.5 text-[10px] font-mono tracking-[0.15em] uppercase shrink-0"
          style={{ background: 'hsl(var(--accent) / 0.12)', borderBottom: '1px solid hsl(var(--accent) / 0.35)', color: 'hsl(var(--accent))' }}>
          <span className="font-bold">⚠ {workspace_concept.bannerLabel}</span>
          <span style={{ opacity: 0.7 }}>— {workspace_concept.bannerNote}</span>
        </div>

        {/* ── MOBILE HEADER (phones only) ── */}
        <div
          className="md:hidden flex items-center justify-between px-4 py-3 shrink-0"
          style={{ background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--primary) / 0.18)' }}>
          <img src="/airo-assets/images/logo/horizontal" alt="ShopTrack 360" className="h-7 w-auto object-contain" />
          <LiveClock />
        </div>

        {/* ── MAIN SHELL ── */}
        <div className="flex flex-1 overflow-hidden">

          {/* ════ LEFT IDENTITY PANEL (desktop only) ════════════════════════════ */}
          <aside
            className="hidden md:flex flex-col shrink-0 w-56"
            style={{ background: 'hsl(var(--card))', borderRight: '1px solid hsl(var(--primary) / 0.18)' }}>

            {/* Logo lockup */}
            <div
              className="flex flex-col items-center gap-3 px-4 py-5"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>
              <img
                src="/airo-assets/images/logo/horizontal"
                alt="ShopTrack 360"
                className="h-8 w-auto object-contain"
              />
              <LiveClock />
            </div>

            {/* User + tenant identity */}
            <div
              className="flex flex-col gap-2 px-4 py-3"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
              <span className="text-[8px] font-mono tracking-[0.22em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>Session</span>
              {/* User */}
              <div className="flex items-center gap-2">
                <User size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>User</span>
                <span className="ml-auto text-[9px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{workspace_concept.userName}</span>
              </div>
              {/* Role */}
              <div className="flex items-center gap-2">
                <Shield size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Role</span>
                <span className="ml-auto text-[9px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{workspace_concept.userRole}</span>
              </div>
              {/* Stamp */}
              <div className="flex items-center gap-2">
                <Cpu size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp</span>
                <span className="ml-auto text-[9px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{workspace_concept.userStamp}</span>
              </div>
              {/* Tenant */}
              <div className="flex items-center gap-2">
                <Building2 size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Tenant</span>
                <span className="ml-auto text-[9px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{workspace_concept.tenantName}</span>
              </div>
              {/* DB */}
              <div className="flex items-center gap-2">
                <Database size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>DB</span>
                <span className="ml-auto text-[9px] font-mono font-semibold flex items-center gap-1" style={{ color: 'hsl(var(--portal-status-green))' }}>
                  <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--portal-status-green))' }} />
                  {workspace_concept.dbStatus}
                </span>
              </div>
            </div>

            {/* Live KPI block */}
            <div
              className="flex flex-col gap-2 px-4 py-3"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
              <span className="text-[8px] font-mono tracking-[0.22em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>Live KPIs</span>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="flex flex-col gap-0.5 px-3 py-2 rounded" style={{ background: 'hsl(var(--portal-status-amber) / 0.08)', border: '1px solid hsl(var(--portal-status-amber) / 0.3)' }}>
                  <span className="text-[8px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Rework</span>
                  <span className="text-[17px] font-bold font-mono leading-none" style={{ color: 'hsl(var(--portal-status-amber))' }}>{workspace_concept.reworkHrs}</span>
                </div>
                <div className="flex flex-col gap-0.5 px-3 py-2 rounded" style={{ background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.3)' }}>
                  <span className="text-[8px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>NCRs</span>
                  <span className="text-[17px] font-bold font-mono leading-none" style={{ color: 'hsl(var(--portal-status-red))' }}>{workspace_concept.openNcrs}</span>
                </div>
                <div className="flex flex-col gap-0.5 px-3 py-2 rounded" style={{ background: 'hsl(var(--portal-status-green) / 0.08)', border: '1px solid hsl(var(--portal-status-green) / 0.3)' }}>
                  <span className="text-[8px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Prod.</span>
                  <span className="text-[17px] font-bold font-mono leading-none" style={{ color: 'hsl(var(--portal-status-green))' }}>{workspace_concept.productivity}</span>
                </div>
                <div className="flex flex-col gap-0.5 px-3 py-2 rounded" style={{ background: 'hsl(var(--portal-status-green) / 0.08)', border: '1px solid hsl(var(--portal-status-green) / 0.3)' }}>
                  <span className="text-[8px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>QA Pass</span>
                  <span className="text-[17px] font-bold font-mono leading-none" style={{ color: 'hsl(var(--portal-status-green))' }}>{workspace_concept.qaFirstPass}</span>
                </div>
              </div>
            </div>

            {/* System status */}
            <div
              className="flex flex-col gap-2 px-4 py-3"
              style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
              <span className="text-[8px] font-mono tracking-[0.22em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>System</span>
              <div className="flex items-center gap-2">
                <Gauge size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Status</span>
                <span className="ml-auto text-[9px] font-mono font-semibold flex items-center gap-1" style={{ color: 'hsl(var(--portal-status-green))' }}>
                  <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--portal-status-green))' }} />
                  Nominal
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Cpu size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Version</span>
                <span className="ml-auto text-[9px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{workspace_concept.systemVersion}</span>
              </div>
            </div>

            {/* Spacer pushes actions to bottom */}
            <div className="flex-1" />

            {/* Action buttons */}
            <div
              className="flex flex-col gap-1.5 px-4 py-3"
              style={{ borderTop: '1px solid hsl(var(--primary) / 0.12)' }}>
              <button
                type="button"
                className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
                style={{ border: '1px solid hsl(var(--portal-status-cyan) / 0.4)', color: 'hsl(var(--portal-status-cyan))', background: 'transparent' }}>
                <HelpCircle size={11} strokeWidth={1.8} />
                FAQs
              </button>
              <button
                type="button"
                className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
                style={{ border: '1px solid hsl(var(--portal-status-amber) / 0.4)', color: 'hsl(var(--portal-status-amber))', background: 'transparent' }}>
                <Settings2 size={11} strokeWidth={1.8} />
                {workspace_concept.adminLabel}
              </button>
              <button
                type="button"
                className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
                style={{ border: '1px solid hsl(var(--primary) / 0.35)', color: 'hsl(var(--primary))', background: 'transparent' }}>
                <Fingerprint size={11} strokeWidth={1.8} />
                {workspace_concept.passkeyButtonLabel}
              </button>
              <button
                type="button"
                className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
                style={{ border: '1px solid hsl(var(--destructive) / 0.4)', color: 'hsl(var(--destructive))', background: 'transparent' }}>
                <LogOut size={11} strokeWidth={1.8} />
                {workspace_concept.logoutButtonLabel}
              </button>
            </div>

          </aside>

          {/* ════ RIGHT CONTENT AREA ═════════════════════════════════════════════ */}
          <main className="flex-1 flex flex-col gap-2 p-3 overflow-y-auto">

            {/* ── Manufacturing ── */}
            <SectionBand label="Manufacturing" moduleCount={5} accent={accentMfg}>
              <div className="grid grid-cols-3 gap-1">
                <Tile Icon={Zap}           label="Task Timesheet"    desc="Log task hours by S/N"         accent={accentMfg} />
                <Tile Icon={FilePen}       label="WO Timesheet"      desc="Track hours per work order"    accent={accentMfg} />
                <Tile Icon={Coffee}        label="Indirect Hours"    desc="Log non-task labor time"       accent={accentMfg} />
                <Tile Icon={Wrench}        label="Tooling Database"  desc="Certifications & tool records" accent={accentMfg} />
                <Tile Icon={GraduationCap} label="Training Database" desc="Employee training & certs"     accent={accentMfg} />
              </div>
            </SectionBand>

            {/* ── Quality Assurance ── */}
            <SectionBand label="Quality Assurance" moduleCount={5} accent={accentQa}>
              <div className="grid grid-cols-3 gap-1">
                <Tile Icon={ShieldCheck}    label="QA Tracker"        desc="Inspection records & results" accent={accentQa} />
                <Tile Icon={AlertTriangle}  label="NCR Process"       desc="Non-conformance workflow"     accent={accentQa} />
                <Tile Icon={ClipboardCheck} label="Rec Inspection"    desc="Incoming parts & materials"   accent={accentQa} />
                <Tile Icon={Warehouse}      label="Stockroom"         desc="Stockroom inventory access"   accent={accentQa} />
                <Tile Icon={Package}        label="Inventory Tracker" desc="Parts & materials inventory"  accent={accentQa} />
              </div>
            </SectionBand>

            {/* ── Pulse Dash shortcut — mobile only ── */}
            <div className="md:hidden">
              <SectionBand label="Dashboard" moduleCount={1} accent={accentDash}>
                <div className="grid grid-cols-1 gap-1">
                  <Tile Icon={Activity} label="Pulse Dash" desc="Hours & schedule attainment" accent={accentDash} />
                </div>
              </SectionBand>
            </div>

            {/* ── Dashboards + Planning + Admin + Instructions — desktop only ── */}
            <div className="hidden md:grid grid-cols-2 gap-2">
              <SectionBand label="Dashboards" moduleCount={3} accent={accentDash}>
                <div className="grid grid-cols-3 gap-1">
                  <Tile Icon={MonitorDot} label="G-Dash"     accent={accentDash} />
                  <Tile Icon={Activity}   label="Pulse Dash" accent={accentDash} />
                  <Tile Icon={TrendingUp} label="KPIs Dash"  accent={accentDash} />
                </div>
              </SectionBand>

              <SectionBand label="Planning" moduleCount={2} accent={accentPlan}>
                <div className="grid grid-cols-2 gap-1">
                  <Tile Icon={ClipboardList} label="Product Planning" accent={accentPlan} />
                  <Tile Icon={FilePen}       label="WO Planning"      accent={accentPlan} />
                </div>
              </SectionBand>

              <SectionBand label="Admin" moduleCount={3} accent={accentAdmin}>
                <div className="grid grid-cols-3 gap-1">
                  <Tile Icon={UserCog}   label="User Management" accent={accentAdmin} />
                  <Tile Icon={Settings2} label="System Settings" accent={accentAdmin} />
                  <Tile Icon={BarChart2} label="Audit Log"       accent={accentAdmin} />
                </div>
              </SectionBand>

              <SectionBand label="Instructions" moduleCount={3} accent={accentInst}>
                <div className="grid grid-cols-3 gap-1">
                  <Tile Icon={BookOpen}   label="Visitor Guide"   accent={accentInst} />
                  <Tile Icon={BookMarked} label="Platform Guide"  accent={accentInst} />
                  <Tile Icon={LayoutGrid} label="Module Overview" accent={accentInst} />
                </div>
              </SectionBand>
            </div>

            {/* ── Reports — desktop only ── */}
            <div className="hidden md:block">
            <SectionBand label="Reports" moduleCount={4} accent={accentRep}>
              <div className="grid grid-cols-4 gap-1">
                <Tile Icon={BarChart2}    label="All Reports"    desc="Full report library & filters"  accent={accentRep} />
                <Tile Icon={Zap}         label="Task Timesheet" desc="Hours logged by task & S/N"     accent={accentRep} />
                <Tile Icon={Clock}       label="Actual Hours"   desc="Labor hours by period & team"   accent={accentRep} />
                <Tile Icon={CheckSquare} label="QA Live Data"   desc="Today's inspection activity"    accent={accentRep} />
              </div>
            </SectionBand>
            </div>

            {/* ── Footer ── */}
            <div
              className="flex items-center justify-between px-4 py-2 rounded mt-1"
              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.1)' }}>
              {/* Two-color brand badge */}
              <span className="text-[10px] font-mono font-bold tracking-[0.18em] uppercase shrink-0">
                <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>
                <span style={{ color: 'hsl(var(--accent))' }}> 360</span>
              </span>
              <span className="text-[8px] font-mono tracking-[0.1em] uppercase hidden sm:block" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                {workspace_concept.footerAuditNote}
              </span>
              <a
                href="/"
                className="text-[8px] font-mono tracking-[0.12em] uppercase shrink-0 ml-4 transition-colors duration-150"
                style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--muted-foreground) / 0.5)'; }}>
                {workspace_concept.footerBackLink}
              </a>
            </div>

          </main>
        </div>
      </div>
    </>
  );
}
