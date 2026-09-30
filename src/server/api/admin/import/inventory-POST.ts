/**
 * POST /api/admin/import/inventory
 *
 * Bulk insert inventory tracker seed rows.
 * Client supplies existing kit/PO data. Status, stock, and kitState
 * are set and managed by the Inventory Tracker module — never by this import.
 *
 * Body: { rows: Array<{ aircraftNumber, kitNumber, poNumber, itemName?, partNumber? }> }
 *
 * Column mapping:
 *   kitNumber   → inventory_tracker.part_number  (the kit identifier field)
 *   partNumber  → NOT stored — informational only in the template
 *   itemName    → inventory_tracker.item_name    (optional — defaults to kitNumber if blank)
 *   poNumber    → inventory_tracker.po_number
 *
 * Behaviour per row:
 *   - If aircraftNumber + kitNumber (part_number) does NOT exist → INSERT.
 *   - If ALREADY exists → SKIP (use Inventory Tracker to update).
 *
 * Returns: { inserted, skipped, errors, results }
 *
 * Max 2 000 rows per call.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { inventoryTracker } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

interface InventoryImportRow {
  aircraftNumber: string;
  kitNumber:      string;  // stored in part_number column
  poNumber:       string;
  itemName?:      string;  // optional — defaults to kitNumber
  partNumber?:    string;  // informational only — not stored
}

interface RowResult {
  key:    string; // "aircraftNumber|kitNumber"
  status: 'inserted' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    // inventoryTracker has no tenantId column — it's a global table.
    // We still call getTenant to validate the request is authenticated.
    getTenant(res);

    const { rows } = req.body as { rows: InventoryImportRow[] };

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
      const kitNumber      = raw.kitNumber?.toString().trim();      // → part_number
      const poNumber       = raw.poNumber?.toString().trim() || null;
      const itemName       = raw.itemName?.toString().trim() || kitNumber; // default to kitNumber
      const key            = `${aircraftNumber}|${kitNumber}`;

      if (!aircraftNumber) {
        results.push({ key, status: 'error', message: 'aircraftNumber is required' });
        errors++; continue;
      }
      if (!kitNumber) {
        results.push({ key, status: 'error', message: 'kitNumber is required' });
        errors++; continue;
      }
      if (!itemName) {
        results.push({ key, status: 'error', message: 'itemName or kitNumber is required' });
        errors++; continue;
      }

      try {
        // Check for existing row by aircraftNumber + part_number (kitNumber)
        const existing = await db
          .select({ id: inventoryTracker.id })
          .from(inventoryTracker)
          .where(and(
            eq(inventoryTracker.aircraftNumber, aircraftNumber),
            eq(inventoryTracker.partNumber, kitNumber),
          ));

        if (existing.length > 0) {
          results.push({ key, status: 'skipped', message: 'Kit already exists for this aircraft' });
          skipped++;
          continue;
        }

        await db.insert(inventoryTracker).values({
          aircraftNumber,
          partNumber:   kitNumber,   // kitNumber maps to part_number column
          itemName,
          poNumber,
          // status, stock, kitState — managed by Inventory Tracker, not set here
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
