import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { qaTaskApprovals, qaInspections, aircraft } from '../../../db/schema.js';
import { desc, inArray, and, gte, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

// qaTaskApprovals.aircraftNumber stores "S/N QF-2001" (prefixed)
// qaInspections.aircraftSN stores "QF-2001" (bare)
// aircraft.serialNumber stores "QF-2001" (bare)

function toQaApprovalSn(bare: string): string {
  return bare.startsWith('S/N ') ? bare : `S/N ${bare}`;
}

function toBare(sn: string): string {
  return sn.replace(/^S\/N\s*/i, '').trim();
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, task, wo, line, period } = req.query as Record<string, string | undefined>;

    // Parse filter lists — inputs may arrive as bare or prefixed S/Ns
    const snListRaw: string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList:  string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const woList:    string[] = wo   ? wo.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const lineVal    = line?.trim() ?? '';

    // Normalise sn inputs to bare form for consistent comparison
    const snListBare = snListRaw.map(toBare);

    const range = getPeriodRange(period);

    // ── Resolve bare S/Ns for line (Model) filter ──────────────────────────────
    // When a line filter is active, resolve matching S/Ns from aircraft table.
    let effectiveBareSns: string[] = snListBare; // bare S/Ns to match against
    if (lineVal) {
      const lineAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          eq(aircraft.productLine, lineVal),
          eq(aircraft.active, 1 as unknown as boolean),
        ));
      const lineBare = lineAircraft.map((r) => r.sn);
      effectiveBareSns = snListBare.length
        ? snListBare.filter((s) => lineBare.includes(s))
        : lineBare;
      if (effectiveBareSns.length === 0) {
        res.json([]);
        return;
      }
    }

    // ── qaTaskApprovals (AppSheet / Datastream-sourced) ──────────────────────
    // aircraftNumber stored as "S/N QF-2001" — must match with prefix
    // No workOrder column — exclude these rows entirely when WO filter is active
    const qaConditions: SQL[] = [eq(qaTaskApprovals.tenantId, tenant.id) as SQL];
    if (effectiveBareSns.length) {
      // Build prefixed list for matching against qaTaskApprovals.aircraftNumber
      const prefixedSns = effectiveBareSns.map(toQaApprovalSn);
      qaConditions.push(inArray(qaTaskApprovals.aircraftNumber, prefixedSns));
    }
    if (taskList.length) qaConditions.push(inArray(qaTaskApprovals.taskNumber, taskList));
    if (range)           qaConditions.push(gte(qaTaskApprovals.dateTime, range.from) as SQL);

    const qaRows = woList.length
      ? [] // WO filter: qaTaskApprovals has no WO column — exclude these rows when WO is specified
      : await db
          .select()
          .from(qaTaskApprovals)
          .where(and(...qaConditions))
          .orderBy(desc(qaTaskApprovals.dateTime))
          .limit(500);

    // ── qaInspections (portal QA Tracker modal) ──────────────────────────────
    // aircraftSN stored as bare "QF-2001"
    const inspConditions: SQL[] = [eq(qaInspections.tenantId, tenant.id) as SQL];
    if (effectiveBareSns.length) inspConditions.push(inArray(qaInspections.aircraftSN, effectiveBareSns));
    if (taskList.length)         inspConditions.push(inArray(qaInspections.taskNumber, taskList));
    if (woList.length)           inspConditions.push(inArray(qaInspections.workOrderNumber, woList));
    if (range)                   inspConditions.push(gte(qaInspections.createdAt, range.from) as SQL);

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
