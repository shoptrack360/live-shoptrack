import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { recNcrLog } from '../../../db/schema.js';
import { desc, inArray, and, gte, or, isNull, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { po, period } = req.query as Record<string, string | undefined>;
    const poList: string[] = po ? po.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [eq(recNcrLog.tenantId, tenant.id) as SQL];
    if (poList.length) conditions.push(inArray(recNcrLog.poNumber, poList));

    // Daily: created today OR dateClosed IS NULL (still open); others: created >= from
    let periodCondition: SQL | undefined;
    if (range) {
      if (period === 'daily') {
        periodCondition = or(
          gte(recNcrLog.createdAt, range.from),
          isNull(recNcrLog.dateClosed),
        ) as SQL;
      } else {
        periodCondition = gte(recNcrLog.createdAt, range.from) as SQL;
      }
    }
    if (periodCondition) conditions.push(periodCondition);

    const rows = await db
      .select()
      .from(recNcrLog)
      .where(and(...conditions))
      .orderBy(desc(recNcrLog.createdAt))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch Rec NCR log', message: String(error) });
  }
}
