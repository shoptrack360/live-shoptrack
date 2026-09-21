/**
 * POST /api/admin/planner-auth
 *
 * Validates a planner login (username + passcode).
 * Accepts users whose role is 'planner', 'admin', or 'portal' and who are active.
 * Portal role access is managed via the Admin panel → User Access tab.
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

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim() || !passcode?.trim()) {
      return res.status(400).json({ error: 'Username and passcode are required' });
    }

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, username.trim()), eq(users.active, true)));

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];

    // Planner, admin, and portal roles may access this gate
    const allowedRoles = ['planner', 'admin', 'portal'];
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: 'Access denied — planner, admin, or portal role required' });
    }

    // Plain-text compare (demo mode — swap for bcrypt.compare when hashing is enabled)
    const match = passcode.trim() === user.passcodeHash;
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: 'Auth check failed', message: String(err) });
  }
}
