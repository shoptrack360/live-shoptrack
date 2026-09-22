import { Link, useLocation } from 'react-router';
import { useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';

const SESSION_KEY      = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

export const EVT_GUIDE_TOGGLE   = 'lst:guide-toggle';
export const EVT_REPORT_SELECT  = 'lst:report-select';
export const EVT_SESSION_CHANGE = 'lst:session-change';

function readSession() {
  if (typeof window === 'undefined') return { isLoggedIn: false, role: '' };
  return {
    isLoggedIn: !!sessionStorage.getItem(SESSION_KEY),
    role: sessionStorage.getItem(SESSION_ROLE_KEY) ?? '',
  };
}

export default function Header() {
  const location = useLocation();

  // Start false on SSR; client useEffect will correct immediately.
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [role, setRole]             = useState('');

  function sync() {
    const s = readSession();
    console.log('[Header] sync →', s);
    setIsLoggedIn(s.isLoggedIn);
    setRole(s.role);
  }

  // On first client mount — read sessionStorage immediately.
  useEffect(() => {
    sync();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync on every navigation (catches back/forward, link clicks).
  useEffect(() => {
    sync();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Re-sync whenever login/logout fires the event.
  useEffect(() => {
    window.addEventListener(EVT_SESSION_CHANGE, sync);
    return () => window.removeEventListener(EVT_SESSION_CHANGE, sync);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canSeeAdmin = isLoggedIn && (role === 'admin' || role === 'planner');
  const isHome      = location.pathname === '/';

  function fireGuideToggle() {
    window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE));
  }

  return (
    <header
      className="sticky top-0 z-50 border-b"
      style={{
        background: 'hsl(var(--background) / 0.94)',
        backdropFilter: 'blur(10px)',
        borderColor: 'hsl(var(--primary) / 0.18)',
      }}
    >
      <div className="flex h-12 items-center justify-between px-4 gap-3">

        {/* ── Brand ── */}
        <Link
          to="/"
          className="text-xs font-bold tracking-[0.18em] uppercase font-mono whitespace-nowrap shrink-0"
          style={{ color: 'hsl(var(--primary))' }}
        >
          ⚡ Live-ShopTrack
        </Link>

        {/* ── Right side ── */}
        <div className="flex items-center gap-2 shrink-0">

          {/* Visitor Guide — amber, home + logged-in only */}
          {isLoggedIn && isHome && (
            <button
              type="button"
              onClick={fireGuideToggle}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150"
              style={{
                background: 'hsl(var(--portal-status-amber) / 0.12)',
                border: '1px solid hsl(var(--portal-status-amber) / 0.45)',
                color: 'hsl(var(--portal-status-amber))',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background   = 'hsl(var(--portal-status-amber) / 0.22)';
                e.currentTarget.style.borderColor  = 'hsl(var(--portal-status-amber) / 0.7)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background   = 'hsl(var(--portal-status-amber) / 0.12)';
                e.currentTarget.style.borderColor  = 'hsl(var(--portal-status-amber) / 0.45)';
              }}
            >
              <BookOpen size={11} strokeWidth={2} className="shrink-0" />
              <span className="hidden sm:inline">Visitor Guide</span>
              <span className="sm:hidden">Guide</span>
            </button>
          )}

          {/* Admin shortcut — non-home pages */}
          {canSeeAdmin && !isHome && (
            <Link
              to="/admin"
              className="px-3 py-1.5 rounded-sm text-[9px] font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150"
              style={{
                background: 'hsl(var(--primary) / 0.1)',
                color: 'hsl(var(--primary))',
                border: '1px solid hsl(var(--primary) / 0.35)',
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--primary) / 0.2)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--primary) / 0.1)'; }}
            >
              ⚙ Admin
            </Link>
          )}

          {/* Back to portal — non-home pages */}
          {!isHome && (
            <Link
              to="/"
              className="text-[9px] font-mono tracking-wider transition-opacity hover:opacity-70 whitespace-nowrap"
              style={{ color: 'hsl(var(--muted-foreground))' }}
            >
              ← Portal
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
