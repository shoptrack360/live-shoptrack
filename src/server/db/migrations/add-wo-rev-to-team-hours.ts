/**
 * Migration: add wo_number, rev_level, target, planned_productivity to team_hours.
 * Make team and aircraft_number nullable (they are optional on WO & Rev rows).
 * Uses SHOW COLUMNS checks since this MySQL version does not support ADD COLUMN IF NOT EXISTS.
 */
import { db } from '../index.js';
import { sql } from 'drizzle-orm';

async function columnExists(table: string, column: string): Promise<boolean> {
  const result = await db.execute(sql.raw(`SHOW COLUMNS FROM \`${table}\` LIKE '${column}'`));
  // Drizzle mysql2 execute returns [rows, fields] — rows is the first element
  const rows = Array.isArray(result) ? result[0] : result;
  return Array.isArray(rows) ? rows.length > 0 : false;
}

async function indexExists(table: string, indexName: string): Promise<boolean> {
  const result = await db.execute(
    sql.raw(`SHOW INDEX FROM \`${table}\` WHERE Key_name = '${indexName}'`)
  );
  const rows = Array.isArray(result) ? result[0] : result;
  return Array.isArray(rows) ? rows.length > 0 : false;
}

export async function migrateWoRevToTeamHours(): Promise<void> {
  // 1. Add wo_number
  if (!(await columnExists('team_hours', 'wo_number'))) {
    await db.execute(sql.raw(
      `ALTER TABLE team_hours ADD COLUMN wo_number VARCHAR(32) NULL AFTER tenant_id`
    ));
  }

  // 2. Add rev_level
  if (!(await columnExists('team_hours', 'rev_level'))) {
    await db.execute(sql.raw(
      `ALTER TABLE team_hours ADD COLUMN rev_level VARCHAR(32) NULL AFTER wo_number`
    ));
  }

  // 3. Add target
  if (!(await columnExists('team_hours', 'target'))) {
    await db.execute(sql.raw(
      `ALTER TABLE team_hours ADD COLUMN target VARCHAR(16) NULL AFTER planned_hours`
    ));
  }

  // 4. Add planned_productivity
  if (!(await columnExists('team_hours', 'planned_productivity'))) {
    await db.execute(sql.raw(
      `ALTER TABLE team_hours ADD COLUMN planned_productivity VARCHAR(16) NULL AFTER target`
    ));
  }

  // 5. Make team nullable — MODIFY is idempotent (safe to re-run)
  await db.execute(sql.raw(
    `ALTER TABLE team_hours MODIFY COLUMN team VARCHAR(64) NULL`
  ));

  // 6. Make aircraft_number nullable
  await db.execute(sql.raw(
    `ALTER TABLE team_hours MODIFY COLUMN aircraft_number VARCHAR(64) NULL`
  ));

  // 7. Add index on (tenant_id, wo_number) for fast WO lookups
  if (!(await indexExists('team_hours', 'idx_team_hours_wo_number'))) {
    await db.execute(sql.raw(
      `CREATE INDEX idx_team_hours_wo_number ON team_hours (tenant_id, wo_number)`
    ));
  }

  console.log('[migrate] migrateWoRevToTeamHours: done');
}
