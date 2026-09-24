/**
 * POST /api/admin/admin-auth
 *
 * Login gate for the Admin Panel — accepts ONLY users with role 'admin'.
 * Planners and p_planning users are explicitly rejected here; they use
 * /api/admin/planner-auth to access the Planning panel instead.
 *
 * MASTER KEY: OWNER_USERNAME + OWNER_PASSCODE bypass the DB lookup and
 * always grant admin access (works on a fresh empty deployment).
 *
 * Passcodes are stored as bcrypt hashes (cost factor 12).
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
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
    const ownerUsername = getSecret('OWNER_USERNAME');
    const ownerPasscode = getSecret('OWNER_PASSCODE');
    if (ownerUsername && ownerPasscode && u === ownerUsername && p === ownerPasscode) {
      return res.json({ ok: true, username: u, role: 'admin' });
    }

    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.username, u), eq(users.active, true)));

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];

    // Admin panel: admin role ONLY
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied — admin role required' });
    }

    const match = await bcrypt.compare(p, user.passcodeHash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    res.status(500).json({ error: 'Auth check failed', message: String(err) });
  }
}
