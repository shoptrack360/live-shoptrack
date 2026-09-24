import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../../db/client.js';
import { users } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { username, badgeNumber, stampNumber, passcode, role, active } = req.body as {
      username?:    string;
      badgeNumber?: string;
      stampNumber?: string;
      passcode?:    string;
      role?:        string;
      active?:      boolean;
    };

    // Hash the new passcode if one was provided
    let passcodeHash: string | undefined;
    if (passcode !== undefined) {
      passcodeHash = await bcrypt.hash(passcode.trim(), 12);
    }

    await db.update(users).set({
      ...(username     !== undefined && { username:     username.trim() }),
      ...(badgeNumber  !== undefined && { badgeNumber:  badgeNumber.trim() }),
      // stampNumber can be explicitly cleared by passing empty string
      ...(stampNumber  !== undefined && { stampNumber:  stampNumber.trim() || null }),
      ...(passcodeHash !== undefined && { passcodeHash }),
      ...(role         !== undefined && { role: role.trim() }),
      ...(active       !== undefined && { active }),
    }).where(eq(users.id, id));

    const rows = await db.select({
      id:          users.id,
      username:    users.username,
      badgeNumber: users.badgeNumber,
      stampNumber: users.stampNumber,
      role:        users.role,
      active:      users.active,
      createdAt:   users.createdAt,
    }).from(users).where(eq(users.id, id));

    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user', message: String(err) });
  }
}
