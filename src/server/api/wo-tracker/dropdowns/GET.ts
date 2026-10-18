import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { workOrders, aircraft, woTemplates } from '../../../db/schema.js';
import { asc, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const woType = (req.query.type as string | undefined) ?? 'task';

    if (woType === 'mro') {
      // MRO WOs come from wo_templates where woType = 'mro'
      const [mroRows, aircraftRows] = await Promise.all([
        db.select({ woNumber: woTemplates.woNumber, woStatus: woTemplates.woStatus })
          .from(woTemplates)
          .where(and(eq(woTemplates.tenantId, tenant.id), eq(woTemplates.woType, 'mro')))
          .orderBy(asc(woTemplates.woNumber)),
        db.select({ serialNumber: aircraft.serialNumber })
          .from(aircraft)
          .where(and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, true)))
          .orderBy(asc(aircraft.serialNumber)),
      ]);

      const bare = Array.from(
        new Set(aircraftRows.map(r => r.serialNumber.replace(/^S\/N\s+/i, '').trim()))
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      return res.json({
        workOrders: mroRows
          .filter(r => r.woStatus !== 'CLOSED')
          .map(r => r.woNumber),
        aircraft: bare.map(sn => `S/N ${sn}`),
        steps: [],
      });
    }

    // Default: task WOs from work_orders table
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
        const bare = Array.from(
          new Set(aircraftRows.map(r => r.serialNumber.replace(/^S\/N\s+/i, '').trim()))
        ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        return bare.map(sn => `S/N ${sn}`);
      })(),
      steps: [],
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch WO dropdown data', message: String(err) });
  }
}
