import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { ncrLog } from '../../../db/schema.js';
import { desc, inArray, and, gte, or, notInArray, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';

const CLOSED_STATUSES = ['Completed', 'Closed', 'CLOSED', 'COMPLETED'];

export default async function handler(req: Request, res: Response) {
  try {
    const { sn, task, period } = req.query as Record<string, string | undefined>;
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [];
    if (snList.length)   conditions.push(inArray(ncrLog.aircraftNumber, snList));
    if (taskList.length) conditions.push(inArray(ncrLog.taskNumber, taskList));

    // Daily: created today OR still open (not in closed statuses)
    let periodCondition: SQL | undefined;
    if (range) {
      if (period === 'daily') {
        periodCondition = or(
          gte(ncrLog.createdAt, range.from),
          notInArray(ncrLog.status, CLOSED_STATUSES),
        ) as SQL;
      } else {
        periodCondition = gte(ncrLog.createdAt, range.from) as SQL;
      }
    }
    if (periodCondition) conditions.push(periodCondition);

    let query = db
      .select()
      .from(ncrLog)
      .orderBy(desc(ncrLog.createdAt))
      .limit(500)
      .$dynamic();

    if (conditions.length) {
      query = query.where(conditions.length === 1 ? conditions[0] : and(...conditions));
    }

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch NCR log', message: String(error) });
  }
}
