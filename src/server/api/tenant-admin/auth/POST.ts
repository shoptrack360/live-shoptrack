/**
 * POST /api/tenant-admin/auth
 *
 * Login gate for the Tenant Admin Portal.
 * Accepts ONLY super_admin accounts — completely separate from shop-floor users.
 * No role escalation possible: shop-floor admin cannot log in here.
 *
 * On success, issues a server-side session token (256-bit random, 4-hour TTL)
 * returned as { ok, token, username, role }. All subsequent tenant-admin API
 * calls must include Authorization: Bearer <token>.
 *
 * MASTER KEY: OWNER_USERNAME + OWNER_PASSCODE always grant access (plain-text
 * compare, same pattern as other auth endpoints).
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';
import { logAudit } from '../../../lib/audit.js';
import { issueSuperAdminToken, isMasterKey } from '../../../middleware/super-admin-auth.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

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

    // ── DB lookup — super_admins table only ──────────────────────────────────
    const rows = extractRows(
      await db.execute(sql.raw(
        `SELECT id, username, passcode_hash, active FROM super_admins WHERE username = '${u.replace(/'/g, "''")}' LIMIT 1`
      ))
    );

    if (!rows.length || !rows[0].active) {
      logAudit(req, res, { action: 'SUPER_ADMIN_LOGIN_FAIL', entityType: 'super_admin', usernameOverride: u, newValue: { reason: 'not_found' } });
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    const match = await bcrypt.compare(p, String(rows[0].passcode_hash));
    if (!match) {
      logAudit(req, res, { action: 'SUPER_ADMIN_LOGIN_FAIL', entityType: 'super_admin', usernameOverride: u, newValue: { reason: 'bad_passcode' } });
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    const token = issueSuperAdminToken(String(rows[0].username));
    logAudit(req, res, { action: 'SUPER_ADMIN_LOGIN_SUCCESS', entityType: 'super_admin', entityId: String(rows[0].id), usernameOverride: u });
    res.json({ ok: true, token, username: String(rows[0].username), role: 'super_admin' });
  } catch (err) {
    res.status(500).json({ error: 'AUTH_ERROR', message: String(err) });
  }
}
