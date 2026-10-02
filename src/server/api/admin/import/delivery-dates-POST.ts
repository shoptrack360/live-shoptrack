/**
 * POST /api/admin/import/delivery-dates
 *
 * Bulk update promise_delivery_date on existing aircraft rows.
 *
 * Body: { rows: Array<{ serialNumber, promiseDeliveryDate }> }
 *
 * Behaviour per row:
 *   - If serialNumber exists for this tenant → UPDATE promise_delivery_date.
 *   - If serialNumber does NOT exist → report as 'error' (aircraft must be registered first).
 *
 * Returns:
 *   { updated, errors, results: RowResult[] }
 *
 * Max 1 000 rows per call.
 * Date format: MM-DD-YYYY (stored as varchar; no parsing enforced — client supplies as-is).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { aircraft } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 1000;

interface DeliveryDateRow {
  serialNumber: string;
  promiseDeliveryDate: string;
}

interface RowResult {
  serialNumber: string;
  status: 'updated' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: DeliveryDateRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    // Validate rows
    const validated = rows.map(raw => {
      const serialNumber = raw.serialNumber?.toString().trim();
      const promiseDeliveryDate = raw.promiseDeliveryDate?.toString().trim() || null;
      if (!serialNumber) return { serialNumber: '(blank)', error: 'serialNumber is required' };
      return { serialNumber, promiseDeliveryDate };
    });

    // Fetch existing aircraft for this tenant
    const existingRows = await db
      .select({ id: aircraft.id, serialNumber: aircraft.serialNumber })
      .from(aircraft)
      .where(eq(aircraft.tenantId, tenant.id));
    const existingMap = new Map(existingRows.map(r => [r.serialNumber.toLowerCase(), r.id]));

    const results: RowResult[] = [];
    let updated = 0, errors = 0;

    for (const v of validated) {
      if ('error' in v) {
        results.push({ serialNumber: v.serialNumber, status: 'error', message: v.error });
        errors++;
        continue;
      }

      const aircraftId = existingMap.get(v.serialNumber.toLowerCase());
      if (!aircraftId) {
        results.push({ serialNumber: v.serialNumber, status: 'error', message: 'Aircraft S/N not found — register it first' });
        errors++;
        continue;
      }

      try {
        await db.update(aircraft)
          .set({ promiseDeliveryDate: v.promiseDeliveryDate })
          .where(and(eq(aircraft.id, aircraftId), eq(aircraft.tenantId, tenant.id)));
        results.push({ serialNumber: v.serialNumber, status: 'updated' });
        updated++;
      } catch (rowErr) {
        results.push({ serialNumber: v.serialNumber, status: 'error', message: String(rowErr) });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_DELIVERY_DATES',
      entityType: 'aircraft',
      entityId:   'bulk',
      newValue:   { updated, errors, total: rows.length },
    });

    res.json({ updated, skipped: 0, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk delivery date import failed', message: String(err) });
  }
}
