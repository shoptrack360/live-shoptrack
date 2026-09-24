/**
 * portal-sessions.ts
 *
 * In-memory portal session store.
 * Issues a 256-bit random token on successful portal login.
 * Tokens expire after 8 hours and are auto-pruned on each issuance.
 *
 * Usage:
 *   import { issuePortalToken, validatePortalToken } from '../lib/portal-sessions.js';
 *
 *   // On login success:
 *   const token = issuePortalToken(tenantId, username, role);
 *
 *   // In protected handlers:
 *   const session = validatePortalToken(req.headers['x-portal-token']);
 *   if (!session) return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED' });
 */

import { randomBytes } from 'crypto';

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export interface PortalSession {
  tenantId: number;
  username: string;
  role: string;
  expiresAt: number;
}

const sessions = new Map<string, PortalSession>();

function prune(): void {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (now > session.expiresAt) sessions.delete(token);
  }
}

export function issuePortalToken(tenantId: number, username: string, role: string): string {
  prune();
  const token = randomBytes(32).toString('hex');
  sessions.set(token, {
    tenantId,
    username,
    role,
    expiresAt: Date.now() + TOKEN_TTL_MS,
  });
  return token;
}

export function validatePortalToken(raw: unknown): PortalSession | null {
  if (typeof raw !== 'string' || !raw) return null;
  const session = sessions.get(raw);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(raw);
    return null;
  }
  return session;
}

export function revokePortalToken(token: string): void {
  sessions.delete(token);
}
