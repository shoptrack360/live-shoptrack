/**
 * NcrLogin — standalone login gate for the /ncr page.
 * Only inspector | manufacturing_engineer | mrb_engineer | qa | admin may enter.
 */
import { useState } from 'react';
import type { NcrSession } from './types';

interface Props {
  onLogin: (session: NcrSession) => void;
}

export default function NcrLogin({ onLogin }: Props) {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/ncr/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: passcode.trim() }),
      });
      const data = await res.json() as { ok?: boolean; username?: string; role?: string; stampNumber?: string | null; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Invalid credentials');
        setLoading(false);
        return;
      }
      onLogin({
        username: data.username!,
        role: data.role as NcrSession['role'],
        stampNumber: data.stampNumber ?? null,
      });
    } catch {
      setError('Network error — please try again');
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center"
      style={{ background: 'hsl(var(--background))' }}
    >
      {/* Header bar */}
      <div
        className="w-full flex items-center justify-between px-6 py-3 fixed top-0 left-0 z-10"
        style={{ background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border) / 0.3)' }}
      >
        <div className="flex items-center gap-3">
          <img
            src="/airo-assets/images/logo/horizontal"
            alt="Live-ShopTrack"
            className="h-8 w-auto object-contain"
          />
          <span
            className="text-sm font-semibold tracking-wide"
            style={{ color: 'hsl(var(--muted-foreground))', fontFamily: 'var(--font-heading)' }}
          >
            NCR Module
          </span>
        </div>
        <a
          href="/"
          className="text-xs px-3 py-1.5 rounded font-semibold flex items-center gap-1.5"
          style={{
            color: 'hsl(var(--primary))',
            border: '1px solid hsl(var(--primary) / 0.4)',
            background: 'hsl(var(--primary) / 0.07)',
          }}
        >
          ← Back to Portal
        </a>
      </div>

      {/* Login card */}
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl p-8 flex flex-col gap-5"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.25)' }}
      >
        <div className="text-center mb-2">
          <h1
            className="text-xl font-bold mb-1"
            style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
          >
            NCR Workflow
          </h1>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Inspector · Mfg Engineer · MRB Engineer · QA
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Username
          </label>
          <input
            type="text"
            autoComplete="username"
            value={username}
            onChange={e => setUsername(e.target.value)}
            required
            className="rounded px-3 py-2 text-sm outline-none"
            style={{
              background: 'hsl(var(--background))',
              border: '1px solid hsl(var(--border) / 0.4)',
              color: 'hsl(var(--foreground))',
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Passcode
          </label>
          <input
            type="password"
            autoComplete="current-password"
            value={passcode}
            onChange={e => setPasscode(e.target.value)}
            required
            className="rounded px-3 py-2 text-sm outline-none"
            style={{
              background: 'hsl(var(--background))',
              border: '1px solid hsl(var(--border) / 0.4)',
              color: 'hsl(var(--foreground))',
            }}
          />
        </div>

        {error && (
          <p className="text-xs text-center" style={{ color: 'hsl(var(--destructive))' }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="rounded py-2 text-sm font-semibold transition-opacity"
          style={{
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
            opacity: loading ? 0.6 : 1,
          }}
        >
          {loading ? 'Signing in…' : 'Sign In'}
        </button>
      </form>

      {/* Standalone portal return — clearly separated from the login card */}
      <div className="mt-4 flex flex-col items-center gap-1">
        <div className="text-xs mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Not here for NCR?
        </div>
        <a
          href="/"
          className="text-sm px-5 py-2 rounded-lg font-semibold flex items-center gap-2"
          style={{
            background: 'hsl(var(--card))',
            color: 'hsl(var(--foreground))',
            border: '1px solid hsl(var(--border) / 0.4)',
          }}
        >
          ← Back to Portal
        </a>
      </div>
    </div>
  );
}
