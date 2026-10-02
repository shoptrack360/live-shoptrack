/**
 * migrate-task-planning-rev-level.ts
 * Idempotent — adds rev_level column to task_planning if it does not exist.
 * Supports per-aircraft rev tracking (e.g. S/N 1077 on Rev B while others stay Rev A).
 * Called once at server startup.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateTaskPlanningRevLevel(): Promise<void> {
  try {
    // Check if column already exists — idempotent guard
    const rows = await db.execute(sql`
      SELECT COUNT(*) AS cnt
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME   = 'task_planning'
        AND COLUMN_NAME  = 'rev_level'
    `);
    const cnt = Number((rows as unknown as Array<{ cnt: number }>)[0]?.cnt ?? 0);
    if (cnt > 0) {
      console.log('[migrate-task-planning-rev-level] rev_level column already exists — skipping');
      return;
    }

    // Add rev_level after task_number so it sits logically next to it
    await db.execute(sql`
      ALTER TABLE task_planning
      ADD COLUMN rev_level VARCHAR(32) NULL AFTER task_number
    `);
    console.log('[migrate-task-planning-rev-level] rev_level column added to task_planning');
  } catch (err) {
    console.error('[migrate-task-planning-rev-level] Failed:', String(err));
  }
}
