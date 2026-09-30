/**
 * POST /api/admin/import/inventory
 *
 * Bulk insert inventory_tracker seed rows (kit/PO baseline).
 * Skip-on-duplicate: if a row with the same aircraftNumber + kitNumber (partNumber)
 * already exists it is skipped — use the Inventory Tracker UI to edit live rows.
 *
 * Body: { rows: Array<{ aircraftNumber, kitNumber, poNumber, itemName?, partNumber? }> }
 *   kitNumber  → stored as partNumber (the "Kit ID" column)
 *   itemName   → stored as itemName (defaults to kitNumber if blank)
 *   partNumber → informational only; stored as itemDescription prefix if provided
 *
 * Returns: { inserted, skipped, errors, results }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { inventoryTracker } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

interface InventoryRow {
  aircraftNumber: string;
  kitNumber:      string;
  poNumber?:      string;
  itemName?:      string;
  partNumber?:    string;
}

interface RowResult {
  key:      string;
  status:   'inserted' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    // inventory_tracker has no tenant_id column — it is a global table
    getTenant(res); // still validate the request comes from an authenticated admin session
    const { rows } = req.body as { rows: InventoryRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const aircraftNumber = raw.aircraftNumber?.toString().trim();
      const kitNumber      = raw.kitNumber?.toString().trim();
      const poNumber       = raw.poNumber?.toString().trim() || null;
      const itemName       = raw.itemName?.toString().trim() || kitNumber;
      const partNumber     = raw.partNumber?.toString().trim() || null;
      const key = `${aircraftNumber}/${kitNumber}`;

      if (!aircraftNumber || !kitNumber) {
        results.push({ key: key || '(blank)', status: 'error', message: 'aircraftNumber and kitNumber are required' });
        errors++;
        continue;
      }

      try {
        // Check duplicate: same aircraft + kit ID (partNumber column)
        const existing = await db
          .select({ id: inventoryTracker.id })
          .from(inventoryTracker)
          .where(and(
            eq(inventoryTracker.aircraftNumber, aircraftNumber),
            eq(inventoryTracker.partNumber, kitNumber),
          ));

        if (existing.length > 0) {
          results.push({ key, status: 'skipped', message: 'kit already exists' });
          skipped++;
          continue;
        }

        await db.insert(inventoryTracker).values({
          aircraftNumber,
          partNumber:      kitNumber,          // Kit ID stored in partNumber column
          itemName:        itemName ?? kitNumber,
          poNumber:        poNumber ?? undefined,
          itemDescription: partNumber ? `Part #: ${partNumber}` : undefined,
          status:          'In stock',
          stock:           0,
        });
        results.push({ key, status: 'inserted' });
        inserted++;
      } catch (rowErr) {
        results.push({ key, status: 'error', message: String(rowErr) });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_INVENTORY',
      entityType: 'inventory_tracker',
      entityId:   'bulk',
      newValue:   { inserted, skipped, errors, total: rows.length },
    });

    res.json({ inserted, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk inventory import failed', message: String(err) });
  }
}
