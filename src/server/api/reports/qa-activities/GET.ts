import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaTaskApprovals, receivingInspection, qaInspections } from '../../../db/schema.js';
import { desc, inArray, and, gte, lt, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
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
    const qaConditions: SQL[] = [eq(qaTaskApprovals.tenantId, tenant.id) as SQL];
    if (snList.length)   qaConditions.push(inArray(qaTaskApprovals.aircraftNumber, snList));
    if (taskList.length) qaConditions.push(inArray(qaTaskApprovals.taskNumber, taskList));
    if (range) {
      qaConditions.push(gte(qaTaskApprovals.dateTime, range.from) as SQL);
    } else if (dateStart && dateEnd) {
      qaConditions.push(gte(qaTaskApprovals.dateTime, dateStart));
      qaConditions.push(lt(qaTaskApprovals.dateTime, dateEnd));
    }

    const qaRows = await db
      .select()
      .from(qaTaskApprovals)
      .where(and(...qaConditions))
      .orderBy(desc(qaTaskApprovals.dateTime))
      .limit(500);

    // ── Receiving Inspection ─────────────────────────────────────────────────
    const recConditions: SQL[] = [eq(receivingInspection.tenantId, tenant.id) as SQL];
    if (range) {
      recConditions.push(gte(receivingInspection.dateTime, range.from) as SQL);
    } else if (dateStart && dateEnd) {
      recConditions.push(gte(receivingInspection.dateTime, dateStart));
      recConditions.push(lt(receivingInspection.dateTime, dateEnd));
    }

    const recRows = await db
      .select()
      .from(receivingInspection)
      .where(and(...recConditions))
      .orderBy(desc(receivingInspection.dateTime))
      .limit(500);

    // ── QA Inspections (modal-based, with photo) ─────────────────────────────
    const inspConditions: SQL[] = [eq(qaInspections.tenantId, tenant.id) as SQL];
    if (snList.length)   inspConditions.push(inArray(qaInspections.aircraftSN, snList));
    if (taskList.length) inspConditions.push(inArray(qaInspections.taskNumber, taskList));
    if (range) {
      inspConditions.push(gte(qaInspections.createdAt, range.from) as SQL);
    } else if (dateStart && dateEnd) {
      inspConditions.push(gte(qaInspections.createdAt, dateStart));
      inspConditions.push(lt(qaInspections.createdAt, dateEnd));
    }

    const inspRows = await db
      .select()
      .from(qaInspections)
      .where(and(...inspConditions))
      .orderBy(desc(qaInspections.createdAt))
      .limit(500);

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
        photoUrl:       null as string | null,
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
        photoUrl:       null as string | null,
      })),
      ...inspRows.map((r) => ({
        id:             r.id,
        source:         'qa-inspect',
        logId:          r.inspectionId,
        name:           r.inspectorName,
        stampNumber:    r.inspectorStamp,
        aircraftNumber: r.aircraftSN ?? null,
        taskNumber:     r.taskNumber ?? null,
        workOrder:      r.workOrderNumber ?? null,
        poNumber:       null as string | null,
        ncrNumber:      null as string | null,
        status:         r.result,
        dateTime:       r.createdAt,
        photoUrl:       (r as typeof r & { photoUrl?: string | null }).photoUrl ?? null,
      })),
    ].sort((a, b) => new Date(b.dateTime ?? 0).getTime() - new Date(a.dateTime ?? 0).getTime());

    res.json(merged);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch QA activities', message: String(error) });
  }
}
