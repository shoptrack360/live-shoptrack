/**
 * Migration: create task_rev_history table and seed one baseline row per task.
 *
 * Seed logic: for every existing task, insert a row with:
 *   effective_from_sn = '0'  (applies from the very first S/N — i.e. all aircraft)
 *   rev_level = tasks.rev_level (whatever the task currently carries)
 *
 * This preserves the existing rev data while establishing the history chain.
 * Future rev changes are appended via POST /api/admin/tasks/:taskNumber/rev-change.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateTaskRevHistory(): Promise<void> {
  try {
    // 1. Create the table if it doesn't exist
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS task_rev_history (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id        INT NOT NULL DEFAULT 1,
        task_number      VARCHAR(32) NOT NULL,
        rev_level        VARCHAR(16) NOT NULL,
        effective_from_sn VARCHAR(32) NOT NULL,
        changed_by       VARCHAR(64),
        created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_task_rev_history_tenant (tenant_id),
        INDEX idx_task_rev_history_task   (task_number)
      )
    `);

    // 2. Seed one baseline row per task that doesn't already have a history row
    await db.execute(sql`
      INSERT INTO task_rev_history (tenant_id, task_number, rev_level, effective_from_sn, changed_by)
      SELECT t.tenant_id, t.task_number, t.rev_level, '0', 'system-seed'
      FROM tasks t
      WHERE NOT EXISTS (
        SELECT 1 FROM task_rev_history h
        WHERE h.tenant_id = t.tenant_id
          AND h.task_number = t.task_number
      )
    `);

    console.log('[migrate-task-rev-history] ✓ task_rev_history ready');
  } catch (err) {
    console.error('[migrate-task-rev-history] error:', err);
  }
}
