import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaTaskApprovals } from '../../../db/schema.js';
import { desc, inArray, and, gte, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { sn, task, period } = req.query as Record<string, string | undefined>;
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [];
    if (snList.length)   conditions.push(inArray(qaTaskApprovals.aircraftNumber, snList));
    if (taskList.length) conditions.push(inArray(qaTaskApprovals.taskNumber, taskList));
    if (range)           conditions.push(gte(qaTaskApprovals.dateTime, range.from) as SQL);

    let query = db
      .select()
      .from(qaTaskApprovals)
      .orderBy(desc(qaTaskApprovals.dateTime))
      .limit(500)
      .$dynamic();

    if (conditions.length) {
      query = query.where(conditions.length === 1 ? conditions[0] : and(...conditions));
    }

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch QA task approvals', message: String(error) });
  }
}
