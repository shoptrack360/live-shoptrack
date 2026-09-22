/**
 * POST /api/admin/planner-auth
 *
 * Validates a planner login (username + passcode).
 * Accepts users whose role is 'planner' or 'admin' and who are active.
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

    if (!username?.trim() || !passcode?.trim()) {
      return res.status(400).json({ error: 'Username and passcode are required' });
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

    // Only planners, p_planning, and admins may access the Planning gate
    const allowedRoles = ['planner', 'p_planning', 'admin'];
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: 'Access denied — planner or admin role required' });
    }

    // Plain-text compare (demo mode — swap for bcrypt.compare when hashing is enabled)
    const match = p === user.passcodeHash;
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: 'Auth check failed', message: String(err) });
  }
}
