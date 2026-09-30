/**
 * demo-session.ts
 *
 * Client-side demo visitor session management.
 *
 * On workspace load (/), this module:
 *   1. Checks for ?t=<token> in the URL
 *   2. Calls GET /api/demo/verify to validate the token
 *   3. Stores session data in sessionStorage
 *   4. Starts a 30-minute hard countdown timer
 *   5. On expiry (or explicit exit): calls POST /api/demo/cleanup, then
 *      redirects to /explore
 *
 * The lock button in the header calls endDemoSession() directly.
 */

const SESSION_KEY = 'lst_demo_session';
const SESSION_MS  = 30 * 60 * 1000; // 30 minutes

export interface DemoSession {
  token: string;
  tenantId: number;
  role: 'visitor';
  expiresAt: number;
}

let _cleanupTimer: ReturnType<typeof setTimeout> | null = null;

/** Returns the active demo session from sessionStorage, or null. */
export function getDemoSession(): DemoSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as DemoSession;
    if (Date.now() > s.expiresAt) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

/** Returns true if a valid demo session is active. */
export function isDemoSession(): boolean {
  return getDemoSession() !== null;
}

/**
 * Attempts to bootstrap a demo session from the ?t= URL param.
 * Call this once on workspace mount.
 * Returns the session if successful, null otherwise.
 */
export async function bootstrapDemoSession(): Promise<DemoSession | null> {
  // Already have a valid session — don't re-verify
  const existing = getDemoSession();
  if (existing) {
    scheduleHardExpiry(existing);
    return existing;
  }

  const params = new URLSearchParams(window.location.search);
  const token = params.get('t');
  if (!token) return null;

  try {
    const res = await fetch(`/api/demo/verify?t=${encodeURIComponent(token)}`);
    if (!res.ok) return null;

    const data = await res.json() as {
      valid: boolean;
      tenantId: number;
      role: 'visitor';
      expiresAt: number;
    };

    if (!data.valid) return null;

    const session: DemoSession = {
      token,
      tenantId: data.tenantId,
      role: data.role,
      expiresAt: data.expiresAt,
    };

    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));

    // Strip the token from the URL bar (clean UX, no accidental sharing)
    const clean = new URL(window.location.href);
    clean.searchParams.delete('t');
    window.history.replaceState({}, '', clean.toString());

    scheduleHardExpiry(session);
    return session;
  } catch {
    return null;
  }
}

/**
 * Ends the demo session: wipes visitor data, clears storage, redirects to /explore.
 * Called by the lock button and by the hard timer.
 */
export async function endDemoSession(): Promise<void> {
  if (_cleanupTimer !== null) {
    clearTimeout(_cleanupTimer);
    _cleanupTimer = null;
  }

  const session = getDemoSession();
  sessionStorage.removeItem(SESSION_KEY);

  if (session) {
    try {
      await fetch('/api/demo/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: session.token }),
      });
    } catch {
      // Best-effort — don't block the redirect
    }
  }

  window.location.href = '/explore';
}

/** Schedules the hard 30-minute expiry timer. */
function scheduleHardExpiry(session: DemoSession): void {
  if (_cleanupTimer !== null) clearTimeout(_cleanupTimer);

  const remaining = session.expiresAt - Date.now();
  if (remaining <= 0) {
    void endDemoSession();
    return;
  }

  _cleanupTimer = setTimeout(() => {
    void endDemoSession();
  }, remaining);
}

/** Returns ms remaining in the current demo session, or 0. */
export function demoSessionMsRemaining(): number {
  const s = getDemoSession();
  if (!s) return 0;
  return Math.max(0, s.expiresAt - Date.now());
}

/** Returns a formatted MM:SS countdown string. */
export function demoSessionCountdown(): string {
  const ms = demoSessionMsRemaining();
  const totalSec = Math.ceil(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
