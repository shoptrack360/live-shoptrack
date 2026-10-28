import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { workOrders, aircraft, woTemplates } from '../../../db/schema.js';
import { asc, eq, and, or, isNull } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const woType = (req.query.type as string | undefined) ?? 'task';

    // Optional: ?line=TF-200 — filter aircraft to a specific product line.
    const lineFilter = typeof req.query.line === 'string' && req.query.line.trim()
      ? req.query.line.trim().toUpperCase()
      : null;

    if (woType === 'mro') {
      // MRO WOs and their N Numbers come from wo_templates where woType = 'mro'
      const mroRows = await db
        .select({ woNumber: woTemplates.woNumber, woStatus: woTemplates.woStatus, aircraftSN: woTemplates.aircraftSN })
        .from(woTemplates)
        .where(and(eq(woTemplates.tenantId, tenant.id), eq(woTemplates.woType, 'mro')))
        .orderBy(asc(woTemplates.woNumber));

      // Deduplicate non-null N Numbers from the MRO templates only
      const nNumbers = Array.from(
        new Set(
          mroRows
            .map(r => r.aircraftSN?.trim())
            .filter((v): v is string => !!v)
        )
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      return res.json({
        workOrders: mroRows
          .filter(r => r.woStatus !== 'CLOSED')
          .map(r => r.woNumber),
        aircraft: nNumbers,
        steps: [],
      });
    }

    // Default: task WOs from work_orders table
    const aircraftWhere = lineFilter
      ? and(
          eq(aircraft.tenantId, tenant.id),
          eq(aircraft.active, 1 as unknown as boolean),
          or(eq(aircraft.productLine, lineFilter), isNull(aircraft.productLine)),
        )
      : and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, 1 as unknown as boolean));

    const [woRows, aircraftRows] = await Promise.all([
      db.select({ orderNumber: workOrders.orderNumber })
        .from(workOrders)
        .where(and(eq(workOrders.tenantId, tenant.id), eq(workOrders.active, 1 as unknown as boolean)))
        .orderBy(asc(workOrders.orderNumber)),
      db.select({ serialNumber: aircraft.serialNumber })
        .from(aircraft)
        .where(aircraftWhere)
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
