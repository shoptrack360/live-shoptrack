/**
 * Migration: product_line support — Phase 1
 *
 * Adds product_line VARCHAR(50) NULL to:
 *   task_planning, task_timesheets, aircraft, work_orders
 *
 * Adds product_lines VARCHAR(200) NULL to:
 *   users  (comma-separated list, e.g. "TF-200,TF-500")
 *
 * Creates tenant_product_lines table — canonical list of product lines per tenant.
 *
 * Safe to re-run — all DDL uses IF NOT EXISTS / column-existence checks.
 * Non-fatal — wrapped in try/catch so connection exhaustion at startup
 * does not crash the server.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateProductLines(): Promise<void> {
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

    // ── 1. product_line column on operational tables ──────────────────────────
    const tableColPairs: Array<{ table: string; col: string; ddl: string }> = [
      {
        table: 'task_planning',
        col:   'product_line',
        ddl:   "ADD COLUMN product_line VARCHAR(50) NULL AFTER team",
      },
      {
        table: 'task_timesheets',
        col:   'product_line',
        ddl:   "ADD COLUMN product_line VARCHAR(50) NULL AFTER work_order",
      },
      {
        table: 'aircraft',
        col:   'product_line',
        ddl:   "ADD COLUMN product_line VARCHAR(50) NULL AFTER description",
      },
      {
        table: 'work_orders',
        col:   'product_line',
        ddl:   "ADD COLUMN product_line VARCHAR(50) NULL AFTER description",
      },
    ];

    for (const { table, col, ddl } of tableColPairs) {
      try {
        const [rows] = await conn.execute(`
          SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME   = ?
            AND COLUMN_NAME  = ?
        `, [table, col]) as [Array<{ COLUMN_NAME: string }>, unknown];

        if (rows.length === 0) {
          await conn.execute(`ALTER TABLE \`${table}\` ${ddl}`);
          console.log(`✅ ${table}.${col} added.`);
        } else {
          console.log(`ℹ️  ${table}.${col} already exists.`);
        }
      } catch {
        // Column may already exist — skip
      }
    }

    // ── 2. product_lines column on users ─────────────────────────────────────
    try {
      const [userRows] = await conn.execute(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME   = 'users'
          AND COLUMN_NAME  = 'product_lines'
      `) as [Array<{ COLUMN_NAME: string }>, unknown];

      if (userRows.length === 0) {
        await conn.execute(
          "ALTER TABLE `users` ADD COLUMN product_lines VARCHAR(200) NULL AFTER department"
        );
        console.log('✅ users.product_lines added.');
      } else {
        console.log('ℹ️  users.product_lines already exists.');
      }
    } catch {
      // Column may already exist — skip
    }

    // ── 3. tenant_product_lines table ────────────────────────────────────────
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS tenant_product_lines (
        id          INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id   INT          NOT NULL DEFAULT 1,
        name        VARCHAR(50)  NOT NULL,
        sort_order  INT          NOT NULL DEFAULT 0,
        active      TINYINT(1)   NOT NULL DEFAULT 1,
        created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_tenant_product_line (tenant_id, name),
        INDEX idx_tenant_product_lines_tenant (tenant_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('✅ tenant_product_lines table ready.');

    console.log('Product Lines migration complete.');
  } catch (err) {
    console.warn('[migrate-product-lines] skipped (non-fatal):', String(err));
  } finally {
    if (conn) {
      try { await conn.end(); } catch { /* ignore */ }
    }
  }
}
