/**
 * syncInventorySummary
 *
 * After any inventory_tracker qty change, re-SUM all qty columns for the
 * affected aircraft S/N and write the totals back to aircraft_summary.
 *
 * Called from:
 *   POST /api/inventory/inspect
 *   POST /api/stockroom/move
 */
import { db } from '../db/client.js';
import { inventoryTracker, aircraftSummary } from '../db/schema.js';
import { eq, sql } from 'drizzle-orm';

export async function syncInventorySummary(aircraftNumber: string): Promise<void> {
  // SUM all qty buckets for this aircraft S/N across all kit rows
  const [agg] = await db
    .select({
      totalStockRoom:  sql<number>`COALESCE(SUM(qty_stock_room), 0)`,
      totalShop:       sql<number>`COALESCE(SUM(qty_shop), 0)`,
      totalStaging:    sql<number>`COALESCE(SUM(qty_staging), 0)`,
      totalQuarantine: sql<number>`COALESCE(SUM(qty_quarantine), 0)`,
      countInStock:    sql<number>`COALESCE(SUM(CASE WHEN status = 'In Stock' THEN 1 ELSE 0 END), 0)`,
      countTempUnavail:sql<number>`COALESCE(SUM(CASE WHEN status = 'Temporarily Unavailable' THEN 1 ELSE 0 END), 0)`,
      countRepurchase: sql<number>`COALESCE(SUM(CASE WHEN status = 'Re-purchase Needed' THEN 1 ELSE 0 END), 0)`,
    })
    .from(inventoryTracker)
    .where(eq(inventoryTracker.aircraftNumber, aircraftNumber));

  if (!agg) return;

  // Write back to aircraft_summary (all rows for this S/N — may span tenants)
  await db.execute(sql.raw(`
    UPDATE aircraft_summary SET
      inv_stock_room       = ${Number(agg.totalStockRoom)},
      inv_shop             = ${Number(agg.totalShop)},
      inv_staging          = ${Number(agg.totalStaging)},
      inv_quarantine       = ${Number(agg.totalQuarantine)},
      inv_in_stock         = ${Number(agg.countInStock)},
      inv_temp_unavailable = ${Number(agg.countTempUnavail)},
      inv_repurchase_needed= ${Number(agg.countRepurchase)}
    WHERE aircraft_number = '${aircraftNumber.replace(/'/g, "''")}'
  `));
}
