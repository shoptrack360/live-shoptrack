import React from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Zap, AlertTriangle, ShieldCheck, ClipboardCheck, Wrench, GraduationCap, ClipboardList, Package, Clock, CheckSquare, FilePen, QrCode, KeyRound, ChevronDown, Warehouse, Fingerprint, BarChart2, Activity, MonitorDot, TrendingUp, Coffee, ChevronRight, UserCog, Settings2, BookOpen, BookMarked, User, Shield, Cpu, Building2, Database, Gauge, LogOut, Share2, Truck, Layers, FileWarning } from 'lucide-react';

import WorkspaceView from '@/components/WorkspaceView';
import ContactModal from '@/components/ContactModal';
import AiAssistantPanel from '@/components/AiAssistantPanel';
import { useTenantFeatures } from '@/hooks/useTenantFeatures';
import { useLiveKpis } from '@/hooks/useLiveKpis';
import { useInactivityTimeout } from '@/hooks/useInactivityTimeout';
import { EVT_GUIDE_TOGGLE, EVT_SESSION_CHANGE } from '@/layouts/parts/Header';
import { home } from 'virtual:content';
import { workspace } from 'virtual:content';
import { authenticateWithPasskey, checkPasskeyExists, registerPasskey } from '@/hooks/usePasskey';


// ── Section-band layout helpers ────────────────────────────────────────────────
const SECTION_TILE_CSS = `
  .st-tile {
    border: 1px solid color-mix(in srgb, var(--ta) 20%, transparent);
    background: transparent;
    transition: border-color 140ms ease, background 140ms ease;
    -webkit-tap-highlight-color: transparent;
  }
  .st-tile:hover {
    border-color: color-mix(in srgb, var(--ta) 70%, transparent);
    background: color-mix(in srgb, var(--ta) 8%, transparent);
  }
  .st-tile:active {
    background: color-mix(in srgb, var(--ta) 14%, transparent);
    border-color: color-mix(in srgb, var(--ta) 70%, transparent);
  }
  .st-tile-icon {
    background: color-mix(in srgb, var(--ta) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--ta) 30%, transparent);
    color: var(--ta);
  }
  .st-tile-label { color: var(--ta); }
  .st-tile-chevron { color: var(--ta); transition: opacity 140ms ease, transform 140ms ease; }
  .st-tile:hover .st-tile-chevron { opacity: 0.75; transform: translateX(2px); }
`;

function SectionBand({
  label, moduleCount, accent, children,
}: {
  label: string; moduleCount: number; accent: string; children: React.ReactNode;
}) {
  return (
    <div
      className="flex items-stretch rounded overflow-hidden"
      style={{ border: `1px solid ${accent}30`, background: 'hsl(var(--card))' }}>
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
      <div className="flex-1 p-2">{children}</div>
    </div>
  );
}

function SectionTile({
  Icon, label, desc, accent = 'hsl(var(--primary))', onClick,
}: {
  Icon: React.ElementType; label: string; desc?: string; accent?: string; onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="st-tile flex items-center gap-2 px-2.5 py-1.5 rounded text-left w-full"
      style={{ '--ta': accent } as React.CSSProperties}>
      <div className="st-tile-icon shrink-0 flex items-center justify-center w-5 h-5 rounded">
        <Icon size={11} strokeWidth={2} />
      </div>
      <div className="flex flex-col gap-0 min-w-0 flex-1">
        <span className="st-tile-label text-[9.5px] tracking-[0.08em] uppercase font-mono font-semibold leading-tight truncate">{label}</span>
        {desc && <span className="text-[7.5px] font-mono leading-tight truncate" style={{ color: 'hsl(var(--muted-foreground) / 0.65)' }}>{desc}</span>}
      </div>
      <ChevronRight size={9} className="st-tile-chevron shrink-0 ml-auto opacity-30" />
    </button>
  );
}

// ── Accent palette ─────────────────────────────────────────────────────────────
const accentMfg   = 'hsl(var(--primary))';
const accentQa    = 'hsl(var(--portal-status-green))';
const accentDash  = 'hsl(var(--portal-status-purple))';
const accentPlan  = 'hsl(var(--portal-status-rose))';
const accentRep   = 'hsl(var(--portal-status-neon-green))';
const accentAdmin = 'hsl(var(--portal-status-amber))';
const accentInst  = 'hsl(var(--portal-status-cyan))';

const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';
const SESSION_TOKEN_KEY = 'lst_portal_token';

