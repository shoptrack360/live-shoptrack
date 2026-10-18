/**
 * GET /api/qa/inp-log
 *
 * Returns paginated QA inspection history from qa_task_approvals.
 * Query params:
 *   page        — 1-based page number (default 1)
 *   pageSize    — rows per page (default 50, max 200)
 *   aircraftSN  — filter by aircraft_number (optional)
 *   taskNumber  — filter by task_number (optional)
 *   inspector   — filter by name (optional)
 *   result      — filter by status (optional, e.g. "APPROVED", "REJECTED")
 *   dateFrom    — ISO date string, inclusive (optional)
 *   dateTo      — ISO date string, inclusive (optional)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { qaTaskApprovals } from '../../../db/schema.js';
import { eq, and, gte, lte, like, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const {
      page      = '1',
      pageSize  = '50',
      aircraftSN,
      taskNumber,
      inspector,
      result,
      dateFrom,
      dateTo,
    } = req.query as Record<string, string>;

    const pg   = Math.max(1, parseInt(page, 10) || 1);
    const size = Math.min(200, Math.max(1, parseInt(pageSize, 10) || 50));
    const offset = (pg - 1) * size;

    const conditions = [eq(qaTaskApprovals.tenantId, tenant.id)];
    if (aircraftSN) conditions.push(like(qaTaskApprovals.aircraftNumber, `%${aircraftSN.trim()}%`));
    if (taskNumber) conditions.push(like(qaTaskApprovals.taskNumber,     `%${taskNumber.trim()}%`));
    if (inspector)  conditions.push(like(qaTaskApprovals.name,           `%${inspector.trim()}%`));
    if (result)     conditions.push(like(qaTaskApprovals.status,         `%${result.trim()}%`));
    if (dateFrom)   conditions.push(gte(qaTaskApprovals.dateTime, new Date(dateFrom)));
    if (dateTo) {
      const to = new Date(dateTo);
      to.setHours(23, 59, 59, 999);
      conditions.push(lte(qaTaskApprovals.dateTime, to));
    }

    const where = and(...conditions);

    const [countRow] = await db
      .select({ total: sql<number>`COUNT(*)` })
      .from(qaTaskApprovals)
      .where(where);

    const rows = await db
      .select()
      .from(qaTaskApprovals)
      .where(where)
      .orderBy(sql`${qaTaskApprovals.dateTime} DESC`)
      .limit(size)
      .offset(offset);

    res.json({
      total:    Number(countRow.total ?? 0),
      page:     pg,
      pageSize: size,
      rows: rows.map((r) => ({
        id:             r.id,
        logId:          r.logId,
        name:           r.name,
        stampNumber:    r.stampNumber,
        aircraftNumber: r.aircraftNumber,
        taskNumber:     r.taskNumber,
        ncrNumber:      r.ncrNumber ?? null,
        status:         r.status,
        dateTime:       r.dateTime,
        createdAt:      r.createdAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load inspection log', message: String(err) });
  }
}
