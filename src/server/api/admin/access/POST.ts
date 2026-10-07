import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { userModuleAccess } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const { userId, module, approved } = req.body as {
      userId: number;
      module: string;
      approved: boolean;
    };
    if (!userId || !module) {
      return res.status(400).json({ error: 'userId and module are required' });
    }

    // Upsert scoped to the resolved tenant — never hardcode tenantId
    const existing = await db.select().from(userModuleAccess)
      .where(and(
        eq(userModuleAccess.tenantId, tenant.id),
        eq(userModuleAccess.userId, userId),
        eq(userModuleAccess.module, module),
      ));

    if (existing.length > 0) {
      await db.update(userModuleAccess)
        .set({ approved: !!approved })
        .where(and(
          eq(userModuleAccess.tenantId, tenant.id),
          eq(userModuleAccess.userId, userId),
          eq(userModuleAccess.module, module),
        ));
    } else {
      await db.insert(userModuleAccess).values({
        tenantId: tenant.id,
        userId,
        module,
        approved: !!approved,
      });
    }

    res.json({ ok: true, tenantId: tenant.id, userId, module, approved: !!approved });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update access', message: String(err) });
  }
}
