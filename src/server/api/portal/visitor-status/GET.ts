import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select({ active: users.active })
      .from(users)
      .where(and(eq(users.tenantId, tenant.id), eq(users.username, 'visitor')));

    const enabled = rows.length > 0 && rows[0].active === true;
    res.json({ enabled });
  } catch {
    // Fail silently — visitor hint simply won't show
    res.json({ enabled: false });
  }
}
