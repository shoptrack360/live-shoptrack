import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { username, stampNumber, passcode, role } = req.body as {
      username: string;
      stampNumber: string;
      passcode: string;
      role?: string;
    };
    if (!username?.trim() || !stampNumber?.trim() || !passcode?.trim()) {
      return res.status(400).json({ error: 'Username, stamp number, and passcode are required' });
    }
    // Store passcode as plain text for now (demo mode); swap for bcryptjs hash when real auth lands
    const [row] = await db.insert(users).values({
      username: username.trim(),
      stampNumber: stampNumber.trim(),
      passcodeHash: passcode.trim(),
      role: role?.trim() || 'tech',
      active: true,
    }).$returningId();
    const { eq } = await import('drizzle-orm');
    const inserted = await db.select({
      id: users.id,
      username: users.username,
      stampNumber: users.stampNumber,
      role: users.role,
      active: users.active,
      createdAt: users.createdAt,
    }).from(users).where(eq(users.id, row.id));
    res.status(201).json(inserted[0]);
  } catch (err: unknown) {
    const msg = String(err);
    if (msg.includes('Duplicate') || msg.includes('unique')) {
      return res.status(409).json({ error: 'Username already exists' });
    }
    res.status(500).json({ error: 'Failed to add user', message: msg });
  }
}
