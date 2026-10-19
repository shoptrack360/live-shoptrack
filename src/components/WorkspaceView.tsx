import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  BookOpen, Settings2, LogOut, Fingerprint, Mail,
  LayoutDashboard, ShieldCheck, ClipboardList, Wrench,
  GraduationCap, Zap, FilePen, Coffee, AlertTriangle,
  ClipboardCheck, Package, Warehouse, BarChart2, Timer,
  FileWarning, Truck, Clock, CheckSquare, MonitorDot,
  Activity, TrendingUp, Home, ChevronRight, Users,
  HardHat, BookMarked, Headphones,
} from 'lucide-react';
import { EVT_GUIDE_TOGGLE } from '@/layouts/parts/Header';
import { registerPasskey } from '@/hooks/usePasskey';

// ── Clock ──────────────────────────────────────────────────────────────────────
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function pad(n: number) { return String(n).padStart(2, '0'); }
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
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    timerRef.current = setInterval(() => setParts(getClockParts()), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);
  return (
    <span className="text-[10px] font-mono tabular-nums" style={{ color: 'hsl(var(--muted-foreground))' }}>
      {parts.time} {parts.ampm} &nbsp;·&nbsp; {parts.day} {parts.month} {parts.date} '{parts.year}
    </span>
  );
}

// ── Sidebar nav item ───────────────────────────────────────────────────────────
function SideNavItem({
  icon, label, badge, active, onClick,
}: { icon: ReactNode; label: string; badge?: number; active?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-2.5 text-left transition-all duration-150 group"
      style={{
        background: active ? 'hsl(var(--primary) / 0.12)' : 'transparent',
        borderLeft: active ? '2px solid hsl(var(--primary))' : '2px solid transparent',
        color: active ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
      }}
      onMouseEnter={(e) => { if (!active) { e.currentTarget.style.background = 'hsl(var(--primary) / 0.06)'; e.currentTarget.style.color = 'hsl(var(--foreground))'; } }}
      onMouseLeave={(e) => { if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; } }}>
      <span className="shrink-0 w-4 h-4 flex items-center justify-center">{icon}</span>
      <span className="text-[10px] tracking-[0.18em] uppercase font-mono font-semibold flex-1 truncate">{label}</span>
      {badge != null && badge > 0 && (
        <span
          className="shrink-0 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center"
          style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))' }}>
          {badge}
        </span>
      )}
    </button>
  );
}

// ── Quick-access tile ──────────────────────────────────────────────────────────
function QuickTile({ icon, label, color, onClick }: { icon: ReactNode; label: string; color: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-sm transition-all duration-150 text-center"
      style={{ border: `1px solid ${color}55`, background: `${color}11`, color }}
      onMouseEnter={(e) => { e.currentTarget.style.background = `${color}22`; e.currentTarget.style.borderColor = color; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = `${color}11`; e.currentTarget.style.borderColor = `${color}55`; }}>
      <span className="flex items-center justify-center w-5 h-5">{icon}</span>
      <span className="text-[9px] tracking-[0.1em] uppercase font-mono font-semibold leading-tight">{label}</span>
    </button>
  );
}

