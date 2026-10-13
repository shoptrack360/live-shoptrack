/**
 * GET /api/portal/qr-login?token=<token>
 *
 * Validates and consumes a QR login token, then issues a full portal session.
 * Single-use: the token is deleted on first successful use.
 *
 * Returns: { ok: true, username, role, token }
 */
import type { Request, Response } from 'express';
import { consumeQrToken } from '../../../lib/qr-tokens.js';
import { issuePortalToken } from '../../../lib/portal-sessions.js';
import { logAudit } from '../../../lib/audit.js';

export default async function handler(req: Request, res: Response) {
  try {
    const raw = req.query.token;
    const tokenStr = typeof raw === 'string' ? raw.trim() : '';

    if (!tokenStr) {
      return res.status(400).json({ error: 'TOKEN_REQUIRED', message: 'token query param is required' });
    }

    const entry = consumeQrToken(tokenStr);
    if (!entry) {
      return res.status(401).json({
        error: 'INVALID_OR_EXPIRED_TOKEN',
        message: 'QR code has expired or already been used. Please scan a fresh QR code.',
      });
    }

    const portalToken = await issuePortalToken(entry.tenantId, entry.username, entry.role);

    logAudit(req, res, {
      action: 'QR_LOGIN_SUCCESS',
      entityType: 'portal',
      usernameOverride: entry.username,
      newValue: { method: 'qr_code' },
    });

    return res.json({
      ok: true,
      username: entry.username,
      role: entry.role,
      token: portalToken,
    });
  } catch (err) {
    res.status(500).json({ error: 'QR_LOGIN_ERROR', message: String(err) });
  }
}
