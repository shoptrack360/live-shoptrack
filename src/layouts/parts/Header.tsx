import { Link, useLocation } from 'react-router';
import { useState, useEffect } from 'react';

const SESSION_KEY      = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

/**
 * Live-ShopTrack portal header.
 * Shows an ⚙ Admin shortcut button when the logged-in user has role
 * 'admin' or 'planner'. Reads sessionStorage so it stays in sync with
 * the portal login/lock cycle without any prop drilling.
 */
export default function Header() {
  const location = useLocation();

  // Re-read sessionStorage on every route change so the button appears /
  // disappears immediately after login or lock without a full page reload.
  const [role, setRole] = useState<string>('');

  useEffect(() => {
    const stored = sessionStorage.getItem(SESSION_ROLE_KEY) ?? '';
    setRole(stored);
  }, [location.pathname]);

  const isLoggedIn   = !!sessionStorage.getItem(SESSION_KEY);
  const canSeeAdmin  = isLoggedIn && (role === 'admin' || role === 'planner');

  // The portal manages its own full-screen layout — hide the shared header
  // on the login/workspace page so it doesn't double-stack with the portal UI.
  if (location.pathname === '/') return null;

  return (
    <header
      className="sticky top-0 z-50 border-b"
      style={{
        background: 'hsl(var(--background) / 0.92)',
        backdropFilter: 'blur(8px)',
        borderColor: 'hsl(var(--primary) / 0.18)',
      }}
    >
      <div className="flex h-12 items-center justify-between px-4 gap-4">
        {/* Brand */}
        <Link
          to="/"
          className="text-xs font-bold tracking-[0.18em] uppercase font-mono whitespace-nowrap"
          style={{ color: 'hsl(var(--primary))' }}
        >
          ⚡ Live-ShopTrack
        </Link>

        {/* Right side */}
        <div className="flex items-center gap-3">
          {canSeeAdmin && (
            <Link
              to="/admin"
              className="px-3 py-1.5 rounded text-xs font-bold tracking-wider uppercase font-mono transition-all"
              style={{
                background: 'hsl(var(--primary) / 0.12)',
                color: 'hsl(var(--primary))',
                border: '1px solid hsl(var(--primary) / 0.35)',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--primary) / 0.22)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--primary) / 0.12)';
              }}
            >
              ⚙ Admin
            </Link>
          )}

          <Link
            to="/"
            className="text-xs font-mono tracking-wider transition-opacity hover:opacity-70"
            style={{ color: 'hsl(var(--muted-foreground))' }}
          >
            ← Portal
          </Link>
        </div>
      </div>
    </header>
  );
}
