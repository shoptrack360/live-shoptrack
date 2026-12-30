import { motion, AnimatePresence } from 'motion/react';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BookOpen, Settings2, LogOut, ChevronRight, Fingerprint, Mail, Bot } from 'lucide-react';
import { EVT_GUIDE_TOGGLE } from '@/layouts/parts/Header';
import { registerPasskey } from '@/hooks/usePasskey';
import { useTenantFeatures } from '@/hooks/useTenantFeatures';
import AiAssistantPanel from '@/components/AiAssistantPanel';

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

const ADMIN_ROLES = ['admin', 'owner'];

const CONTACT_ROLES = ['visitor'];

interface WorkspaceViewProps {
  onLock: () => void;
  onContact?: () => void;
  kpiSlot?: ReactNode;
  leftRail?: ReactNode;
  children: ReactNode;
  liveUpdatedAt?: Date;
  /** Authoritative session state passed from the gateway — avoids re-reading sessionStorage */
  sessionRole?: string;
}

export default function WorkspaceView({ onLock, onContact, kpiSlot, leftRail, children, liveUpdatedAt, sessionRole }: WorkspaceViewProps) {
  const navigate = useNavigate();
  const [passkeyStatus, setPasskeyStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [passkeyMsg, setPasskeyMsg] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const { aiEnabled } = useTenantFeatures();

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

  // Role comes from the gateway's authoritative React state (passed as sessionRole prop).
  // Never re-read sessionStorage here — the gateway clears it on mount, so a lazy
  // initializer would race and always read empty on back-button navigation.
  const role = sessionRole ?? '';

  const canAdmin = ADMIN_ROLES.includes(role);
  const canContact = CONTACT_ROLES.includes(role);

  function showDenied(module: string, required: string) {
    setDeniedMsg(`Access denied — ${module} requires ${required} authorization.`);
    setTimeout(() => setDeniedMsg(null), 3500);
  }

  function handleAdmin() {
    if (canAdmin) {
      sessionStorage.setItem('lst_returning_from_module', '1');
      navigate('/admin');
    } else {
      showDenied('admin', 'admin');
    }
  }

  return (
    <div className="relative z-10 w-full flex flex-col flex-1 min-h-screen">

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE LAYOUT — top-bar card + single-column content
          Hidden on md+ when a leftRail is provided
      ══════════════════════════════════════════════════════════════════════ */}
      <motion.div
        className={leftRail ? 'md:hidden w-full px-4 py-4 flex flex-col gap-4' : 'w-full max-w-5xl mx-auto px-8 py-4 flex flex-col gap-4'}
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
                  {aiEnabled && (
                    <button
                      type="button"
                      onClick={() => setAiOpen(true)}
                      title="AI Assistant"
                      className="flex items-center justify-center w-8 h-8 rounded-sm transition-all duration-150"
                      style={{ border: '1px solid hsl(var(--primary) / 0.35)', color: 'hsl(var(--primary))', background: 'transparent' }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--primary) / 0.12)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                      <Bot size={14} strokeWidth={2} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onLock}
                    title="Logout"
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
              <LiveClock />
            </div>

            {/* Desktop layout: single row — logo · divider · clock · passkey · lock (far right) */}
            {/* Only shown when there is no leftRail (leftRail replaces this on desktop) */}
            <div className={`${leftRail ? 'hidden' : 'hidden md:flex'} items-center gap-3 h-full`} style={{ minHeight: '32px' }}>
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
                {aiEnabled && (
                  <button
                    type="button"
                    onClick={() => setAiOpen(true)}
                    title="AI Assistant"
                    className="flex items-center gap-1.5 text-[11px] tracking-[0.12em] uppercase font-mono font-semibold px-3 py-2 rounded-sm transition-all duration-150"
                    style={{ border: '1px solid hsl(var(--primary) / 0.35)', color: 'hsl(var(--primary))', background: 'transparent' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--primary) / 0.12)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                    <Bot size={13} strokeWidth={2} />
                    AI
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLock}
                  className="flex items-center gap-2 text-[12px] tracking-[0.18em] uppercase font-mono font-semibold px-4 py-2 rounded-sm transition-all duration-150"
                  style={{ border: '1px solid transparent', color: 'hsl(var(--destructive))', background: 'transparent' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.12)'; e.currentTarget.style.borderColor = 'hsl(var(--destructive) / 0.6)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; }}>
                  <LogOut size={14} strokeWidth={2} />
                  Logout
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
          {!!role &&
          <div className="flex items-stretch justify-between" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>

            <div className="flex items-stretch">
              {/* Visitor Guide — always visible */}
              <ModuleButton
              icon={<BookOpen size={13} strokeWidth={1.8} />}
              label="Visitor Guide"
              accentVar="--visitor-guide-btn"
              onClick={() => window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE))}
              borderRight />

              {/* Platform Guide — desktop only */}
              <div className="hidden md:contents">
                <ModuleButton
                icon={<BookOpen size={13} strokeWidth={1.8} />}
                label="Platform Guide"
                accentVar="--portal-status-green"
                onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/platform-guide'); }}
                borderRight />
              </div>

              {/* Admin — desktop only */}
              <div className="hidden md:contents">
                <ModuleButton
                icon={<Settings2 size={13} strokeWidth={1.8} />}
                label="admin"
                accentVar="--primary"
                onClick={handleAdmin}
                locked={!canAdmin}
                borderRight={canContact} />
              </div>

              {/* Contact — desktop only; visible to visitor/demo roles only */}
              {canContact && (
                <div className="hidden md:contents">
                  <ModuleButton
                  icon={<Mail size={13} strokeWidth={1.8} />}
                  label="Contact Us"
                  accentVar="--portal-status-green"
                  onClick={() => onContact?.()}
                  borderRight={false} />
                </div>
              )}
            </div>

            {/* Live update badge — right side, desktop only */}
            {liveUpdatedAt && (
              <div className="hidden md:flex items-center gap-1.5 px-4">
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: 'hsl(var(--primary))' }} />
                <span
                  className="text-[8px] font-mono tracking-[0.12em] whitespace-nowrap"
                  style={{ color: 'hsl(var(--muted-foreground))' }}>
                  LIVE · UPDATED {liveUpdatedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                </span>
              </div>
            )}

          </div>
          }

          {/* KPI strip slot — desktop only, only when no leftRail */}
          {kpiSlot && !leftRail &&
          <div className="hidden md:block px-4 pt-0 pb-2">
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

        {/* Page-supplied content (mobile: full width) */}
        {children}
      </motion.div>

      {/* ══════════════════════════════════════════════════════════════════════
          DESKTOP LAYOUT — left identity rail + right content area
          Only rendered when leftRail prop is provided
      ══════════════════════════════════════════════════════════════════════ */}
      {leftRail && (
        <div className="hidden md:flex flex-1 min-h-screen overflow-hidden" style={{ minHeight: 0 }}>

          {/* Left identity rail */}
          <aside
            className="flex flex-col shrink-0 w-56 overflow-y-auto min-h-screen"
            style={{ background: 'hsl(var(--card))', borderRight: '1px solid hsl(var(--primary) / 0.18)' }}>
            {leftRail}
          </aside>

          {/* Right content area */}
          <main className="flex-1 flex flex-col gap-2 px-3 pt-8 pb-3 overflow-y-auto">

            {/* Access Denied toast — desktop */}
            <AnimatePresence>
              {deniedMsg &&
              <motion.div
                key="denied-toast-desktop"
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

            {children}
          </main>
        </div>
      )}
      {aiEnabled && <AiAssistantPanel open={aiOpen} onClose={() => setAiOpen(false)} />}
    </div>);
}
