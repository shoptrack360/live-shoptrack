/**
 * POST /api/admin/admin-auth
 *
 * Login gate for the Admin Panel — accepts users with role 'admin' or 'system'.
 * - admin: full access to all 6 tabs including System Status
 * - system: full access except System Status tab (hidden client-side)
 * Planners and p_planning users are explicitly rejected here; they use
 * /api/admin/planner-auth to access the Planning panel instead.
 *
 * MASTER KEY: OWNER_USERNAME + OWNER_PASSCODE bypass the DB lookup and
 * always grant admin access (works on a fresh empty deployment).
 *
 * Passcodes are stored as bcrypt hashes (cost factor 12).
 * Account lockout: 5 consecutive failures → locked for 15 minutes.
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';
import { getTenant } from '../../../middleware/tenant.js';
import { checkLockout, recordFailedAttempt, clearLockout } from '../../../lib/lockout.js';
import { issuePortalToken } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim() || !passcode?.trim()) {
      return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'Username and passcode are required' });
    }

    const u = username.trim();
    const p = passcode.trim();

    // ── Master key bypass ────────────────────────────────────────────────────
    const ownerUsername = getSecret('OWNER_USERNAME');
    const ownerPasscode = getSecret('OWNER_PASSCODE');
    if (ownerUsername && ownerPasscode && u === ownerUsername && p === ownerPasscode) {
      // Returns role 'owner' — only this role sees the System Status tab
      const tenant = getTenant(res);
      const token = await issuePortalToken(tenant.id, u, 'owner');
      return res.json({ ok: true, username: u, role: 'owner', token });
    }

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

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, u), eq(users.active, 1 as unknown as boolean)));

    if (!rows.length) {
      await recordFailedAttempt(tenant.id, u);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    const user = rows[0];

    // Admin panel: admin, system, and owner roles allowed
    // (owner is only returned by the master key bypass above — no DB user has this role)
    if (user.role !== 'admin' && user.role !== 'system') {
      return res.status(403).json({ error: 'ACCESS_DENIED', message: 'Admin role required' });
    }

    const match = await bcrypt.compare(p, user.passcodeHash);
    if (!match) {
      await recordFailedAttempt(tenant.id, u);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    await clearLockout(tenant.id, u);
    const token = await issuePortalToken(tenant.id, user.username, user.role);
    res.json({ ok: true, username: user.username, role: user.role, token });
  } catch (err) {
    res.status(500).json({ error: 'AUTH_ERROR', message: String(err) });
  }
}
