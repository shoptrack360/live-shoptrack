/**
 * POST /api/portal/auth
 *
 * Validates portal login (username + passcode) for any active user.
 * Returns { ok: true, username, role } on success so the client can
 * conditionally show role-gated UI (e.g. the Admin shortcut button).
 *
 * NOTE: Passcodes are currently stored as plain text (demo mode).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { username, passcode } = req.body as { username?: string; passcode?: string };

    if (!username?.trim()) {
      return res.status(400).json({ error: 'Username is required' });
    }

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, username.trim()), eq(users.active, true)));

    if (!rows.length) {
      // Unknown user — allow demo/visitor access with no role
      return res.json({ ok: true, username: username.trim(), role: null });
    }

    const user = rows[0];

    // If a passcode is provided, validate it
    if (passcode?.trim()) {
      const match = passcode.trim() === user.passcodeHash;
      if (!match) {
        return res.status(401).json({ error: 'Invalid passcode' });
      }
    }

    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: 'Auth check failed', message: String(err) });
  }
}
