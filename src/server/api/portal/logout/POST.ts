/**
 * POST /api/portal/logout
 *
 * Revokes the caller's portal session token immediately.
 * Called by the gateway's handleLock() on inactivity timeout or manual lock.
 * Non-fatal: if the token is already expired or missing, returns 200 anyway.
 *
 * The token must be sent in the X-Portal-Token header.
 */
import type { Request, Response } from 'express';
import { revokePortalToken } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const raw = req.headers['x-portal-token'];
    const token = Array.isArray(raw) ? raw[0] : (raw ?? '');
    if (token) {
      revokePortalToken(token);
    }
    res.json({ ok: true });
  } catch {
    // Non-fatal — always return 200 so the client-side lock completes
    res.json({ ok: true });
  }
}
