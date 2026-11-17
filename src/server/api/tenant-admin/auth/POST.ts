/**
 * POST /api/tenant-admin/auth
 *
 * Login gate for the Tenant Admin Portal.
 * Accepts:
 *   1. Master key (OWNER_USERNAME + OWNER_PASSCODE) — always grants access
 *   2. super_admins table accounts
 *   3. Regular users table accounts with role 'owner' or 'admin'
 *
 * On success, issues a server-side session token (256-bit random, 4-hour TTL)
 * returned as { ok, token, username, role }. All subsequent tenant-admin API
 * calls must include Authorization: Bearer <token>.
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { eq, and, inArray } from 'drizzle-orm';
import { db } from '../../../db/index.js';
import { superAdmins, users } from '../../../db/schema.js';
import { logAudit } from '../../../lib/audit.js';
import { issueSuperAdminToken, isMasterKey } from '../../../middleware/super-admin-auth.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim() || !passcode?.trim()) {
      return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'Username and passcode are required' });
    }

    const u = username.trim();
    const p = passcode.trim();

    // ── Master key bypass ────────────────────────────────────────────────────
    if (isMasterKey(u, p)) {
      const token = issueSuperAdminToken(u);
      logAudit(req, res, { action: 'SUPER_ADMIN_LOGIN_SUCCESS', entityType: 'super_admin', usernameOverride: u });
      return res.json({ ok: true, token, username: u, role: 'super_admin' });
    }

    // ── DB lookup — super_admins table ───────────────────────────────────────
    const [adminRow] = await db
      .select()
      .from(superAdmins)
      .where(eq(superAdmins.username, u))
      .limit(1);

    if (adminRow?.active) {
      const match = await bcrypt.compare(p, adminRow.passcodeHash);
      if (match) {
        const token = issueSuperAdminToken(adminRow.username);
        logAudit(req, res, { action: 'SUPER_ADMIN_LOGIN_SUCCESS', entityType: 'super_admin', entityId: String(adminRow.id), usernameOverride: u });
        return res.json({ ok: true, token, username: adminRow.username, role: 'super_admin' });
      }
    }

    // ── DB lookup — regular users table (owner or admin role only) ───────────
    const [userRow] = await db
      .select()
      .from(users)
      .where(and(
        eq(users.username, u),
        inArray(users.role, ['owner', 'admin']),
      ))
      .limit(1);

    if (userRow?.active) {
      const match = await bcrypt.compare(p, userRow.passcodeHash);
      if (match) {
        const token = issueSuperAdminToken(userRow.username);
        logAudit(req, res, { action: 'SUPER_ADMIN_LOGIN_SUCCESS', entityType: 'super_admin', entityId: String(userRow.id), usernameOverride: u });
        return res.json({ ok: true, token, username: userRow.username, role: userRow.role });
      }
    }

    logAudit(req, res, { action: 'SUPER_ADMIN_LOGIN_FAIL', entityType: 'super_admin', usernameOverride: u, newValue: { reason: 'bad_credentials' } });
    return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
  } catch (err) {
    res.status(500).json({ error: 'AUTH_ERROR', message: String(err) });
  }
}
