import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, tasks, tenantProductLines, employeeTraining } from '../../../db/schema.js';
import { asc, eq, and, or, isNull, inArray } from 'drizzle-orm';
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

    // Optional: ?model=QF-400 — filter aircraft to a specific model.
    // Takes precedence over ?line= when both are present (model is more specific).
    const modelFilter = typeof req.query.model === 'string' && req.query.model.trim()
      ? req.query.model.trim()
      : null;

    // Optional: ?stamp=1042 — filter tasks to those the tech is trained for.
    // null/missing = show all tasks (admin bypass or no stamp).
    const stampFilter = typeof req.query.stamp === 'string' && req.query.stamp.trim()
      ? req.query.stamp.trim()
      : null;

    const aircraftWhere = modelFilter
      ? and(
          eq(aircraft.tenantId, tenant.id),
          eq(aircraft.active, 1 as unknown as boolean),
          eq(aircraft.model, modelFilter),
        )
      : lineFilter
        ? and(
            eq(aircraft.tenantId, tenant.id),
            eq(aircraft.active, 1 as unknown as boolean),
            or(
              eq(aircraft.productLine, lineFilter),
              isNull(aircraft.productLine),
            ),
          )
        : and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, 1 as unknown as boolean));

    // If stamp filter is present, resolve qualified task numbers from employee_training.
    // badge_number in employee_training stores the stamp number (operational ID).
    let qualifiedTaskNumbers: string[] | null = null;
    if (stampFilter) {
      const trainingRows = await db
        .select({ taskNumber: employeeTraining.taskNumber })
        .from(employeeTraining)
        .where(and(
          eq(employeeTraining.tenantId, tenant.id),
          eq(employeeTraining.badgeNumber, stampFilter),
          eq(employeeTraining.active, 1 as unknown as boolean),
        ));
      // Only apply filter if training records exist for this stamp.
      // If no records found (e.g. new tenant, data not yet loaded), fall back to all tasks.
      const qualified = trainingRows
        .map(r => r.taskNumber?.trim())
        .filter((t): t is string => !!t);
      if (qualified.length > 0) qualifiedTaskNumbers = qualified;
    }

    // Fetch product line targets so we can cap each line's aircraft count
    const taskWhere = qualifiedTaskNumbers
      ? and(
          eq(tasks.tenantId, tenant.id),
          eq(tasks.active, 1 as unknown as boolean),
          inArray(tasks.taskNumber, qualifiedTaskNumbers),
        )
      : and(eq(tasks.tenantId, tenant.id), eq(tasks.active, 1 as unknown as boolean));

    const [aircraftRows, taskRows, productLineRows] = await Promise.all([
      db.select({ serialNumber: aircraft.serialNumber, productLine: aircraft.productLine })
        .from(aircraft)
        .where(aircraftWhere)
        .orderBy(asc(aircraft.serialNumber)),
      db.select({ taskNumber: tasks.taskNumber, revLevel: tasks.revLevel })
        .from(tasks)
        .where(taskWhere)
        .orderBy(asc(tasks.taskNumber), asc(tasks.revLevel)),
      db.select({ name: tenantProductLines.name, targetAircraftInFlow: tenantProductLines.targetAircraftInFlow })
        .from(tenantProductLines)
        .where(and(
          eq(tenantProductLines.tenantId, tenant.id),
          eq(tenantProductLines.active, 1 as unknown as boolean),
        )),
    ]);

    // Build a map of productLine → targetAircraftInFlow
    const lineTargets = new Map<string, number>();
    for (const pl of productLineRows) {
      lineTargets.set(pl.name.toUpperCase(), pl.targetAircraftInFlow ?? 10);
    }

    // Normalize serial numbers: strip leading "S/N " prefix, numeric sort
    const normalized = aircraftRows.map(r => ({
      sn: r.serialNumber.replace(/^S\/N\s+/i, '').trim(),
      productLine: r.productLine?.toUpperCase() ?? null,
    }));

    // Deduplicate SNs
    const seen = new Set<string>();
    const deduped = normalized.filter(r => {
      if (seen.has(r.sn)) return false;
      seen.add(r.sn);
      return true;
    });

    // Sort numerically
    deduped.sort((a, b) => a.sn.localeCompare(b.sn, undefined, { numeric: true }));

    // Cap per product line using targetAircraftInFlow.
    // Aircraft with no productLine (unassigned) are included without a cap.
    const lineCounts = new Map<string, number>();
    const capped = deduped.filter(r => {
      if (!r.productLine) return true; // unassigned — always include
      const target = lineTargets.get(r.productLine) ?? 10;
      const count = lineCounts.get(r.productLine) ?? 0;
      if (count >= target) return false;
      lineCounts.set(r.productLine, count + 1);
      return true;
    });

    // Dedup tasks: keep only the last (highest rev) per taskNumber
    const allDedupedTasks = taskRows.filter((row, idx) => {
      const next = taskRows[idx + 1];
      return !next || next.taskNumber !== row.taskNumber;
    });

    // Task prefix filter — when a model or product line is selected, restrict tasks to
    // those whose task number starts with the matching product line prefix (e.g. "QD-400-").
    // Task numbers carry the product line prefix by convention (e.g. QD-400-0001).
    // When ?model= is used, derive the product line(s) from the fetched aircraft rows.
    // When ?line= is used directly, use it as the prefix.
    // This prevents techs from seeing tasks from other programs in their dropdown.
    let taskPrefixes: string[] | null = null;
    if (modelFilter) {
      // Collect distinct product lines from the aircraft rows returned for this model
      const plSet = new Set<string>();
      for (const r of aircraftRows) {
        if (r.productLine) plSet.add(r.productLine.toUpperCase());
      }
      if (plSet.size > 0) taskPrefixes = Array.from(plSet).map(pl => `${pl}-`);
    } else if (lineFilter) {
      taskPrefixes = [`${lineFilter}-`];
    }

    const dedupedTasks = taskPrefixes
      ? allDedupedTasks.filter(t =>
          taskPrefixes!.some(prefix => t.taskNumber.toUpperCase().startsWith(prefix))
        )
      : allDedupedTasks;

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
      aircraft: capped.map(r => `S/N ${r.sn}`),
      tasks: dedupedTasks.map(r => {
        const rev = rawSN
          ? (resolvedRevs[r.taskNumber] ?? r.revLevel ?? '').trim()
          : (r.revLevel?.trim() ?? '');
        return rev ? `${r.taskNumber}  (${rev})` : r.taskNumber;
      }),
      resolvedRevLevels: rawSN ? resolvedRevs : undefined,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch dropdown data', message: String(err) });
  }
}
