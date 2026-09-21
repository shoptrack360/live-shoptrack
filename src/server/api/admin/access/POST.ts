import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { userModuleAccess } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { userId, module, approved } = req.body as {
      userId: number;
      module: string;
      approved: boolean;
    };
    if (!userId || !module) {
      return res.status(400).json({ error: 'userId and module are required' });
    }

    // Upsert: check if record exists
    const existing = await db.select().from(userModuleAccess)
      .where(and(eq(userModuleAccess.userId, userId), eq(userModuleAccess.module, module)));

    if (existing.length > 0) {
      await db.update(userModuleAccess)
        .set({ approved: !!approved })
        .where(and(eq(userModuleAccess.userId, userId), eq(userModuleAccess.module, module)));
    } else {
      await db.insert(userModuleAccess).values({
        userId,
        module,
        approved: !!approved,
      });
    }

    res.json({ ok: true, userId, module, approved: !!approved });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update access', message: String(err) });
  }
}
