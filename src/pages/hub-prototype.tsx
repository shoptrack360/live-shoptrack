/**
 * /hub-prototype — Static visual prototype of the hybrid radial-to-grid hub concept.
 * Hub circle at top → spoke lines fanning down → module tile grid below.
 * NO wiring, NO auth, NO API calls. Pure layout exploration.
 * Delete this file + remove the route from routes.tsx to clean up.
 */
import React from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { hub_prototype } from 'virtual:content';
import {
  Zap, FilePen, Coffee, Wrench, GraduationCap,
  ShieldCheck, AlertTriangle, ClipboardCheck, Warehouse, Package,
  MonitorDot, Activity, TrendingUp,
  ClipboardList, Layers,
  UserCog, Settings2, BarChart2,
  BookOpen, BookMarked, Share2,
  FileText, ArrowLeft,
} from 'lucide-react';

// ── Module definitions (grouped by section) ───────────────────────────────────
const SECTIONS = [
  {
    label: 'Manufacturing',
    accent: 'var(--primary)',
    modules: [
      { label: 'Task Timesheet',    Icon: Zap },
      { label: 'WO Timesheet',      Icon: FilePen },
      { label: 'Indirect Hours',    Icon: Coffee },
      { label: 'Tooling Database',  Icon: Wrench },
      { label: 'Training Database', Icon: GraduationCap },
    ],
  },
  {
    label: 'Quality',
    accent: 'var(--portal-status-green)',
    modules: [
      { label: 'QA Tracker',        Icon: ShieldCheck },
      { label: 'NCR Process',       Icon: AlertTriangle },
      { label: 'Rec Inspection',    Icon: ClipboardCheck },
      { label: 'Stockroom',         Icon: Warehouse },
      { label: 'Inventory',         Icon: Package },
    ],
  },
  {
    label: 'Dashboards',
    accent: 'var(--portal-status-purple)',
    modules: [
      { label: 'G-Dash',            Icon: MonitorDot },
      { label: 'Pulse Dash',        Icon: Activity },
      { label: 'KPIs Dash',         Icon: TrendingUp },
    ],
  },
  {
    label: 'Planning',
    accent: 'var(--portal-status-rose)',
    modules: [
      { label: 'Product Planning',  Icon: ClipboardList },
      { label: 'WO Planning',       Icon: FilePen },
      { label: 'Prod. Structure',   Icon: Layers },
    ],
  },
  {
    label: 'Reports',
    accent: 'var(--portal-status-neon-green)',
    modules: [
      { label: 'Reports',           Icon: FileText },
    ],
  },
  {
    label: 'Admin',
    accent: 'var(--portal-status-amber)',
    modules: [
      { label: 'User Management',   Icon: UserCog },
      { label: 'KPI Data',          Icon: Settings2 },
      { label: 'Audit Log',         Icon: BarChart2 },
    ],
  },
  {
    label: 'Instructions',
    accent: 'var(--portal-status-cyan)',
    modules: [
      { label: 'Instructions',      Icon: BookOpen },
      { label: 'Platform Guide',    Icon: BookMarked },
      { label: 'System Overview',   Icon: Share2 },
    ],
  },
];

// Flatten all modules for spoke targeting
const ALL_MODULES = SECTIONS.flatMap(s => s.modules.map(m => ({ ...m, accent: s.accent })));
const TOTAL = ALL_MODULES.length; // 23

