/**
 * WoLogin — standalone login gate for the /wo-template page.
 * Roles allowed: all shop roles + planner + bypass roles (admin, system, owner)
 *
 * Visual style matches ModuleLoginGate: dark card, rounded-sm, reticle corners,
 * mono font labels, step indicator. Username pre-filled from portal session.
 */
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import type { WoSession } from './types';

// All shop roles plus planner roles and the three bypass roles.
// Note: DB stores 'mfg_engineer' not 'manufacturing_engineer'.
const ALLOWED_ROLES = ['admin', 'system', 'owner', 'qa', 'tech', 'inspector', 'mfg_engineer', 'planner', 'p_planning'];

interface Props {
  onLogin: (session: WoSession) => void;
}

// ── Shared style helpers (mirrors ModuleLoginGate) ────────────────────────────

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return (
    <span
      className={`absolute w-4 h-4 ${pos[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }}
    />
  );
}

function onInputFocus(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onInputBlur(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}

const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

// ── WO Planning icon ───────────────────────────────────────────────────────────

function WoPlannerIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function WoLogin({ onLogin }: Props) {
  const navigate = useNavigate();
  // Pre-fill username from portal session — read-only, same as ModuleLoginGate
  const portalUser = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_user') ?? '').toLowerCase() : '';
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const passcodeRef = useRef<HTMLInputElement>(null);

  // Defer focus by one frame to avoid OS-level grayed/disabled visual glitch
  useEffect(() => {
    const id = setTimeout(() => passcodeRef.current?.focus(), 50);
    return () => clearTimeout(id);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: portalUser.trim(), passcode: passcode.trim(), module: 'wo_template' }),
      });
      const data = await res.json() as { ok?: boolean; role?: string; stampNumber?: string | null; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Invalid credentials');
        setLoading(false);
        return;
      }
      if (!ALLOWED_ROLES.includes(data.role ?? '')) {
        setError('Access denied for your role');
        setLoading(false);
        return;
      }
      onLogin({
        username: portalUser.trim(),
        role: data.role ?? 'tech',
        stampNumber: data.stampNumber ?? undefined,
      });
    } catch {
      setError('Network error — please try again');
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      style={{ background: 'hsl(var(--background))' }}
    >
      <div className="w-full max-w-sm">
        <div
          className="relative rounded-sm p-8"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}
        >
          <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />

          {/* Back to workspace */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 mb-5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            Workspace
          </button>

          {/* Step indicator */}
          <div className="flex items-center gap-2 mb-6">
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'hsl(var(--portal-status-green))', color: 'hsl(var(--pure-white))' }}>✓</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>PORTAL</span>
            </div>
            <div className="flex-1 h-px" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>2</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>MODULE</span>
            </div>
          </div>

          {/* Icon + title */}
          <div className="flex flex-col items-center gap-2 mb-7">
            <div className="w-10 h-10 rounded-sm flex items-center justify-center mb-1" style={{ background: 'hsl(var(--primary) / 0.12)', border: '1px solid hsl(var(--primary) / 0.3)' }}>
              <WoPlannerIcon />
            </div>
            <h1 className="text-base font-semibold tracking-wide text-center" style={{ color: 'hsl(var(--foreground))' }}>
              WO Planning
            </h1>
            <p className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Inspector · Mfg Engineer · Tech · QA · Planner · Admin
            </p>
          </div>

          <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-4">
            {/* Username — pre-filled from portal, read-only */}
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Username</label>
              <input
                type="text"
                value={portalUser}
                readOnly
                className={fieldClass}
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))', opacity: 0.65, cursor: 'not-allowed' }}
              />
            </div>

            {/* Passcode — visible numeric, matching ModuleLoginGate */}
            <div className="flex flex-col gap-1.5">
              <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>Module Passcode</label>
              <input
                ref={passcodeRef}
                type="text"
                inputMode="numeric"
                value={passcode}
                onChange={e => setPasscode(e.target.value)}
                placeholder="000000"
                className={fieldClass}
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={onInputFocus}
                onBlur={onInputBlur}
                autoComplete="new-password"
              />
            </div>

            {error && (
              <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150"
              style={{ background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >
              {loading ? 'Verifying…' : 'Enter Module'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
