/**
 * /planning — Product Planning Module
 *
 * Standalone page with its own planner/admin login gate.
 * Session persisted in sessionStorage under lst_planning_planner.
 * Completely independent from /admin.
 */
import { useState } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { planning } from 'virtual:content';

const SESSION_KEY = 'lst_planning_planner';

// ── Shared styles ──────────────────────────────────────────────────────────────
const fieldClass = 'w-full px-4 py-3 rounded text-sm font-mono border outline-none bg-transparent transition-all';

// ── Login Gate ─────────────────────────────────────────────────────────────────
function PlannerGate({ onUnlock }: { onUnlock: (username: string) => void }) {
  const [username, setUsername] = useState('');
  const [pin, setPin]           = useState('');
  const [err, setErr]           = useState('');
  const [loading, setLoading]   = useState(false);
  const [shaking, setShaking]   = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !pin.trim()) { setErr('Enter your username and passcode'); return; }
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/admin/planner-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: pin.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onUnlock(data.username);
      } else {
        setErr(data.error || 'Invalid credentials');
        setShaking(true);
        setPin('');
        setTimeout(() => setShaking(false), 500);
      }
    } catch {
      setErr('Connection error — try again');
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden" style={{ background: 'hsl(var(--background))' }}>
      {/* Background grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />

      <div
        className="relative z-10 rounded-lg border p-8 w-full max-w-sm mx-4"
        style={{
          background: 'hsl(var(--card))',
          borderColor: 'hsl(var(--primary) / 0.35)',
          boxShadow: '0 0 40px hsl(var(--primary) / 0.12)',
          animation: shaking ? 'shake 0.4s ease' : 'none',
        }}
      >
        {/* Corner reticles */}
        <span className="absolute top-0 left-0 w-4 h-4 border-t border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute top-0 right-0 w-4 h-4 border-t border-r" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 left-0 w-4 h-4 border-b border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 right-0 w-4 h-4 border-b border-r" style={{ borderColor: 'hsl(var(--primary))' }} />

        <div className="text-center mb-6">
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Authorization Required
          </p>
          <h1 className="text-base font-bold tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            {planning.gateTitle}
          </h1>
          <p className="text-[10px] font-mono mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {planning.gateSubtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="text"
            placeholder="Username"
            value={username}
            onChange={e => { setUsername(e.target.value); setErr(''); }}
            className={fieldClass}
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoFocus
            autoComplete="off"
          />
          <input
            type="password"
            inputMode="numeric"
            placeholder="Passcode"
            value={pin}
            onChange={e => { setPin(e.target.value); setErr(''); }}
            className={`${fieldClass} text-center text-lg tracking-[0.5em]`}
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoComplete="current-password"
          />
          {err && (
            <p className="text-xs text-center" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded text-xs font-bold tracking-[0.2em] uppercase font-mono transition-all"
            style={{
              background: loading ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
              color: 'hsl(var(--primary-foreground))',
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? planning.gateVerifying : planning.gateAuthorize}
          </button>
          <a
            href="/"
            onClick={e => { e.preventDefault(); window.history.back(); }}
            className="text-center text-[10px] tracking-widest uppercase font-mono transition-opacity hover:opacity-70"
            style={{ color: 'hsl(var(--muted-foreground))' }}
          >
            {planning.gateBack}
          </a>
        </form>
      </div>
      <style>{`@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }`}</style>
    </div>
  );
}

// ── Planning Workspace ─────────────────────────────────────────────────────────
function PlanningWorkspace({ planner, onLock }: { planner: string; onLock: () => void }) {
  return (
    <div className="min-h-screen relative" style={{ background: 'hsl(var(--background))' }}>
      {/* Background grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative z-10 w-full max-w-5xl mx-auto px-4 py-10 flex flex-col gap-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <p className="text-[10px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {planning.moduleLabel}
            </p>
            <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--primary) / 0.7)' }}>
              Signed in as <span style={{ color: 'hsl(var(--primary))' }}>{planner}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/"
              onClick={e => { e.preventDefault(); window.history.back(); }}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--muted-foreground))' }}
            >
              {planning.backToPortal}
            </a>
            <button
              type="button"
              onClick={onLock}
              className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
              style={{ border: '1px solid hsl(var(--destructive) / 0.5)', color: 'hsl(var(--destructive))', background: 'transparent' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.08)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
            >
              {planning.lockSession}
            </button>
          </div>
        </div>

        {/* Divider */}
        <div className="h-px w-full" style={{ background: 'hsl(var(--primary) / 0.2)' }} />

        {/* Placeholder — expand with planning tools */}
        <div
          className="rounded-lg border p-8 text-center"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--card))' }}
        >
          <p className="text-xs font-mono tracking-widest uppercase mb-2" style={{ color: 'hsl(var(--primary))' }}>
            {planning.workspaceTitle}
          </p>
          <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {planning.workspacePlaceholder}
          </p>
        </div>
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function PlanningPage() {
  const [planner, setPlanner] = useState<string | null>(
    () => sessionStorage.getItem(SESSION_KEY)
  );

  function handleUnlock(username: string) {
    sessionStorage.setItem(SESSION_KEY, username);
    setPlanner(username);
  }

  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    setPlanner(null);
  }

  return (
    <>
      <Helmet>
        <title>{planning.seoTitle}</title>
        <meta name="description" content="Product Planning module — authorized personnel only." />
        <link rel="canonical" href="https://live-shoptrack.com/planning" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {planner
        ? <PlanningWorkspace planner={planner} onLock={handleLock} />
        : <PlannerGate onUnlock={handleUnlock} />
      }
    </>
  );
}
