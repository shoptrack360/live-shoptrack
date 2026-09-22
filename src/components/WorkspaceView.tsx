import { motion, AnimatePresence } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BookOpen } from 'lucide-react';
import { EVT_GUIDE_TOGGLE } from '@/layouts/parts/Header';

const SESSION_KEY = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

const ADMIN_ROLES    = ['admin'];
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
  const canAdmin    = ADMIN_ROLES.includes(role);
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
    background: 'transparent',
  };

  function handleMouseEnter(e: React.MouseEvent<HTMLButtonElement>) {
    e.currentTarget.style.background = 'hsl(var(--primary) / 0.1)';
  }
  function handleMouseLeave(e: React.MouseEvent<HTMLButtonElement>) {
    e.currentTarget.style.background = 'transparent';
  }

  return (
    <motion.div
      className="relative z-10 w-full max-w-5xl mx-auto px-4 py-10 flex flex-col gap-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' as const }}
    >
      {/* Top bar — controls only */}
      <div className="flex flex-wrap items-center justify-end gap-3">

        {/* Right-side controls */}
        <div className="flex items-center gap-2 flex-wrap">

          {/* Visitor Guide — amber */}
          {isLoggedIn && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE))}
              className="flex items-center gap-1.5 text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={{
                border: '1px solid hsl(var(--portal-status-amber) / 0.45)',
                color: 'hsl(var(--portal-status-amber))',
                background: 'hsl(var(--portal-status-amber) / 0.08)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.18)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.08)';
              }}
            >
              <BookOpen size={11} strokeWidth={2} />
              Visitor Guide
            </button>
          )}
          {/* Admin */}
          {isLoggedIn && (
            <button
              type="button"
              onClick={handleAdmin}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={btnBase}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              ⚙ Admin
            </button>
          )}

          {/* Product Planning */}
          {isLoggedIn && (
            <button
              type="button"
              onClick={handlePlanning}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={btnBase}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              ⚙ Product Planning
            </button>
          )}

          {/* Lock Session */}
          <button
            type="button"
            onClick={onLock}
            className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
            style={{
              border: '1px solid hsl(var(--destructive) / 0.5)',
              color: 'hsl(var(--destructive))',
              background: 'transparent',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.08)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            ⎋ Lock Session
          </button>
        </div>
      </div>

      {/* Access Denied toast */}
      <AnimatePresence>
        {deniedMsg && (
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
              color: 'hsl(var(--destructive))',
            }}
          >
            ⛔ {deniedMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Divider */}
      <div className="h-px w-full" style={{ background: 'hsl(var(--primary) / 0.2)' }} />

      {/* Section title — centered, above KPIs */}
      <p
        className="text-center text-[13px] tracking-[0.25em] uppercase font-mono"
        style={{ color: 'hsl(var(--muted-foreground))' }}
      >
        Operations Workspace
      </p>

      {/* Page-supplied content (metrics, grid, footer) */}
      {children}
    </motion.div>
  );
}
