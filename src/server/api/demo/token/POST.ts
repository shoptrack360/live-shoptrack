/**
 * POST /api/demo/token
 *
 * Issues a single-use 30-minute visitor token for the sandbox demo.
 * The token is a 256-bit hex string stored in-memory with a hard expiry.
 * Returns { token, expiresAt } — the frontend appends ?t=<token> to the
 * workspace URL so the session auto-starts on arrival.
 *
 * Single-use: the token is consumed (removed from the store) on first
 * verification via GET /api/demo/verify. A second call to verify returns 401.
 */

import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { demoTokenStore } from '../../../lib/demo-token-store.js';

const DEMO_SESSION_MS = 30 * 60 * 1000; // 30 minutes hard expiry

export default function handler(_req: Request, res: Response): void {
  const token = randomBytes(32).toString('hex');
  const expiresAt = Date.now() + DEMO_SESSION_MS;

  demoTokenStore.set(token, { expiresAt, used: false });

  // Schedule automatic cleanup of the token entry after expiry
  setTimeout(() => {
    demoTokenStore.delete(token);
  }, DEMO_SESSION_MS + 5_000);

  res.json({ token, expiresAt });
}
