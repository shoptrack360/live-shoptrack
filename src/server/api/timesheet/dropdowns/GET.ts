import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, tasks } from '../../../db/schema.js';
import { asc, eq, and, or, isNull } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { resolveRevForSN } from '../../../lib/resolve-rev.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Optional: caller passes ?aircraftSN=S/N%201052 to get S/N-resolved rev levels
    const rawSN = typeof req.query.aircraftSN === 'string' ? req.query.aircraftSN.trim() : '';

    // Optional: ?line=TF-200 — filter aircraft to a specific product line.
    // null/missing = show all (admin bypass or user assigned to all lines).
    const lineFilter = typeof req.query.line === 'string' && req.query.line.trim()
      ? req.query.line.trim().toUpperCase()
      : null;

    const aircraftWhere = lineFilter
      ? and(
          eq(aircraft.tenantId, tenant.id),
          eq(aircraft.active, 1 as unknown as boolean),
          or(
            eq(aircraft.productLine, lineFilter),
            isNull(aircraft.productLine),
          ),
        )
      : and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, 1 as unknown as boolean));

    const [aircraftRows, taskRows] = await Promise.all([
      db.select({ serialNumber: aircraft.serialNumber })
        .from(aircraft)
        .where(aircraftWhere)
        .orderBy(asc(aircraft.serialNumber)),
      db.select({ taskNumber: tasks.taskNumber, revLevel: tasks.revLevel })
        .from(tasks)
        .where(and(eq(tasks.tenantId, tenant.id), eq(tasks.active, 1 as unknown as boolean)))
        .orderBy(asc(tasks.taskNumber), asc(tasks.revLevel)),
    ]);

    // Normalize serial numbers: strip leading "S/N " prefix, dedup, numeric sort, re-add prefix
    const normalized = Array.from(
      new Set(aircraftRows.map(r => r.serialNumber.replace(/^S\/N\s+/i, '').trim()))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    // Dedup tasks: if the same taskNumber appears with multiple revLevel rows in the
    // tasks table, keep only the last one (highest rev alphabetically — matches the
    // orderBy asc(revLevel) so the last entry per taskNumber is the highest rev).
    const dedupedTasks = taskRows.filter((row, idx) => {
      const next = taskRows[idx + 1];
      return !next || next.taskNumber !== row.taskNumber;
    });

    // Resolve rev levels per task for the selected S/N (if provided)
    let resolvedRevs: Record<string, string> = {};
    if (rawSN) {
      const revResults = await Promise.all(
        dedupedTasks.map(async (t) => {
          const rev = await resolveRevForSN(tenant.id, t.taskNumber, rawSN);
          return { taskNumber: t.taskNumber, revLevel: rev ?? t.revLevel ?? '' };
        })
      );
      for (const r of revResults) {
        resolvedRevs[r.taskNumber] = r.revLevel;
      }
    }

    res.json({
      aircraft: normalized.map(sn => `S/N ${sn}`),
      tasks: dedupedTasks.map(r => {
        // Use S/N-resolved rev when available, otherwise fall back to static task rev
        const rev = rawSN
          ? (resolvedRevs[r.taskNumber] ?? r.revLevel ?? '').trim()
          : (r.revLevel?.trim() ?? '');
        return rev ? `${r.taskNumber}  (${rev})` : r.taskNumber;
      }),
      // Also expose the raw resolved map so the frontend can use it independently
      resolvedRevLevels: rawSN ? resolvedRevs : undefined,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch dropdown data', message: String(err) });
  }
}