// ── Left rail preview with circle around logo/clock/date ─────────────────────
function RailPreview() {
  const [time, setTime] = React.useState(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    let h = now.getHours();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    const days = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
    const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    return {
      time: `${pad(h)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
      ampm,
      day: days[now.getDay()],
      month: months[now.getMonth()],
      date: pad(now.getDate()),
      year: String(now.getFullYear()).slice(2),
    };
  });

  React.useEffect(() => {
    const t = setInterval(() => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      let h = now.getHours();
      const ampm = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      const days = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
      const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      setTime({
        time: `${pad(h)}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
        ampm,
        day: days[now.getDay()],
        month: months[now.getMonth()],
        date: pad(now.getDate()),
        year: String(now.getFullYear()).slice(2),
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <aside
      className="hidden md:flex flex-col shrink-0"
      style={{
        width: 224,
        background: 'hsl(var(--card))',
        borderRight: '1px solid hsl(var(--border) / 0.4)',
        minHeight: 0,
      }}>

      {/* ── Circle cluster: logo + clock + date ── */}
      <div className="relative flex flex-col items-center pt-5 pb-4 px-3">

        {/* The pronounced circle — drawn around the whole logo/clock/date cluster */}
        <div
          className="absolute rounded-full pointer-events-none"
          style={{
            width: 172,
            height: 172,
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -44%)',
            border: '1.5px solid hsl(var(--primary) / 0.55)',
            boxShadow: '0 0 24px hsl(var(--primary) / 0.12), inset 0 0 32px hsl(var(--primary) / 0.04)',
            background: 'hsl(var(--primary) / 0.03)',
          }}
        />
        {/* Outer faint ring — gives the circle a double-ring depth */}
        <div
          className="absolute rounded-full pointer-events-none"
          style={{
            width: 188,
            height: 188,
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -44%)',
            border: '1px dashed hsl(var(--primary) / 0.18)',
          }}
        />

        {/* Logo */}
        <div className="relative z-10 flex items-center gap-1.5 mb-2">
          <img
            src="/airo-assets/images/logo/horizontal"
            alt="ShopTrack 360"
            className="h-auto object-contain"
            style={{ maxHeight: 36, width: 'auto' }}
          />
        </div>

        {/* Clock */}
        <div
          className="relative z-10 font-mono font-bold tracking-tight leading-none"
          style={{ fontSize: 22, color: 'hsl(var(--primary))' }}>
          {time.time}
        </div>

        {/* AM/PM + date line */}
        <div
          className="relative z-10 font-mono text-[9px] tracking-[0.18em] uppercase mt-1"
          style={{ color: 'hsl(var(--muted-foreground))' }}>
          {time.ampm} · {time.day} {time.month} {time.date} '{time.year}
        </div>
      </div>

      {/* ── Divider ── */}
      <div style={{ height: 1, background: 'hsl(var(--border) / 0.3)', margin: '0 12px' }} />

      {/* ── Rest of rail (static placeholders) ── */}
      <div className="flex flex-col gap-3 px-3 pt-3 pb-2 flex-1">
        {/* Session info placeholder */}
        <div className="flex flex-col gap-1">
          <span className="text-[8px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>Session</span>
          {[['USER','admin'],['ROLE','admin'],['TENANT','ShopTrack']].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between">
              <span className="text-[8px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>{k}</span>
              <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--foreground) / 0.7)' }}>{v}</span>
            </div>
          ))}
        </div>

        <div style={{ height: 1, background: 'hsl(var(--border) / 0.2)' }} />

        {/* KPI placeholders */}
        <div className="flex flex-col gap-1">
          <span className="text-[8px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>Live KPIs</span>
          <div className="grid grid-cols-2 gap-1">
            {[['REWORK','0.0'],['NCRS','1'],['PROD.','—'],['QA PASS','—']].map(([k, v]) => (
              <div key={k} className="rounded px-1.5 py-1" style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border) / 0.3)' }}>
                <div className="text-[7px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>{k}</div>
                <div className="text-[11px] font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>{v}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ height: 1, background: 'hsl(var(--border) / 0.2)' }} />

        {/* System status placeholder */}
        <div className="flex flex-col gap-1">
          <span className="text-[8px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>System</span>
          {[['STATUS','Nominal'],['VERSION','v3.3.0']].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between">
              <span className="text-[8px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>{k}</span>
              <span className="text-[8px] font-mono" style={{ color: k === 'STATUS' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground) / 0.6)' }}>{v}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Prototype label at rail bottom ── */}
      <div className="px-3 py-2 text-center" style={{ borderTop: '1px solid hsl(var(--border) / 0.2)' }}>
        <span className="text-[7px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--portal-status-amber) / 0.6)' }}>
          Rail concept
        </span>
      </div>
    </aside>
  );
}

