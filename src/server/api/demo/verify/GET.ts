/**
 * GET /api/demo/verify?t=<token>
 *
 * Validates a demo visitor token.
 * - Returns 200 { valid: true, tenantId: 2, role: 'visitor', expiresAt } on success.
 * - Marks the token as used (single-use) but does NOT delete it — the token
 *   is still needed as the session identifier for cleanup.
 * - Returns 401 if missing, expired, or already used.
 */

import type { Request, Response } from 'express';
import { demoTokenStore } from '../../../lib/demo-token-store.js';

export default function handler(req: Request, res: Response): void {
  const token = typeof req.query.t === 'string' ? req.query.t : null;

  if (!token) {
    res.status(401).json({ valid: false, error: 'Missing token' });
    return;
  }

  const entry = demoTokenStore.get(token);

  if (!entry) {
    res.status(401).json({ valid: false, error: 'Invalid or expired token' });
    return;
  }

  if (Date.now() > entry.expiresAt) {
    demoTokenStore.delete(token);
    res.status(401).json({ valid: false, error: 'Token expired' });
    return;
  }

  if (entry.used) {
    res.status(401).json({ valid: false, error: 'Token already used' });
    return;
  }

  // Mark as used — single-use enforcement
  entry.used = true;

  res.json({
    valid: true,
    tenantId: 2,
    role: 'visitor',
    expiresAt: entry.expiresAt,
  });
}
