/**
 * migrate-tenants.ts
 *
 * Idempotent SaaS foundation migration — runs once at server startup.
 *
 * What it does:
 *  1. Creates the `tenants` table if it does not exist.
 *  2. Seeds tenant id=1 (ShopTrack 360) if the table is empty.
 *  3. Adds a `tenant_id INT NOT NULL DEFAULT 1` column to every operational
 *     table that does not already have it.
 *  4. Back-fills all existing rows with tenant_id = 1.
 *  5. Adds a covering index on tenant_id for each table.
 *
 * All steps are fully idempotent — safe to run on every startup.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

// Tables that need tenant isolation — in dependency order (no FK constraints
// to worry about here since we use DEFAULT 1, but ordered for clarity).
const TENANT_TABLES = [
  'users',
  'aircraft',
  'tasks',
  'work_orders',
  'task_timesheets',
  'wo_tracker',
  'wo_templates',
  'qa_inspections',
  'ncr_workflow',
  'rec_ncr_forms',
  'receiving_log',
  'tooling_certifications',
  'employee_training',
  'user_module_access',
  'planning_history',
  // Tables that were missing tenant isolation — added in audit fix
  'qa_task_approvals',
  'ncr_log',
  'ncr_forms',
  'rec_ncr_log',
  'receiving_inspection',
] as const;

async function columnExists(table: string, column: string): Promise<boolean> {
  // db.execute with mysql2 returns [rows, fields] — rows is result[0], first row is result[0][0].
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

async function indexExists(table: string, indexName: string): Promise<boolean> {
  const result = await db.execute(sql.raw(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = '${table}'
       AND INDEX_NAME   = '${indexName}'`
  )) as unknown;
  const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
    ? result[0] as unknown[]
    : Array.isArray(result) ? result : [];
  const cnt = (rows[0] as Record<string, unknown> | undefined)?.cnt;
  return Number(cnt ?? 0) > 0;
}

export async function migrateTenants(): Promise<void> {
  try {
    // ── 1. Create tenants table ──────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS tenants (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        slug       VARCHAR(64)  NOT NULL UNIQUE,
        name       VARCHAR(128) NOT NULL,
        plan       VARCHAR(32)  NOT NULL DEFAULT 'starter',
        active     TINYINT(1)   NOT NULL DEFAULT 1,
        created_at TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // ── 2. Seed ShopTrack 360 as tenant id=1 ────────────────────────────────
    await db.execute(sql`
      INSERT IGNORE INTO tenants (id, slug, name, plan, active)
      VALUES (1, 'shoptrack360', 'ShopTrack 360', 'professional', 1)
    `);

    // ── 3 + 4 + 5. Add tenant_id column, back-fill, index — per table ───────
    for (const table of TENANT_TABLES) {
      // 3. Add column if missing
      const hasCol = await columnExists(table, 'tenant_id');
      if (!hasCol) {
        try {
          await db.execute(sql.raw(
            `ALTER TABLE \`${table}\` ADD COLUMN tenant_id INT NOT NULL DEFAULT 1`
          ));
          console.log(`[migrate-tenants] Added tenant_id to ${table}`);
        } catch (err) {
          // Column already exists (race condition or pre-existing) — not an error
          console.log(`[migrate-tenants] tenant_id already present on ${table} (${String(err).split('\n')[0]})`);
        }
      }

      // 4. Back-fill any rows that somehow have NULL (shouldn't happen with DEFAULT 1)
      try {
        await db.execute(sql.raw(
          `UPDATE \`${table}\` SET tenant_id = 1 WHERE tenant_id IS NULL OR tenant_id = 0`
        ));
      } catch {
        // Table may not exist yet on a fresh DB — skip silently
      }

      // 5. Add index if missing
      const idxName = `idx_${table}_tenant`;
      const hasIdx = await indexExists(table, idxName);
      if (!hasIdx) {
        try {
          await db.execute(sql.raw(
            `ALTER TABLE \`${table}\` ADD INDEX \`${idxName}\` (tenant_id)`
          ));
          console.log(`[migrate-tenants] Added index ${idxName}`);
        } catch {
          // Index may already exist under a different name — ignore
        }
      }
    }

    console.log('[migrate-tenants] Tenant schema migration complete — tenant_id=1 (ShopTrack 360) is the active tenant');
  } catch (err) {
    console.error('[migrate-tenants] Migration failed:', String(err));
  }
}