// ── Left identity rail (desktop only — rendered inside WorkspaceView) ──────────
function RailClock() {
  const [p, setP] = React.useState(() => {
    const now = new Date();
    const DAYS2   = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
    const MONTHS2 = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    const pad2 = (n: number) => String(n).padStart(2,'0');
    let h = now.getHours();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return { day: DAYS2[now.getDay()], month: MONTHS2[now.getMonth()], date: pad2(now.getDate()), year: String(now.getFullYear()).slice(2), time: `${pad2(h)}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`, ampm };
  });
  React.useEffect(() => {
    const DAYS2   = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
    const MONTHS2 = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    const pad2 = (n: number) => String(n).padStart(2,'0');
    const t = setInterval(() => {
      const now = new Date();
      let h = now.getHours();
      const ampm = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      setP({ day: DAYS2[now.getDay()], month: MONTHS2[now.getMonth()], date: pad2(now.getDate()), year: String(now.getFullYear()).slice(2), time: `${pad2(h)}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`, ampm });
    }, 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex flex-col items-center gap-0.5 tabular-nums">
      <span className="text-[20px] font-mono font-bold tracking-widest leading-none" style={{ color: 'hsl(var(--primary))' }}>{p.time}</span>
      <span className="text-[9px] font-mono tracking-[0.18em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{p.ampm} · {p.day} {p.month} {p.date} '{p.year}</span>
    </div>
  );
}

function LeftRail({
  liveKpis, onLock, onAdmin, onDelivery, onPasskey, passkeyStatus, passkeyMsg, onAi, aiEnabled,
}: {
  liveKpis: { reworkHours: string | number; openNcrs: number; productivityPct: number | null; firstPassPct: number | null } | null;
  onLock: () => void;
  onAdmin: () => void;
  onDelivery: () => void;
  onPasskey: () => void;
  passkeyStatus: 'idle' | 'loading' | 'ok' | 'error';
  passkeyMsg: string;
  onAi: () => void;
  aiEnabled: boolean;
}) {
  const sessionUser   = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_user') ?? '—') : '—';
  const sessionRole   = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_role') ?? '—') : '—';
  const sessionStamp  = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_stamp') ?? '—') : '—';
  const sessionTenant = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_tenant') ?? 'ShopTrack') : 'ShopTrack';

  const reworkColor = 'hsl(var(--portal-status-amber))';
  const ncrColor    = 'hsl(var(--portal-status-red))';
  const prodColor   = liveKpis?.productivityPct != null && liveKpis.productivityPct >= 90
    ? 'hsl(var(--portal-status-green))' : liveKpis?.productivityPct != null && liveKpis.productivityPct >= 75
    ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--portal-status-red))';
  const qaColor = 'hsl(var(--portal-status-green))';

  return (
    <>
      {/* Logo + clock */}
      <div className="flex flex-col items-center gap-3 px-4 py-5" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>
        <img src={typeof window !== 'undefined' && window.location.hostname.endsWith('.ai') ? '/logo-ai.png' : '/logo.png'} alt="ShopTrack 360" className="h-12 w-auto object-contain" />
        <RailClock />
      </div>

      {/* Session info */}
      <div className="flex flex-col gap-2 px-4 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <span className="text-[8px] font-mono tracking-[0.22em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>Session</span>
        {([
          { Icon: User,      label: 'User',   value: sessionUser },
          { Icon: Shield,    label: 'Role',   value: sessionRole },
          { Icon: Cpu,       label: 'Stamp',  value: sessionStamp },
          { Icon: Building2, label: 'Tenant', value: sessionTenant },
        ] as { Icon: React.ElementType; label: string; value: string }[]).map(({ Icon, label, value }) => (
          <div key={label} className="flex items-center gap-2">
            <Icon size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
            <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
            <span className="ml-auto text-[9px] font-mono font-semibold truncate max-w-[80px]" style={{ color: 'hsl(var(--foreground))' }}>{value}</span>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <Database size={11} strokeWidth={1.8} style={{ color: 'hsl(var(--muted-foreground))' }} />
          <span className="text-[9px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>DB</span>
          <span className="ml-auto text-[9px] font-mono font-semibold flex items-center gap-1" style={{ color: 'hsl(var(--portal-status-green))' }}>
            <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--portal-status-green))' }} />
            Live
          </span>
        </div>
      </div>

      {/* Live KPI gauges */}
      <div className="flex flex-col gap-2 px-4 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <span className="text-[8px] font-mono tracking-[0.22em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>Live KPIs</span>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex flex-col gap-0.5 px-2.5 py-2 rounded" style={{ background: 'hsl(var(--portal-status-amber) / 0.08)', border: '1px solid hsl(var(--portal-status-amber) / 0.3)' }}>
            <span className="text-[8px] font-mono tracking-[0.18em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Rework</span>
            <span className="text-[16px] font-bold font-mono leading-none" style={{ color: reworkColor }}>{liveKpis ? `${liveKpis.reworkHours}` : '—'}</span>
          </div>
          <div className="flex flex-col gap-0.5 px-2.5 py-2 rounded" style={{ background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.3)' }}>
            <span className="text-[8px] font-mono tracking-[0.18em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>NCRs</span>
            <span className="text-[16px] font-bold font-mono leading-none" style={{ color: ncrColor }}>{liveKpis ? String(liveKpis.openNcrs) : '—'}</span>
          </div>
          <div className="flex flex-col gap-0.5 px-2.5 py-2 rounded" style={{ background: 'hsl(var(--portal-status-green) / 0.08)', border: '1px solid hsl(var(--portal-status-green) / 0.3)' }}>
            <span className="text-[8px] font-mono tracking-[0.18em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Prod.</span>
            <span className="text-[16px] font-bold font-mono leading-none" style={{ color: prodColor }}>{liveKpis?.productivityPct != null ? `${liveKpis.productivityPct.toFixed(0)}%` : '—'}</span>
          </div>
          <div className="flex flex-col gap-0.5 px-2.5 py-2 rounded" style={{ background: 'hsl(var(--portal-status-green) / 0.08)', border: '1px solid hsl(var(--portal-status-green) / 0.3)' }}>
            <span className="text-[8px] font-mono tracking-[0.18em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>QA Pass</span>
            <span className="text-[16px] font-bold font-mono leading-none" style={{ color: qaColor }}>{liveKpis?.firstPassPct != null ? `${liveKpis.firstPassPct}%` : '—'}</span>
          </div>
        </div>
      </div>

      {/* System status */}
      <div className="flex flex-col gap-2 px-4 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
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
          <span className="ml-auto text-[9px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>v3.4.0</span>
        </div>
      </div>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Action buttons */}
      <div className="flex flex-col gap-1.5 px-4 pt-3 pb-2 mb-10" style={{ borderTop: '1px solid hsl(var(--primary) / 0.12)' }}>
        <button type="button" onClick={onDelivery}
          className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
          style={{ border: '1px solid hsl(var(--portal-status-rose) / 0.4)', color: 'hsl(var(--portal-status-rose))', background: 'transparent' }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-rose) / 0.08)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
          <Truck size={11} strokeWidth={1.8} />
          Delivery
        </button>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE))}
          className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
          style={{ border: '1px solid hsl(var(--portal-status-cyan) / 0.4)', color: 'hsl(var(--portal-status-cyan))', background: 'transparent' }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-cyan) / 0.08)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
          <BookOpen size={11} strokeWidth={1.8} />
          Visitor Guide
        </button>

        <button type="button" onClick={onAdmin}
          className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
          style={{ border: '1px solid hsl(var(--portal-status-amber) / 0.4)', color: 'hsl(var(--portal-status-amber))', background: 'transparent' }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.08)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
          <Settings2 size={11} strokeWidth={1.8} />
          Admin
        </button>
        <button type="button" onClick={onPasskey} disabled={passkeyStatus === 'loading'}
          className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
          style={{ border: '1px solid hsl(var(--primary) / 0.35)', color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : passkeyStatus === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--primary))', background: 'transparent' }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
          <Fingerprint size={11} strokeWidth={1.8} />
          {passkeyStatus === 'loading' ? 'Saving…' : passkeyStatus === 'ok' ? 'Saved ✓' : passkeyStatus === 'error' ? 'Failed' : 'Passkey'}
        </button>
        {passkeyMsg && <p className="text-[8px] font-mono text-center" style={{ color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{passkeyMsg}</p>}
        {aiEnabled && (
          <button type="button" onClick={onAi}
            className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
            style={{ border: '1px solid hsl(var(--secondary) / 0.4)', color: 'hsl(var(--secondary))', background: 'transparent' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--secondary) / 0.08)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
            <Cpu size={11} strokeWidth={1.8} />
            AI Assistant
          </button>
        )}
        <button type="button" onClick={onLock}
          className="flex items-center gap-2 px-3 py-2 rounded text-left text-[9px] font-mono tracking-[0.12em] uppercase font-semibold transition-all duration-150"
          style={{ border: '1px solid hsl(var(--destructive) / 0.4)', color: 'hsl(var(--destructive))', background: 'transparent' }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.08)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
          <LogOut size={11} strokeWidth={1.8} />
          Logout
        </button>
      </div>
    </>
  );
}

