/**
 * /hub-prototype — Static visual prototype of the 360° radial hub concept.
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

// ── Module definitions ─────────────────────────────────────────────────────────
const MODULES = [
  // Manufacturing — primary blue
  { id: 0,  label: 'Task Timesheet',      Icon: Zap,            accent: 'var(--primary)',              section: 'Manufacturing' },
  { id: 1,  label: 'WO Timesheet',        Icon: FilePen,        accent: 'var(--primary)',              section: 'Manufacturing' },
  { id: 2,  label: 'Indirect Hours',      Icon: Coffee,         accent: 'var(--primary)',              section: 'Manufacturing' },
  { id: 3,  label: 'Tooling Database',    Icon: Wrench,         accent: 'var(--primary)',              section: 'Manufacturing' },
  { id: 4,  label: 'Training Database',   Icon: GraduationCap,  accent: 'var(--primary)',              section: 'Manufacturing' },
  // Quality Assurance — green
  { id: 5,  label: 'QA Tracker',          Icon: ShieldCheck,    accent: 'var(--portal-status-green)',  section: 'Quality' },
  { id: 6,  label: 'NCR Process',         Icon: AlertTriangle,  accent: 'var(--portal-status-green)',  section: 'Quality' },
  { id: 7,  label: 'Rec Inspection',      Icon: ClipboardCheck, accent: 'var(--portal-status-green)',  section: 'Quality' },
  { id: 8,  label: 'Stockroom',           Icon: Warehouse,      accent: 'var(--portal-status-green)',  section: 'Quality' },
  { id: 9,  label: 'Inventory Tracker',   Icon: Package,        accent: 'var(--portal-status-green)',  section: 'Quality' },
  // Dashboards — purple
  { id: 10, label: 'G-Dash',              Icon: MonitorDot,     accent: 'var(--portal-status-purple)', section: 'Dashboards' },
  { id: 11, label: 'Pulse Dash',          Icon: Activity,       accent: 'var(--portal-status-purple)', section: 'Dashboards' },
  { id: 12, label: 'KPIs Dash',           Icon: TrendingUp,     accent: 'var(--portal-status-purple)', section: 'Dashboards' },
  // Planning — rose
  { id: 13, label: 'Product Planning',    Icon: ClipboardList,  accent: 'var(--portal-status-rose)',   section: 'Planning' },
  { id: 14, label: 'WO Planning',         Icon: FilePen,        accent: 'var(--portal-status-rose)',   section: 'Planning' },
  { id: 15, label: 'Prod. Structure',     Icon: Layers,         accent: 'var(--portal-status-rose)',   section: 'Planning' },
  // Reports — neon-green
  { id: 16, label: 'Reports',             Icon: FileText,       accent: 'var(--portal-status-neon-green)', section: 'Reports' },
  // Admin — amber
  { id: 17, label: 'User Management',     Icon: UserCog,        accent: 'var(--portal-status-amber)',  section: 'Admin' },
  { id: 18, label: 'KPI Data',            Icon: Settings2,      accent: 'var(--portal-status-amber)',  section: 'Admin' },
  { id: 19, label: 'Audit Log',           Icon: BarChart2,      accent: 'var(--portal-status-amber)',  section: 'Admin' },
  // Instructions — cyan
  { id: 20, label: 'Instructions',        Icon: BookOpen,       accent: 'var(--portal-status-cyan)',   section: 'Instructions' },
  { id: 21, label: 'Platform Guide',      Icon: BookMarked,     accent: 'var(--portal-status-cyan)',   section: 'Instructions' },
  { id: 22, label: 'System Overview',     Icon: Share2,         accent: 'var(--portal-status-cyan)',   section: 'Instructions' },
];

const TOTAL = MODULES.length; // 23 modules
const RADIUS_DESKTOP = 260;   // px — spoke length on desktop
const RADIUS_MOBILE  = 140;   // px — spoke length on mobile
const HUB_R_DESKTOP  = 72;    // hub circle radius desktop
const HUB_R_MOBILE   = 52;    // hub circle radius mobile

// Compute (x, y) for a module at index i around the circle
function modulePosition(i: number, total: number, radius: number) {
  // Start at top (−90°), go clockwise
  const angleDeg = (360 / total) * i - 90;
  const angleRad = (angleDeg * Math.PI) / 180;
  return {
    x: Math.cos(angleRad) * radius,
    y: Math.sin(angleRad) * radius,
    angleDeg,
  };
}

// ── Spoke SVG lines ────────────────────────────────────────────────────────────
function Spokes({ total, radius, hubR, size }: { total: number; radius: number; hubR: number; size: number }) {
  const cx = size / 2;
  const cy = size / 2;
  return (
    <svg
      className="absolute inset-0 pointer-events-none"
      width={size}
      height={size}
      style={{ overflow: 'visible' }}>
      {/* Outer ring */}
      <circle
        cx={cx} cy={cy}
        r={radius + 28}
        fill="none"
        stroke="hsl(var(--primary) / 0.08)"
        strokeWidth={1}
        strokeDasharray="3 6"
      />
      {/* Mid ring */}
      <circle
        cx={cx} cy={cy}
        r={radius * 0.55}
        fill="none"
        stroke="hsl(var(--primary) / 0.05)"
        strokeWidth={1}
        strokeDasharray="2 8"
      />
      {/* Degree tick marks every 10° */}
      {Array.from({ length: 36 }).map((_, ti) => {
        const a = (ti * 10 * Math.PI) / 180;
        const inner = hubR + 6;
        const outer = hubR + (ti % 3 === 0 ? 14 : 9);
        return (
          <line
            key={ti}
            x1={cx + Math.cos(a) * inner}
            y1={cy + Math.sin(a) * inner}
            x2={cx + Math.cos(a) * outer}
            y2={cy + Math.sin(a) * outer}
            stroke="hsl(var(--primary) / 0.18)"
            strokeWidth={ti % 9 === 0 ? 1.5 : 0.75}
          />
        );
      })}
      {/* Spokes from hub edge to module tile */}
      {Array.from({ length: total }).map((_, i) => {
        const { x, y, angleDeg } = modulePosition(i, total, radius);
        const angleRad = (angleDeg * Math.PI) / 180;
        const x1 = cx + Math.cos(angleRad) * (hubR + 2);
        const y1 = cy + Math.sin(angleRad) * (hubR + 2);
        const x2 = cx + x;
        const y2 = cy + y;
        return (
          <line
            key={i}
            x1={x1} y1={y1}
            x2={x2} y2={y2}
            stroke="hsl(var(--primary) / 0.12)"
            strokeWidth={0.75}
            strokeDasharray="3 4"
          />
        );
      })}
    </svg>
  );
}

