import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db.select({
      id:          users.id,
      username:    users.username,
      badgeNumber: users.badgeNumber,
      stampNumber: users.stampNumber,
      role:        users.role,
      active:      users.active,
      createdAt:   users.createdAt,
    }).from(users)
      .where(eq(users.tenantId, tenant.id))
      .orderBy(asc(users.username));

    // hasPasscode is always true for DB users (passcodeHash is NOT NULL)
    const safe = rows.map((r) => ({ ...r, hasPasscode: true }));

    res.json(safe);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users', message: String(err) });
  }
}
