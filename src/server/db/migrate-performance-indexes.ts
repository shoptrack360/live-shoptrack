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
  try {
    // Helper: check if an index already exists on a table
    async function indexExists(tableName: string, indexName: string): Promise<boolean> {
      try {
        const rows = await db.execute(sql`
          SELECT 1
          FROM information_schema.STATISTICS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME   = ${tableName}
            AND INDEX_NAME   = ${indexName}
          LIMIT 1
        `);
        return Array.isArray(rows) && rows.length > 0;
      } catch {
        return false;
      }
    }

    // ── task_timesheets: date + stamp compound indexes ──────────────────────────
    try {
      if (!(await indexExists('task_timesheets', 'idx_task_timesheets_tenant_clock_in'))) {
        await db.execute(sql`
          ALTER TABLE task_timesheets
          ADD INDEX idx_task_timesheets_tenant_clock_in (tenantId, clockIn)
        `);
      }
    } catch { /* index may already exist */ }

    try {
      if (!(await indexExists('task_timesheets', 'idx_task_timesheets_tenant_stamp'))) {
        await db.execute(sql`
          ALTER TABLE task_timesheets
          ADD INDEX idx_task_timesheets_tenant_stamp (tenantId, stampNumber)
        `);
      }
    } catch { /* index may already exist */ }

    // ── audit_log: compound tenant + date index ─────────────────────────────────
    try {
      if (!(await indexExists('audit_log', 'idx_audit_log_tenant_created'))) {
        await db.execute(sql`
          ALTER TABLE audit_log
          ADD INDEX idx_audit_log_tenant_created (tenantId, createdAt)
        `);
      }
    } catch { /* index may already exist */ }

    // ── receiving_log: date range query index ───────────────────────────────────
    try {
      if (!(await indexExists('receiving_log', 'idx_receiving_log_tenant_received_at'))) {
        await db.execute(sql`
          ALTER TABLE receiving_log
          ADD INDEX idx_receiving_log_tenant_received_at (tenantId, receivedAt)
        `);
      }
    } catch { /* index may already exist */ }

    console.log('[migrate-performance-indexes] done');
  } catch (err) {
    // Non-fatal — indexes are performance optimizations, not required for startup
    console.warn('[migrate-performance-indexes] skipped (non-fatal):', String(err));
  }
}
