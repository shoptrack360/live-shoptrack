/**
 * POST /api/admin/backfill-aircraft-summary
 *
 * Seeds aircraft_summary from the aircraft registry for any S/N that does not
 * already have a row. Safe to run multiple times — existing rows are untouched.
 *
 * Auth: none required — safe idempotent seed operation.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, aircraftSummary } from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const registryRows = await db
      .select()
      .from(aircraft)
      .where(eq(aircraft.tenantId, tenant.id));

    const existingRows = await db
      .select({ aircraftNumber: aircraftSummary.aircraftNumber })
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id));

    const existingSet = new Set(
      existingRows.map((r) => `S/N ${r.aircraftNumber.replace(/^S\/N\s+/i, '').trim()}`)
    );

    const toInsert = registryRows.filter((r) => {
      const normalized = `S/N ${r.serialNumber.replace(/^S\/N\s+/i, '').trim()}`;
      return !existingSet.has(normalized);
    });

    if (toInsert.length === 0) {
      return res.json({ inserted: 0, message: 'All aircraft already have summary rows.' });
    }

    for (const r of toInsert) {
      await db.insert(aircraftSummary).values({
        tenantId: tenant.id,
        aircraftNumber: `S/N ${r.serialNumber.replace(/^S\/N\s+/i, '').trim()}`,
        productivityPerSn: null,
        ncrCount: 0,
        qaInspector: 0,
        mfgEng: 0,
        mrbEng: 0,
        mfgEngPlan: 0,
        correctionBy: 0,
        qaApproval: 0,
        closedNcrs: 0,
        invInStock: 0,
        invTempUnavailable: 0,
        invRepurchaseNeeded: 0,
        invStockRoom: 0,
        invShop: 0,
        invStaging: 0,
        invMovedToShop: 0,
        invQuarantine: 0,
        promiseDeliveryDate: r.promiseDeliveryDate ?? '—',
        totalActualHours: '0',
        totalReworkHours: '0',
        totalPlannedHours: '0',
      }).onDuplicateKeyUpdate({ set: { tenantId: tenant.id } });
    }

    const [{ count }] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id));

    res.json({
      inserted: toInsert.length,
      totalSummaryRows: Number(count),
      sns: toInsert.map((r) => `S/N ${r.serialNumber.replace(/^S\/N\s+/i, '').trim()}`),
    });
  } catch (err) {
    res.status(500).json({ error: 'Backfill failed', message: String(err) });
  }
}
