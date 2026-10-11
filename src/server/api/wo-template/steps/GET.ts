/**
 * GET /api/wo-template/steps?woId=N
 * Returns all wo_steps rows for a given WO, ordered by step_number ascending.
 * Returns 500 if the table doesn't exist yet — frontend uses this to show
 * a "Run Migration" banner.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woSteps } from '../../../db/schema.js';
import { eq, and, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const woId = Number(req.query.woId);
    if (!woId) return res.status(400).json({ error: 'woId is required' });

    const rows = await db
      .select()
      .from(woSteps)
      .where(and(eq(woSteps.woId, woId), eq(woSteps.tenantId, tenant.id)))
      .orderBy(asc(woSteps.stepNumber));

    return res.json({ records: rows });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch WO steps', message: String(err) });
  }
}
