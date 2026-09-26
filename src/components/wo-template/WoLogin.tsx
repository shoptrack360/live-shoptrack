/**
 * WoLogin — standalone login gate for the /wo-template page.
 * Roles allowed: admin | qa | tech | inspector | manufacturing_engineer
 */
import { useState } from 'react';
import type { WoSession } from './types';

const ALLOWED_ROLES = ['admin', 'qa', 'tech', 'inspector', 'manufacturing_engineer'];

interface Props {
  onLogin: (session: WoSession) => void;
}

export default function WoLogin({ onLogin }: Props) {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: passcode.trim(), module: 'wo_template' }),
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
        username: username.trim(),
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
            alt="ShopTrack 360"
            className="h-8 w-auto object-contain"
          />
          <span
            className="text-sm font-semibold tracking-wide"
            style={{ color: 'hsl(var(--muted-foreground))', fontFamily: 'var(--font-heading)' }}
          >
            WO Planner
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
          ← Back to Workspace
        </a>
      </div>

      {/* Login card */}
      <form
        onSubmit={e => void handleSubmit(e)}
        className="w-full max-w-sm rounded-xl p-8 flex flex-col gap-5"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.25)' }}
      >
        <div className="text-center mb-2">
          <h1
            className="text-xl font-bold mb-1"
            style={{ fontFamily: 'var(--font-heading)', color: 'hsl(var(--foreground))' }}
          >
            WO Planner
          </h1>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Inspector · Mfg Engineer · Tech · QA · Admin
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
    </div>
  );
}
