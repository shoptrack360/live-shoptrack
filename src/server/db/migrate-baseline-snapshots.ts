import { db } from './index.js';
import { sql } from 'drizzle-orm';

export async function migrateBaselineSnapshots(): Promise<void> {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS baseline_snapshots (
        id                  INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id           INT          NOT NULL DEFAULT 1,
        label               VARCHAR(128) NOT NULL,
        created_by          VARCHAR(64)  NOT NULL DEFAULT 'admin',
        snapshot_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        aircraft_count      INT          NOT NULL DEFAULT 0,
        tasks_count         INT          NOT NULL DEFAULT 0,
        work_orders_count   INT          NOT NULL DEFAULT 0,
        task_planning_count INT          NOT NULL DEFAULT 0,
        team_hours_count    INT          NOT NULL DEFAULT 0,
        payload             MEDIUMTEXT   NOT NULL,
        INDEX idx_baseline_snapshots_tenant (tenant_id)
      )
    `);
  } catch {
    // table already exists — safe to ignore
  }
}
