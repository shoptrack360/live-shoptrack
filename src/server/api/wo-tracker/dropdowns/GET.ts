import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { workOrders, aircraft } from '../../../db/schema.js';
import { asc, eq } from 'drizzle-orm';

// Steps are fixed per the WO tracker spec
const STEPS = [
  'Step 1',
  'Step 2',
  'Step 3',
  'Step 4',
  'Step 5',
  'Step 6',
  'Step 7',
  'Step 8',
  'Step 9',
  'Step 10',
];

export default async function handler(_req: Request, res: Response) {
  try {
    const [woRows, aircraftRows] = await Promise.all([
      db.select({ orderNumber: workOrders.orderNumber })
        .from(workOrders)
        .where(eq(workOrders.active, true))
        .orderBy(asc(workOrders.orderNumber)),
      db.select({ serialNumber: aircraft.serialNumber })
        .from(aircraft)
        .where(eq(aircraft.active, true))
        .orderBy(asc(aircraft.serialNumber)),
    ]);

    res.json({
      workOrders: woRows.map(r => r.orderNumber),
      aircraft: aircraftRows.map(r => r.serialNumber),
      steps: STEPS,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch WO dropdown data', message: String(err) });
  }
}
