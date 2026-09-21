import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { useNavigate } from 'react-router';

const SESSION_KEY = 'lst_portal_user';

interface WorkspaceViewProps {
  onLock: () => void;
  children: ReactNode;
}

export default function WorkspaceView({ onLock, children }: WorkspaceViewProps) {
  const navigate = useNavigate();

  // Show Admin button to any authenticated portal user — the /admin panel
  // has its own planner/admin login gate that enforces role access.
  const isLoggedIn = !!sessionStorage.getItem(SESSION_KEY);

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
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          className="text-[10px] tracking-[0.2em] uppercase font-mono"
          style={{ color: 'hsl(var(--muted-foreground))' }}
        >
          Operations Workspace
        </p>

        {/* Right-side controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Admin — visible to all logged-in users; /admin enforces its own login gate */}
          {isLoggedIn && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={btnBase}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              ⚙ Admin
            </button>
          )}

          {/* Product Planning — separate module with its own login gate at /planning */}
          {isLoggedIn && (
            <button
              type="button"
              onClick={() => navigate('/planning')}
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

      {/* Divider */}
      <div className="h-px w-full" style={{ background: 'hsl(var(--primary) / 0.2)' }} />

      {/* Page-supplied content (metrics, grid, footer) */}
      {children}
    </motion.div>
  );
}