function LeftRailWrapper({
  liveKpis, onLock, navigate, onAi, aiEnabled,
}: {
  liveKpis: { reworkHours: string | number; openNcrs: number; productivityPct: number | null; firstPassPct: number | null } | null;
  onLock: () => void;
  navigate: ReturnType<typeof useNavigate>;
  onAi: () => void;
  aiEnabled: boolean;
}) {
  const [passkeyStatus, setPasskeyStatus] = React.useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [passkeyMsg, setPasskeyMsg] = React.useState('');
  const role = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_role') ?? '') : '';
  const canAdmin = ['admin', 'owner', 'system'].includes(role);

  async function handlePasskey() {
    setPasskeyStatus('loading');
    setPasskeyMsg('');
    const result = await registerPasskey();
    if (result.ok) {
      setPasskeyStatus('ok');
      setPasskeyMsg('Passkey registered!');
      setTimeout(() => { setPasskeyStatus('idle'); setPasskeyMsg(''); }, 3000);
    } else {
      setPasskeyStatus('error');
      setPasskeyMsg(result.error ?? 'Registration failed');
      setTimeout(() => { setPasskeyStatus('idle'); setPasskeyMsg(''); }, 4000);
    }
  }

  function handleAdmin() {
    if (canAdmin) { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/admin'); }
    else { window.dispatchEvent(new CustomEvent('portal:denied', { detail: 'Admin requires admin authorization.' })); }
  }

  function handleDelivery() {
    sessionStorage.setItem('lst_returning_from_module', '1');
    navigate('/delivery-readiness');
  }

  return (
    <LeftRail
      liveKpis={liveKpis}
      onLock={onLock}
      onAdmin={handleAdmin}
      onDelivery={handleDelivery}
      onPasskey={handlePasskey}
      passkeyStatus={passkeyStatus}
      passkeyMsg={passkeyMsg}
      onAi={onAi}
      aiEnabled={aiEnabled}
    />
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Hydration guard — SSR always renders authorized=false (no sessionStorage on server),
  // which causes the login card to flash briefly before React hydrates and reads the
  // real session. Suppress all auth-dependent rendering until the first client paint.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {setHydrated(true);}, []);

  // Lazy initializers — read sessionStorage synchronously on first render so the
  // component mounts already in the correct authorized/username state. This eliminates
  // the false→true flip that was causing the login card to flash and jump on every
  // page load for users who already had a valid session.
  // Always start unauthorized on every page load (including browser refresh).
  // sessionStorage is cleared on mount so a refresh always shows the login gate.
  const [username, setUsername] = useState<string>('');
  const [passcode, setPasscode] = useState('');
  const [authorized, setAuthorized] = useState<boolean>(false);
  const [sessionRole, setSessionRole] = useState<string>('');
  const [loginTab, setLoginTab] = useState<'passcode' | 'qr'>('passcode');
  const [helpOpen, setHelpOpen] = useState(false);
  const [visitorEnabled, setVisitorEnabled] = useState(false);
  const [visitorLoading, setVisitorLoading] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const { aiEnabled } = useTenantFeatures();

  // QR code state (mobile scanner tab only)
  // Lazy initializer runs synchronously on first render (client-only, no SSR window access needed
  // because this component only mounts in the browser). Avoids the flash caused by a false→true
  // flip on the first useEffect tick, which shifted the card layout and made the passcode box jump.
  const [isMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const ua = navigator.userAgent;
    const uaMobile = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const narrowScreen = window.screen.width <= 768;
    return uaMobile || narrowScreen;
  });

  // On mount: clear any stale session from sessionStorage so a browser refresh
  // always shows the login gate. Also pre-fill username from ?user= query param.
  // Exception: when the user navigates back from a module via navigate(-1), a flag
  // 'lst_returning_from_module' is set in sessionStorage before the navigation fires.
  // In that case, restore the existing session instead of clearing it.
  //
  // StrictMode guard: React 18 StrictMode double-invokes effects in development.
  // Without this ref, the first invocation reads and removes the flag correctly,
  // but the second invocation sees no flag and clears the session — logging the
  // user out immediately after a back-button restore. The ref ensures the body
  // runs exactly once per mount even under StrictMode.
  const sessionInitDone = useRef(false);
  useEffect(() => {
    if (sessionInitDone.current) return;
    sessionInitDone.current = true;

    const returning = sessionStorage.getItem('lst_returning_from_module') === '1';
    sessionStorage.removeItem('lst_returning_from_module');

    if (returning) {
      // User pressed back from a module — restore session without clearing
      const storedUser = sessionStorage.getItem(SESSION_KEY) ?? '';
      const storedRole = sessionStorage.getItem(SESSION_ROLE_KEY) ?? '';
      if (storedUser && storedRole) {
        setUsername(storedUser);
        setSessionRole(storedRole);
        setAuthorized(true);
      }
    } else {
      // Fresh load or refresh — require login
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_ROLE_KEY);
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      sessionStorage.removeItem('lst_portal_stamp');
      sessionStorage.removeItem('lst_portal_product_lines');
      // Pre-fill username from ?user= query param (e.g. from a username-only QR code)
      const userParam = searchParams.get('user');
      if (userParam) setUsername(userParam);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Visitor access status — always fetch on mount, independent of auth state ──
  useEffect(() => {
    fetch('/api/portal/visitor-status')
      .then((r) => r.json())
      .then((d: { enabled: boolean }) => setVisitorEnabled(d.enabled))
      .catch(() => { /* non-fatal */ });
  }, []);


  const [authError, setAuthError] = useState('');
  const [passkeyAvailable, setPasskeyAvailable] = useState(false);
  const [passkeyChecked, setPasskeyChecked] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const guidePanelDesktopRef = useRef<HTMLDivElement>(null);

  // Live KPI polling — only active once the user is authorized
  const { data: liveKpis, lastUpdated: kpiUpdatedAt } = useLiveKpis(authorized);

  // Red-tagged tool polling — only active once authorized




  // Listen for the header's Visitor Guide toggle button
  useEffect(() => {
    function onGuideToggle() {
      setGuideOpen((o) => {
        const next = !o;
        if (next) {
          setTimeout(() => {
            guidePanelDesktopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 50);
        }
        return next;
      });
    }
    window.addEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
    return () => window.removeEventListener(EVT_GUIDE_TOGGLE, onGuideToggle);
  }, []);

  async function handleAuthorize() {
    if (!username.trim()) return;
    setAuthError('');
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: passcode.trim() })
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? 'Authorization failed');
        return;
      }
      sessionStorage.setItem(SESSION_KEY, (data.username ?? '').toLowerCase());
      sessionStorage.setItem(SESSION_ROLE_KEY, (data.role ?? '').toLowerCase());
      if (data.stampNumber != null) {
        sessionStorage.setItem('lst_portal_stamp', data.stampNumber);
      }
      if (data.productLines != null) {
        sessionStorage.setItem('lst_portal_product_lines', data.productLines);
      } else {
        sessionStorage.removeItem('lst_portal_product_lines');
      }
      if (data.token) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
        localStorage.setItem(SESSION_TOKEN_KEY, data.token); // persist for G-Dash overhead monitor
      }
      // Clear passcode before flipping authorized so the field is empty when
      // the login form unmounts — prevents Chrome's save-password prompt.
      setPasscode('');
      setSessionRole((data.role ?? '').toLowerCase());
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
      // Return-URL: if the user was redirected here from a protected page, send them back
      const returnTo = searchParams.get('returnTo');
      if (returnTo && returnTo.startsWith('/')) {
        navigate(returnTo, { replace: true });
      }
    } catch {
      setAuthError('Connection error — please try again.');
    }
  }

  async function handleVisitorLogin() {
    if (visitorLoading) return;
    setVisitorLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'visitor', passcode: '555555' })
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? 'Visitor access unavailable.');
        setVisitorLoading(false);
        return;
      }
      sessionStorage.setItem(SESSION_KEY, (data.username ?? '').toLowerCase());
      sessionStorage.setItem(SESSION_ROLE_KEY, (data.role ?? '').toLowerCase());
      if (data.stampNumber != null) {
        sessionStorage.setItem('lst_portal_stamp', data.stampNumber);
      }
      if (data.productLines != null) {
        sessionStorage.setItem('lst_portal_product_lines', data.productLines);
      } else {
        sessionStorage.removeItem('lst_portal_product_lines');
      }
      if (data.token) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
        localStorage.setItem(SESSION_TOKEN_KEY, data.token);
      }
      setSessionRole((data.role ?? '').toLowerCase());
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
    } catch {
      setAuthError('Connection error — please try again.');
    } finally {
      setVisitorLoading(false);
    }
  }

  /**
   * clearGatewaySession — shared teardown used by both lock paths.
   * @param clearLocalStorage  true = explicit logout (removes localStorage token so
   *                           G-Dash / Pulse-Dash tabs also lose access).
   *                           false = inactivity timeout (leaves localStorage intact
   *                           so persistent overhead-monitor tabs keep polling).
   */
  function clearGatewaySession(clearLocalStorage: boolean) {
    const tokenToRevoke = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (tokenToRevoke) {
      fetch('/api/portal/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-portal-token': tokenToRevoke },
      }).catch(() => { /* non-fatal — token expires in 8 h regardless */ });
    }
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_ROLE_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem('lst_portal_stamp');
    sessionStorage.removeItem('lst_portal_product_lines');
    if (clearLocalStorage) {
      // Explicit logout — revoke access for all tabs including G-Dash / Pulse-Dash
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
    // If inactivity timeout (clearLocalStorage=false), localStorage token is preserved
    // so G-Dash / Pulse-Dash overhead-monitor tabs continue polling uninterrupted.
    setAuthorized(false);
    setUsername('');
    setPasscode('');
    setAuthError('');
    setSessionRole('');
    window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
  }

  /** Called by the inactivity timeout — does NOT clear localStorage. */
  function handleLock() {
    clearGatewaySession(false);
  }

  /** Called by the explicit logout button — clears localStorage too. */
  function handleLogout() {
    clearGatewaySession(true);
  }

  // ── 10-minute inactivity timeout (shop floor sessions) ───────────────────────
  const isRealSession = authorized;
  const { warningSecs } = useInactivityTimeout({
    timeoutMs: 10 * 60 * 1000, // 10 minutes
    onTimeout: handleLock,
    enabled: isRealSession,
  });

  // Auto-switch back to passcode tab if somehow on QR tab on desktop
  useEffect(() => {
    if (loginTab === 'qr' && !isMobile) setLoginTab('passcode');
  }, [isMobile, loginTab]);

  // Check if a passkey is registered for the entered username
  useEffect(() => {
    if (!username.trim() || authorized) { setPasskeyAvailable(false); setPasskeyChecked(false); return; }
    const t = setTimeout(() => {
      checkPasskeyExists(username.trim()).then((has) => { setPasskeyAvailable(has); setPasskeyChecked(true); }).catch(() => { setPasskeyAvailable(false); setPasskeyChecked(true); });
    }, 400);
    return () => clearTimeout(t);
  }, [username, authorized]);

  async function handlePasskeyLogin() {
    if (!username.trim()) { setAuthError('Enter your Employee ID above, then tap Biometric Login.'); return; }
    setPasskeyLoading(true);
    setAuthError('');
    try {
      const result = await authenticateWithPasskey(username.trim());
      if (!result.ok) {
        if (result.error === 'NO_PASSKEY') {
          setPasskeyAvailable(false);
          setAuthError('No passkey registered for this account. Use your passcode to log in, then register a passkey from the workspace.');
          return;
        }
        if (result.error === 'Biometric prompt was dismissed or denied.') {
          setAuthError('Biometric prompt was cancelled. Use your passcode to log in instead.');
          return;
        }
        setAuthError(result.error ?? 'Biometric login failed. Use your passcode to log in.');
        return;
      }
      sessionStorage.setItem(SESSION_KEY, (result.username ?? '').toLowerCase());
      sessionStorage.setItem(SESSION_ROLE_KEY, (result.role ?? '').toLowerCase());
      if (result.stampNumber != null) {
        sessionStorage.setItem('lst_portal_stamp', result.stampNumber as string);
      }
      if ((result as { productLines?: string | null }).productLines != null) {
        sessionStorage.setItem('lst_portal_product_lines', (result as { productLines?: string | null }).productLines as string);
      } else {
        sessionStorage.removeItem('lst_portal_product_lines');
      }
      if (result.token) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, result.token);
        localStorage.setItem(SESSION_TOKEN_KEY, result.token); // persist for G-Dash overhead monitor
      }
      setPasscode('');
      setAuthorized(true);
      window.dispatchEvent(new Event(EVT_SESSION_CHANGE));
      // Return-URL: same pattern as passcode login
      const returnTo = searchParams.get('returnTo');
      if (returnTo && returnTo.startsWith('/')) {
        navigate(returnTo, { replace: true });
      }
    } finally {
      setPasskeyLoading(false);
    }
  }

  return (
    <>
      <Helmet>
        <title>{home.seoTitle}</title>
        <meta name="description" content="ShopTrack 360 corporate access portal. Authorized personnel only." />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://shoptrack360.com" />
        <style>{SECTION_TILE_CSS}</style>
      </Helmet>

      <ContactModal open={contactOpen} onClose={() => setContactOpen(false)} />
      {aiEnabled && <AiAssistantPanel open={aiPanelOpen} onClose={() => setAiPanelOpen(false)} />}

      <main
        className="relative min-h-screen w-full overflow-hidden"
        style={{ background: 'hsl(var(--background))' }}>

        {/* Background grid — mobile only (desktop left panel has its own) */}
        <div
          className="md:hidden absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px),
              linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px'
          }} />

        {/* Radial vignette — mobile only */}
        <div
          className="md:hidden absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse 80% 70% at 50% 50%, transparent 40%, hsl(var(--background)) 100%)'
          }} />

        <AnimatePresence mode="wait">
          {!hydrated ? (
          /* ── PRE-HYDRATION: blank slate — no flash of login card ── */
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} />) :
          !authorized ? (
          /* ── LOGIN VIEW ── */
          <motion.div
            key="login"
            className="relative z-10 w-full"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3, ease: 'easeOut' as const }}>

            {/* ══════════════════════════════════════════════════════════
                DESKTOP: split-panel layout (md and up)
                Mobile card below is completely separate — md:hidden
            ══════════════════════════════════════════════════════════ */}
            <div className="hidden md:flex w-full min-h-screen">

              {/* Orange accent bar — full width, fixed at top */}
              <div
                className="fixed top-0 left-0 right-0 z-50 h-1"
                style={{ background: 'hsl(var(--accent))' }} />

              {/* ── Left panel — branding ── */}
              <div
                className="w-[55%] flex flex-col justify-between px-12 py-10 relative overflow-hidden"
                style={{ background: 'hsl(var(--gw-left-panel))' }}>

                {/* Subtle grid overlay */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    backgroundImage: `
                      linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px),
                      linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)
                    `,
                    backgroundSize: '32px 32px'
                  }} />

                {/* Radial glow */}
                <div
                  className="absolute pointer-events-none"
                  style={{
                    top: '-10%', left: '-10%', width: '70%', height: '60%',
                    background: 'radial-gradient(ellipse at center, hsl(var(--primary) / 0.08) 0%, transparent 70%)',
                  }} />

                {/* Top: logo */}
                <div className="relative z-10">
                  <img
                    src={typeof window !== 'undefined' && window.location.hostname.endsWith('.ai') ? '/logo-ai.png' : '/logo.png'}
                    alt="ShopTrack 360"
                    className="block h-auto w-auto object-contain self-start"
                    style={{ maxHeight: '40px', maxWidth: '200px' }} />
                </div>

                {/* Middle: headline + badges — pushed lower */}
                <div className="relative z-10 flex flex-col gap-10">
                  <div className="flex flex-col gap-3">
                    <h1 className="text-4xl font-bold leading-tight tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
                      <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                      <span style={{ color: 'hsl(var(--accent))' }}>360</span>
                    </h1>
                    <p className="text-base font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Corporate Portal Hub
                    </p>
                    <p className="text-sm leading-relaxed max-w-xs" style={{ color: 'hsl(var(--gateway-panel-text-mid))' }}>
                      Aerospace shop floor operations — timesheets, QA, planning, and reporting. One secure platform. Real-time.
                    </p>
                  </div>


                </div>

                {/* Compliance chips — horizontal row above footer */}
                <div className="relative z-10 flex flex-col gap-2 mt-6">
                  <p className="text-[11px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.85)' }}>
                    Compliance Ready
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { label: 'FAA Part 21/145 Ready', Icon: ShieldCheck },
                      { label: 'AS9100 Ready',          Icon: ClipboardCheck },
                      { label: 'TLS Encrypted',         Icon: KeyRound },
                    ] as { label: string; Icon: React.ElementType }[]).map(({ label, Icon }) => (
                      <span
                        key={label}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono font-semibold tracking-[0.06em]"
                        style={{
                          color: 'hsl(var(--logo-green))',
                          background: 'hsl(var(--logo-green) / 0.06)',
                        }}>
                        <Icon
                          size={10}
                          strokeWidth={2.5}
                          className="shrink-0"
                          style={{ color: 'hsl(var(--logo-green))' }}
                        />
                        {label}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Not a client — exit ramp to marketing site */}
                <div className="relative z-10">
                  <p className="text-[12px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.75)' }}>
                    Not a current client?{' '}
                    <a
                      href="https://www.shoptrackapps.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 transition-opacity hover:opacity-100"
                      style={{ color: 'hsl(var(--primary))' }}>
                      Learn more at shoptrackapps.com →
                    </a>
                  </p>
                </div>

                {/* Bottom: metadata */}
                <div className="relative z-10 flex flex-col gap-1.5">
                  <p className="text-[11px] font-mono tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--muted-foreground) / 0.85)' }}>
                    Authorized personnel only &nbsp;·&nbsp; All actions audit-logged
                  </p>
                  <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.7)' }}>
                    <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
                    <span style={{ color: 'hsl(var(--accent))' }}>360</span>{' '}
                    v3.4.0 &nbsp;·&nbsp; Engineered by ShopTrack Soft &nbsp;·&nbsp; Confidential
                  </p>
                </div>
              </div>

              {/* ── Right panel — login form ── */}
              <div
                className="flex-1 flex flex-col justify-between px-10 py-10"
                style={{ background: 'hsl(var(--m1-shell))' }}>

                {/* Vertically centered form block */}
                <div className="flex-1 flex flex-col items-center justify-center">
                  <div className="w-full max-w-xs flex flex-col gap-3.5">

                    {/* Heading block */}
                    <div className="flex flex-col gap-1 mb-1">
                      <p className="text-[9px] font-mono tracking-[0.25em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                        Secure Workspace Access
                      </p>
                      <h2 className="text-lg font-bold tracking-[0.06em] uppercase" style={{ color: 'hsl(var(--foreground))' }}>
                        Employee Login
                      </h2>
                      <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Authorized personnel only &nbsp;·&nbsp; Session monitored
                      </p>
                    </div>

                    {/* Biometric / Passkey — always active; username check happens inside handlePasskeyLogin */}
                    <motion.button
                      type="button"
                      onClick={handlePasskeyLogin}
                      disabled={passkeyLoading}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-sm text-[10px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-200"
                      style={{
                        background: 'hsl(var(--primary) / 0.1)',
                        border: '1px solid hsl(var(--primary) / 0.6)',
                        color: 'hsl(var(--primary))',
                        cursor: passkeyLoading ? 'wait' : 'pointer',
                      }}
                      whileHover={{ filter: 'brightness(1.1)' }}
                      whileTap={{ scale: 0.98 }}>
                      <span className="flex items-center gap-2">
                        <Fingerprint size={13} />
                        {passkeyLoading ? 'Verifying…' : 'Biometric Login'}
                      </span>
                      <span className="text-[8px] tracking-[0.15em] opacity-60">
                        {passkeyLoading
                          ? '…'
                          : passkeyAvailable
                            ? 'FIDO2 ✓'
                            : passkeyChecked
                              ? 'Not enrolled'
                              : 'FIDO2'}
                      </span>
                    </motion.button>

                    {/* Portal ID field */}
                    <div className="flex flex-col gap-1">
                      <label htmlFor="username-desktop" className="text-[9px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Employee ID / Username
                      </label>
                      <input
                        id="username-desktop"
                        type="text"
                        autoComplete="off"
                        value={username}
                        onChange={(e) => { setUsername(e.target.value); }}
                        onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                        className="w-full rounded-sm px-3 py-2.5 text-xs font-mono outline-none transition-all duration-150"
                        style={{
                          background: 'hsl(var(--card))',
                          border: '1px solid hsl(var(--border))',
                          borderLeft: '3px solid hsl(var(--primary))',
                          color: 'hsl(var(--foreground))'
                        }}
                        onFocus={(e) => { e.currentTarget.style.borderColor = 'hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.15)'; }}
                        onBlur={(e) => { e.currentTarget.style.borderColor = 'hsl(var(--border))'; e.currentTarget.style.borderLeftColor = 'hsl(var(--primary))'; e.currentTarget.style.boxShadow = 'none'; }}
                        placeholder="enter username" />
                    </div>

                    {/* Access Code field */}
                    <div className="flex flex-col gap-1">
                      <label htmlFor="passcode-desktop" className="text-[9px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Access Code
                      </label>
                      <input
                        id="passcode-desktop"
                        type="text"
                        inputMode="numeric"
                        autoComplete="new-password"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                        className="w-full rounded-sm px-3 py-2.5 text-xs font-mono outline-none transition-all duration-150"
                        style={{
                          background: 'hsl(var(--card))',
                          border: '1px solid hsl(var(--border))',
                          borderLeft: '3px solid hsl(var(--primary))',
                          color: 'hsl(var(--foreground))',
                          WebkitTextSecurity: 'disc',
                          letterSpacing: '0.2em'
                        } as React.CSSProperties}
                        onFocus={(e) => { e.currentTarget.style.borderColor = 'hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.15)'; }}
                        onBlur={(e) => { e.currentTarget.style.borderColor = 'hsl(var(--border))'; e.currentTarget.style.borderLeftColor = 'hsl(var(--primary))'; e.currentTarget.style.boxShadow = 'none'; }}
                        placeholder={home.passcodePlaceholder} />
                    </div>

                    {/* Passkey / Biometric row — moved above username, removed from here */}

                    {/* Authorize button */}
                    <motion.button
                      type="button"
                      onClick={handleAuthorize}
                      className="w-full py-2.5 rounded-sm text-xs font-bold tracking-[0.18em] uppercase font-mono flex items-center justify-center gap-2"
                      style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none' }}
                      whileHover={{ filter: 'brightness(1.1)' }}
                      whileTap={{ scale: 0.98 }}>
                      <Zap size={13} />
                      Authorize Access
                    </motion.button>

                    {authError && (
                      <p className="text-[10px] text-center font-mono" style={{ color: 'hsl(var(--destructive))' }}>
                        ⚠ {authError}
                      </p>
                    )}

                    {/* Help accordion */}
                    <div className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => setHelpOpen((o) => !o)}
                        className="flex items-center justify-between w-full py-2 px-3 rounded-sm text-[9px] font-mono tracking-[0.15em] uppercase transition-colors duration-150"
                        style={{
                          background: helpOpen ? 'hsl(var(--primary) / 0.06)' : 'transparent',
                          border: '1px solid hsl(var(--border))',
                          color: 'hsl(var(--muted-foreground))'
                        }}>
                        <span>Access Help &amp; Support</span>
                        <motion.span
                          animate={{ rotate: helpOpen ? 180 : 0 }}
                          transition={{ duration: 0.2, ease: 'easeOut' as const }}>
                          <ChevronDown size={11} />
                        </motion.span>
                      </button>
                      <AnimatePresence initial={false}>
                        {helpOpen && (
                          <motion.div
                            key="help-panel-desktop"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: 'easeOut' as const }}
                            style={{ overflow: 'hidden' }}>
                            <div
                              className="flex flex-col gap-4 px-4 pt-3 pb-3 mt-px rounded-b-sm"
                              style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderTop: 'none' }}>
                              <div className="flex flex-col gap-1.5">
                                <p className="text-[10px] font-mono font-semibold tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                                  {home.helpQrLoginTitle}
                                </p>
                                <ol className="flex flex-col gap-1">
                                  {home.helpQrLoginSteps.map((step, i) => (
                                    <li key={step.id} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                      <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                                      <span>{step.text}</span>
                                    </li>
                                  ))}
                                </ol>
                              </div>
                              <div style={{ height: '1px', background: 'hsl(var(--primary) / 0.1)' }} />
                              <div className="flex flex-col gap-1.5">
                                <p className="text-[10px] font-mono font-semibold tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                                  {home.helpQrClockTitle}
                                </p>
                                <ol className="flex flex-col gap-1">
                                  {home.helpQrClockSteps.map((step, i) => (
                                    <li key={step.id} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                      <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                                      <span>{step.text}</span>
                                    </li>
                                  ))}
                                </ol>
                              </div>
                              <p className="text-[9px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
                                {home.helpNote}
                              </p>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Visitor access hint */}
                    {visitorEnabled && (
                      <p className="text-center text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        First time here?{' '}
                        <button
                          type="button"
                          onClick={handleVisitorLogin}
                          disabled={visitorLoading}
                          className="underline underline-offset-2 transition-colors duration-150"
                          style={{ color: 'hsl(var(--primary))', background: 'none', border: 'none', padding: 0, cursor: visitorLoading ? 'wait' : 'pointer' }}>
                          {visitorLoading ? 'Entering…' : 'Click here to enter as a Visitor'}
                        </button>
                      </p>
                    )}

                  </div>
                </div>

                {/* Bottom footer — restricted system notice */}
                <div className="flex flex-col items-center gap-0.5 pt-4">
                  <p className="text-[11px] font-mono tracking-[0.12em] uppercase text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.85)' }}>
                    Restricted System &nbsp;·&nbsp; Authorized Use Only
                  </p>
                  <p className="text-[11px] font-mono tracking-[0.1em] uppercase text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.7)' }}>
                    FAA Part 21/145 Ready &nbsp;·&nbsp; AS9100 Ready &nbsp;·&nbsp; ITAR Compliant
                  </p>
                  <button
                    type="button"
                    onClick={() => setContactOpen(true)}
                    className="mt-0.5 text-[11px] font-mono underline underline-offset-2 transition-colors duration-150"
                    style={{ color: 'hsl(var(--primary) / 0.8)', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                    Contact Support
                  </button>
                </div>

              </div>
            </div>

            {/* ══════════════════════════════════════════════════════════
                MOBILE: original card layout — completely unchanged
                Hidden on md and up via md:hidden
            ══════════════════════════════════════════════════════════ */}
            <div className="md:hidden flex flex-col items-center w-full pt-6">

              {/* ── Login card ── */}
              <motion.div
                className="w-full rounded-md px-5 py-6 flex flex-col gap-6"
                style={{ background: 'hsl(var(--card))' }}>

                {/* Mobile logo inside card */}
                <div className="flex justify-center">
                  <img
                    src={typeof window !== 'undefined' && window.location.hostname.endsWith('.ai') ? '/logo-ai.png' : '/logo.png'}
                    alt="ShopTrack 360"
                    className="block h-auto max-h-10 w-auto max-w-[160px] object-contain" />
                </div>

                <h1 className="text-xl font-bold text-center" style={{ color: 'hsl(var(--foreground))' }}>
                  Secure Workspace Login
                </h1>
                <p className="text-sm text-center -mt-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Authorized personnel only
                </p>

                {/* ── Tab switcher — QR tab shown on mobile only ── */}
                {isMobile &&
                <div className="flex rounded-sm overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.3)' }}>
                  {(['passcode', 'qr'] as const).map((tab) =>
                    <button
                      key={tab}
                      type="button"
                      onClick={() => { setLoginTab(tab); setAuthError(''); }}
                      className="flex-1 flex items-center justify-center gap-2 py-2 text-[10px] tracking-[0.2em] uppercase font-mono transition-all duration-150"
                      style={{
                        background: loginTab === tab ? 'hsl(var(--primary))' : 'transparent',
                        color: loginTab === tab ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))'
                      }}>
                      {tab === 'passcode' ? <KeyRound size={11} /> : <QrCode size={11} />}
                      {tab === 'passcode' ? 'Passcode' : 'QR Code'}
                    </button>
                  )}
                </div>
                }

                <AnimatePresence mode="wait">
                  {loginTab === 'passcode' ?
                  <motion.div
                    key="passcode-tab"
                    className="flex flex-col gap-5"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.18, ease: 'easeOut' as const }}>

                    {/* Portal ID field */}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="username" className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>WorkSpace ID
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          <KeyRound size={15} />
                        </span>
                        <input
                          id="username"
                          type="text"
                          autoComplete="off"
                          value={username}
                          onChange={(e) => { setUsername(e.target.value); }}
                          onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                          className="w-full rounded-md pl-9 pr-3 py-3 text-sm outline-none transition-all duration-150"
                          style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
                          onFocus={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)'; }}
                          onBlur={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--border))'; e.currentTarget.style.boxShadow = 'none'; }}
                          placeholder={home.usernamePlaceholder} />
                      </div>
                    </div>

                    {/* Numerical Passcode field */}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="passcode" className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Numerical Passcode
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          <KeyRound size={15} />
                        </span>
                        <input
                          id="passcode"
                          type="text"
                          inputMode="numeric"
                          autoComplete="new-password"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAuthorize()}
                          className="w-full rounded-md pl-9 pr-3 py-3 text-sm outline-none transition-all duration-150"
                          style={{
                            background: 'hsl(var(--background))',
                            border: '1px solid hsl(var(--border))',
                            color: 'hsl(var(--foreground))',
                            WebkitTextSecurity: 'disc',
                            letterSpacing: '0.2em'
                          } as React.CSSProperties}
                          onFocus={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)'; }}
                          onBlur={(e) => { e.currentTarget.style.border = '1px solid hsl(var(--border))'; e.currentTarget.style.boxShadow = 'none'; }}
                          placeholder={home.passcodePlaceholder} />
                      </div>
                    </div>

                    {/* Biometric login — above Authorize button */}
                    <motion.button
                      type="button"
                      onClick={handlePasskeyLogin}
                      disabled={passkeyLoading}
                      className="w-full py-3 rounded-md text-sm font-bold tracking-[0.12em] uppercase font-mono flex items-center justify-center gap-2"
                      style={{
                        background: passkeyAvailable ? 'hsl(var(--primary) / 0.12)' : 'hsl(var(--primary) / 0.06)',
                        color: 'hsl(var(--primary))',
                        border: '1px solid hsl(var(--primary) / 0.5)',
                        cursor: passkeyLoading ? 'wait' : 'pointer',
                      }}
                      whileHover={{ filter: 'brightness(1.1)' }}
                      whileTap={{ scale: 0.98 }}>
                      <Fingerprint size={15} />
                      <span>{passkeyLoading ? 'Verifying…' : passkeyAvailable ? 'Use Biometrics' : 'Biometric Login'}</span>
                      {passkeyChecked && !passkeyAvailable && (
                        <span className="text-[9px] font-normal opacity-60 ml-1">(not enrolled)</span>
                      )}
                    </motion.button>

                    {/* Authorize button */}
                    <motion.button
                      type="button"
                      onClick={handleAuthorize}
                      className="w-full py-3 rounded-md text-sm font-bold tracking-[0.15em] uppercase font-mono flex items-center justify-center gap-2"
                      style={{ background: 'transparent', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary))' }}
                      whileHover={{ filter: 'brightness(1.12)' }}
                      whileTap={{ scale: 0.98 }}>
                      <Zap size={15} />
                      {home.authorizeButton}
                    </motion.button>

                    {/* Visitor access hint */}
                    {visitorEnabled && (
                      <p className="text-center text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        First time here?{' '}
                        <button
                          type="button"
                          onClick={handleVisitorLogin}
                          disabled={visitorLoading}
                          className="underline underline-offset-2 transition-colors duration-150"
                          style={{ color: 'hsl(var(--primary))', background: 'none', border: 'none', padding: 0, cursor: visitorLoading ? 'wait' : 'pointer' }}>
                          {visitorLoading ? 'Entering…' : 'Click here to enter as a Visitor'}
                        </button>
                      </p>
                    )}

                    {/* Contact button */}
                    <p className="text-center text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Have a question?{' '}
                      <button
                        type="button"
                        onClick={() => setContactOpen(true)}
                        className="underline underline-offset-2 transition-colors duration-150"
                        style={{ color: 'hsl(var(--primary))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                        Contact us
                      </button>
                    </p>



                    {authError &&
                    <p className="text-xs text-center font-mono" style={{ color: 'hsl(var(--destructive))' }}>
                      ⚠ {authError}
                    </p>
                    }

                    {/* Help accordion */}
                    <div className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => setHelpOpen((o) => !o)}
                        className="flex items-center justify-between w-full py-2 px-3 rounded-sm text-[10px] font-mono tracking-[0.15em] uppercase transition-colors duration-150"
                        style={{
                          background: helpOpen ? 'hsl(var(--primary) / 0.08)' : 'transparent',
                          border: '1px solid hsl(var(--primary) / 0.2)',
                          color: 'hsl(var(--muted-foreground))'
                        }}>
                        <span className="flex items-center gap-2">
                          <QrCode size={11} style={{ color: 'hsl(var(--primary))' }} />
                          {home.helpTitle}
                        </span>
                        <motion.span
                          animate={{ rotate: helpOpen ? 180 : 0 }}
                          transition={{ duration: 0.2, ease: 'easeOut' as const }}>
                          <ChevronDown size={12} />
                        </motion.span>
                      </button>
                      <AnimatePresence initial={false}>
                        {helpOpen &&
                        <motion.div
                          key="help-panel"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22, ease: 'easeOut' as const }}
                          style={{ overflow: 'hidden' }}>
                          <div
                            className="flex flex-col gap-4 px-3 pt-3 pb-3 mt-1 rounded-sm"
                            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                            <div className="flex flex-col gap-1.5">
                              <p className="text-[10px] font-mono font-semibold tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                                {home.helpQrLoginTitle}
                              </p>
                              <ol className="flex flex-col gap-1">
                                {home.helpQrLoginSteps.map((step, i) =>
                                  <li key={step.id} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                    <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                                    <span>{step.text}</span>
                                  </li>
                                )}
                              </ol>
                            </div>
                            <div style={{ height: '1px', background: 'hsl(var(--primary) / 0.1)' }} />
                            <div className="flex flex-col gap-1.5">
                              <p className="text-[10px] font-mono font-semibold tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                                {home.helpQrClockTitle}
                              </p>
                              <ol className="flex flex-col gap-1">
                                {home.helpQrClockSteps.map((step, i) =>
                                  <li key={step.id} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                    <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                                    <span>{step.text}</span>
                                  </li>
                                )}
                              </ol>
                            </div>
                            <p className="text-[9px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
                              {home.helpNote}
                            </p>
                          </div>
                        </motion.div>
                        }
                      </AnimatePresence>
                    </div>
                  </motion.div> : (

                  /* ── QR tab (mobile scanner) ── */
                  <motion.div
                    key="qr-tab"
                    className="flex flex-col items-center gap-5 w-full"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.18, ease: 'easeOut' as const }}>
                    <div
                      className="w-full rounded-sm p-4 flex flex-col gap-2"
                      style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                      <div className="flex items-center gap-2">
                        <QrCode size={16} style={{ color: 'hsl(var(--primary))' }} />
                        <p className="text-[11px] font-mono font-semibold tracking-[0.1em] uppercase" style={{ color: 'hsl(var(--foreground))' }}>
                          How to use QR login
                        </p>
                      </div>
                      <ol className="flex flex-col gap-1 pl-1">
                        {[
                          'Open the portal on a desktop or laptop',
                          'Go to /qr-generate and enter your username',
                          'A QR code will appear on screen',
                          'Point your phone camera at the code to log in'
                        ].map((step, i) =>
                          <li key={i} className="flex items-start gap-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                            <span className="shrink-0 font-bold" style={{ color: 'hsl(var(--primary))' }}>{i + 1}.</span>
                            {step}
                          </li>
                        )}
                      </ol>
                    </div>
                    <p className="text-[9px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                      Use your phone's native camera app to scan
                    </p>
                  </motion.div>)
                  }
                </AnimatePresence>
              </motion.div>

              {/* Mobile footer security note */}
              <p
                className="mt-6 text-[11px] font-mono text-center flex items-center gap-2"
                style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
                🔒 <span>{home.footerNote}</span>
              </p>
            </div>

          </motion.div>) : (

          /* ── WORKSPACE VIEW ── */
          <motion.div
            key="workspace"
            className="relative z-10 w-full min-h-screen flex items-stretch justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' as const }}>

            {/* ── Inactivity warning banner ── */}
            {warningSecs !== null && (
              <div
                className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center gap-3 px-4 py-2.5 text-xs font-mono"
                style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))' }}>
                <span className="font-bold tracking-wide uppercase">Session timeout in {warningSecs}s</span>
                <span style={{ opacity: 0.75 }}>— Move or tap to stay logged in</span>
              </div>
            )}
            
              <WorkspaceView onLock={handleLogout} onContact={() => setContactOpen(true)} liveUpdatedAt={kpiUpdatedAt ?? undefined} sessionRole={sessionRole}
              leftRail={<LeftRailWrapper liveKpis={liveKpis} onLock={handleLogout} navigate={navigate} onAi={() => setAiPanelOpen(true)} aiEnabled={aiEnabled} />}
              kpiSlot={
            /* KPI strip / Filter summary — crossfade when reports panel opens */
            <div className="relative flex flex-col gap-2" style={{ minHeight: '32px' }}>

                  {/* ── KPI metric cards ── */}
                <div className="flex flex-col gap-1">
                  
                        <div className="grid grid-cols-4 gap-2">
                          {/* Card 1 — Rework Hours */}
                          <motion.div
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[0]?.label ?? 'Rework Hours'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis ? `${liveKpis.reworkHours} hrs` : workspace.metrics[0]?.value ?? '—'}
                            </span>
                          </motion.div>
                          {/* Card 2 — Open NCRs */}
                          <motion.div
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.07, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[1]?.label ?? 'Open NCRs'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis ? String(liveKpis.openNcrs) : workspace.metrics[1]?.value ?? '—'}
                            </span>
                            {liveKpis &&
                      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                active
                              </span>
                      }
                          </motion.div>
                          {/* Card 3 — Productivity */}
                          <motion.div
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.14, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[2]?.label ?? 'Productivity'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis
                                ? liveKpis.productivityPct != null
                                  ? `${liveKpis.productivityPct.toFixed(1)}%`
                                  : liveKpis.productivity
                                : workspace.metrics[2]?.value ?? '—'}
                            </span>
                            {liveKpis && liveKpis.productivityActual != null && liveKpis.productivityPlanned != null &&
                      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                {liveKpis.productivityPlanned.toFixed(1)} planned / {liveKpis.productivityActual.toFixed(1)} actual hrs
                              </span>
                      }
                          </motion.div>
                          {/* Card 4 — QA 1st Pass % */}
                          <motion.div
                      className="relative rounded-sm px-3 py-0.5 flex flex-col gap-0"
                      style={{ background: 'transparent', border: '1px solid hsl(var(--primary) / 0.2)' }}
                      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.21, ease: 'easeOut' as const }}>
                            <span className="text-[9px] tracking-[0.2em] uppercase font-mono truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                              {workspace.metrics[3]?.label ?? 'QA 1st Pass %'}
                            </span>
                            <span className="text-sm font-bold font-mono leading-tight" style={{ color: 'hsl(var(--foreground))' }}>
                              {liveKpis?.firstPassPct != null ? `${liveKpis.firstPassPct}%` : workspace.metrics[3]?.value ?? '—'}
                            </span>
                            {liveKpis?.firstPassPct != null &&
                      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                                {liveKpis.firstPassApproved}/{liveKpis.firstPassTotal}
                              </span>
                      }
                          </motion.div>
                        </div>



                        {/* Last-updated timestamp removed — badge moved to workspace header */}

                      </div>
                </div>
            }>

                {/* ── Workspace Module Grid ── */}
                <div className="flex flex-col gap-2">

                  {/* ── Manufacturing — mobile + desktop ── */}
                  <SectionBand label="Manufacturing" moduleCount={5} accent={accentMfg}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1">
                      <SectionTile Icon={Zap}           label="Task Timesheet"    desc="Log task hours by S/N"         accent={accentMfg} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/timesheet'); }} />
                      <SectionTile Icon={FilePen}       label="WO Timesheet"      desc="Track hours per work order"    accent={accentMfg} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/wo-tracker'); }} />
                      <SectionTile Icon={Coffee}        label="Indirect Hours"    desc="Log non-task labor time"       accent={accentMfg} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/timesheet', { state: { tab: 'indirect' } }); }} />
                      <SectionTile Icon={Wrench}        label="Tooling Database"  desc="Certifications & tool records" accent={accentMfg} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/tooling-cert'); }} />
                      <SectionTile Icon={GraduationCap} label="Training Database" desc="Employee training & certs"     accent={accentMfg} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/employee-training'); }} />
                    </div>
                  </SectionBand>

                  {/* ── Quality Assurance — mobile + desktop ── */}
                  <SectionBand label="Quality Assurance" moduleCount={5} accent={accentQa}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1">
                      <SectionTile Icon={ShieldCheck}    label="QA Tracker"        desc="Inspection records & results" accent={accentQa} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/qa-tracker'); }} />
                      <SectionTile Icon={AlertTriangle}  label="NCR Process"       desc="Non-conformance workflow"     accent={accentQa} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/ncr'); }} />
                      <SectionTile Icon={ClipboardCheck} label="Rec Inspection"    desc="Incoming parts & materials"   accent={accentQa} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/receiving'); }} />
                      <SectionTile Icon={Warehouse}      label="Stockroom"         desc="Stockroom inventory access"   accent={accentQa} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/stockroom'); }} />
                      <SectionTile Icon={Package}        label="Inventory Tracker" desc="Parts & materials inventory"  accent={accentQa} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/inventory'); }} />
                    </div>
                  </SectionBand>

                  {/* ── Mobile-only: Pulse Dash shortcut ── */}
                  <div className="md:hidden">
                    <SectionBand label="Dashboard" moduleCount={1} accent={accentDash}>
                      <div className="grid grid-cols-1 gap-1">
                        <SectionTile Icon={Activity} label="Pulse Dash" desc="Hours & schedule attainment" accent={accentDash} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/metrics'); }} />
                      </div>
                    </SectionBand>
                  </div>

                  {/* ── Desktop-only sections ── */}
                  <div className="hidden md:flex md:flex-col gap-2">

                    {/* Dashboards + Planning side by side */}
                    <div className="grid grid-cols-2 gap-2">
                      <SectionBand label="Dashboards" moduleCount={6} accent={accentDash}>
                        <div className="flex flex-col gap-1">
                          <div className="grid grid-cols-3 gap-1">
                            <SectionTile Icon={MonitorDot}   label="G-Dash"        accent={accentDash} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/gdash'); }} />
                            <SectionTile Icon={Activity}     label="Pulse Dash"    accent={accentDash} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/metrics'); }} />
                            <SectionTile Icon={TrendingUp}   label="KPIs Dash"     accent={accentDash} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/kpis-dash'); }} />
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            <SectionTile Icon={FileWarning}  label="NCR Dashboard" accent={accentDash} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/ncr-dashboard'); }} />
                            <SectionTile Icon={ClipboardList} label="TS Dashboard" accent={accentDash} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/timesheet-dashboard'); }} />
                            <SectionTile Icon={FilePen}       label="WO Dashboard"  accent={accentDash} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/mro-dashboard'); }} />
                          </div>
                        </div>
                      </SectionBand>

                      <SectionBand label="Planning" moduleCount={4} accent={accentPlan}>
                        <div className="grid grid-cols-2 gap-1">
                          <SectionTile Icon={ClipboardList} label="Product Planning"    accent={accentPlan} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/planning'); }} />
                          <SectionTile Icon={FilePen}       label="WO Planning"         accent={accentPlan} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/wo-template'); }} />
                          <SectionTile Icon={Layers}        label="TF-200 Prod. Struct." accent={accentPlan} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/planning/tf-product-structure'); }} />
                          <SectionTile Icon={Layers}        label="QD-400 Prod. Struct." accent={accentPlan} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/planning/qd-product-structure'); }} />
                        </div>
                      </SectionBand>
                    </div>

                    {/* Admin + Instructions side by side */}
                    <div className="grid grid-cols-2 gap-2">
                      <SectionBand label="Admin" moduleCount={3} accent={accentAdmin}>
                        <div className="grid grid-cols-3 gap-1">
                          <SectionTile Icon={UserCog}   label="User Management" accent={accentAdmin} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/admin?tab=users'); }} />
                          <SectionTile Icon={Settings2} label="KPI Data"         accent={accentAdmin} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/admin?tab=kpi-data'); }} />
                          <SectionTile Icon={BarChart2} label="Audit Log"        accent={accentAdmin} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/admin?tab=audit'); }} />
                        </div>
                      </SectionBand>

                      <SectionBand label="Instructions" moduleCount={3} accent={accentInst}>
                        <div className="grid grid-cols-3 gap-1">
                          <SectionTile Icon={BookOpen}   label="Instructions"    accent={accentInst} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/instructions'); }} />
                          <SectionTile Icon={BookMarked} label="Platform Guide"  accent={accentInst} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/platform-guide'); }} />
                          <SectionTile Icon={Share2}     label="System Overview" accent={accentInst} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/system-overview'); }} />
                        </div>
                      </SectionBand>
                    </div>

                    {/* Reports — full width, 4-col single row */}
                    <div ref={guidePanelDesktopRef}>
                      {/* Visitor Guide panel — slides in above Reports when open */}
                      <AnimatePresence initial={false}>
                        {guideOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: 'easeInOut' as const }}
                            className="overflow-hidden mb-2">
                            <div
                              className="rounded overflow-hidden"
                              style={{ border: '1px solid hsl(var(--visitor-guide-btn) / 0.3)', background: 'hsl(var(--portal-guide-card))' }}>
                              <div className="px-5 pt-4 pb-4 flex flex-col gap-3">
                                <div className="flex items-center justify-between">
                                  <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--visitor-guide-btn))' }}>
                                    {workspace.guideTitle}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => setGuideOpen(false)}
                                    className="text-[9px] font-mono tracking-[0.15em] uppercase px-2 py-0.5 rounded-sm"
                                    style={{ color: 'hsl(var(--visitor-guide-btn))', border: '1px solid hsl(var(--visitor-guide-btn) / 0.35)', background: 'transparent', transition: 'background 150ms ease' }}
                                    onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--visitor-guide-btn) / 0.12)'; }}
                                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                                    ✕ Retract
                                  </button>
                                </div>
                                <div className="h-px w-full" style={{ background: 'hsl(var(--visitor-guide-btn) / 0.2)' }} />
                                <ol className="flex flex-col gap-2.5">
                                  {workspace.guideInstructions.map((item) => (
                                    <li key={item.id} className="text-xs font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                      {item.text}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <SectionBand label="Reports" moduleCount={5} accent={accentRep}>
                        <div className="grid grid-cols-5 gap-1">
                          <SectionTile Icon={BarChart2}    label="All Reports"    desc="Full report library & filters"  accent={accentRep} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/reports'); }} />
                          <SectionTile Icon={Zap}          label="Task Timesheet" desc="Hours logged by task & S/N"     accent={accentRep} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/reports?report=task-timesheet'); }} />
                          <SectionTile Icon={Clock}        label="Actual Hours"   desc="Labor hours by period & team"   accent={accentRep} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/reports?report=actual-hours'); }} />
                          <SectionTile Icon={CheckSquare}  label="QA Live Data"   desc="Today's inspection activity"    accent={accentRep} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/reports?report=qa-activities'); }} />
                          <SectionTile Icon={BookOpen}     label="PIR E-Book"     desc="Pre-inspection record report"   accent={accentRep} onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/pir-book'); }} />
                        </div>
                      </SectionBand>

                    </div>

                  </div>{/* end desktop-only */}

                </div>

                {/* Footer — concept style: badge left · audit note center · back link right */}
                <div
                  className="flex items-center justify-between px-4 py-2 rounded mt-1"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.35)' }}>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono font-bold tracking-[0.15em] uppercase">
                      <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>
                      <span style={{ color: 'hsl(var(--accent))' }}> 360</span>
                    </span>
                    <a
                      href="https://cloud.google.com/security"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:opacity-90 transition-opacity duration-200"
                      style={{ textDecoration: 'none', color: 'hsl(var(--foreground))', background: 'hsl(var(--muted))', border: '1px solid hsl(var(--primary) / 0.4)' }}
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: 'inline', verticalAlign: 'middle', flexShrink: 0 }}>
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#4285F4"/>
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="url(#gcp-grad-idx)" opacity="0.6"/>
                        <path d="M12 6.5l1.5 3h3l-2.5 2 1 3L12 13l-3 1.5 1-3L7.5 9.5h3z" fill="white" opacity="0.9"/>
                        <defs>
                          <linearGradient id="gcp-grad-idx" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                            <stop offset="0%" stopColor="#4285F4"/>
                            <stop offset="33%" stopColor="#34A853"/>
                            <stop offset="66%" stopColor="#FBBC04"/>
                            <stop offset="100%" stopColor="#EA4335"/>
                          </linearGradient>
                        </defs>
                      </svg>
                      <span className="text-[11px] font-mono tracking-[0.06em] uppercase">Secured by Google Cloud</span>
                    </a>
                    {/* SSL/TLS badge — visible trust signal for clients and users */}
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded"
                      style={{ color: 'hsl(var(--portal-status-green))', background: 'hsl(var(--portal-status-green) / 0.15)', border: '1px solid hsl(var(--portal-status-green) / 0.5)' }}
                      title="256-bit TLS encryption — all data in transit is encrypted"
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: 'inline', verticalAlign: 'middle', flexShrink: 0 }}>
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" fill="currentColor" opacity="0.9"/>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
                        <circle cx="12" cy="16" r="1.5" fill="hsl(var(--m1-shell))"/>
                      </svg>
                      <span className="text-[11px] font-mono font-semibold tracking-[0.06em] uppercase">256-bit SSL</span>
                    </span>
                  </span>
                  <span className="text-[11px] font-mono tracking-[0.08em] uppercase hidden sm:block" style={{ color: 'hsl(var(--muted-foreground) / 0.75)' }}>
                    All actions are audit-logged · Confidential
                  </span>
                  <a
                    href="/platform-guide"
                    className="text-[11px] font-mono tracking-[0.08em] uppercase shrink-0 ml-4 transition-colors duration-150"
                    style={{ color: 'hsl(var(--muted-foreground) / 0.7)', textDecoration: 'none' }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--muted-foreground) / 0.7)'; }}>
                    Platform Guide →
                  </a>
                </div>


              </WorkspaceView>
            </motion.div>)
          }
        </AnimatePresence>
      </main>
    </>);

}