// ── Panel header ───────────────────────────────────────────────────────────────
function PanelHeader({ title, action, actionLabel }: { title: string; action?: () => void; actionLabel?: string }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <span className="text-[9px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--accent))' }}>
        {title}
      </span>
      {action && actionLabel && (
        <button
          type="button"
          onClick={action}
          className="text-[9px] tracking-[0.15em] uppercase font-mono transition-colors duration-150"
          style={{ color: 'hsl(var(--primary))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

// ── Types ──────────────────────────────────────────────────────────────────────
interface ModuleButtonProps {
  icon: ReactNode; label: string; description?: string;
  accentVar: string; onClick: () => void; locked?: boolean; borderRight?: boolean;
}
function ModuleButton({ icon, label, description, accentVar, onClick, locked, borderRight }: ModuleButtonProps) {
  return (
    <button
      type="button" onClick={onClick} title={label}
      className="group flex-1 flex items-center justify-start gap-3 px-3 md:px-5 py-3 transition-all duration-150 text-left"
      style={{ background: 'transparent', borderRight: borderRight ? '1px solid hsl(var(--primary) / 0.14)' : undefined }}
      onMouseEnter={(e) => { e.currentTarget.style.background = `hsl(var(${accentVar}) / 0.06)`; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
      <div className="shrink-0 flex items-center justify-center w-7 h-7 rounded-sm transition-all duration-150"
        style={{ background: `hsl(var(${accentVar}) / ${locked ? '0.06' : '0.12'})`, border: `1px solid hsl(var(${accentVar}) / ${locked ? '0.2' : '0.35'})`, color: `hsl(var(${accentVar}) / ${locked ? '0.4' : '1'})` }}>
        {icon}
      </div>
      <div className="flex items-baseline gap-2 min-w-0">
        <span className="shrink-0 text-[10px] tracking-[0.18em] uppercase font-mono font-semibold leading-tight"
          style={{ color: locked ? `hsl(var(${accentVar}) / 0.35)` : `hsl(var(${accentVar}))` }}>
          {label}
        </span>
        <span className="text-[9px] font-mono leading-tight truncate" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
          {locked ? 'Insufficient access' : (description ?? '')}
        </span>
      </div>
      <ChevronRight size={11} className="ml-auto shrink-0 hidden md:block transition-transform duration-150 group-hover:translate-x-0.5"
        style={{ color: locked ? 'hsl(var(--muted-foreground) / 0.2)' : `hsl(var(${accentVar}) / 0.5)` }} />
    </button>
  );
}

const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';
const ADMIN_ROLES = ['admin', 'owner'];
const CONTACT_ROLES = ['visitor', 'demo'];

// ── Live KPI types — matches KpiData from useLiveKpis ─────────────────────────
interface LiveKpis {
  reworkHours?: string | number;
  openNcrs?: number;
  productivityPct?: number | null;
  productivity?: string;
  productivityActual?: number | null;
  productivityPlanned?: number | null;
  firstPassPct?: number | null;
  firstPassApproved?: number;
  firstPassTotal?: number;
}

interface WorkspaceViewProps {
  onLock: () => void;
  onContact?: () => void;
  kpiSlot?: ReactNode;
  children: ReactNode;
  liveUpdatedAt?: Date;
  liveKpis?: LiveKpis;
}

export default function WorkspaceView({ onLock, onContact, kpiSlot, children, liveUpdatedAt, liveKpis }: WorkspaceViewProps) {
  const navigate = useNavigate();
  const [passkeyStatus, setPasskeyStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [passkeyMsg, setPasskeyMsg] = useState('');
  const [activeNav, setActiveNav] = useState<string>('home');
  const [deniedMsg, setDeniedMsg] = useState<string | null>(null);

  const [isLoggedIn] = useState<boolean>(() =>
    typeof window !== 'undefined' ? !!sessionStorage.getItem(SESSION_KEY) : false
  );
  const [role] = useState<string>(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem(SESSION_ROLE_KEY) ?? '') : ''
  );
  const [username] = useState<string>(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem(SESSION_KEY) ?? '') : ''
  );

  const canAdmin = ADMIN_ROLES.includes(role);
  const canContact = CONTACT_ROLES.includes(role);

  function showDenied(module: string, required: string) {
    setDeniedMsg(`Access denied — ${module} requires ${required} authorization.`);
    setTimeout(() => setDeniedMsg(null), 3500);
  }
  function handleAdmin() {
    if (canAdmin) { navigate('/admin'); } else { showDenied('admin', 'admin'); }
  }

  async function handleRegisterPasskey() {
    setPasskeyStatus('loading'); setPasskeyMsg('');
    const result = await registerPasskey();
    if (result.ok) {
      setPasskeyStatus('ok'); setPasskeyMsg('Passkey registered!');
      setTimeout(() => { setPasskeyStatus('idle'); setPasskeyMsg(''); }, 3000);
    } else {
      setPasskeyStatus('error'); setPasskeyMsg(result.error ?? 'Registration failed');
      setTimeout(() => { setPasskeyStatus('idle'); setPasskeyMsg(''); }, 4000);
    }
  }

  // Nav sections → navigate and set active
  function navTo(key: string, path: string) {
    setActiveNav(key);
    navigate(path);
  }

  // Recent activity feed — derived from liveKpis or placeholder
  const recentActivity: { time: string; text: string }[] = liveKpis ? [] : [
    { time: '—', text: 'Live activity loads after login' },
  ];

  // Alerts derived from live data
  const alerts: { text: string; color: string }[] = [];
  if (liveKpis?.openNcrs && liveKpis.openNcrs > 0)
    alerts.push({ text: `${liveKpis.openNcrs} Open NCR${liveKpis.openNcrs !== 1 ? 's' : ''}`, color: 'hsl(var(--accent))' });
  const reworkNum = liveKpis?.reworkHours != null ? parseFloat(String(liveKpis.reworkHours)) : 0;
  if (reworkNum > 0)
    alerts.push({ text: `${reworkNum} Rework Hours Today`, color: 'hsl(var(--accent))' });
  if (alerts.length === 0 && liveKpis)
    alerts.push({ text: 'No active alerts', color: 'hsl(var(--portal-status-green))' });
  if (!liveKpis)
    alerts.push({ text: 'Loading live data…', color: 'hsl(var(--muted-foreground))' });

  // Productivity badge color
  const prodPct = liveKpis?.productivityPct;
  const prodColor = prodPct == null ? 'hsl(var(--muted-foreground))' :
    prodPct >= 90 ? 'hsl(var(--portal-status-green))' :
    prodPct >= 75 ? '#f59e0b' : 'hsl(var(--accent))';

  return (
    <div className="relative z-10 w-full flex flex-col">

      {/* ══════════════════════════════════════════════════════════════════════
          DESKTOP: Operations Dashboard layout (md and up)
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="hidden md:flex w-full min-h-screen" style={{ background: 'hsl(var(--background))' }}>

        {/* ── Left sidebar ── */}
        <div
          className="w-52 shrink-0 flex flex-col"
          style={{
            background: 'hsl(var(--card))',
            borderRight: '1px solid hsl(var(--primary) / 0.15)',
            minHeight: '100vh',
          }}>

          {/* Sidebar header */}
          <div className="px-4 py-4 flex flex-col gap-1" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-sm flex items-center justify-center shrink-0"
                style={{ background: 'hsl(var(--primary) / 0.15)', border: '1px solid hsl(var(--primary) / 0.4)' }}>
                <LayoutDashboard size={13} style={{ color: 'hsl(var(--primary))' }} />
              </div>
              <div className="flex flex-col leading-none">
                <span className="text-[10px] font-mono font-bold tracking-[0.12em] uppercase" style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>
                <span className="text-[9px] font-mono tracking-[0.08em]" style={{ color: 'hsl(var(--accent))' }}>360 · v3.1.0</span>
              </div>
            </div>
          </div>

          {/* Nav items */}
          <nav className="flex flex-col py-2 flex-1" aria-label="Main navigation">
            <SideNavItem icon={<Home size={13} />} label="Home" active={activeNav === 'home'} onClick={() => setActiveNav('home')} />
            <SideNavItem icon={<Zap size={13} />} label="Manufacturing" badge={liveKpis?.openNcrs && liveKpis.openNcrs > 0 ? liveKpis.openNcrs : undefined} active={activeNav === 'mfg'} onClick={() => setActiveNav('mfg')} />
            <SideNavItem icon={<Wrench size={13} />} label="MRO" active={activeNav === 'mro'} onClick={() => navTo('mro', '/mro-demo')} />
            <SideNavItem icon={<ShieldCheck size={13} />} label="Quality Assurance" badge={liveKpis?.openNcrs && liveKpis.openNcrs > 0 ? liveKpis.openNcrs : undefined} active={activeNav === 'qa'} onClick={() => setActiveNav('qa')} />
            <SideNavItem icon={<ClipboardList size={13} />} label="Planning" active={activeNav === 'planning'} onClick={() => setActiveNav('planning')} />
            <SideNavItem icon={<Users size={13} />} label="Leadership" active={activeNav === 'leadership'} onClick={() => setActiveNav('leadership')} />
            <SideNavItem icon={<HardHat size={13} />} label="Safety" active={activeNav === 'safety'} onClick={() => setActiveNav('safety')} />
            <div className="my-2 mx-4" style={{ height: '1px', background: 'hsl(var(--primary) / 0.1)' }} />
            <SideNavItem icon={<BookMarked size={13} />} label="Instructions" active={activeNav === 'instructions'} onClick={() => navTo('instructions', '/platform-guide')} />
            <SideNavItem icon={<Headphones size={13} />} label="Support" active={activeNav === 'support'} onClick={() => { if (onContact) { onContact(); } }} />
            <SideNavItem icon={<Settings2 size={13} />} label="Administration" active={activeNav === 'admin'} onClick={() => { setActiveNav('admin'); handleAdmin(); }} />
          </nav>

          {/* Sidebar footer — user + logout */}
          <div className="px-4 py-3 flex flex-col gap-2" style={{ borderTop: '1px solid hsl(var(--primary) / 0.12)' }}>
            {passkeyMsg && (
              <p className="text-[9px] font-mono" style={{ color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                {passkeyMsg}
              </p>
            )}
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[9px] font-mono font-bold uppercase"
                style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
                {username.charAt(0) || '?'}
              </div>
              <span className="text-[10px] font-mono truncate flex-1" style={{ color: 'hsl(var(--foreground))' }}>{username || 'user'}</span>
              <button type="button" onClick={handleRegisterPasskey} disabled={passkeyStatus === 'loading'} title="Register passkey"
                className="shrink-0 w-6 h-6 flex items-center justify-center rounded-sm transition-all duration-150"
                style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: 'transparent' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                <Fingerprint size={11} />
              </button>
              <button type="button" onClick={onLock} title="Logout"
                className="shrink-0 w-6 h-6 flex items-center justify-center rounded-sm transition-all duration-150"
                style={{ border: '1px solid hsl(var(--destructive) / 0.35)', color: 'hsl(var(--destructive))', background: 'transparent' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.1)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                <LogOut size={11} />
              </button>
            </div>
          </div>
        </div>

        {/* ── Main content area ── */}
        <div className="flex-1 flex flex-col min-w-0">

          {/* Top bar */}
          <div
            className="flex items-center justify-between px-6 py-3 shrink-0"
            style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)', background: 'hsl(var(--card))' }}>
            <div className="flex items-center gap-3">
              <span className="text-sm font-mono font-bold tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--foreground))' }}>
                Operations Workspace
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
                v3.0
              </span>
            </div>
            <div className="flex items-center gap-4">
              <LiveClock />
              {liveUpdatedAt && (
                <div className="flex items-center gap-1.5">
                  <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                  <span className="text-[8px] font-mono tracking-[0.12em] whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    LIVE · {liveUpdatedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                  </span>
                </div>
              )}
              {/* Visitor Guide toggle */}
              {isLoggedIn && (
                <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE))}
                  className="flex items-center gap-1.5 text-[9px] tracking-[0.15em] uppercase font-mono px-2.5 py-1.5 rounded-sm transition-all duration-150"
                  style={{ border: '1px solid hsl(var(--visitor-guide-btn) / 0.4)', color: 'hsl(var(--visitor-guide-btn))', background: 'transparent' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--visitor-guide-btn) / 0.08)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                  <BookOpen size={11} />
                  Guide
                </button>
              )}
              {canContact && (
                <button type="button" onClick={() => onContact?.()}
                  className="flex items-center gap-1.5 text-[9px] tracking-[0.15em] uppercase font-mono px-2.5 py-1.5 rounded-sm transition-all duration-150"
                  style={{ border: '1px solid hsl(var(--portal-status-green) / 0.4)', color: 'hsl(var(--portal-status-green))', background: 'transparent' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-green) / 0.08)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                  <Mail size={11} />
                  Contact
                </button>
              )}
            </div>
          </div>

          {/* Access Denied toast */}
          <AnimatePresence>
            {deniedMsg && (
              <motion.div key="denied-toast"
                initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: 'easeOut' as const }}
                className="mx-6 mt-3 rounded-sm px-4 py-2.5 text-[11px] font-mono tracking-wide text-center"
                style={{ border: '1px solid hsl(var(--destructive) / 0.5)', background: 'hsl(var(--destructive) / 0.08)', color: 'hsl(var(--destructive))' }}>
                ⛔ {deniedMsg}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Dashboard panels */}
          <div className="flex-1 p-5 flex flex-col gap-4 overflow-auto">

            {/* Row 1: Active Alerts · Today's Activity · Compliance */}
            <div className="grid grid-cols-3 gap-4">

              {/* Active Alerts */}
              <div className="rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <PanelHeader title="Active Alerts" action={() => navigate('/reports?report=ncr-log')} actionLabel="View All" />
                <div className="flex flex-col gap-2">
                  {alerts.map((a, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: a.color }} />
                      <span className="text-[11px] font-mono" style={{ color: 'hsl(var(--foreground))' }}>{a.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Today's Activity */}
              <div className="rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <PanelHeader title="Today's Activity" />
                <div className="flex flex-col gap-1.5">
                  {[
                    { label: 'Open NCRs', value: liveKpis?.openNcrs != null ? `${liveKpis.openNcrs} active` : '—' },
                    { label: 'Rework Hours', value: liveKpis?.reworkHours != null ? `${liveKpis.reworkHours} hrs` : '—' },
                    { label: 'QA Approved', value: liveKpis?.firstPassApproved != null ? `${liveKpis.firstPassApproved} today` : '—' },
                    { label: 'QA 1st Pass', value: liveKpis?.firstPassPct != null ? `${liveKpis.firstPassPct}%` : '—' },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between">
                      <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
                      <span className="text-[11px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Compliance */}
              <div className="rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[9px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--accent))' }}>Compliance</span>
                  <div className="flex items-center gap-1">
                    {(['FAA', 'AS9100', 'ITAR'] as string[]).map((tag) => (
                      <span key={tag} className="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded-sm"
                        style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  {[
                    { label: 'First Pass Yield', value: liveKpis?.firstPassPct != null ? `${liveKpis.firstPassPct}%` : '—', color: liveKpis?.firstPassPct != null && liveKpis.firstPassPct >= 90 ? 'hsl(var(--portal-status-green))' : 'hsl(var(--foreground))' },
                    { label: 'Open NCRs', value: liveKpis?.openNcrs != null ? String(liveKpis.openNcrs) : '—', color: liveKpis?.openNcrs && liveKpis.openNcrs > 0 ? 'hsl(var(--accent))' : 'hsl(var(--foreground))' },
                    { label: 'Rework Hours', value: liveKpis?.reworkHours != null ? String(liveKpis.reworkHours) : '—', color: parseFloat(String(liveKpis?.reworkHours ?? 0)) > 0 ? 'hsl(var(--accent))' : 'hsl(var(--foreground))' },
                    { label: 'Productivity', value: prodPct != null ? `${prodPct.toFixed(1)}%` : liveKpis?.productivity ?? '—', color: prodColor },
                  ].map(({ label, value, color }) => (
                    <div key={label} className="flex items-center justify-between">
                      <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
                      <span className="text-[11px] font-mono font-bold" style={{ color }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 2: Quick Access · Recent Activity */}
            <div className="grid grid-cols-5 gap-4">

              {/* Quick Access — 3 cols */}
              <div className="col-span-3 rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <PanelHeader title="Quick Access" />
                <div className="grid grid-cols-3 gap-2">
                  <QuickTile icon={<Zap size={14} />} label="Task Timesheet" color="hsl(var(--primary))" onClick={() => navigate('/timesheet')} />
                  <QuickTile icon={<AlertTriangle size={14} />} label="NCR Process" color="hsl(var(--accent))" onClick={() => navigate('/ncr')} />
                  <QuickTile icon={<ClipboardCheck size={14} />} label="Receiving Inspect" color="hsl(var(--primary))" onClick={() => navigate('/receiving')} />
                  <QuickTile icon={<ShieldCheck size={14} />} label="QA Tracker" color="hsl(var(--portal-status-green))" onClick={() => navigate('/qa-tracker')} />
                  <QuickTile icon={<ClipboardList size={14} />} label="Product Plan" color="hsl(var(--primary))" onClick={() => navigate('/planning')} />
                  <QuickTile icon={<BarChart2 size={14} />} label="All Reports" color="hsl(var(--accent))" onClick={() => navigate('/reports')} />
                </div>
              </div>

              {/* Recent Activity — 2 cols */}
              <div className="col-span-2 rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <PanelHeader title="Recent Activity" actionLabel="Last 5 Events" />
                <div className="flex flex-col gap-2">
                  {recentActivity.length > 0 ? recentActivity.map((item, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="text-[9px] font-mono tabular-nums shrink-0 mt-0.5" style={{ color: 'hsl(var(--primary))' }}>{item.time}</span>
                      <span className="text-[10px] font-mono leading-snug" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.text}</span>
                    </div>
                  )) : (
                    <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>No recent events</p>
                  )}
                </div>
              </div>
            </div>

            {/* Row 3: KPI strip (passed from parent) */}
            {kpiSlot && (
              <div className="rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <PanelHeader title="Live KPI Metrics" />
                {kpiSlot}
              </div>
            )}

            {/* Row 4: Module shortcuts (children from index.tsx) */}
            <div className="rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              <PanelHeader title="All Modules" />
              {children}
            </div>

            {/* Footer */}
            <p className="text-[9px] tracking-[0.12em] uppercase font-mono text-center whitespace-nowrap pb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
              All actions are audit-logged &nbsp;·&nbsp; <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> v3.1.0 &nbsp;·&nbsp; Engineered by{' '}
              <a href="https://shoptracksoft.com" target="_blank" rel="noopener noreferrer"
                style={{ color: 'hsl(var(--foreground))', textDecoration: 'none' }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--primary))'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.color = 'hsl(var(--foreground))'; }}>
                ShopTrack Soft
              </a>
              &nbsp;·&nbsp; Confidential
            </p>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE: original layout — completely unchanged (max-md only)
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="md:hidden relative z-10 w-full flex flex-col">
        <motion.div
          className="w-full max-w-5xl mx-auto px-4 py-4 flex flex-col gap-4"
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' as const }}>

          {/* Unified card: header bar + module nav + KPI strip */}
          <div className="rounded-sm overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.18)', background: 'hsl(var(--card))' }}>

            {/* Top row: logo + lock */}
            <div className="px-5 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)', minHeight: '56px' }}>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <img src="/airo-assets/images/logo/horizontal" alt="ShopTrack 360" className="h-10 w-auto object-contain" />
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={handleRegisterPasskey} disabled={passkeyStatus === 'loading'} title="Register biometric login"
                      className="flex items-center gap-1.5 text-[11px] tracking-[0.12em] uppercase font-mono font-semibold px-3 py-2 rounded-sm transition-all duration-150"
                      style={{ border: '1px solid hsl(var(--primary) / 0.35)', color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : passkeyStatus === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--primary))', background: 'transparent' }}>
                      <Fingerprint size={13} strokeWidth={2} />
                      {passkeyStatus === 'loading' ? '…' : passkeyStatus === 'ok' ? '✓' : passkeyStatus === 'error' ? '!' : 'Passkey'}
                    </button>
                    <button type="button" onClick={onLock} title="Logout"
                      className="flex items-center justify-center w-8 h-8 rounded-sm transition-all duration-150"
                      style={{ border: '1px solid hsl(var(--destructive) / 0.35)', color: 'hsl(var(--destructive))', background: 'transparent' }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.12)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                      <LogOut size={14} strokeWidth={2} />
                    </button>
                  </div>
                </div>
                {passkeyMsg && (
                  <p className="text-[10px] font-mono text-right pr-1" style={{ color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                    {passkeyMsg}
                  </p>
                )}
              </div>
            </div>

            {/* Section label */}
            <div className="flex items-center px-5 py-4" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.10)' }}>
              <div className="flex items-center gap-3">
                <div className="w-0.5 h-4 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
                <span className="text-sm tracking-[0.28em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Operations Workspace
                </span>
              </div>
            </div>

            {/* Module nav row */}
            {isLoggedIn && (
              <div className="flex items-stretch justify-between" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>
                <div className="flex items-stretch">
                  <ModuleButton icon={<BookOpen size={13} strokeWidth={1.8} />} label="Visitor Guide" accentVar="--visitor-guide-btn"
                    onClick={() => window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE))} borderRight />
                </div>
              </div>
            )}
          </div>

          {/* Access Denied toast */}
          <AnimatePresence>
            {deniedMsg && (
              <motion.div key="denied-toast-mobile"
                initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: 'easeOut' as const }}
                className="w-full rounded-sm px-4 py-2.5 text-[11px] font-mono tracking-wide text-center"
                style={{ border: '1px solid hsl(var(--destructive) / 0.5)', background: 'hsl(var(--destructive) / 0.08)', color: 'hsl(var(--destructive))' }}>
                ⛔ {deniedMsg}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Children (module grid) */}
          {children}

          {/* Footer */}
          <p className="text-[10px] tracking-[0.12em] uppercase font-mono text-center whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>
            All actions are audit-logged &nbsp;·&nbsp; <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> v3.1.0
          </p>
        </motion.div>
      </div>

    </div>
  );
}
