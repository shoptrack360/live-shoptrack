import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaTaskApprovals, receivingInspection } from '../../../db/schema.js';
import { desc, inArray, and, gte, lt, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { date, sn, task, period } = req.query as Record<string, string | undefined>;

    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean)   : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];

    // Legacy single-date filter (still supported); period takes precedence if provided
    let dateStart: Date | null = null;
    let dateEnd:   Date | null = null;
    if (date && !period) {
      dateStart = new Date(`${date}T00:00:00`);
      dateEnd   = new Date(`${date}T23:59:59.999`);
    }

    const range = getPeriodRange(period);

    // ── QA Task Approvals ────────────────────────────────────────────────────
    const qaConditions: SQL[] = [];
    if (snList.length)   qaConditions.push(inArray(qaTaskApprovals.aircraftNumber, snList));
    if (taskList.length) qaConditions.push(inArray(qaTaskApprovals.taskNumber, taskList));
    if (range) {
      qaConditions.push(gte(qaTaskApprovals.dateTime, range.from) as SQL);
    } else if (dateStart && dateEnd) {
      qaConditions.push(gte(qaTaskApprovals.dateTime, dateStart));
      qaConditions.push(lt(qaTaskApprovals.dateTime, dateEnd));
    }

    const qaQuery = db
      .select()
      .from(qaTaskApprovals)
      .orderBy(desc(qaTaskApprovals.dateTime))
      .limit(500)
      .$dynamic();

    const qaRows = await (qaConditions.length
      ? qaQuery.where(and(...qaConditions))
      : qaQuery);

    // ── Receiving Inspection ─────────────────────────────────────────────────
    const recConditions: SQL[] = [];
    if (range) {
      recConditions.push(gte(receivingInspection.dateTime, range.from) as SQL);
    } else if (dateStart && dateEnd) {
      recConditions.push(gte(receivingInspection.dateTime, dateStart));
      recConditions.push(lt(receivingInspection.dateTime, dateEnd));
    }

    const recQuery = db
      .select()
      .from(receivingInspection)
      .orderBy(desc(receivingInspection.dateTime))
      .limit(500)
      .$dynamic();

    const recRows = await (recConditions.length
      ? recQuery.where(and(...recConditions))
      : recQuery);

    // ── Merge + sort by dateTime descending ──────────────────────────────────
    const merged = [
      ...qaRows.map((r) => ({
        id:             r.id,
        source:         'qa-task',
        logId:          r.logId,
        name:           r.name,
        stampNumber:    r.stampNumber,
        aircraftNumber: r.aircraftNumber,
        taskNumber:     r.taskNumber,
        workOrder:      null as string | null,
        poNumber:       null as string | null,
        ncrNumber:      r.ncrNumber ?? null,
        status:         r.status,
        dateTime:       r.dateTime,
      })),
      ...recRows.map((r) => ({
        id:             r.id,
        source:         'rec-inspection',
        logId:          r.logId,
        name:           r.name,
        stampNumber:    r.stampNumber,
        aircraftNumber: null as string | null,
        taskNumber:     null as string | null,
        workOrder:      null as string | null,
        poNumber:       r.poNumber,
        ncrNumber:      r.recNcrNumber ?? null,
        status:         r.status,
        dateTime:       r.dateTime,
      })),
    ].sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());

    res.json(merged);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch QA activities', message: String(error) });
  }
}
