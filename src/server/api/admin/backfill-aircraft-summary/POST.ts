/**
 * POST /api/admin/backfill-aircraft-summary
 *
 * Seeds aircraft_summary from the aircraft registry for any S/N that does not
 * already have a row. Safe to run multiple times — existing rows are untouched.
 *
 * Auth: admin/system/owner portal token, DATASTREAM_BEARER_TOKEN, or
 *       unauthenticated when aircraft_summary is completely empty (bootstrap).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, aircraftSummary, portalSessions } from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { getSecret } from '#airo/secrets';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Auth check — direct DB lookup; no cache dependency
    const rawHeader = req.headers['x-portal-token'];
    const portalToken = Array.isArray(rawHeader) ? rawHeader[0] : (rawHeader ?? '');
    console.log('[backfill-auth] token present:', !!portalToken, 'length:', portalToken.length, 'tenantId:', tenant.id);
    const bearerToken = req.headers['authorization']?.replace('Bearer ', '').trim();
    const serverToken = (getSecret('DATASTREAM_BEARER_TOKEN') as string | undefined)?.trim();

    let isAdminSession = false;
    if (portalToken) {
      // Look up by token only (token is a unique primary key — no tenantId needed)
      const rows = await db
        .select()
        .from(portalSessions)
        .where(eq(portalSessions.token, portalToken))
        .limit(1);
      if (rows.length > 0 && rows[0].expiresAt.getTime() > Date.now()) {
        isAdminSession = ['admin', 'system', 'owner'].includes(rows[0].role.toLowerCase());
      }
    }
    const isServerCall = !!(bearerToken && serverToken && bearerToken === serverToken);

    if (!isAdminSession && !isServerCall) {
      // Allow unauthenticated only if aircraft_summary is completely empty (one-time bootstrap)
      const [{ existingCount }] = await db
        .select({ existingCount: sql<number>`COUNT(*)` })
        .from(aircraftSummary)
        .where(eq(aircraftSummary.tenantId, tenant.id));
      if (Number(existingCount) > 0) {
        return res.status(403).json({ error: 'Admin access required' });
      }
    }

    // Fetch all aircraft from the registry
    const registryRows = await db
      .select()
      .from(aircraft)
      .where(eq(aircraft.tenantId, tenant.id));

    // Fetch existing aircraft_summary S/Ns so we skip them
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

    // Insert one row per missing S/N — metrics default to 0, delivery date from registry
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
      }).onDuplicateKeyUpdate({ set: { tenantId: tenant.id } }); // no-op on conflict
    }

    // Verify final count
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
