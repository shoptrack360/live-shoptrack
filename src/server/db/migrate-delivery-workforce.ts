/**
 * migrate-delivery-workforce.ts
 *
 * Idempotent — adds all Phase 1 columns and tables for the Delivery Readiness
 * and Workforce/Safety build. Safe to re-run on every startup.
 *
 * Changes:
 *   1. task_planning.estimated_hours   DECIMAL(8,2) NULL
 *   2. aircraft.delivery_date          VARCHAR(10)  NULL  (YYYY-MM-DD)
   *   3. tenants.qa_email                VARCHAR(255) NULL
 *   4. tenants.admin_email             VARCHAR(255) NULL
 *   5. tenants.shop_email              VARCHAR(255) NULL
 *   6. tenants.system_email            VARCHAR(255) NULL
 *   7. delivery_events table           (CREATE IF NOT EXISTS)
 */

import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateDeliveryWorkforce(): Promise<void> {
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
      connectTimeout: 10000,
    });

    // ── Helper ────────────────────────────────────────────────────────────────
    async function colExists(table: string, col: string): Promise<boolean> {
      const [rows] = await conn!.execute(
        `SELECT COUNT(*) AS cnt
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME   = ?
           AND COLUMN_NAME  = ?`,
        [table, col]
      ) as [Array<{ cnt: number }>, unknown];
      return Number(rows[0]?.cnt ?? 0) > 0;
    }

    // ── 1. task_planning.estimated_hours ──────────────────────────────────────
    if (!(await colExists('task_planning', 'estimated_hours'))) {
      await conn.execute(
        `ALTER TABLE task_planning
         ADD COLUMN estimated_hours DECIMAL(8,2) NULL DEFAULT NULL
         COMMENT 'Dashboard use only — from task-planning import template'`
      );
      console.log('[migrate-delivery-workforce] task_planning.estimated_hours added');
    } else {
      console.log('[migrate-delivery-workforce] task_planning.estimated_hours already exists');
    }

    // ── 2. aircraft.delivery_date ─────────────────────────────────────────────
    if (!(await colExists('aircraft', 'delivery_date'))) {
      await conn.execute(
        `ALTER TABLE aircraft
         ADD COLUMN delivery_date VARCHAR(10) NULL DEFAULT NULL
         COMMENT 'YYYY-MM-DD scheduled delivery date — from aircraft import template'`
      );
      console.log('[migrate-delivery-workforce] aircraft.delivery_date added');
    } else {
      console.log('[migrate-delivery-workforce] aircraft.delivery_date already exists');
    }

    // ── 3–6. tenants email columns ────────────────────────────────────────────
    const tenantCols: Array<{ col: string; comment: string }> = [
      { col: 'qa_email',     comment: 'QA lead email — delivery-readiness alerts, NCR notifications, nightly export' },
      { col: 'admin_email',  comment: 'Admin contact email' },
      { col: 'shop_email',   comment: 'Shop floor — delivery-readiness alerts, NCR notifications + PDF' },
      { col: 'system_email', comment: '360 Helpdesk (ShopTrack internal) — stored contact, no automated sends' },
    ];
    for (const { col, comment } of tenantCols) {
      if (!(await colExists('tenants', col))) {
        await conn.execute(
          `ALTER TABLE tenants
           ADD COLUMN ${col} VARCHAR(255) NULL DEFAULT NULL
           COMMENT '${comment}'`
        );
        console.log(`[migrate-delivery-workforce] tenants.${col} added`);
      } else {
        console.log(`[migrate-delivery-workforce] tenants.${col} already exists`);
      }
    }

    // ── 7. delivery_events table ──────────────────────────────────────────────
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS delivery_events (
        id                    INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tenant_id             INT          NOT NULL DEFAULT 1,
        aircraft_sn           VARCHAR(64)  NOT NULL,
        scheduled_date        VARCHAR(10)  NULL     DEFAULT NULL COMMENT 'YYYY-MM-DD',
        actual_delivery_date  VARCHAR(10)  NULL     DEFAULT NULL COMMENT 'Stamped when all open items close',
        missed_delivery       TINYINT(1)   NOT NULL DEFAULT 0    COMMENT '1 = missed delivery',
        missed_date           VARCHAR(10)  NULL     DEFAULT NULL COMMENT 'Next calendar day after scheduled_date',
        created_at            TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at            TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_delivery_events_tenant (tenant_id),
        UNIQUE KEY uq_delivery_events_sn (tenant_id, aircraft_sn)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('[migrate-delivery-workforce] delivery_events table ready');

    console.log('[migrate-delivery-workforce] All Phase 1 migrations complete');
  } catch (err) {
    console.warn('[migrate-delivery-workforce] skipped (non-fatal):', String(err));
  } finally {
    if (conn) { try { await conn.end(); } catch { /* ignore */ } }
  }
}