// ── Module tile node ───────────────────────────────────────────────────────────
function ModuleNode({
  mod, x, y, isMobile,
}: {
  mod: typeof MODULES[0];
  x: number; y: number;
  isMobile: boolean;
}) {
  const [hovered, setHovered] = React.useState(false);
  const size = isMobile ? 44 : 54;
  const iconSize = isMobile ? 13 : 15;

  return (
    <div
      className="absolute flex flex-col items-center gap-0.5 cursor-pointer select-none"
      style={{
        left: x - size / 2,
        top:  y - size / 2,
        width: size,
        zIndex: hovered ? 10 : 1,
        transform: hovered ? 'scale(1.12)' : 'scale(1)',
        transition: 'transform 0.15s ease',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}>
      {/* Icon box */}
      <div
        className="flex items-center justify-center rounded-lg"
        style={{
          width: size,
          height: size,
          background: hovered
            ? `hsl(${mod.accent} / 0.22)`
            : `hsl(var(--card))`,
          border: `1.5px solid hsl(${mod.accent} / ${hovered ? '0.7' : '0.3'})`,
          boxShadow: hovered
            ? `0 0 12px hsl(${mod.accent} / 0.25)`
            : `0 1px 4px hsl(var(--background) / 0.4)`,
          transition: 'all 0.15s ease',
        }}>
        <mod.Icon
          size={iconSize}
          strokeWidth={1.75}
          style={{ color: `hsl(${mod.accent})` }}
        />
      </div>
      {/* Label */}
      <span
        className="text-center leading-tight font-mono"
        style={{
          fontSize: isMobile ? '6px' : '7px',
          color: hovered ? `hsl(${mod.accent})` : 'hsl(var(--muted-foreground))',
          maxWidth: isMobile ? 48 : 64,
          whiteSpace: 'normal',
          textAlign: 'center',
          transition: 'color 0.15s ease',
          marginTop: 2,
        }}>
        {mod.label}
      </span>
    </div>
  );
}

// ── Hub center ─────────────────────────────────────────────────────────────────
function HubCenter({ r, isMobile }: { r: number; isMobile: boolean }) {
  return (
    <div
      className="absolute rounded-full flex flex-col items-center justify-center"
      style={{
        width:  r * 2,
        height: r * 2,
        left:   '50%',
        top:    '50%',
        transform: 'translate(-50%, -50%)',
        background: 'hsl(var(--card))',
        border: '2px solid hsl(var(--primary) / 0.35)',
        boxShadow: '0 0 32px hsl(var(--primary) / 0.12), inset 0 0 20px hsl(var(--primary) / 0.04)',
        zIndex: 20,
      }}>
      {/* Outer glow ring */}
      <div
        className="absolute rounded-full pointer-events-none"
        style={{
          width:  r * 2 + 16,
          height: r * 2 + 16,
          left: -8, top: -8,
          border: '1px solid hsl(var(--primary) / 0.12)',
          borderRadius: '50%',
        }}
      />
      {/* Logo text */}
      <div className="flex flex-col items-center gap-0" style={{ lineHeight: 1 }}>
        <div className="flex items-baseline gap-0" style={{ fontFamily: 'var(--font-heading)' }}>
          <span
            style={{
              fontSize: isMobile ? 13 : 17,
              fontWeight: 700,
              color: 'hsl(var(--primary))',
              letterSpacing: '-0.02em',
            }}>
            Shop
          </span>
          <span
            style={{
              fontSize: isMobile ? 13 : 17,
              fontWeight: 700,
              color: 'hsl(var(--foreground))',
              letterSpacing: '-0.02em',
            }}>
            Track
          </span>
        </div>
        <span
          style={{
            fontSize: isMobile ? 18 : 26,
            fontWeight: 800,
            color: 'hsl(var(--primary))',
            letterSpacing: '-0.04em',
            lineHeight: 1,
            fontFamily: 'var(--font-heading)',
          }}>
          360
        </span>
        <span
          style={{
            fontSize: isMobile ? 5.5 : 6.5,
            fontWeight: 600,
            color: 'hsl(var(--muted-foreground))',
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            fontFamily: 'var(--font-sans)',
            marginTop: 2,
          }}>
          Portal Hub
        </span>
      </div>
    </div>
  );
}

// ── Main prototype page ────────────────────────────────────────────────────────
export default function HubPrototype() {
  const navigate = useNavigate();
  const [isMobile, setIsMobile] = React.useState(false);

  React.useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const radius  = isMobile ? RADIUS_MOBILE  : RADIUS_DESKTOP;
  const hubR    = isMobile ? HUB_R_MOBILE   : HUB_R_DESKTOP;
  const canvasSize = (radius + 80) * 2;  // enough room for tiles + labels

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'hsl(var(--background))' }}>

      <Helmet>
        <title>{hub_prototype.pageTitle}</title>
        <meta name="description" content="Static visual prototype of the ShopTrack 360 radial hub layout concept. No data or authentication." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{hub_prototype.heading}</h1>

      {/* ── Top bar ── */}
      <div
        className="flex items-center justify-between px-4 py-2.5 shrink-0"
        style={{
          borderBottom: '1px solid hsl(var(--border) / 0.4)',
          background: 'hsl(var(--card))',
        }}>
        <button
          type="button"
          onClick={() => navigate('/')}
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

      {/* ── Radial canvas ── */}
      <div className="flex-1 flex items-center justify-center overflow-auto py-8 px-4">
        <div
          className="relative"
          style={{
            width:  canvasSize,
            height: canvasSize,
            flexShrink: 0,
          }}>
          {/* SVG spokes + rings */}
          <Spokes
            total={TOTAL}
            radius={radius}
            hubR={hubR}
            size={canvasSize}
          />

          {/* Module nodes */}
          {MODULES.map((mod, i) => {
            const { x, y } = modulePosition(i, TOTAL, radius);
            const cx = canvasSize / 2;
            const cy = canvasSize / 2;
            return (
              <ModuleNode
                key={mod.id}
                mod={mod}
                x={cx + x}
                y={cy + y}
                isMobile={isMobile}
              />
            );
          })}

          {/* Hub center */}
          <HubCenter r={hubR} isMobile={isMobile} />
        </div>
      </div>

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
