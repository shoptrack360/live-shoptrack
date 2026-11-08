/**
 * POST /api/portal/auth
 *
 * Validates portal login (username + passcode) for any active user.
 * All active users may access the portal workspace regardless of role.
 * Role-gated modules (/admin, /planning) enforce their own separate login gates.
 *
 * MASTER KEY: If the supplied credentials match OWNER_USERNAME / OWNER_PASSCODE
 * secrets, access is granted immediately with role "admin" — no DB lookup needed.
 * This allows owner access on a fresh deployment before any users are created.
 *
 * Passcodes are stored as bcrypt hashes (cost factor 12).
 * Account lockout: 5 consecutive failures → locked for 15 minutes.
 *
 * Returns { ok: true, username, role } on success.
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';
import { getTenant } from '../../../middleware/tenant.js';
import { checkLockout, recordFailedAttempt, clearLockout } from '../../../lib/lockout.js';
import { logAudit } from '../../../lib/audit.js';
import { issuePortalToken } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim()) {
      return res.status(400).json({ error: 'USERNAME_REQUIRED', message: 'Username is required' });
    }
    if (!passcode?.trim()) {
      return res.status(400).json({ error: 'PASSCODE_REQUIRED', message: 'Passcode is required' });
    }

    const u = username.trim().toLowerCase();
    const p = passcode.trim();

    // ── Master key bypass (plain-text compare, no bcrypt, no lockout) ────────
    const ownerUsername = (getSecret('OWNER_USERNAME') as string | undefined)?.trim();
    const ownerPasscode = (getSecret('OWNER_PASSCODE') as string | undefined)?.trim();

    if (ownerUsername && ownerPasscode && u === ownerUsername && p === ownerPasscode) {
      const token = await issuePortalToken(1, u, 'owner');
      return res.json({ ok: true, username: u, role: 'owner', stampNumber: null, token });
    }
    // ─────────────────────────────────────────────────────────────────────────

    const tenant = getTenant(res);

    // ── Account lockout check ─────────────────────────────────────────────────
    const lock = await checkLockout(tenant.id, u);
    if (lock.locked) {
      return res.status(423).json({
        error: 'ACCOUNT_LOCKED',
        message: `Account is temporarily locked. Try again in ${lock.minutesLeft} minute${lock.minutesLeft === 1 ? '' : 's'}.`,
        minutesLeft: lock.minutesLeft,
      });
    }
    // ─────────────────────────────────────────────────────────────────────────

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.tenantId, tenant.id), eq(users.username, u), eq(users.active, 1 as unknown as boolean)));

    if (!rows.length) {
      // Don't reveal whether the username exists
      await recordFailedAttempt(tenant.id, u);
      logAudit(req, res, { action: 'LOGIN_FAIL', entityType: 'portal', usernameOverride: u, newValue: { reason: 'user_not_found' } });
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    const user = rows[0];

    const match = await bcrypt.compare(p, user.passcodeHash);
    if (!match) {
      await recordFailedAttempt(tenant.id, u);
      logAudit(req, res, { action: 'LOGIN_FAIL', entityType: 'portal', usernameOverride: u, newValue: { reason: 'bad_passcode' } });
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    // Success — clear any prior failed attempts
    await clearLockout(tenant.id, u);
    logAudit(req, res, { action: 'LOGIN_SUCCESS', entityType: 'portal', entityId: String(user.id), usernameOverride: u });

    const token = await issuePortalToken(tenant.id, user.username, user.role);
    // Admin, system, and kiosk roles never carry a stamp — force null regardless of DB value
    const normalizedRole = user.role.toLowerCase();
    const stampOut = ['admin', 'system', 'kiosk'].includes(normalizedRole) ? null : (user.stampNumber ?? null);
    // productLines: comma-separated list of assigned product lines (null = all lines)
    const productLinesOut = user.productLines ?? null;
    // isKiosk: tells the gateway to suppress username pre-fill on module login screens
    const isKiosk = normalizedRole === 'kiosk';
    res.json({ ok: true, username: user.username, role: normalizedRole, stampNumber: stampOut, productLines: productLinesOut, token, isKiosk });
  } catch (err) {
    res.status(500).json({ error: 'AUTH_ERROR', message: String(err) });
  }
}
