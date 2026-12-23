import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { qaTaskApprovals, receivingInspection, qaInspections, aircraft } from '../../../db/schema.js';
import { desc, inArray, and, gte, lt, eq, sql, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { date, sn, task, line, period } = req.query as Record<string, string | undefined>;

    const snListRaw: string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean)   : [];
    const taskList:  string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const lineVal    = line?.trim() ?? '';

    // When a model filter is active, resolve matching S/Ns and restrict snList
    let snList = snListRaw;
    if (lineVal) {
      const lineAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          sql`TRIM(${aircraft.productLine}) = TRIM(${lineVal})` as unknown as SQL,
        ));
      const lineSns = lineAircraft.map((r) => r.sn);
      snList = snListRaw.length ? snListRaw.filter((s) => lineSns.includes(s)) : lineSns;
      // Also build prefixed list for qaTaskApprovals (stores "S/N QF-2001")
    }

    // Legacy single-date filter (still supported); period takes precedence if provided
    // Use -07:00 (America/Phoenix — MST, no DST) so midnight boundaries match Arizona
    // calendar days, not UTC midnight (which would be 5 PM Arizona the day before).
    let dateStart: Date | null = null;
    let dateEnd:   Date | null = null;
    if (date && !period) {
      dateStart = new Date(`${date}T00:00:00-07:00`);
      dateEnd   = new Date(`${date}T23:59:59.999-07:00`);
    }

    const range = getPeriodRange(period);

    // ── QA Task Approvals ────────────────────────────────────────────────────
    // qaTaskApprovals.aircraftNumber stores "S/N QF-2001" — prefix bare S/Ns before matching
    const snListPrefixed = snList.map((s) => s.startsWith('S/N ') ? s : 'S/N ' + s);
    const qaConditions: SQL[] = [eq(qaTaskApprovals.tenantId, tenant.id) as SQL];
    if (snListPrefixed.length) qaConditions.push(inArray(qaTaskApprovals.aircraftNumber, snListPrefixed));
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
    if (snList.length) {
      const snPh = sql.join(snList.map((s) => sql`${s}`), sql`, `);
      inspConditions.push(sql`TRIM(REPLACE(REPLACE(aircraft_sn, 'S/N ', ''), 'S/N', '')) IN (${snPh})` as unknown as SQL);
    }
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
