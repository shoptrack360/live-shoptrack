/**
 * portal-auth.ts
 *
 * Express middleware that requires a valid portal session token.
 * Token must be sent in the X-Portal-Token request header.
 *
 * Usage in entry.ts:
 *   import { requirePortalAuth } from './middleware/portal-auth.js';
 *   app.get('/api/portal/kpis', requirePortalAuth, handler);
 */

import type { Request, Response, NextFunction } from 'express';
import { validatePortalTokenAsync } from '../lib/portal-sessions.js';

export async function requirePortalAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.headers['x-portal-token'];
  const session = await validatePortalTokenAsync(token);
  if (!session) {
    res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', message: 'Valid portal session required' });
    return;
  }
  // Attach session to res.locals for downstream handlers
  res.locals.portalSession = session;
  next();
}
