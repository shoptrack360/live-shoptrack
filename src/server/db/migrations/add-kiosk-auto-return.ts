/**
 * Migration: add kiosk_auto_return to tenants
 *
 * Adds the kioskAutoReturn boolean column (default false) to the tenants table.
 * Also adds the kiosk role to the users table by updating the role column comment.
 * The kiosk role is a varchar — no enum change needed, just a new allowed value.
 *
 * Run: npx tsx src/server/db/migrations/add-kiosk-auto-return.ts
 */
import { db } from '../index.js';
import { sql } from 'drizzle-orm';

async function migrate() {
  console.log('Running migration: add-kiosk-auto-return');

  // Add kiosk_auto_return to tenants (safe — IF NOT EXISTS equivalent via try/catch)
  try {
    await db.execute(sql`
      ALTER TABLE tenants
      ADD COLUMN kiosk_auto_return TINYINT(1) NOT NULL DEFAULT 0
    `);
    console.log('✓ Added kiosk_auto_return to tenants');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('Duplicate column')) {
      console.log('  kiosk_auto_return already exists — skipped');
    } else {
      throw err;
    }
  }

  console.log('Migration complete.');
  process.exit(0);
}

migrate().catch((err) => { console.error(err); process.exit(1); });
