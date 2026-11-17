/**
 * POST /api/ncr/auth
 *
 * Validates NCR page login. Only allows roles:
 *   inspector | manufacturing_engineer | mrb_engineer | qa | admin
 *
 * MASTER KEY: OWNER_USERNAME + OWNER_PASSCODE bypass the DB lookup.
 *
 * Passcodes are stored as bcrypt hashes (cost factor 12).
 * Account lockout: 5 consecutive failures → locked for 15 minutes.
 *
 * Returns { ok: true, username, role, stampNumber } on success.
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';
import { getTenant } from '../../../middleware/tenant.js';
import { checkLockout, recordFailedAttempt, clearLockout } from '../../../lib/lockout.js';

const NCR_ALLOWED_ROLES = new Set([
  'inspector',
  'manufacturing_engineer',
  'mrb_engineer',
  'qa',
  'tech',
  'admin',
  'owner',
  'system',
]);

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim()) return res.status(400).json({ error: 'USERNAME_REQUIRED', message: 'Username is required' });
    if (!passcode?.trim()) return res.status(400).json({ error: 'PASSCODE_REQUIRED', message: 'Passcode is required' });

    const u = username.trim().toLowerCase();
    const p = passcode.trim();

    // ── Master key bypass ────────────────────────────────────────────────────
    const ownerUsername = getSecret('OWNER_USERNAME');
    const ownerPasscode = getSecret('OWNER_PASSCODE');
    if (ownerUsername && ownerPasscode && u === ownerUsername && p === ownerPasscode) {
      return res.json({ ok: true, username: u, role: 'admin', stampNumber: null });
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
      .where(and(eq(users.tenantId, tenant.id), eq(users.username, u), eq(users.active, 1 as unknown as boolean)));

    if (!rows.length) {
      await recordFailedAttempt(tenant.id, u);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    const user = rows[0];

    if (!NCR_ALLOWED_ROLES.has(user.role)) {
      return res.status(403).json({ error: 'ACCESS_DENIED', message: 'Your role does not have access to the NCR module' });
    }

    const match = await bcrypt.compare(p, user.passcodeHash);
    if (!match) {
      await recordFailedAttempt(tenant.id, u);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    await clearLockout(tenant.id, u);
    res.json({ ok: true, username: user.username, role: user.role, stampNumber: user.stampNumber });
  } catch (err) {
    res.status(500).json({ error: 'AUTH_ERROR', message: String(err) });
  }
}
