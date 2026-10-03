import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { workOrders, aircraft, taskPlanning } from '../../../db/schema.js';
import { asc, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const [woRows, aircraftRows, taskRows] = await Promise.all([
      db.select({ orderNumber: workOrders.orderNumber })
        .from(workOrders)
        .where(and(eq(workOrders.tenantId, tenant.id), eq(workOrders.active, true)))
        .orderBy(asc(workOrders.orderNumber)),
      db.select({ serialNumber: aircraft.serialNumber })
        .from(aircraft)
        .where(and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, true)))
        .orderBy(asc(aircraft.serialNumber)),
      // #8 — Steps come from the task planning registry, not a hardcoded list.
      // Distinct task numbers across all aircraft for this tenant, numeric sort.
      db.selectDistinct({ taskNumber: taskPlanning.taskNumber })
        .from(taskPlanning)
        .where(eq(taskPlanning.tenantId, tenant.id))
        .orderBy(asc(taskPlanning.taskNumber)),
    ]);

    res.json({
      workOrders: woRows.map(r => r.orderNumber),
      aircraft: (() => {
        // Normalize: strip "S/N " prefix, dedup, numeric sort, re-add prefix
        const bare = Array.from(
          new Set(aircraftRows.map(r => r.serialNumber.replace(/^S\/N\s+/i, '').trim()))
        ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        return bare.map(sn => `S/N ${sn}`);
      })(),
      // Distinct task numbers from task_planning; numeric sort for display
      steps: Array.from(new Set(taskRows.map(r => r.taskNumber)))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch WO dropdown data', message: String(err) });
  }
}
