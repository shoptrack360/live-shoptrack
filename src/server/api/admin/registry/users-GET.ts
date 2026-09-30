import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });
    const rows = await db.select({
      id: users.id, username: users.username, badgeNumber: users.badgeNumber,
      stampNumber: users.stampNumber, role: users.role, active: users.active, createdAt: users.createdAt
    }).from(users).where(eq(users.tenantId, tenant.id)).orderBy(asc(users.username));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users', message: String(err) });
  }
}
