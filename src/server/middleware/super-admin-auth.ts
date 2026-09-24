/**
 * src/server/middleware/super-admin-auth.ts
 *
 * Server-side guard for all /api/tenant-admin/* data endpoints.
 *
 * The tenant-admin auth flow works in two steps:
 *   1. POST /api/tenant-admin/auth  — validates credentials, returns { ok, token }
 *   2. All other tenant-admin routes — require that token in Authorization: Bearer <token>
 *
 * Tokens are short-lived (4 hours), stored in a server-side in-memory map,
 * and bound to the username that created them. This is stateful but appropriate
 * for a low-volume super-admin portal that runs in a single process.
 *
 * The token is a cryptographically random 32-byte hex string (256 bits).
 */

import { randomBytes } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getSecret } from '#airo/secrets';

// ── Token store ───────────────────────────────────────────────────────────────

interface TokenEntry {
  username: string;
  expiresAt: number; // ms epoch
}

const TOKEN_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const tokenStore = new Map<string, TokenEntry>();

// Prune expired tokens every 30 minutes
setInterval(() => {
  const now = Date.now();
  for (const [token, entry] of tokenStore) {
    if (entry.expiresAt <= now) tokenStore.delete(token);
  }
}, 30 * 60 * 1000).unref();

// ── Public API ────────────────────────────────────────────────────────────────

/** Issue a new session token for a verified super-admin. */
export function issueSuperAdminToken(username: string): string {
  const token = randomBytes(32).toString('hex');
  tokenStore.set(token, { username, expiresAt: Date.now() + TOKEN_TTL_MS });
  return token;
}

/** Revoke a token (logout). */
export function revokeSuperAdminToken(token: string): void {
  tokenStore.delete(token);
}

/**
 * Express middleware — rejects requests that don't carry a valid super-admin
 * session token in the Authorization: Bearer header.
 *
 * Also accepts the master key credentials directly in the header as a fallback
 * for the rare case where the token was lost (e.g. server restart).
 */
export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers['authorization'] as string | undefined;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;

  if (!token) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Super-admin session required' });
    return;
  }

  const entry = tokenStore.get(token);
  if (!entry) {
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'Session expired or invalid — please log in again' });
    return;
  }

  if (entry.expiresAt <= Date.now()) {
    tokenStore.delete(token);
    res.status(401).json({ error: 'TOKEN_EXPIRED', message: 'Session expired — please log in again' });
    return;
  }

  // Attach username to request for downstream handlers
  (req as Request & { superAdminUser?: string }).superAdminUser = entry.username;
  next();
}

/** Check whether a token is currently valid (used by the auth endpoint to avoid re-login). */
export function validateSuperAdminToken(token: string): string | null {
  const entry = tokenStore.get(token);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry.username;
}

/** Expose token TTL info for the frontend session timer. */
export function getSuperAdminTokenInfo(token: string): { username: string; expiresAt: number } | null {
  const entry = tokenStore.get(token);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return { username: entry.username, expiresAt: entry.expiresAt };
}

/** Master key check — used by the auth endpoint. */
export function isMasterKey(username: string, passcode: string): boolean {
  const ownerUsername = getSecret('OWNER_USERNAME');
  const ownerPasscode = getSecret('OWNER_PASSCODE');
  return !!(ownerUsername && ownerPasscode && username === ownerUsername && passcode === ownerPasscode);
}
