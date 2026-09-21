/**
 * POST /api/portal/auth
 *
 * Validates portal login (username + passcode).
 * Only users with role 'portal' or 'admin' who are active may authenticate.
 * Role enforcement is managed via Admin → User Access tab.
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

const PORTAL_ROLES = ['portal', 'admin'] as const;

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim()) {
      return res.status(400).json({ error: 'Username is required' });
    }

    if (!passcode?.trim()) {
      return res.status(400).json({ error: 'Passcode is required' });
    }

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, username.trim()), eq(users.active, true)));

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];

    // Enforce portal role — only portal and admin may log in here
    if (!PORTAL_ROLES.includes(user.role as typeof PORTAL_ROLES[number])) {
      return res.status(403).json({ error: 'Access denied — portal role required' });
    }

    // Validate passcode
    const match = passcode.trim() === user.passcodeHash;
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: 'Auth check failed', message: String(err) });
  }
}
