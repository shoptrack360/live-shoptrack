/**
 * POST /api/admin/planner-auth
 *
 * Validates a planner login (username + passcode).
 * Accepts users whose role is 'planner', 'p_planning', or 'admin' and who are active.
 *
 * MASTER KEY: If the supplied credentials match OWNER_USERNAME / OWNER_PASSCODE
 * secrets, access is granted immediately with role "admin" — no DB lookup needed.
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

// WO Planning is open to all shop roles — inspector, mfg_engineer, tech, qa,
// planner, p_planning, plus the three bypass roles (admin, system, owner).
const ALLOWED_ROLES = ['planner', 'p_planning', 'inspector', 'mfg_engineer', 'tech', 'qa', 'admin', 'system', 'owner'];

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim() || !passcode?.trim()) {
      return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'Username and passcode are required' });
    }

    const u = username.trim().toLowerCase();
    const p = passcode.trim();

    // ── Master key bypass ────────────────────────────────────────────────────
    const ownerUsername = (getSecret('OWNER_USERNAME') as string | undefined)?.trim();
    const ownerPasscode = (getSecret('OWNER_PASSCODE') as string | undefined)?.trim();
    if (ownerUsername && ownerPasscode && u === ownerUsername && p === ownerPasscode) {
      return res.json({ ok: true, username: u, role: 'admin' });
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

    if (!ALLOWED_ROLES.includes(user.role.toLowerCase())) {
      return res.status(403).json({ error: 'ACCESS_DENIED', message: 'Access denied for your role' });
    }

    const match = await bcrypt.compare(p, user.passcodeHash);
    if (!match) {
      await recordFailedAttempt(tenant.id, u);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    await clearLockout(tenant.id, u);
    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: 'AUTH_ERROR', message: String(err) });
  }
}
