/**
 * migrate-performance-indexes.ts
 *
 * Adds compound indexes on the highest-volume tables to support multi-tenant
 * scale (3+ locations with concurrent users).
 *
 * Idempotent — each block checks information_schema before creating.
 */

import { db } from './index.js';
import { sql } from 'drizzle-orm';

export async function migratePerformanceIndexes(): Promise<void> {
  // Helper: check if an index already exists on a table
  async function indexExists(tableName: string, indexName: string): Promise<boolean> {
    const rows = await db.execute(sql`
      SELECT 1
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME   = ${tableName}
        AND INDEX_NAME   = ${indexName}
      LIMIT 1
    `);
    return Array.isArray(rows) && rows.length > 0;
  }

  // ── task_timesheets: date + stamp compound indexes ──────────────────────────
  if (!(await indexExists('task_timesheets', 'idx_task_timesheets_tenant_clock_in'))) {
    await db.execute(sql`
      ALTER TABLE task_timesheets
      ADD INDEX idx_task_timesheets_tenant_clock_in (tenantId, clockIn)
    `);
  }

  if (!(await indexExists('task_timesheets', 'idx_task_timesheets_tenant_stamp'))) {
    await db.execute(sql`
      ALTER TABLE task_timesheets
      ADD INDEX idx_task_timesheets_tenant_stamp (tenantId, stampNumber)
    `);
  }

  // ── audit_log: compound tenant + date index ─────────────────────────────────
  if (!(await indexExists('audit_log', 'idx_audit_log_tenant_created'))) {
    await db.execute(sql`
      ALTER TABLE audit_log
      ADD INDEX idx_audit_log_tenant_created (tenantId, createdAt)
    `);
  }

  // ── receiving_log: date range query index ───────────────────────────────────
  if (!(await indexExists('receiving_log', 'idx_receiving_log_tenant_received_at'))) {
    await db.execute(sql`
      ALTER TABLE receiving_log
      ADD INDEX idx_receiving_log_tenant_received_at (tenantId, receivedAt)
    `);
  }
}
