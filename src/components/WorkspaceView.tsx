import { motion, AnimatePresence } from 'motion/react';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BookOpen, Settings2, ClipboardList, LogOut, ChevronRight, FilePen, Activity, LayoutDashboard, Fingerprint } from 'lucide-react';
import { EVT_GUIDE_TOGGLE } from '@/layouts/parts/Header';
import { registerPasskey } from '@/hooks/usePasskey';

// Days/months for the clock display
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function pad(n: number) {return String(n).padStart(2, '0');}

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
    return () => {if (timerRef.current) clearInterval(timerRef.current);};
  }, []);

  return (
    <div className="flex items-center gap-3 leading-none">

      {/* Left: live time */}
      <div className="flex flex-col gap-0.5">
        <span
          className="text-[10px] tracking-[0.18em] uppercase font-mono"
          style={{ color: 'hsl(var(--muted-foreground))' }}>
          Local Time
        </span>
        <span
          className="text-[15px] tracking-[0.1em] font-mono tabular-nums"
          style={{ color: 'hsl(var(--primary))' }}>
          {parts.time}
          <span
            className="text-[10px] tracking-[0.18em] ml-1"
            style={{ color: 'hsl(var(--foreground))' }}>
            {parts.ampm}
          </span>
        </span>
      </div>

      {/* Divider */}
      <div className="self-stretch py-1 w-px" style={{ background: 'hsl(var(--border) / 0.4)' }} />

      {/* Right: calendar date */}
      <div className="flex flex-col gap-0.5">
        <span
          className="text-[10px] tracking-[0.18em] uppercase font-mono"
          style={{ color: 'hsl(var(--muted-foreground))' }}>
          {parts.day}
        </span>
        <span
          className="text-[15px] tracking-[0.08em] font-mono tabular-nums"
          style={{ color: 'hsl(var(--foreground))' }}>
          {parts.month} {parts.date} <span className="text-[11px]">'{parts.year}</span>
        </span>
      </div>

    </div>);

}

interface ModuleButtonProps {
  icon: ReactNode;
  label: string;
  description?: string;
  accentVar: string;
  onClick: () => void;
  locked?: boolean;
  borderRight?: boolean;
}

function ModuleButton({ icon, label, description, accentVar, onClick, locked, borderRight }: ModuleButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className="group flex-1 flex items-center justify-start gap-3 px-3 md:px-5 py-3 transition-all duration-150 text-left"
      style={{
        background: 'transparent',
        borderRight: borderRight ? '1px solid hsl(var(--primary) / 0.14)' : undefined
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = `hsl(var(${accentVar}) / 0.06)`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent';
      }}>

      {/* Icon box */}
      <div
        className="shrink-0 flex items-center justify-center w-7 h-7 rounded-sm transition-all duration-150"
        style={{
          background: `hsl(var(${accentVar}) / ${locked ? '0.06' : '0.12'})`,
          border: `1px solid hsl(var(${accentVar}) / ${locked ? '0.2' : '0.35'})`,
          color: `hsl(var(${accentVar}) / ${locked ? '0.4' : '1'})`
        }}>
        {icon}
      </div>

      {/* Text — always visible */}
      <div className="flex items-baseline gap-2 min-w-0">
        <span
          className="shrink-0 text-[10px] tracking-[0.18em] uppercase font-mono font-semibold leading-tight"
          style={{ color: locked ? `hsl(var(${accentVar}) / 0.35)` : `hsl(var(${accentVar}))` }}>
          {label}
        </span>
        <span
          className="text-[9px] font-mono leading-tight truncate"
          style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
          {locked ? 'Insufficient access' : (description ?? '')}
        </span>
      </div>

      {/* Chevron — hidden on mobile */}
      <ChevronRight
        size={11}
        className="ml-auto shrink-0 hidden md:block transition-transform duration-150 group-hover:translate-x-0.5"
        style={{ color: locked ? 'hsl(var(--muted-foreground) / 0.2)' : `hsl(var(${accentVar}) / 0.5)` }} />
      
    </button>);

}

const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

const ADMIN_ROLES = ['admin'];
const PLANNING_ROLES = ['planner', 'p_planning', 'admin'];
const WO_ROLES = ['admin'];

interface WorkspaceViewProps {
  onLock: () => void;
  kpiSlot?: ReactNode;
  children: ReactNode;
  woTemplateEnabled?: boolean;
}

