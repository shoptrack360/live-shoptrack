import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { workOrders, aircraft } from '../../../db/schema.js';
import { asc, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

// Steps are fixed per the WO tracker spec
const STEPS = [
  'Step 1', 'Step 2', 'Step 3', 'Step 4', 'Step 5',
  'Step 6', 'Step 7', 'Step 8', 'Step 9', 'Step 10',
];

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const [woRows, aircraftRows] = await Promise.all([
      db.select({ orderNumber: workOrders.orderNumber })
        .from(workOrders)
        .where(and(eq(workOrders.tenantId, tenant.id), eq(workOrders.active, true)))
        .orderBy(asc(workOrders.orderNumber)),
      db.select({ serialNumber: aircraft.serialNumber })
        .from(aircraft)
        .where(and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, true)))
        .orderBy(asc(aircraft.serialNumber)),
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
      steps: STEPS,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch WO dropdown data', message: String(err) });
  }
}
