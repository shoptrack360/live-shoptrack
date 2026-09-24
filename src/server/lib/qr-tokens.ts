/**
 * qr-tokens.ts
 *
 * Short-lived single-use tokens for QR code login.
 * Each token is tied to a specific username + tenantId.
 * Tokens expire after 10 minutes and are consumed on first use.
 */

import { randomBytes } from 'crypto';

const TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes

interface QrToken {
  tenantId: number;
  username: string;
  role: string;
  expiresAt: number;
}

const store = new Map<string, QrToken>();

function prune(): void {
  const now = Date.now();
  for (const [token, entry] of store) {
    if (now > entry.expiresAt) store.delete(token);
  }
}

export function issueQrToken(tenantId: number, username: string, role: string): string {
  prune();
  const token = randomBytes(32).toString('hex');
  store.set(token, { tenantId, username, role, expiresAt: Date.now() + TOKEN_TTL_MS });
  return token;
}

/** Validates and consumes the token (single-use). Returns null if invalid/expired. */
export function consumeQrToken(token: string): QrToken | null {
  if (!token) return null;
  const entry = store.get(token);
  if (!entry) return null;
  store.delete(token); // single-use — consumed immediately
  if (Date.now() > entry.expiresAt) return null;
  return entry;
}

export function listQrTokens(): Array<{ token: string; username: string; expiresAt: number }> {
  prune();
  return Array.from(store.entries()).map(([token, e]) => ({
    token,
    username: e.username,
    expiresAt: e.expiresAt,
  }));
}
