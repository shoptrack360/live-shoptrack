import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { asc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db.select({
      id:           users.id,
      username:     users.username,
      badgeNumber:  users.badgeNumber,
      stampNumber:  users.stampNumber,
      passcodeHash: users.passcodeHash,   // used only to derive hasPasscode below
      role:         users.role,
      active:       users.active,
      createdAt:    users.createdAt,
    }).from(users).orderBy(asc(users.username));

    // Never expose the raw hash to the client — replace with a boolean
    const safe = rows.map(({ passcodeHash, ...rest }) => ({
      ...rest,
      hasPasscode: !!passcodeHash,
    }));

    res.json(safe);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users', message: String(err) });
  }
}
