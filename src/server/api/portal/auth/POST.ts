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
 * NOTE: Passcodes are currently stored as plain text (demo mode).
 * When bcryptjs is installed, replace the plain-text compare with:
 *   const match = await bcrypt.compare(passcode.trim(), user.passcodeHash);
 *
 * Returns { ok: true, username, role } on success.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim()) {
      return res.status(400).json({ error: 'Username is required' });
    }

    if (!passcode?.trim()) {
      return res.status(400).json({ error: 'Passcode is required' });
    }

    const u = username.trim();
    const p = passcode.trim();

    // ── Master key bypass ────────────────────────────────────────────────────
    // Checked before any DB query so it works even on a completely empty DB.
    const ownerUsername = getSecret('OWNER_USERNAME');
    const ownerPasscode = getSecret('OWNER_PASSCODE');

    if (
      ownerUsername &&
      ownerPasscode &&
      u === ownerUsername &&
      p === ownerPasscode
    ) {
      return res.json({ ok: true, username: u, role: 'admin' });
    }
    // ────────────────────────────────────────────────────────────────────────

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, u), eq(users.active, true)));

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];

    // Validate passcode — any active user may log into the portal
    const match = p === user.passcodeHash;
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: 'Auth check failed', message: String(err) });
  }
}
