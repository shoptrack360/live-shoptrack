/**
 * POST /api/ncr/auth
 *
 * Validates NCR page login. Only allows roles:
 *   inspector | manufacturing_engineer | mrb_engineer | qa
 * (plus admin / master-key for override access)
 *
 * Returns { ok: true, username, role, stampNumber } on success.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';

const NCR_ALLOWED_ROLES = new Set([
  'inspector',
  'manufacturing_engineer',
  'mrb_engineer',
  'qa',
  'admin',
]);

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim()) return res.status(400).json({ error: 'Username is required' });
    if (!passcode?.trim()) return res.status(400).json({ error: 'Passcode is required' });

    const u = username.trim();
    const p = passcode.trim();

    // ── Master key bypass ────────────────────────────────────────────────────
    const ownerUsername = getSecret('OWNER_USERNAME');
    const ownerPasscode = getSecret('OWNER_PASSCODE');
    if (ownerUsername && ownerPasscode && u === ownerUsername && p === ownerPasscode) {
      return res.json({ ok: true, username: u, role: 'admin', stampNumber: null });
    }

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, u), eq(users.active, true)));

    if (!rows.length) return res.status(401).json({ error: 'Invalid credentials' });

    const user = rows[0];

    if (p !== user.passcodeHash) return res.status(401).json({ error: 'Invalid credentials' });

    if (!NCR_ALLOWED_ROLES.has(user.role)) {
      return res.status(403).json({ error: 'Your role does not have access to the NCR module' });
    }

    res.json({ ok: true, username: user.username, role: user.role, stampNumber: user.stampNumber });
  } catch (err) {
    res.status(500).json({ error: 'Auth check failed', message: String(err) });
  }
}
