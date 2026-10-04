import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaTaskApprovals, qaInspections } from '../../../db/schema.js';
import { desc, inArray, and, gte, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, task, period } = req.query as Record<string, string | undefined>;
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    // ── qaTaskApprovals (AppSheet / Datastream-sourced) ──────────────────────
    const qaConditions: SQL[] = [eq(qaTaskApprovals.tenantId, tenant.id) as SQL];
    if (snList.length)   qaConditions.push(inArray(qaTaskApprovals.aircraftNumber, snList));
    if (taskList.length) qaConditions.push(inArray(qaTaskApprovals.taskNumber, taskList));
    if (range)           qaConditions.push(gte(qaTaskApprovals.dateTime, range.from) as SQL);

    const qaRows = await db
      .select()
      .from(qaTaskApprovals)
      .where(and(...qaConditions))
      .orderBy(desc(qaTaskApprovals.dateTime))
      .limit(500);

    // ── qaInspections (portal QA Tracker modal) ──────────────────────────────
    const inspConditions: SQL[] = [eq(qaInspections.tenantId, tenant.id) as SQL];
    if (snList.length)   inspConditions.push(inArray(qaInspections.aircraftSN, snList));
    if (taskList.length) inspConditions.push(inArray(qaInspections.taskNumber, taskList));
    if (range)           inspConditions.push(gte(qaInspections.createdAt, range.from) as SQL);

    const inspRows = await db
      .select()
      .from(qaInspections)
      .where(and(...inspConditions))
      .orderBy(desc(qaInspections.createdAt))
      .limit(500);

    // ── Merge into unified shape ─────────────────────────────────────────────
    type Row = {
      id: number;
      logId: string;
      name: string;
      stampNumber: string;
      aircraftNumber: string | null;
      taskNumber: string | null;
      ncrNumber: string | null;
      status: string;
      dateTime: Date | null;
    };

    const merged: Row[] = [
      ...qaRows.map((r) => ({
        id:             r.id,
        logId:          r.logId,
        name:           r.name,
        stampNumber:    r.stampNumber,
        aircraftNumber: r.aircraftNumber ?? null,
        taskNumber:     r.taskNumber ?? null,
        ncrNumber:      r.ncrNumber ?? null,
        status:         r.status,
        dateTime:       r.dateTime ?? null,
      })),
      ...inspRows.map((r) => ({
        id:             r.id,
        logId:          r.inspectionId,
        name:           r.inspectorName,
        stampNumber:    r.inspectorStamp,
        aircraftNumber: r.aircraftSN ?? null,
        taskNumber:     r.taskNumber ?? null,
        ncrNumber:      null,
        status:         r.result,
        dateTime:       r.createdAt ?? null,
      })),
    ].sort((a, b) => new Date(b.dateTime ?? 0).getTime() - new Date(a.dateTime ?? 0).getTime());

    res.json(merged);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch QA task approvals', message: String(error) });
  }
}