// ── Hub circle ────────────────────────────────────────────────────────────────
function HubCircle({ containerWidth }: { containerWidth: number }) {
  const isMobile = containerWidth < 640;
  const r = isMobile ? 56 : 76;

  return (
    <div className="flex flex-col items-center" style={{ position: 'relative' }}>
      {/* Outer decorative ring */}
      <div
        className="absolute rounded-full pointer-events-none"
        style={{
          width:  r * 2 + 28,
          height: r * 2 + 28,
          top:    -14,
          left:   '50%',
          transform: 'translateX(-50%)',
          border: '1px dashed hsl(var(--primary) / 0.18)',
          borderRadius: '50%',
        }}
      />
      {/* Degree tick ring (SVG) */}
      <svg
        className="absolute pointer-events-none"
        width={r * 2 + 48}
        height={r * 2 + 48}
        style={{ top: -24, left: '50%', transform: 'translateX(-50%)' }}>
        {Array.from({ length: 36 }).map((_, ti) => {
          const cx = r + 24;
          const cy = r + 24;
          const a = (ti * 10 * Math.PI) / 180;
          const inner = r + 4;
          const outer = r + (ti % 9 === 0 ? 16 : ti % 3 === 0 ? 11 : 7);
          return (
            <line
              key={ti}
              x1={cx + Math.cos(a) * inner}
              y1={cy + Math.sin(a) * inner}
              x2={cx + Math.cos(a) * outer}
              y2={cy + Math.sin(a) * outer}
              stroke="hsl(var(--primary) / 0.22)"
              strokeWidth={ti % 9 === 0 ? 1.5 : 0.75}
            />
          );
        })}
      </svg>

      {/* Hub circle */}
      <div
        className="relative flex flex-col items-center justify-center rounded-full"
        style={{
          width:  r * 2,
          height: r * 2,
          background: 'hsl(var(--card))',
          border: '2px solid hsl(var(--primary) / 0.4)',
          boxShadow: '0 0 40px hsl(var(--primary) / 0.14), inset 0 0 24px hsl(var(--primary) / 0.05)',
          zIndex: 2,
        }}>
        {/* ShopTrack 360 logotype */}
        <div className="flex flex-col items-center gap-0" style={{ lineHeight: 1 }}>
          <div className="flex items-baseline gap-0" style={{ fontFamily: 'var(--font-heading)' }}>
            <span style={{ fontSize: isMobile ? 11 : 14, fontWeight: 700, color: 'hsl(var(--primary))', letterSpacing: '-0.02em' }}>
              Shop
            </span>
            <span style={{ fontSize: isMobile ? 11 : 14, fontWeight: 700, color: 'hsl(var(--foreground))', letterSpacing: '-0.02em' }}>
              Track
            </span>
          </div>
          <span style={{
            fontSize: isMobile ? 22 : 30,
            fontWeight: 800,
            color: 'hsl(var(--primary))',
            letterSpacing: '-0.04em',
            lineHeight: 1,
            fontFamily: 'var(--font-heading)',
          }}>
            360
          </span>
          <span style={{
            fontSize: isMobile ? 5 : 6,
            fontWeight: 600,
            color: 'hsl(var(--muted-foreground))',
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            fontFamily: 'var(--font-sans)',
            marginTop: 3,
          }}>
            Portal Hub
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Spoke SVG — fans from hub bottom down to grid top ─────────────────────────
function Spokes({
  containerWidth,
  hubBottomY,
  gridTopY,
  tilePositions,
}: {
  containerWidth: number;
  hubBottomY: number;
  gridTopY: number;
  tilePositions: { x: number; y: number }[];
}) {
  const cx = containerWidth / 2;
  // Spokes originate from a spread of points along the hub bottom arc
  const spokeCount = Math.min(tilePositions.length, TOTAL);
  const spread = Math.min(containerWidth * 0.38, 160);

  return (
    <svg
      className="absolute inset-0 pointer-events-none"
      width={containerWidth}
      height={gridTopY + 20}
      style={{ overflow: 'visible' }}>
      {Array.from({ length: spokeCount }).map((_, i) => {
        const t = spokeCount === 1 ? 0.5 : i / (spokeCount - 1);
        // Origin: spread along hub bottom
        const ox = cx + (t - 0.5) * 2 * spread;
        const oy = hubBottomY + 6;
        // Destination: tile center
        // eslint-disable-next-line security/detect-object-injection
        const tp = tilePositions[i];
        if (!tp) return null;
        const dx = tp.x;
        const dy = tp.y;
        return (
          <line
            key={i}
            x1={ox} y1={oy}
            x2={dx} y2={dy}
            stroke="hsl(var(--primary) / 0.10)"
            strokeWidth={0.75}
            strokeDasharray="3 5"
          />
        );
      })}
    </svg>
  );
}

// ── Module tile ───────────────────────────────────────────────────────────────
function ModuleTile({ label, Icon, accent }: { label: string; Icon: React.ElementType; accent: string }) {
  const [hovered, setHovered] = React.useState(false);
  return (
    <div
      className="flex flex-col items-center gap-1.5 cursor-pointer select-none"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ transform: hovered ? 'scale(1.06)' : 'scale(1)', transition: 'transform 0.15s ease' }}>
      <div
        className="flex items-center justify-center rounded-lg"
        style={{
          width: 44,
          height: 44,
          background: hovered ? `hsl(${accent} / 0.18)` : 'hsl(var(--card))',
          border: `1.5px solid hsl(${accent} / ${hovered ? '0.65' : '0.28'})`,
          boxShadow: hovered ? `0 0 10px hsl(${accent} / 0.22)` : '0 1px 3px hsl(var(--background) / 0.4)',
          transition: 'all 0.15s ease',
        }}>
        <Icon size={16} strokeWidth={1.75} style={{ color: `hsl(${accent})` }} />
      </div>
      <span
        className="text-center font-mono leading-tight"
        style={{
          fontSize: '7px',
          color: hovered ? `hsl(${accent})` : 'hsl(var(--muted-foreground))',
          maxWidth: 52,
          transition: 'color 0.15s ease',
        }}>
        {label}
      </span>
    </div>
  );
}

