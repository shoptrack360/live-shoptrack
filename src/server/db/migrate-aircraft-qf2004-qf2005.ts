/**
 * One-time seed: ensure QF-2004 and QF-2005 exist in the aircraft table.
 * Idempotent — skips rows that already exist (unique constraint on serial_number).
 * Matches the existing QF-200x series: model = "QF-400", productLine = "QD-400".
 */
import { db } from './index.js';
import { aircraft } from './schema.js';
import { eq, and, inArray } from 'drizzle-orm';

const TENANT_ID = 1;

const ROWS = [
  { serialNumber: 'QF-2004', model: 'QF-400', productLine: 'QD-400' },
  { serialNumber: 'QF-2005', model: 'QF-400', productLine: 'QD-400' },
];

export async function migrateAircraftQf2004Qf2005(): Promise<void> {
  const sns = ROWS.map(r => r.serialNumber);

  const existing = await db
    .select({ serialNumber: aircraft.serialNumber })
    .from(aircraft)
    .where(and(eq(aircraft.tenantId, TENANT_ID), inArray(aircraft.serialNumber, sns)));

  const existingSet = new Set(existing.map(r => r.serialNumber));
  const toInsert = ROWS.filter(r => !existingSet.has(r.serialNumber));

  if (toInsert.length === 0) {
    console.log('[migrate-aircraft-qf2004-qf2005] all rows already present — skipping');
    return;
  }

  for (const row of toInsert) {
    await db.insert(aircraft).values({
      tenantId:    TENANT_ID,
      serialNumber: row.serialNumber,
      model:        row.model,
      productLine:  row.productLine,
      active:       1 as unknown as boolean,
    });
    console.log(`[migrate-aircraft-qf2004-qf2005] inserted ${row.serialNumber}`);
  }
}
