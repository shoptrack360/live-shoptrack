/**
 * Migration: add target_aircraft_in_flow to tenant_product_lines
 *
 * Adds the targetAircraftInFlow integer column (default 10) to the
 * tenant_product_lines table. This stores the Mfg plan target for how many
 * aircraft should be in flow at all times for each product line.
 *
 * Run: npx tsx src/server/db/migrations/add-target-aircraft-in-flow.ts
 */
import { db } from '../index.js';
import { sql } from 'drizzle-orm';

async function migrate() {
  console.log('Running migration: add-target-aircraft-in-flow');

  try {
    await db.execute(sql`
      ALTER TABLE tenant_product_lines
      ADD COLUMN target_aircraft_in_flow INT NOT NULL DEFAULT 10
    `);
    console.log('✓ Added target_aircraft_in_flow to tenant_product_lines');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('Duplicate column')) {
      console.log('  target_aircraft_in_flow already exists — skipped');
    } else {
      throw err;
    }
  }

  console.log('Migration complete.');
  process.exit(0);
}

migrate().catch((err) => { console.error(err); process.exit(1); });