// ── Section band (collapsible) ────────────────────────────────────────────────
function SectionBand({
  label, accent, moduleCount, open, onToggle, children,
}: {
  label: string;
  accent: string;
  moduleCount: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="rounded overflow-hidden"
      style={{ border: `1px solid hsl(${accent} / ${open ? '0.35' : '0.22'})`, background: 'hsl(var(--card))', transition: 'border-color 0.15s ease' }}>
      {/* Header row — always visible, click to toggle */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-3 py-2.5 text-left"
        style={{ background: open ? `hsl(${accent} / 0.10)` : 'transparent', transition: 'background 0.15s ease' }}>
        {/* Color bar */}
        <div
          className="shrink-0 rounded-full"
          style={{ width: 3, height: 20, background: `hsl(${accent})` }}
        />
        {/* Label */}
        <span
          className="flex-1 text-[10px] font-mono font-bold tracking-[0.22em] uppercase"
          style={{ color: `hsl(${accent})` }}>
          {label}
        </span>
        {/* Module count badge */}
        <span
          className="text-[8px] font-mono px-1.5 py-0.5 rounded-full shrink-0"
          style={{
            background: `hsl(${accent} / 0.15)`,
            color: `hsl(${accent})`,
            border: `1px solid hsl(${accent} / 0.3)`,
          }}>
          {moduleCount}
        </span>
        {/* Chevron */}
        <svg
          width={10} height={10}
          viewBox="0 0 10 10"
          className="shrink-0"
          style={{
            color: `hsl(${accent})`,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease',
          }}>
          <polyline points="2,3 5,7 8,3" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {/* Collapsible tile area */}
      <div
        style={{
          maxHeight: open ? 400 : 0,
          overflow: 'hidden',
          transition: 'max-height 0.25s ease',
        }}>
        <div className="p-2.5 pt-1.5">
          {children}
        </div>
      </div>
    </div>
  );
}

// ── Main prototype page ────────────────────────────────────────────────────────
export default function HubPrototype() {
  const navigate = useNavigate();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const hubRef       = React.useRef<HTMLDivElement>(null);
  const gridRef      = React.useRef<HTMLDivElement>(null);
  const tileRefs     = React.useRef<(HTMLDivElement | null)[]>([]);
  const [openSection, setOpenSection] = React.useState<string | null>(null);

  function toggleSection(label: string) {
    setOpenSection(prev => prev === label ? null : label);
  }

  const [containerWidth, setContainerWidth] = React.useState(700);
  const [spokeData, setSpokeData] = React.useState<{
    hubBottomY: number;
    gridTopY: number;
    tilePositions: { x: number; y: number }[];
  } | null>(null);

  // Measure container width
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      setContainerWidth(entries[0].contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Measure spoke geometry after render
  React.useEffect(() => {
    const container = containerRef.current;
    const hub       = hubRef.current;
    const grid      = gridRef.current;
    if (!container || !hub || !grid) return;

    const cRect = container.getBoundingClientRect();
    const hRect = hub.getBoundingClientRect();
    const gRect = grid.getBoundingClientRect();

    const hubBottomY = hRect.bottom - cRect.top;
    const gridTopY   = gRect.top    - cRect.top;

    const tilePositions = tileRefs.current
      .filter(Boolean)
      .map(el => {
        const r = el!.getBoundingClientRect();
        return {
          x: r.left + r.width  / 2 - cRect.left,
          y: r.top  + r.height / 2 - cRect.top,
        };
      });

    setSpokeData({ hubBottomY, gridTopY, tilePositions });
  }, [containerWidth]);

  let tileIndex = 0;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>

      <Helmet>
        <title>{hub_prototype.pageTitle}</title>
        <meta name="description" content="Static visual prototype of the ShopTrack 360 radial hub layout concept. No data or authentication." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{hub_prototype.heading}</h1>

      {/* ── Top bar ── */}
      <div
        className="flex items-center justify-between px-4 py-2.5 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--border) / 0.4)', background: 'hsl(var(--card))' }}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-1.5 text-xs font-mono tracking-widest uppercase"
          style={{ color: 'hsl(var(--muted-foreground))' }}>
          <ArrowLeft size={12} />
          <span>{hub_prototype.backLabel}</span>
        </button>
        <div className="flex items-center gap-2">
          <span
            className="text-[9px] font-mono tracking-[0.2em] uppercase px-2 py-0.5 rounded-full"
            style={{
              background: 'hsl(var(--portal-status-amber) / 0.15)',
              color: 'hsl(var(--portal-status-amber))',
              border: '1px solid hsl(var(--portal-status-amber) / 0.3)',
            }}>
            <span>{hub_prototype.badge}</span>
          </span>
          <span
            className="text-[9px] font-mono tracking-[0.2em] uppercase"
            style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
            <span>{hub_prototype.eyebrow}</span>
          </span>
        </div>
      </div>

      {/* ── Body: left rail + main canvas ── */}
      <div className="flex flex-1 min-h-0 items-stretch overflow-hidden">

        <RailPreview />

        {/* Main canvas */}
        <div className="flex-1 overflow-auto py-8 px-4">
          <div
            ref={containerRef}
            className="relative mx-auto"
            style={{ maxWidth: 720 }}>

            {/* Spoke SVG layer (absolute, behind everything) */}
            {spokeData && (
              <Spokes
                containerWidth={containerWidth}
                hubBottomY={spokeData.hubBottomY}
                gridTopY={spokeData.gridTopY}
                tilePositions={spokeData.tilePositions}
              />
            )}

            {/* Hub circle */}
            <div ref={hubRef} className="flex justify-center mb-10">
              <HubCircle containerWidth={containerWidth} />
            </div>

            {/* Module grid — section bands */}
            <div ref={gridRef} className="flex flex-col gap-2">
              {SECTIONS.map(section => (
                <SectionBand
                  key={section.label}
                  label={section.label}
                  accent={section.accent}
                  moduleCount={section.modules.length}
                  open={openSection === section.label}
                  onToggle={() => toggleSection(section.label)}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    {section.modules.map(mod => {
                      const idx = tileIndex++;
                      return (
                        <div
                          key={mod.label}
                          // eslint-disable-next-line security/detect-object-injection
                          ref={el => { tileRefs.current[idx] = el; }}
                          className="flex justify-center">
                          <ModuleTile label={mod.label} Icon={mod.Icon} accent={section.accent} />
                        </div>
                      );
                    })}
                  </div>
                </SectionBand>
              ))}
            </div>
          </div>
        </div>

      </div>{/* end body */}

      {/* ── Footer note ── */}
      <div
        className="shrink-0 px-4 py-2 text-center"
        style={{ borderTop: '1px solid hsl(var(--border) / 0.3)' }}>
        <p
          className="text-[9px] font-mono tracking-[0.15em] uppercase"
          style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>
          <span>{hub_prototype.footerNote}</span>
        </p>
      </div>
    </div>
  );
}
