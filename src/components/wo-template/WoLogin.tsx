/**
 * WoLogin — login gate for the /wo-template page.
 * Uniform design: matches every other module gate exactly.
 * Two fields: username (blank, editable) + passcode (blank, editable).
 * No pre-fill. No read-only fields. No exceptions.
 *
 * Roles allowed: inspector · mfg_engineer · tech · qa · planner · p_planning
 *                admin · system · owner
 */
import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router';
import type { WoSession } from './types';

const ALLOWED_ROLES = [
  'admin', 'system', 'owner',
  'qa', 'tech', 'inspector', 'mfg_engineer',
  'planner', 'p_planning',
];

interface Props {
  onLogin: (session: WoSession) => void;
}

export default function WoLogin({ onLogin }: Props) {
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error,    setError]    = useState('');
  const [loading,  setLoading]  = useState(false);
  const [shaking,  setShaking]  = useState(false);

  const usernameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = setTimeout(() => usernameRef.current?.focus(), 50);
    return () => clearTimeout(id);
  }, []);

  function shake() {
    setShaking(true);
    setTimeout(() => setShaking(false), 500);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !passcode.trim()) {
      setError('Enter your username and passcode');
      shake();
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          passcode: passcode.trim(),
          module: 'wo_template',
        }),
      });
      const data = await res.json() as {
        ok?: boolean;
        role?: string;
        stampNumber?: string | null;
        error?: string;
        message?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.message ?? data.error ?? 'Invalid credentials');
        setPasscode('');
        shake();
        setLoading(false);
        return;
      }

      const role = (data.role ?? '').toLowerCase();
      if (!ALLOWED_ROLES.includes(role)) {
        setError('Access denied for your role');
        setPasscode('');
        shake();
        setLoading(false);
        return;
      }

      onLogin({
        username: username.trim().toLowerCase(),
        role,
        stampNumber: data.stampNumber ?? undefined,
      });
    } catch {
      setError('Network error — please try again');
      shake();
      setLoading(false);
    }
  }

  function onFocus(e: React.FocusEvent<HTMLInputElement>) {
    e.currentTarget.style.border     = '1px solid hsl(var(--primary))';
    e.currentTarget.style.boxShadow  = '0 0 0 2px hsl(var(--primary) / 0.2)';
  }
  function onBlur(e: React.FocusEvent<HTMLInputElement>) {
    e.currentTarget.style.border     = '1px solid hsl(var(--primary) / 0.3)';
    e.currentTarget.style.boxShadow  = 'none';
  }

  const inputClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';
  const inputStyle = {
    background: 'hsl(var(--background))',
    border:     '1px solid hsl(var(--primary) / 0.3)',
    color:      'hsl(var(--foreground))',
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      style={{ background: 'hsl(var(--background))' }}
    >
      <style>{`
        @keyframes shake {
          0%,100%{transform:translateX(0)}
          20%{transform:translateX(-6px)}
          40%{transform:translateX(6px)}
          60%{transform:translateX(-4px)}
          80%{transform:translateX(4px)}
        }
      `}</style>

      <div className="w-full max-w-sm">
        <div
          className="relative rounded-sm p-8"
          style={{
            background:  'hsl(var(--card))',
            border:      '1px solid hsl(var(--primary) / 0.2)',
            animation:   shaking ? 'shake 0.4s ease' : 'none',
          }}
        >
          {/* Reticle corners */}
          {(['tl','tr','bl','br'] as const).map(c => {
            const cls = c === 'tl' ? 'top-0 left-0 border-t-2 border-l-2'
                      : c === 'tr' ? 'top-0 right-0 border-t-2 border-r-2'
                      : c === 'bl' ? 'bottom-0 left-0 border-b-2 border-l-2'
                      :              'bottom-0 right-0 border-b-2 border-r-2';
            return <span key={c} className={`absolute w-4 h-4 ${cls}`} style={{ borderColor: 'hsl(var(--primary))' }} />;
          })}

          {/* ← Workspace */}
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="flex items-center gap-1.5 mb-5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Workspace
          </button>

          {/* Step indicator: PORTAL ✓ → MODULE 2 */}
          <div className="flex items-center gap-2 mb-6">
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold"
                style={{ background: 'hsl(var(--portal-status-green))', color: 'hsl(var(--primary-foreground))' }}>✓</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>PORTAL</span>
            </div>
            <div className="flex-1 h-px" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold"
                style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>2</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>MODULE</span>
            </div>
          </div>

          {/* Icon + title */}
          <div className="flex flex-col items-center gap-2 mb-7">
            <div className="w-10 h-10 rounded-sm flex items-center justify-center mb-1"
              style={{ background: 'hsl(var(--primary) / 0.12)', border: '1px solid hsl(var(--primary) / 0.3)' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </div>
            <h1 className="text-base font-semibold text-center" style={{ color: 'hsl(var(--foreground))' }}>
              WO Planning
            </h1>
            <p className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Inspector · Mfg Engineer · Tech · QA · Planner · Admin
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {/* Username */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                Username
              </label>
              <input
                ref={usernameRef}
                type="text"
                value={username}
                onChange={e => { setUsername(e.target.value); setError(''); }}
                onFocus={onFocus}
                onBlur={onBlur}
                placeholder="Username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className={inputClass}
                style={inputStyle}
              />
            </div>

            {/* Passcode */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
                Module Passcode
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={passcode}
                onChange={e => { setPasscode(e.target.value); setError(''); }}
                onFocus={onFocus}
                onBlur={onBlur}
                placeholder="000000"
                autoComplete="new-password"
                className={inputClass}
                style={inputStyle}
              />
            </div>

            {error && (
              <p className="text-xs font-mono py-2 px-3 rounded-sm"
                style={{
                  color:      'hsl(var(--portal-status-red))',
                  background: 'hsl(var(--portal-status-red) / 0.08)',
                  border:     '1px solid hsl(var(--portal-status-red) / 0.2)',
                }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150 mt-1"
              style={{
                background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))',
                color:      'hsl(var(--primary-foreground))',
                border:     'none',
                cursor:     loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? 'Verifying…' : 'Enter Module'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
