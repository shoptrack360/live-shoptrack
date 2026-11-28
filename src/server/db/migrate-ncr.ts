/**
 * migrate-ncr.ts
 *
 * Idempotent migration: creates qa_ncr_reports, ncr_log, and rec_ncr_log
 * tables if they do not exist. Called once at server startup from entry.ts.
 */
import { db } from './index.js';
import { sql } from 'drizzle-orm';

export async function migrateNcr(): Promise<void> {
  try {
    // ── qa_ncr_reports ────────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS qa_ncr_reports (
        id                INT AUTO_INCREMENT PRIMARY KEY,
        log_id            VARCHAR(64)  NOT NULL UNIQUE,
        ncr_number        VARCHAR(64)  NOT NULL UNIQUE,
        aircraft_number   VARCHAR(64)  NOT NULL,
        po_number         VARCHAR(64),
        task_number       VARCHAR(64)  NOT NULL DEFAULT '',
        dwg_number        VARCHAR(64),
        kit_number        VARCHAR(64),
        part_number       VARCHAR(64),
        reported_by       VARCHAR(128),
        reported_date     DATE,
        description       TEXT,
        step1_date        DATE,
        step1_by          VARCHAR(128),
        mrb_engineer      VARCHAR(128),
        step2_date        DATE,
        step2_by          VARCHAR(128),
        disposition       VARCHAR(255),
        step3_date        DATE,
        step3_by          VARCHAR(128),
        written_plan      TEXT,
        corrective_action TEXT,
        step4_date        DATE,
        step4_by          VARCHAR(128),
        correction_by     VARCHAR(128),
        step5_date        DATE,
        step5_by          VARCHAR(128),
        qa_approval       VARCHAR(64),
        step6_date        DATE,
        step6_by          VARCHAR(128),
        sent_by_email     TINYINT(1)   NOT NULL DEFAULT 0,
        email_count       INT          NOT NULL DEFAULT 0,
        status            VARCHAR(32)  NOT NULL DEFAULT 'Open',
        created_at        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Idempotent column additions for tables created before this revision
    const addCols = [
      `ALTER TABLE qa_ncr_reports ADD COLUMN log_id VARCHAR(64) NOT NULL DEFAULT '' UNIQUE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN po_number VARCHAR(64)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN dwg_number VARCHAR(64)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN kit_number VARCHAR(64)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN part_number VARCHAR(64)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN reported_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN reported_date DATE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN description TEXT`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step1_date DATE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step1_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN mrb_engineer VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step2_date DATE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step2_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step3_date DATE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step3_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN written_plan TEXT`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN corrective_action TEXT`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step4_date DATE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step4_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN correction_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step5_date DATE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step5_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN qa_approval VARCHAR(64)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step6_date DATE`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN step6_by VARCHAR(128)`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN sent_by_email TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN email_count INT NOT NULL DEFAULT 0`,
      `ALTER TABLE qa_ncr_reports ADD COLUMN status VARCHAR(32) NOT NULL DEFAULT 'Open'`,
      // N-01/D-07 fix: add tenant_id for multi-tenant isolation
      `ALTER TABLE qa_ncr_reports ADD COLUMN tenant_id INT NOT NULL DEFAULT 1`,
    ];
    for (const stmt of addCols) {
      try { await db.execute(sql.raw(stmt)); } catch { /* already exists */ }
    }
    console.log('[migrate-ncr] qa_ncr_reports table ready');

    // ── ncr_log ───────────────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS ncr_log (
        id                INT AUTO_INCREMENT PRIMARY KEY,
        aircraft_number   VARCHAR(64)  NOT NULL,
        ncr_number        VARCHAR(64)  NOT NULL UNIQUE,
        generating_doc    VARCHAR(128),
        me_planning_number VARCHAR(64),
        discrepancy       TEXT,
        tech_closing_sig  VARCHAR(128),
        qa_closing_sign   VARCHAR(128),
        date_closed       DATE,
        created_at        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Idempotent column additions for tables created before this revision
    const ncrLogCols = [
      `ALTER TABLE ncr_log ADD COLUMN ncr_number VARCHAR(64) NOT NULL DEFAULT '' UNIQUE`,
      `ALTER TABLE ncr_log ADD COLUMN generating_doc VARCHAR(128)`,
      `ALTER TABLE ncr_log ADD COLUMN me_planning_number VARCHAR(64)`,
      `ALTER TABLE ncr_log ADD COLUMN discrepancy TEXT`,
      `ALTER TABLE ncr_log ADD COLUMN tech_closing_sig VARCHAR(128)`,
      `ALTER TABLE ncr_log ADD COLUMN qa_closing_sign VARCHAR(128)`,
      `ALTER TABLE ncr_log ADD COLUMN date_closed DATE`,
    ];
    for (const stmt of ncrLogCols) {
      try { await db.execute(sql.raw(stmt)); } catch { /* already exists */ }
    }
    console.log('[migrate-ncr] ncr_log table ready');

    // ── rec_ncr_log ───────────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS rec_ncr_log (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        rec_ncr_number  VARCHAR(64)  NOT NULL UNIQUE,
        po_number       VARCHAR(64)  NOT NULL,
        kit_number      VARCHAR(64),
        discrepancy     VARCHAR(512),
        qa_closing_sign VARCHAR(128),
        date_closed     TIMESTAMP    NULL,
        created_at      TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('[migrate-ncr] rec_ncr_log table ready');

    // ── receiving_inspection ──────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS receiving_inspection (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        log_id        VARCHAR(64)   NOT NULL UNIQUE,
        name          VARCHAR(128)  NOT NULL,
        stamp_number  VARCHAR(32)   NOT NULL,
        po_number     VARCHAR(64)   NOT NULL,
        kit_number    VARCHAR(64),
        rec_ncr_number VARCHAR(64),
        status        VARCHAR(64)   NOT NULL DEFAULT 'Approved - move to Stockroom',
        date_time     TIMESTAMP     NOT NULL,
        created_at    TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('[migrate-ncr] receiving_inspection table ready');

    // ── inventory_tracker ─────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS inventory_tracker (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        part_number      VARCHAR(64),
        aircraft_number  VARCHAR(64)   NOT NULL,
        item_name        VARCHAR(128)  NOT NULL,
        po_number        VARCHAR(64),
        item_description VARCHAR(255),
        status           VARCHAR(64)   NOT NULL DEFAULT 'In stock',
        stock            INT           NOT NULL DEFAULT 0,
        kit_state        VARCHAR(64),
        created_at       TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
      )
    `);
    // Add part_number column to existing inventory_tracker tables that predate this migration
    const invCols = await db.execute(sql`
      SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inventory_tracker' AND COLUMN_NAME = 'part_number'
    `);
    if (((invCols[0] as unknown) as unknown[]).length === 0) {
      await db.execute(sql`ALTER TABLE inventory_tracker ADD COLUMN part_number VARCHAR(64) AFTER id`);
      console.log('[migrate-ncr] inventory_tracker.part_number column added');
    }
    console.log('[migrate-ncr] inventory_tracker table ready');

    // ── task_planning ─────────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS task_planning (
        id                   INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id            INT          NOT NULL DEFAULT 1,
        aircraft_number      VARCHAR(64)  NOT NULL,
        task_number          VARCHAR(32)  NOT NULL,
        team                 VARCHAR(64),
        actual_hours         VARCHAR(16)  NOT NULL DEFAULT '0:00:00',
        status               VARCHAR(64)  NOT NULL DEFAULT 'Not Started',
        qa_status            VARCHAR(64)  NOT NULL DEFAULT 'Not Started',
        qa_state             VARCHAR(64),
        rework_hours         VARCHAR(16)  NOT NULL DEFAULT '0:00:00',
        non_rework_hours     VARCHAR(16)  NOT NULL DEFAULT '0:00:00',
        planned_hours        VARCHAR(16)  NOT NULL DEFAULT '0:00:00',
        productivity         VARCHAR(16),
        planned_productivity VARCHAR(16),
        target               VARCHAR(16)  NOT NULL DEFAULT '90.00%',
        created_at           TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_task_planning_tenant (tenant_id)
      )
    `);
    // Add planned_productivity to existing tables that predate this column
    try {
      await db.execute(sql.raw(
        `ALTER TABLE task_planning ADD COLUMN planned_productivity VARCHAR(16) AFTER productivity`
      ));
    } catch { /* column already exists — safe to ignore */ }
    console.log('[migrate-ncr] task_planning table ready');

    // ── team_hours ────────────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS team_hours (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id        INT          NOT NULL DEFAULT 1,
        team             VARCHAR(64)  NOT NULL,
        aircraft_number  VARCHAR(64)  NOT NULL,
        actual_hours     VARCHAR(16)  NOT NULL DEFAULT '0:00:00',
        planned_hours    VARCHAR(16)  NOT NULL DEFAULT '0:00:00',
        created_at       TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_team_hours_tenant (tenant_id)
      )
    `);
    console.log('[migrate-ncr] team_hours table ready');

    // ── aircraft_summary ──────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS aircraft_summary (
        id                    INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id             INT          NOT NULL DEFAULT 1,
        aircraft_number       VARCHAR(64)  NOT NULL UNIQUE,
        productivity_per_sn   VARCHAR(16),
        ncr_count             INT          NOT NULL DEFAULT 0,
        qa_inspector          INT          NOT NULL DEFAULT 0,
        mfg_eng               INT          NOT NULL DEFAULT 0,
        mrb_eng               INT          NOT NULL DEFAULT 0,
        mfg_eng_plan          INT          NOT NULL DEFAULT 0,
        correction_by         INT          NOT NULL DEFAULT 0,
        qa_approval           INT          NOT NULL DEFAULT 0,
        closed_ncrs           INT          NOT NULL DEFAULT 0,
        inv_in_stock          INT          NOT NULL DEFAULT 0,
        inv_temp_unavailable  INT          NOT NULL DEFAULT 0,
        inv_repurchase_needed INT          NOT NULL DEFAULT 0,
        inv_stock_room        INT          NOT NULL DEFAULT 0,
        inv_moved_to_shop     INT          NOT NULL DEFAULT 0,
        inv_quarantine        INT          NOT NULL DEFAULT 0,
        promise_delivery_date VARCHAR(16)  NOT NULL DEFAULT '05-10-2026',
        created_at            TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
        updated_at            TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_aircraft_summary_tenant (tenant_id)
      )
    `);
    console.log('[migrate-ncr] aircraft_summary table ready');

  } catch (err) {
    console.error('[migrate-ncr] failed:', String(err));
  }
}
