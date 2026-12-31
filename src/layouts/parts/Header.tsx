import { Link, useLocation } from 'react-router';
import { useState, useEffect, useRef } from 'react';
import { BookOpen, House, Bot } from 'lucide-react';
import AiAssistantPanel from '@/components/AiAssistantPanel';
import { useTenantFeatures } from '@/hooks/useTenantFeatures';

const SESSION_KEY      = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

export const EVT_GUIDE_TOGGLE   = 'lst:guide-toggle';
export const EVT_REPORT_SELECT  = 'lst:report-select';
export const EVT_SESSION_CHANGE = 'lst:session-change';

// Overhead monitor pages — AI panel excluded there
const AI_EXCLUDED_PATHS = ['/gdash', '/metrics'];

function readSession() {
  if (typeof window === 'undefined') return { isLoggedIn: false, role: '' };
  return {
    isLoggedIn: !!sessionStorage.getItem(SESSION_KEY),
    role:       sessionStorage.getItem(SESSION_ROLE_KEY) ?? '',
  };
}

export default function Header() {
  const location = useLocation();

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [role, setRole]             = useState('');
  const [aiOpen, setAiOpen]         = useState(false);

  const { aiEnabled } = useTenantFeatures();

  // Always-current sync ref — avoids stale-closure in the event listener.
  const syncRef = useRef<() => void>(() => {});
  syncRef.current = () => {
    const s = readSession();
    setIsLoggedIn(s.isLoggedIn);
    setRole(s.role);
  };

  // Read sessionStorage on first client mount.
  useEffect(() => {
    syncRef.current();
  }, []);

  // Re-read on every route change.
  useEffect(() => {
    syncRef.current();
  }, [location.pathname]);

  // Listen for login / logout events — listener always calls the latest sync.
  useEffect(() => {
    const handler = () => syncRef.current();
    window.addEventListener(EVT_SESSION_CHANGE, handler);
    return () => window.removeEventListener(EVT_SESSION_CHANGE, handler);
  }, []);

  // Sub-pages manage their own top bar (including ← Portal) — global header only
  // renders on pages that don't have a built-in top bar.
  const SELF_MANAGED = [
    '/', '/timesheet', '/ncr', '/admin', '/planning',
    '/wo-template', '/wo-tracker', '/qa-tracker',
    '/tooling-cert', '/stockroom', '/inventory',
    '/ncr-dashboard', '/employee-training', '/receiving',
  ];
  const isSelfManaged = SELF_MANAGED.includes(location.pathname);

  function fireGuideToggle() {
    window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE));
  }

  // Home page has its own full workspace header — hide the global nav there.
  // Sub-pages also manage their own top bar chrome.
  if (isSelfManaged) return null;

  const isHome    = location.pathname === '/';
  const canSeeAdmin = isLoggedIn && ['admin', 'owner', 'system'].includes(role);
  const showAiBtn   = aiEnabled && isLoggedIn && !AI_EXCLUDED_PATHS.includes(location.pathname);

  return (
    <>
      <AiAssistantPanel open={aiOpen} onClose={() => setAiOpen(false)} />
      <header
        className="sticky top-0 z-50 border-b"
        style={{
          background:     'hsl(var(--background) / 0.94)',
          backdropFilter: 'blur(10px)',
          borderColor:    'hsl(var(--primary) / 0.18)',
        }}
      >
        <div className="flex h-10 items-center justify-between px-4 gap-3">

          {/* ── Brand ── */}
          <Link to="/" className="shrink-0 flex items-center">
            <img
              src={typeof window !== 'undefined' && window.location.hostname.endsWith('.ai') ? '/logo-ai.png' : '/logo.png'}
              alt="ShopTrack 360"
              className="h-8 w-auto object-contain"
            />
          </Link>

          {/* ── Right side ── */}
          <div className="flex items-center gap-2 shrink-0">

            {/* AI Assistant button — visible only when tenant has AI enabled */}
            {showAiBtn && (
              <button
                type="button"
                onClick={() => setAiOpen((v) => !v)}
                title="AI Assistant"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150"
                style={{
                  background: aiOpen
                    ? 'hsl(var(--primary) / 0.22)'
                    : 'hsl(var(--primary) / 0.1)',
                  border: `1px solid hsl(var(--primary) / ${aiOpen ? '0.7' : '0.35'})`,
                  color:  'hsl(var(--primary))',
                }}
                onMouseEnter={(e) => {
                  if (!aiOpen) {
                    (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--primary) / 0.2)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!aiOpen) {
                    (e.currentTarget as HTMLButtonElement).style.background = 'hsl(var(--primary) / 0.1)';
                  }
                }}
              >
                <Bot size={11} strokeWidth={2} className="shrink-0" />
                <span className="hidden sm:inline">AI</span>
              </button>
            )}

            {/* Visitor Guide — home + logged-in only */}
            {isLoggedIn && isHome && (
              <button
                type="button"
                onClick={fireGuideToggle}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase visitor-guide-btn"
                style={{
                  background:  'hsl(var(--visitor-guide-btn) / 0.12)',
                  border:      '1px solid hsl(var(--visitor-guide-btn) / 0.45)',
                  color:       'hsl(var(--visitor-guide-btn-text))',
                  transition:  'background 150ms ease, border-color 150ms ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background  = 'hsl(var(--visitor-guide-btn) / 0.22)';
                  e.currentTarget.style.borderColor = 'hsl(var(--visitor-guide-btn) / 0.7)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background  = 'hsl(var(--visitor-guide-btn) / 0.12)';
                  e.currentTarget.style.borderColor = 'hsl(var(--visitor-guide-btn) / 0.45)';
                }}
              >
                <BookOpen size={11} strokeWidth={2} className="shrink-0" />
                <span className="hidden sm:inline">Visitor Guide</span>
                <span className="sm:hidden">Guide</span>
              </button>
            )}

            {/* Admin shortcut — non-home, admin/owner/system only */}
            {canSeeAdmin && !isHome && (
              <Link
                to="/admin"
                className="px-3 py-1.5 rounded-sm text-[9px] font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150"
                style={{
                  background: 'hsl(var(--primary) / 0.1)',
                  color:      'hsl(var(--primary))',
                  border:     '1px solid hsl(var(--primary) / 0.35)',
                }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--primary) / 0.2)'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--primary) / 0.1)'; }}
              >
                ⚙ Admin
              </Link>
            )}

            {/* Back to workspace — non-home pages */}
            {!isHome && (
              <Link
                to="/"
                aria-label="Back to Workspace"
                className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150 whitespace-nowrap"
                style={{
                  background:   'hsl(var(--portal-status-red) / 0.12)',
                  border:       '1px solid hsl(var(--portal-status-red) / 0.4)',
                  color:        'hsl(var(--portal-status-red))',
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLAnchorElement).style.background  = 'hsl(var(--portal-status-red) / 0.22)';
                  (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--portal-status-red) / 0.7)';
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLAnchorElement).style.background  = 'hsl(var(--portal-status-red) / 0.12)';
                  (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--portal-status-red) / 0.4)';
                }}
              >
                {/* Mobile: house icon only — Desktop: arrow + text */}
                <House size={12} strokeWidth={2.5} className="shrink-0 sm:hidden" />
                <span className="hidden sm:inline">← Workspace</span>
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
