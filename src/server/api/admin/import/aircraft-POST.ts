/**
 * POST /api/admin/import/aircraft
 *
 * Bulk insert aircraft serial numbers.
 *
 * Body: { rows: Array<{ serialNumber, model?, description? }> }
 *
 * Behaviour per row:
 *   - If serialNumber does NOT exist for this tenant → INSERT (active = true).
 *   - If serialNumber ALREADY exists → SKIP (report as 'skipped').
 *     (Use PUT /api/admin/aircraft/:id to update an existing record.)
 *
 * Returns:
 *   { inserted, skipped, errors, results: RowResult[] }
 *
 * Max 1 000 rows per call.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 1000;

// Normalise date to MM-DD-YYYY (registry format).
// Accepts MM-DD-YYYY directly, or converts YYYY-MM-DD if supplied.
function toMmDdYyyy(val: string | null | undefined): string | null {
  if (!val) return null;
  const iso = val.match(/^(d{4})-(d{2})-(d{2})$/);
  if (iso) return `${iso[2]}-${iso[3]}-${iso[1]}`;
  return val; // already MM-DD-YYYY — pass through
}

interface AircraftImportRow {
  serialNumber:          string;
  model?:                string | null;
  description?:          string | null;
  productLine?:          string | null; // e.g. "TF-200" — optional
  deliveryDate?:         string | null; // YYYY-MM-DD — maps to promiseDeliveryDate
  promiseDeliveryDate?:  string | null; // alias accepted directly
}

interface RowResult {
  serialNumber: string;
  status: 'inserted' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: AircraftImportRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    // ── Phase 1: validate all rows up-front ──────────────────────────────────
    const validated: Array<{ row: AircraftImportRow; error?: string }> = rows.map(raw => {
      const serialNumber = raw.serialNumber?.toString().trim();
      if (!serialNumber) return { row: raw, error: 'serialNumber is required' };
      return {
        row: {
          serialNumber,
          model:        raw.model?.toString().trim()                      || null,
          description:  raw.description?.toString().trim()                || null,
          productLine:  raw.productLine?.toString().trim().toUpperCase()  || null,
          deliveryDate:        raw.deliveryDate?.toString().trim()              || null,
          promiseDeliveryDate: toMmDdYyyy((raw.promiseDeliveryDate ?? raw.deliveryDate)?.toString().trim()),
        },
      };
    });

    // ── Phase 2: fetch existing serial numbers for this tenant in one query ──
    const validRows = validated.filter(v => !v.error);
    const existingRows = validRows.length > 0
      ? await db
          .select({ serialNumber: aircraft.serialNumber })
          .from(aircraft)
          .where(eq(aircraft.tenantId, tenant.id))
      : [];
    const existingSet = new Set(existingRows.map(r => r.serialNumber.toLowerCase()));

    const results: RowResult[] = [];
    let inserted = 0, skipped = 0, errors = 0;

    // Collect validation errors first
    for (const v of validated) {
      if (v.error) {
        results.push({
          serialNumber: v.row.serialNumber?.toString().trim() || '(blank)',
          status: 'error',
          message: v.error,
        });
        errors++;
      }
    }

    // ── Phase 3: insert or skip ───────────────────────────────────────────────
    for (const v of validRows) {
      const sn = v.row.serialNumber;

      if (existingSet.has(sn.toLowerCase())) {
        results.push({ serialNumber: sn, status: 'skipped', message: 'Serial number already exists' });
        skipped++;
        continue;
      }

      try {
        await db.insert(aircraft).values({
          tenantId:     tenant.id,
          serialNumber: sn,
          model:        v.row.model        ?? null,
          description:  v.row.description  ?? null,
          productLine:  v.row.productLine  ?? null,
          deliveryDate:        v.row.deliveryDate        ?? null,
          promiseDeliveryDate: v.row.promiseDeliveryDate ?? null,
          active:       1 as unknown as boolean,
        });
        results.push({ serialNumber: sn, status: 'inserted' });
        inserted++;
        // Track in existingSet to handle duplicates within the same batch
        existingSet.add(sn.toLowerCase());
      } catch (rowErr) {
        const msg = String(rowErr);
        results.push({
          serialNumber: sn,
          status: 'error',
          message: msg.includes('Duplicate') || msg.includes('unique')
            ? 'Serial number already exists (race condition)'
            : msg,
        });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_AIRCRAFT',
      entityType: 'aircraft',
      entityId:   'bulk',
      newValue:   { inserted, skipped, errors, total: rows.length },
    });

    res.json({ inserted, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk aircraft import failed', message: String(err) });
  }
}
