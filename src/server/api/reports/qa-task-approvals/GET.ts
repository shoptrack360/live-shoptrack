import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaTaskApprovals } from '../../../db/schema.js';
import { desc, inArray } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { sn, task } = req.query as Record<string, string | undefined>;
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter((v): v is string => v.length > 0) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter((v): v is string => v.length > 0) : [];

    let query = db
      .select()
      .from(qaTaskApprovals)
      .orderBy(desc(qaTaskApprovals.dateTime))
      .limit(500)
      .$dynamic();

    if (snList.length && taskList.length) {
      query = query.where(
        inArray(qaTaskApprovals.aircraftNumber, snList)
      );
    } else if (snList.length) {
      query = query.where(inArray(qaTaskApprovals.aircraftNumber, snList));
    } else if (taskList.length) {
      query = query.where(inArray(qaTaskApprovals.taskNumber, taskList));
    }

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch QA task approvals', message: String(error) });
  }
}
