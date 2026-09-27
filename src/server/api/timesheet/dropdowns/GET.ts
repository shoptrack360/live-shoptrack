import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { aircraft, tasks } from '../../../db/schema.js';
import { asc, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const [aircraftRows, taskRows] = await Promise.all([
      db.select({ serialNumber: aircraft.serialNumber })
        .from(aircraft)
        .where(and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, true)))
        .orderBy(asc(aircraft.serialNumber)),
      db.select({ taskNumber: tasks.taskNumber, revLevel: tasks.revLevel })
        .from(tasks)
        .where(and(eq(tasks.tenantId, tenant.id), eq(tasks.active, true)))
        .orderBy(asc(tasks.taskNumber), asc(tasks.revLevel)),
    ]);

    // Normalize serial numbers: strip leading "S/N " prefix, then dedup, then re-add prefix
    const normalized = Array.from(
      new Set(aircraftRows.map(r => r.serialNumber.replace(/^S\/N\s+/i, '').trim()))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    res.json({
      aircraft: normalized.map(sn => `S/N ${sn}`),
      tasks: taskRows.map(r => {
        const sn = r.revLevel?.trim() ?? '';
        return sn ? `${r.taskNumber}  (${sn})` : r.taskNumber;
      }),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch dropdown data', message: String(err) });
  }
}
