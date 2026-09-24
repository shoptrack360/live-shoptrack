import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BookOpen } from 'lucide-react';
import { EVT_GUIDE_TOGGLE } from '@/layouts/parts/Header';

// Days/months for the clock display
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
    <div className="flex items-center gap-3 leading-none">

      {/* Left: live time */}
      <div className="flex flex-col gap-0.5">
        <span
          className="text-[9px] tracking-[0.22em] uppercase font-mono"
          style={{ color: 'hsl(var(--muted-foreground) / 0.55)' }}>
          Local Time
        </span>
        <span
          className="text-[15px] tracking-[0.1em] font-mono tabular-nums"
          style={{ color: 'hsl(var(--primary))' }}>
          {parts.time}
          <span
            className="text-[9px] tracking-[0.18em] ml-1"
            style={{ color: 'hsl(var(--muted-foreground))' }}>
            {parts.ampm}
          </span>
        </span>
      </div>

      {/* Divider */}
      <div className="self-stretch py-1 w-px" style={{ background: 'hsl(var(--border) / 0.4)' }} />

      {/* Right: calendar date */}
      <div className="flex flex-col gap-0.5">
        <span
          className="text-[9px] tracking-[0.22em] uppercase font-mono"
          style={{ color: 'hsl(var(--muted-foreground) / 0.55)' }}>
          {parts.day}
        </span>
        <span
          className="text-[15px] tracking-[0.08em] font-mono tabular-nums"
          style={{ color: 'hsl(var(--muted-foreground))' }}>
          {parts.month} {parts.date} <span className="text-[10px]">'{parts.year}</span>
        </span>
      </div>

    </div>
  );
}

const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

const ADMIN_ROLES = ['admin'];
const PLANNING_ROLES = ['planner', 'p_planning', 'admin'];

interface WorkspaceViewProps {
  onLock: () => void;
  children: ReactNode;
}

export default function WorkspaceView({ onLock, children }: WorkspaceViewProps) {
  const navigate = useNavigate();
  const [deniedMsg, setDeniedMsg] = useState<string | null>(null);

  const isLoggedIn = !!sessionStorage.getItem(SESSION_KEY);
  const role = sessionStorage.getItem(SESSION_ROLE_KEY) ?? '';
  const canAdmin = ADMIN_ROLES.includes(role);
  const canPlanning = PLANNING_ROLES.includes(role);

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

  const btnBase: React.CSSProperties = {
    border: '1px solid hsl(var(--primary) / 0.4)',
    color: 'hsl(var(--primary))',
    background: 'transparent'
  };

  function handleMouseEnter(e: React.MouseEvent<HTMLButtonElement>) {
    e.currentTarget.style.background = 'hsl(var(--primary) / 0.1)';
  }
  function handleMouseLeave(e: React.MouseEvent<HTMLButtonElement>) {
    e.currentTarget.style.background = 'transparent';
  }

  return (
    <div className="relative z-10 w-full flex flex-col">

      {/* ── Slim top header: logo · divider · live clock ── */}
      <div
        className="w-full flex items-center px-4 gap-3"
        style={{
          background: 'hsl(var(--card))',
          borderBottom: '1px solid hsl(var(--border) / 0.35)',
          minHeight: '48px',
        }}>
        <img
          src="/airo-assets/images/logo/horizontal"
          alt="Live-ShopTrack"
          className="h-7 w-auto object-contain self-center"
        />
        <div
          className="self-stretch py-2.5 w-px"
          style={{ background: 'hsl(var(--border) / 0.4)' }}
        />
        <LiveClock />
      </div>

      {/* ── Main workspace content ── */}
      <motion.div
        className="w-full max-w-5xl mx-auto px-4 py-10 flex flex-col gap-8"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' as const }}>

        {/* Top bar — label left, controls right */}
        <div className="flex flex-wrap items-center justify-between gap-3">

          {/* Left: workspace label */}
          <p
            className="text-sm tracking-[0.25em] uppercase font-mono"
            style={{ color: 'hsl(var(--muted-foreground))' }}>
            Operations Workspace
          </p>

          {/* Right-side controls */}
          <div className="flex items-center gap-2 flex-wrap">

            {/* Visitor Guide — amber */}
            {isLoggedIn &&
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE))}
              className="flex items-center gap-1.5 text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={{
                border: '1px solid hsl(var(--portal-status-amber) / 0.45)',
                color: 'hsl(var(--portal-status-amber))',
                background: 'hsl(var(--portal-status-amber) / 0.08)'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.18)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.08)'; }}>
              <BookOpen size={11} strokeWidth={2} />
              Visitor Guide
            </button>
            }

            {/* Admin */}
            {isLoggedIn &&
            <button
              type="button"
              onClick={handleAdmin}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={btnBase}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}>
              ⚙ Admin
            </button>
            }

            {/* Product Planning */}
            {isLoggedIn &&
            <button
              type="button"
              onClick={handlePlanning}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={btnBase}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}>
              ⚙ Product Planning
            </button>
            }

            {/* Lock Session */}
            <button
              type="button"
              onClick={onLock}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={{
                border: '1px solid hsl(var(--destructive) / 0.5)',
                color: 'hsl(var(--destructive))',
                background: 'transparent'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.08)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
              ⎋ Lock Session
            </button>
          </div>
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
    </div>
  );
}