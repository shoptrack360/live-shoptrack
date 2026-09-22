import { Link, useLocation } from 'react-router';
import { useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';

const SESSION_KEY      = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

export const EVT_GUIDE_TOGGLE  = 'lst:guide-toggle';
export const EVT_REPORT_SELECT = 'lst:report-select';
export const EVT_SESSION_CHANGE = 'lst:session-change';

function readSession() {
  return {
    isLoggedIn: !!sessionStorage.getItem(SESSION_KEY),
    role: sessionStorage.getItem(SESSION_ROLE_KEY) ?? '',
  };
}

export default function Header() {
  const location = useLocation();

  // Initialise directly from sessionStorage so the button is visible
  // immediately on hydration if the user is already logged in.
  const [session, setSession] = useState(readSession);

  // Re-read whenever the user logs in/out (event) or navigates (pathname).
  useEffect(() => {
    setSession(readSession());
  }, [location.pathname]);

  useEffect(() => {
    function onSessionChange() { setSession(readSession()); }
    window.addEventListener(EVT_SESSION_CHANGE, onSessionChange);
    return () => window.removeEventListener(EVT_SESSION_CHANGE, onSessionChange);
  }, []);

  const { isLoggedIn, role } = session;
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
                e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.22)';
                e.currentTarget.style.borderColor = 'hsl(var(--portal-status-amber) / 0.7)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'hsl(var(--portal-status-amber) / 0.12)';
                e.currentTarget.style.borderColor = 'hsl(var(--portal-status-amber) / 0.45)';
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
