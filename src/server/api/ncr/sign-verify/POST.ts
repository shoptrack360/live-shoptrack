/**
 * POST /api/ncr/sign-verify
 *
 * Re-verifies a user's identity for NCR Step 5 / Step 6 sign-off
 * using their STAMP NUMBER (not passcode).
 *
 * Stamp numbers are plaintext — no bcrypt needed.
 * Returns { ok: true, stampNumber } on success.
 *
 * Uses a dedicated, more permissive rate limiter so sign-off attempts
 * do not consume the login rate-limit bucket.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';
import { getTenant } from '../../../middleware/tenant.js';

// admin/owner/system may sign any step per role-access rules.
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
    const { username, stampNumber } = req.body as { username?: string; stampNumber?: string };

    if (!username?.trim())    return res.status(400).json({ error: 'USERNAME_REQUIRED',    message: 'Username is required' });
    if (!stampNumber?.trim()) return res.status(400).json({ error: 'STAMP_REQUIRED',       message: 'Stamp number is required' });

    const u = username.trim().toLowerCase();
    const s = stampNumber.trim();

    // ── Master key bypass (owner) ─────────────────────────────────────────────
    const ownerUsername = (getSecret('OWNER_USERNAME') as string | undefined)?.trim();
    if (ownerUsername && u === ownerUsername.toLowerCase()) {
      // Owner stamp comes from the OWNER_STAMP secret (same as portal auth)
      const ownerStamp = (getSecret('OWNER_STAMP') as string | undefined)?.trim() ?? null;
      return res.json({ ok: true, stampNumber: ownerStamp });
    }

    const tenant = getTenant(res);

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, u), eq(users.active, 1 as unknown as boolean)));

    if (!rows.length) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'User not found or inactive' });
    }

    const user = rows[0];

    if (!NCR_ALLOWED_ROLES.has(user.role)) {
      return res.status(403).json({ error: 'ACCESS_DENIED', message: 'Your role does not have access to sign NCR steps' });
    }

    // admin/system roles have no stamp requirement — allow sign without stamp check
    if (user.role === 'admin' || user.role === 'system') {
      if (user.tenantId !== tenant.id) {
        return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
      }
      return res.json({ ok: true, stampNumber: user.stampNumber ?? null });
    }

    // Stamp number comparison — case-insensitive
    if (!user.stampNumber || user.stampNumber.toLowerCase() !== s.toLowerCase()) {
      return res.status(401).json({ error: 'INVALID_STAMP', message: 'Stamp number does not match' });
    }

    // Tenant check — ensure user belongs to this tenant
    if (user.tenantId !== tenant.id) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }

    return res.json({ ok: true, stampNumber: user.stampNumber });
  } catch (err) {
    res.status(500).json({ error: 'SIGN_VERIFY_ERROR', message: String(err) });
  }
}
