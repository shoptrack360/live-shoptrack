/**
 * migrate-tenants-contact.ts
 *
 * Idempotent — adds two columns to the `tenants` table if they don't exist:
 *   • itar_controlled  TINYINT(1)   NOT NULL DEFAULT 0
 *   • contact_email    VARCHAR(255) NULL
 *
 * Safe to run on every startup.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

async function columnExists(table: string, column: string): Promise<boolean> {
  const result = await db.execute(sql.raw(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = '${table}'
       AND COLUMN_NAME  = '${column}'`
  )) as unknown;
  const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
    ? result[0] as unknown[]
    : Array.isArray(result) ? result : [];
  const cnt = (rows[0] as Record<string, unknown> | undefined)?.cnt;
  return Number(cnt ?? 0) > 0;
}

export async function migrateTenantsContact(): Promise<void> {
  try {
    // ── itar_controlled ──────────────────────────────────────────────────────
    if (!(await columnExists('tenants', 'itar_controlled'))) {
      await db.execute(sql.raw(
        `ALTER TABLE tenants ADD COLUMN itar_controlled TINYINT(1) NOT NULL DEFAULT 0`
      ));
      console.log('[migrate-tenants-contact] Added itar_controlled to tenants');
    }

    // ── contact_email ────────────────────────────────────────────────────────
    if (!(await columnExists('tenants', 'contact_email'))) {
      await db.execute(sql.raw(
        `ALTER TABLE tenants ADD COLUMN contact_email VARCHAR(255) NULL DEFAULT NULL`
      ));
      console.log('[migrate-tenants-contact] Added contact_email to tenants');
    }

    console.log('[migrate-tenants-contact] Done');
  } catch (err) {
    console.error('[migrate-tenants-contact] Migration failed:', String(err));
  }
}
