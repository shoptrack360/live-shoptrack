import { Link, useLocation } from 'react-router';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BookOpen, ChevronDown,
  Zap, ShieldCheck, ClipboardList, FileWarning,
  Package, Truck, Clock, CheckSquare, ScanSearch,
} from 'lucide-react';

const SESSION_KEY      = 'lst_portal_user';
const SESSION_ROLE_KEY = 'lst_portal_role';

export const EVT_GUIDE_TOGGLE  = 'lst:guide-toggle';
export const EVT_REPORT_SELECT = 'lst:report-select';

const REPORT_SHORTCUTS = [
  { id: 'task-timesheet',  label: 'Task Sheet',     Icon: Zap },
  { id: 'qa-task',         label: 'QA Task',        Icon: ShieldCheck },
  { id: 'qa-ncr',          label: 'QA NCR',         Icon: ClipboardList },
  { id: 'ncr-log',         label: 'NCR Log',        Icon: FileWarning },
  { id: 'inventory',       label: 'Inventory',      Icon: Package },
  { id: 'rec-ncr',         label: 'Rec NCR',        Icon: Truck },
  { id: 'actual-hours',    label: 'Actual Hrs',     Icon: Clock },
  { id: 'qa-approvals',    label: 'QA Approvals',   Icon: CheckSquare },
  { id: 'rec-inspection',  label: 'Rec Inspection', Icon: ScanSearch },
] as const;

export default function Header() {
  const location = useLocation();
  const [role, setRole]             = useState<string>('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const reportsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRole(sessionStorage.getItem(SESSION_ROLE_KEY) ?? '');
    setIsLoggedIn(!!sessionStorage.getItem(SESSION_KEY));
  }, [location.pathname]);

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (reportsRef.current && !reportsRef.current.contains(e.target as Node)) {
        setReportsOpen(false);
      }
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const canSeeAdmin = isLoggedIn && (role === 'admin' || role === 'planner');
  const isHome      = location.pathname === '/';

  function fireGuideToggle() {
    window.dispatchEvent(new CustomEvent(EVT_GUIDE_TOGGLE));
  }

  function fireReportSelect(id: string) {
    setReportsOpen(false);
    window.dispatchEvent(new CustomEvent(EVT_REPORT_SELECT, { detail: { id } }));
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

        {/* ── Centre: Report shortcuts (logged-in, home page) ── */}
        {isLoggedIn && isHome && (
          <div className="flex-1 flex items-center justify-center min-w-0 overflow-hidden">

            {/* Desktop: scrollable pill row */}
            <div className="hidden lg:flex items-center gap-1 overflow-x-auto px-1" style={{ scrollbarWidth: 'none' }}>
              {REPORT_SHORTCUTS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => fireReportSelect(id)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.08em] uppercase whitespace-nowrap transition-all duration-150 shrink-0"
                  style={{
                    background: 'hsl(var(--primary) / 0.06)',
                    border: '1px solid hsl(var(--primary) / 0.2)',
                    color: 'hsl(var(--primary) / 0.65)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'hsl(var(--primary) / 0.14)';
                    e.currentTarget.style.color = 'hsl(var(--primary))';
                    e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'hsl(var(--primary) / 0.06)';
                    e.currentTarget.style.color = 'hsl(var(--primary) / 0.65)';
                    e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)';
                  }}
                >
                  <Icon size={11} strokeWidth={2} className="shrink-0" />
                  {label}
                </button>
              ))}
            </div>

            {/* Mobile/tablet: dropdown */}
            <div className="lg:hidden relative" ref={reportsRef}>
              <button
                type="button"
                onClick={() => setReportsOpen((o) => !o)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150"
                style={{
                  background: 'hsl(var(--primary) / 0.08)',
                  border: '1px solid hsl(var(--primary) / 0.3)',
                  color: 'hsl(var(--primary))',
                }}
              >
                Reports
                <ChevronDown
                  size={11}
                  style={{
                    transform: reportsOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.15s',
                  }}
                />
              </button>

              <AnimatePresence>
                {reportsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -4, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.97 }}
                    transition={{ duration: 0.15, ease: 'easeOut' as const }}
                    className="absolute left-0 top-full mt-1 z-50 rounded-sm overflow-hidden"
                    style={{
                      background: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--primary) / 0.3)',
                      minWidth: '180px',
                      boxShadow: '0 8px 24px hsl(var(--background) / 0.8)',
                    }}
                  >
                    {REPORT_SHORTCUTS.map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => fireReportSelect(id)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-[10px] font-mono font-semibold tracking-[0.06em] uppercase transition-colors duration-100"
                        style={{ color: 'hsl(var(--primary) / 0.7)' }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)';
                          e.currentTarget.style.color = 'hsl(var(--primary))';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                          e.currentTarget.style.color = 'hsl(var(--primary) / 0.7)';
                        }}
                      >
                        <Icon size={12} strokeWidth={2} className="shrink-0" />
                        {label}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}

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
