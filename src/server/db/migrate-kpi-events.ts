/**
 * Migration: workforce_events + safety_events tables,
 * plus optional hireDate / department columns on users.
 * Safe to re-run — all DDL uses IF NOT EXISTS / column checks.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateKpiEvents(): Promise<void> {
  let conn: mysql.Connection | null = null;
  try {
    const creds = getDatabaseCredentials();
    conn = await mysql.createConnection({
      host: creds.host,
      port: creds.port,
      user: creds.user,
      password: creds.password,
      database: creds.database,
      ssl: { rejectUnauthorized: false },
    });

    // ── 1. Optional columns on users ──────────────────────────────────────────
    const userCols: Array<{ col: string; ddl: string }> = [
      { col: 'hire_date',   ddl: "ADD COLUMN hire_date   VARCHAR(32)  NULL AFTER role" },
      { col: 'department',  ddl: "ADD COLUMN department  VARCHAR(128) NULL AFTER hire_date" },
    ];
    for (const { col, ddl } of userCols) {
      const [rows] = await conn.execute(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME   = 'users'
          AND COLUMN_NAME  = ?
      `, [col]) as [Array<{ COLUMN_NAME: string }>, unknown];
      if (rows.length === 0) {
        await conn.execute(`ALTER TABLE users ${ddl}`);
        console.log(`✅ users.${col} added.`);
      } else {
        console.log(`ℹ️  users.${col} already exists.`);
      }
    }

    // ── 2. workforce_events ───────────────────────────────────────────────────
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS workforce_events (
        id             INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id      INT          NOT NULL DEFAULT 1,
        event_type     VARCHAR(32)  NOT NULL,
        employee_name  VARCHAR(128) NOT NULL,
        badge_number   VARCHAR(32)  NULL,
        department     VARCHAR(128) NULL,
        event_date     VARCHAR(32)  NOT NULL,
        notes          TEXT         NULL,
        created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_workforce_events_tenant (tenant_id),
        INDEX idx_workforce_events_date   (tenant_id, event_date)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('✅ workforce_events table ready.');

    // ── 3. safety_events ──────────────────────────────────────────────────────
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS safety_events (
        id             INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id      INT          NOT NULL DEFAULT 1,
        event_type     VARCHAR(32)  NOT NULL,
        employee_name  VARCHAR(128) NOT NULL,
        badge_number   VARCHAR(32)  NULL,
        event_date     VARCHAR(32)  NOT NULL,
        description    TEXT         NULL,
        days_lost      INT          NULL,
        resolved       TINYINT(1)   NOT NULL DEFAULT 0,
        created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_safety_events_tenant (tenant_id),
        INDEX idx_safety_events_date   (tenant_id, event_date)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('✅ safety_events table ready.');

    // ── 4. performance_metrics ────────────────────────────────────────────────
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS performance_metrics (
        id           INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id    INT          NOT NULL DEFAULT 1,
        metric_key   VARCHAR(64)  NOT NULL,
        actual       VARCHAR(64)  NOT NULL DEFAULT '',
        target       VARCHAR(64)  NOT NULL DEFAULT '',
        trend        VARCHAR(64)  NOT NULL DEFAULT '',
        updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_perf_metric (tenant_id, metric_key),
        INDEX idx_perf_metrics_tenant (tenant_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('✅ performance_metrics table ready.');

    console.log('KPI Events migration complete.');
  } catch (err) {
    console.warn('[migrate-kpi-events] skipped (non-fatal):', String(err));
  } finally {
    if (conn) { try { await conn.end(); } catch { /* ignore */ } }
  }
}