export default function WorkspaceView({ onLock, kpiSlot, children, woTemplateEnabled = true }: WorkspaceViewProps) {
  const navigate = useNavigate();
  const [passkeyStatus, setPasskeyStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [passkeyMsg, setPasskeyMsg] = useState('');

  async function handleRegisterPasskey() {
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
  const [deniedMsg, setDeniedMsg] = useState<string | null>(null);

  // Lazy initializers — read sessionStorage synchronously on first render so role-gated
  // module buttons render in their correct state immediately, with no useEffect flip that
  // causes the workspace layout to jump/flash after mount.
  const [isLoggedIn] = useState<boolean>(() =>
    typeof window !== 'undefined' ? !!sessionStorage.getItem(SESSION_KEY) : false
  );
  const [role] = useState<string>(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem(SESSION_ROLE_KEY) ?? '') : ''
  );

  const canAdmin = ADMIN_ROLES.includes(role);
  const canPlanning = PLANNING_ROLES.includes(role);
  const canWoTemplate = WO_ROLES.includes(role);

  function showDenied(module: string, required: string) {
    setDeniedMsg(`Access denied — ${module} requires ${required} authorization.`);
    setTimeout(() => setDeniedMsg(null), 3500);
  }

  function handleAdmin() {
    if (canAdmin) {
      navigate('/admin');
    } else {
      showDenied('Admin', 'admin');
    }
  }

  function handlePlanning() {
    if (canPlanning) {
      navigate('/planning');
    } else {
      showDenied('Product Planning', 'planner or admin');
    }
  }

  function handleWoTemplate() {
    if (canWoTemplate) {
      navigate('/wo-template');
    } else {
      showDenied('WO Planner', 'admin');
    }
  }

  return (
    <div className="relative z-10 w-full flex flex-col">

      {/* ── Main workspace content ── */}
      <motion.div
        className="w-full max-w-5xl mx-auto px-8 py-4 flex flex-col gap-4"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' as const }}>

        {/* ── Unified card: header bar + module nav + KPI strip ── */}
        <div
          className="rounded-sm overflow-hidden"
          style={{
            border: '1px solid hsl(var(--primary) / 0.18)',
            background: 'hsl(var(--card))'
          }}>

          {/* ── Top row: logo · clock · lock ── */}
          <div
            className="px-5 py-3"
            style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)', minHeight: '56px' }}>

            {/* Mobile layout: Row 1 = logo + Lock Session; Row 2 = clock */}
            <div className="flex md:hidden flex-col gap-2">
              <div className="flex items-center justify-between">
                <img
                  src="/airo-assets/images/logo/horizontal"
                  alt="ShopTrack 360"
                  className="h-10 w-auto object-contain" />
                <div className="flex items-center gap-2">
                  {/* Register Passkey — mobile */}
                  <button
                    type="button"
                    onClick={handleRegisterPasskey}
                    disabled={passkeyStatus === 'loading'}
                    title="Register biometric login (Face ID / Touch ID)"
                    className="flex items-center gap-1.5 text-[11px] tracking-[0.12em] uppercase font-mono font-semibold px-3 py-2 rounded-sm transition-all duration-150"
                    style={{
                      border: '1px solid hsl(var(--primary) / 0.35)',
                      color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : passkeyStatus === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--primary))',
                      background: 'transparent'
                    }}>
                    <Fingerprint size={13} strokeWidth={2} />
                    {passkeyStatus === 'loading' ? '…' : passkeyStatus === 'ok' ? '✓' : passkeyStatus === 'error' ? '!' : 'Passkey'}
                  </button>
                  <button
                    type="button"
                    onClick={onLock}
                    className="flex items-center gap-2 text-[12px] tracking-[0.18em] uppercase font-mono font-semibold px-4 py-2 rounded-sm transition-all duration-150"
                    style={{ border: '1px solid transparent', color: 'hsl(var(--destructive))', background: 'transparent' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.12)'; e.currentTarget.style.borderColor = 'hsl(var(--destructive) / 0.6)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; }}>
                    <LogOut size={14} strokeWidth={2} />
                    Lock Session
                  </button>
                </div>
              </div>
              {passkeyMsg && (
                <p className="text-[10px] font-mono text-right pr-1" style={{ color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                  {passkeyMsg}
                </p>
              )}
              <LiveClock />
            </div>

            {/* Desktop layout: single row — logo · divider · clock · passkey · lock (far right) */}
            <div className="hidden md:flex items-center gap-3 h-full" style={{ minHeight: '32px' }}>
              <img
                src="/airo-assets/images/logo/horizontal"
                alt="ShopTrack 360"
                className="h-10 w-auto object-contain shrink-0" />
              <div className="self-stretch w-px mx-1" style={{ background: 'hsl(var(--border) / 0.4)' }} />
              <LiveClock />
              {/* Register Passkey — desktop */}
              <div className="ml-auto flex items-center gap-2">
                {passkeyMsg && (
                  <span className="text-[10px] font-mono" style={{ color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                    {passkeyMsg}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleRegisterPasskey}
                  disabled={passkeyStatus === 'loading'}
                  title="Register biometric login (Face ID / Touch ID)"
                  className="flex items-center gap-1.5 text-[11px] tracking-[0.12em] uppercase font-mono font-semibold px-3 py-2 rounded-sm transition-all duration-150"
                  style={{
                    border: '1px solid hsl(var(--primary) / 0.35)',
                    color: passkeyStatus === 'ok' ? 'hsl(var(--portal-status-green))' : passkeyStatus === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--primary))',
                    background: 'transparent'
                  }}
                  onMouseEnter={(e) => { if (passkeyStatus === 'idle') { e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)'; } }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                  <Fingerprint size={13} strokeWidth={2} />
                  {passkeyStatus === 'loading' ? 'Registering…' : passkeyStatus === 'ok' ? 'Passkey Saved' : passkeyStatus === 'error' ? 'Failed' : 'Register Passkey'}
                </button>
                <button
                  type="button"
                  onClick={onLock}
                  className="flex items-center gap-2 text-[12px] tracking-[0.18em] uppercase font-mono font-semibold px-4 py-2 rounded-sm transition-all duration-150"
                  style={{ border: '1px solid transparent', color: 'hsl(var(--destructive))', background: 'transparent' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.12)'; e.currentTarget.style.borderColor = 'hsl(var(--destructive) / 0.6)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; }}>
                  <LogOut size={14} strokeWidth={2} />
                  Lock Session
                </button>
              </div>
            </div>
          </div>

          {/* ── Section label row ── */}
          <div
            className="flex items-center px-5 py-4"
            style={{ borderBottom: '1px solid hsl(var(--primary) / 0.10)' }}>
            <div className="flex items-center gap-3">
              <div className="w-0.5 h-4 rounded-full" style={{ background: 'hsl(var(--primary))' }} />
              <span
                className="text-sm tracking-[0.28em] uppercase font-mono font-semibold"
                style={{ color: 'hsl(var(--muted-foreground))' }}>
                Operations Workspace
              </span>
            </div>
          </div>

          {/* Module nav row */}
          {isLoggedIn &&
          <div className="flex items-stretch" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>

              {/* Visitor Guide — always visible */}
              <ModuleButton
              icon={<BookOpen size={13} strokeWidth={1.8} />}
              label="Visitor Guide"
              accentVar="--portal-status-amber"
              onClick={() => window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE))}
              borderRight />

              {/* Admin — desktop only */}
              <div className="hidden md:contents">
                <ModuleButton
                icon={<Settings2 size={13} strokeWidth={1.8} />}
                label="Admin"
                accentVar="--primary"
                onClick={handleAdmin}
                locked={!canAdmin}
                borderRight />
              </div>

              {/* Product Planning — desktop only */}
              <div className="hidden md:contents">
                <ModuleButton
                icon={<ClipboardList size={13} strokeWidth={1.8} />}
                label="Product Planning"
                accentVar="--primary"
                onClick={handlePlanning}
                locked={!canPlanning}
                borderRight />
              </div>

              {/* WO Planner — desktop only */}
              {woTemplateEnabled && (
              <div className="hidden md:contents">
                <ModuleButton
                icon={<FilePen size={13} strokeWidth={1.8} />}
                label="WO Planner"
                accentVar="--secondary"
                onClick={handleWoTemplate}
                locked={!canWoTemplate} />
              </div>
              )}

              {/* Metrics / Pulse-Dash — always visible */}
              <ModuleButton
              icon={<Activity size={13} strokeWidth={1.8} />}
              label="Pulse-Dash"
              accentVar="--portal-status-green"
              onClick={() => navigate('/metrics')}
              borderRight={true} />

              {/* G-Dash — desktop only */}
              <div className="hidden md:contents">
                <ModuleButton
                icon={<LayoutDashboard size={13} strokeWidth={1.8} />}
                label="G-Dash"
                accentVar="--portal-status-blue"
                onClick={() => navigate('/gdash')}
                borderRight={false} />
              </div>
            

            </div>
          }

          {/* KPI strip slot — rendered by parent via children prop */}
          {kpiSlot &&
          <div className="px-4 pt-0 pb-2">
              {kpiSlot}
            </div>
          }
        </div>

        {/* Access Denied toast */}
        <AnimatePresence>
          {deniedMsg &&
          <motion.div
            key="denied-toast"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' as const }}
            className="w-full rounded-sm px-4 py-2.5 text-[11px] font-mono tracking-wide text-center"
            style={{
              border: '1px solid hsl(var(--destructive) / 0.5)',
              background: 'hsl(var(--destructive) / 0.08)',
              color: 'hsl(var(--destructive))'
            }}>
            ⛔ {deniedMsg}
          </motion.div>
          }
        </AnimatePresence>

        {/* Page-supplied content (metrics, grid, footer) */}
        {children}
      </motion.div>
    </div>);

}