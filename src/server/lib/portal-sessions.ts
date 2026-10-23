/**
 * portal-sessions.ts
 *
 * DB-backed portal session store — survives server restarts.
 * Tokens expire after 8 hours. Expired rows are pruned lazily on each issuance.
 *
 * Usage:
 *   import { issuePortalToken, validatePortalToken } from '../lib/portal-sessions.js';
 *
 *   // On login success:
 *   const token = await issuePortalToken(tenantId, username, role);
 *
 *   // In protected handlers (synchronous — uses in-memory cache):
 *   const session = validatePortalToken(req.headers['x-portal-token']);
 *   if (!session) return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED' });
 */

import { randomBytes } from 'crypto';
import { db } from '../db/index.js';
import { portalSessions } from '../db/schema.js';
import { eq, lt } from 'drizzle-orm';

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export interface PortalSession {
  tenantId: number;
  username: string;
  role: string;
  expiresAt: number;
}

// ── In-memory cache — populated from DB on first validate call ───────────────
// This keeps validatePortalToken synchronous (no await needed in handlers).
const cache = new Map<string, PortalSession>();
let cacheLoaded = false;

async function loadCache(): Promise<void> {
  if (cacheLoaded) return;
  try {
    const all = await db.select().from(portalSessions);
    for (const row of all) {
      if (row.expiresAt.getTime() > Date.now()) {
        cache.set(row.token, {
          tenantId: row.tenantId,
          username: row.username,
          role: row.role,
          expiresAt: row.expiresAt.getTime(),
        });
      }
    }
    cacheLoaded = true;
  } catch {
    // DB not ready yet — will retry on next call
  }
}

// Kick off cache load immediately on module import
loadCache().catch(() => {});

async function pruneExpired(): Promise<void> {
  try {
    await db.delete(portalSessions).where(lt(portalSessions.expiresAt, new Date()));
    // Also prune cache
    const now = Date.now();
    for (const [token, session] of cache) {
      if (now > session.expiresAt) cache.delete(token);
    }
  } catch {
    // Non-fatal
  }
}

export async function issuePortalToken(
  tenantId: number,
  username: string,
  role: string,
): Promise<string> {
  await pruneExpired();
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  await db.insert(portalSessions).values({ token, tenantId, username, role, expiresAt });

  cache.set(token, { tenantId, username, role, expiresAt: expiresAt.getTime() });
  return token;
}

export function validatePortalToken(raw: unknown): PortalSession | null {
  if (typeof raw !== 'string' || !raw) return null;

  // Ensure cache is loaded (async — best-effort; if not ready yet, fall through)
  if (!cacheLoaded) {
    loadCache().catch(() => {});
  }

  const session = cache.get(raw);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    cache.delete(raw);
    // Fire-and-forget DB delete
    db.delete(portalSessions).where(eq(portalSessions.token, raw)).catch(() => {});
    return null;
  }
  return session;
}

/**
 * Async variant — awaits the cache load before checking.
 * Use this in any handler where the role matters for access control
 * (e.g. clock-in, where isAdminRole determines whether stampNumber is required).
 * Falls back to a direct DB lookup if the token is still not in cache after load.
 */
export async function validatePortalTokenAsync(raw: unknown): Promise<PortalSession | null> {
  if (typeof raw !== 'string' || !raw) return null;

  // Wait for cache to be ready
  if (!cacheLoaded) {
    await loadCache();
  }

  const cached = cache.get(raw);
  if (cached) {
    if (Date.now() > cached.expiresAt) {
      cache.delete(raw);
      db.delete(portalSessions).where(eq(portalSessions.token, raw)).catch(() => {});
      return null;
    }
    return cached;
  }

  // Cache miss even after load — do a direct DB lookup (handles tokens issued
  // on another process instance or after a cache eviction edge case)
  try {
    const rows = await db
      .select()
      .from(portalSessions)
      .where(eq(portalSessions.token, raw))
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    if (row.expiresAt.getTime() <= Date.now()) {
      db.delete(portalSessions).where(eq(portalSessions.token, raw)).catch(() => {});
      return null;
    }
    const session: PortalSession = {
      tenantId: row.tenantId,
      username: row.username,
      role: row.role,
      expiresAt: row.expiresAt.getTime(),
    };
    cache.set(raw, session);
    return session;
  } catch {
    return null;
  }
}

export function revokePortalToken(token: string): void {
  cache.delete(token);
  db.delete(portalSessions).where(eq(portalSessions.token, token)).catch(() => {});
}
