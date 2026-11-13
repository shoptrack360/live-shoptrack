/**
 * usePasskey
 *
 * Handles WebAuthn passkey registration and authentication flows.
 * Uses @simplewebauthn/browser for the browser-side ceremony.
 *
 * Registration: requires a valid portal session token (user already logged in).
 * Authentication: requires only a username (pre-login flow).
 */
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';

const SESSION_TOKEN_KEY = 'lst_portal_token';

// ── Registration (called from workspace, after login) ─────────────────────────

export async function registerPasskey(): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!token) return { ok: false, error: 'Not logged in' };

    // 1. Get options from server
    const optRes = await fetch('/api/portal/passkey/register-options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
    if (!optRes.ok) {
      const d = await optRes.json() as { message?: string };
      return { ok: false, error: d.message ?? 'Failed to start registration' };
    }
    const options = await optRes.json();

    // 2. Browser ceremony (triggers Face ID / Touch ID / platform authenticator)
    const attResp = await startRegistration({ optionsJSON: options });

    // 3. Verify with server
    const verRes = await fetch('/api/portal/passkey/register-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(attResp),
    });
    if (!verRes.ok) {
      const d = await verRes.json() as { message?: string };
      return { ok: false, error: d.message ?? 'Verification failed' };
    }

    return { ok: true };
  } catch (err) {
    if (err instanceof Error && err.name === 'NotAllowedError') {
      return { ok: false, error: 'Biometric prompt was dismissed or denied.' };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Authentication (called from login screen) ─────────────────────────────────

export async function authenticateWithPasskey(username: string): Promise<{
  ok: boolean;
  username?: string;
  role?: string;
  token?: string;
  stampNumber?: string | null;
  error?: string;
}> {
  try {
    // 1. Get options from server
    const optRes = await fetch('/api/portal/passkey/auth-options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });
    if (!optRes.ok) {
      const d = await optRes.json() as { error?: string; message?: string };
      if (d.error === 'NO_PASSKEY') return { ok: false, error: 'NO_PASSKEY' };
      return { ok: false, error: d.message ?? 'Failed to start authentication' };
    }
    const options = await optRes.json();

    // 2. Browser ceremony
    const assertResp = await startAuthentication({ optionsJSON: options });

    // 3. Verify with server
    const verRes = await fetch('/api/portal/passkey/auth-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, response: assertResp }),
    });
    const data = await verRes.json() as { ok?: boolean; username?: string; role?: string; token?: string; stampNumber?: string | null; message?: string };
    if (!verRes.ok || !data.ok) {
      return { ok: false, error: data.message ?? 'Biometric verification failed' };
    }

    return { ok: true, username: data.username, role: data.role, token: data.token, stampNumber: data.stampNumber ?? null };
  } catch (err) {
    if (err instanceof Error && err.name === 'NotAllowedError') {
      return { ok: false, error: 'Biometric prompt was dismissed or denied.' };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Check if a passkey is registered for a username ───────────────────────────
// Uses a dedicated endpoint that does NOT generate a challenge, so it is safe
// to call on every keystroke without interfering with the auth-options challenge.

export async function checkPasskeyExists(username: string): Promise<boolean> {
  if (!username.trim()) return false;
  try {
    const res = await fetch('/api/portal/passkey/check-exists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });
    if (!res.ok) return false;
    const data = await res.json() as { exists?: boolean };
    return data.exists === true;
  } catch {
    return false;
  }
}
