/**
 * POST /api/portal/qr-token
 *
 * Admin-only: generates a short-lived QR login token for a given username.
 * Requires a valid portal session with role "admin".
 *
 * Body: { username: string }
 * Returns: { token: string, url: string, expiresInSeconds: number }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { issueQrToken } from '../../../lib/qr-tokens.js';

export default async function handler(req: Request, res: Response) {
  try {
    // Require admin portal session
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session) {
      return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', message: 'Valid portal session required' });
    }
    if (session.role !== 'admin') {
      return res.status(403).json({ error: 'ACCESS_DENIED', message: 'Admin role required' });
    }

    const { username } = req.body as { username?: string };
    if (!username?.trim()) {
      return res.status(400).json({ error: 'USERNAME_REQUIRED', message: 'username is required' });
    }

    const tenant = getTenant(res);

    // Verify the user exists and is active
    const rows = await db
      .select({ id: users.id, username: users.username, role: users.role })
      .from(users)
      .where(and(eq(users.username, username.trim()), eq(users.active, 1 as unknown as boolean), eq(users.tenantId, tenant.id)))
      .limit(1);

    if (!rows.length) {
      return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User not found or inactive' });
    }

    const user = rows[0];
    const token = issueQrToken(tenant.id, user.username, user.role);

    // Build the login URL — use the request origin or fall back to the live domain
    const origin = req.headers.origin || req.headers.host
      ? `${req.protocol}://${req.headers.host}`
      : 'https://shoptrack360.com';

    const url = `${origin}/qr-login?token=${token}`;

    return res.json({
      ok: true,
      token,
      url,
      username: user.username,
      expiresInSeconds: 600, // 10 minutes
    });
  } catch (err) {
    res.status(500).json({ error: 'QR_TOKEN_ERROR', message: String(err) });
  }
}
