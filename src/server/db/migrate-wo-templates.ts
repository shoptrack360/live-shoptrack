/**
 * migrate-wo-templates.ts
 *
 * Idempotent migration: creates the wo_templates table if it does not exist,
 * then adds any missing columns introduced in later revisions.
 * Called once at server startup from entry.ts.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateWoTemplates(): Promise<void> {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS wo_templates (
        id                        INT AUTO_INCREMENT PRIMARY KEY,
        wo_number                 VARCHAR(32)  NOT NULL UNIQUE,
        work_order_number         VARCHAR(64)  NOT NULL,
        aircraft_sn               VARCHAR(64)  NOT NULL,
        task_number               VARCHAR(64)  NOT NULL DEFAULT '',
        rev_level                 VARCHAR(16),
        serial_number_effectivity VARCHAR(64),
        mro_manager               VARCHAR(128),
        planned_date              VARCHAR(32),
        initiated_by              VARCHAR(128) NOT NULL,
        wo_description            TEXT,
        step1_signed_by           VARCHAR(128),
        step1_signed_at           TIMESTAMP NULL,
        scope_notes               TEXT,
        estimated_hours           VARCHAR(16),
        planned_steps             TEXT,
        maintenance_manual        VARCHAR(256),
        maintenance_manual_number VARCHAR(128),
        chapters                  TEXT,
        drawings                  TEXT,
        special_tooling           TEXT,
        step2_signed_by           VARCHAR(128),
        step2_signed_at           TIMESTAMP NULL,
        parts                     TEXT,
        parts_notes               TEXT,
        material_certs_required   VARCHAR(8),
        step3_signed_by           VARCHAR(128),
        step3_signed_at           TIMESTAMP NULL,
        step_executions           TEXT,
        completion_notes          TEXT,
        actual_hours              VARCHAR(16),
        tech_stamp                VARCHAR(64),
        step4_signed_by           VARCHAR(128),
        step4_signed_at           TIMESTAMP NULL,
        qa1_result                VARCHAR(16),
        qa1_notes                 TEXT,
        qa1_stamp                 VARCHAR(64),
        step5_signed_by           VARCHAR(128),
        step5_signed_at           TIMESTAMP NULL,
        qa_final_result           VARCHAR(16),
        qa_final_notes            TEXT,
        qa_final_stamp            VARCHAR(64),
        step6_signed_by           VARCHAR(128),
        step6_signed_at           TIMESTAMP NULL,
        close_out_notes           TEXT,
        supervisor_stamp          VARCHAR(64),
        step7_signed_by           VARCHAR(128),
        step7_signed_at           TIMESTAMP NULL,
        current_step              INT          NOT NULL DEFAULT 1,
        wo_status                 VARCHAR(32)  NOT NULL DEFAULT 'OPEN',
        created_at                TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Idempotent column additions for tables created before this revision
    const addCols = [
      `ALTER TABLE wo_templates ADD COLUMN serial_number_effectivity VARCHAR(64)`,
      `ALTER TABLE wo_templates ADD COLUMN mro_manager VARCHAR(128)`,
      `ALTER TABLE wo_templates ADD COLUMN planned_date VARCHAR(32)`,
      `ALTER TABLE wo_templates ADD COLUMN maintenance_manual VARCHAR(256)`,
      `ALTER TABLE wo_templates ADD COLUMN maintenance_manual_number VARCHAR(128)`,
      `ALTER TABLE wo_templates ADD COLUMN chapters TEXT`,
      `ALTER TABLE wo_templates ADD COLUMN drawings TEXT`,
      `ALTER TABLE wo_templates ADD COLUMN parts TEXT`,
      `ALTER TABLE wo_templates ADD COLUMN step_executions TEXT`,
      // Manufacturing WO additions
      `ALTER TABLE wo_templates ADD COLUMN wo_type VARCHAR(32) NOT NULL DEFAULT 'mro'`,
      `ALTER TABLE wo_templates ADD COLUMN assembly_number VARCHAR(128)`,
      `ALTER TABLE wo_templates ADD COLUMN assembly_rev_level VARCHAR(32)`,
      `ALTER TABLE wo_templates ADD COLUMN target_completion_date VARCHAR(32)`,
      // Multi-tenancy: tenant_id missing from original CREATE TABLE baseline
      `ALTER TABLE wo_templates ADD COLUMN tenant_id INT NOT NULL DEFAULT 1`,
      `ALTER TABLE wo_templates ADD INDEX idx_wo_templates_tenant (tenant_id)`,
      // aircraft_sn and task_number were originally NOT NULL — relax to allow NULL/empty
      `ALTER TABLE wo_templates MODIFY COLUMN aircraft_sn VARCHAR(64) NULL`,
      `ALTER TABLE wo_templates MODIFY COLUMN task_number VARCHAR(64) NULL`,
      `ALTER TABLE wo_templates MODIFY COLUMN work_order_number VARCHAR(64) NULL`,
    ];
    for (const stmt of addCols) {
      try {
        await db.execute(sql.raw(stmt));
      } catch {
        // Column already exists — ignore
      }
    }

    console.log('[migrate-wo-templates] wo_templates table ready');

    // ── wo_timesheets ─────────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS wo_timesheets (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id     INT          NOT NULL DEFAULT 1,
        log_id        VARCHAR(64)  NOT NULL UNIQUE,
        name          VARCHAR(128) NOT NULL,
        stamp_number  VARCHAR(32)  NOT NULL,
        work_order    VARCHAR(64)  NOT NULL,
        step_number   VARCHAR(32)  NOT NULL,
        rework        TINYINT(1)   NOT NULL DEFAULT 0,
        date_time_in  TIMESTAMP    NOT NULL,
        date_time_out TIMESTAMP    NULL,
        total_hours   DECIMAL(8,2) NULL,
        status        VARCHAR(32)  NOT NULL DEFAULT 'COMPLETED',
        created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_wo_timesheets_tenant (tenant_id)
      )
    `);
    console.log('[migrate-wo-templates] wo_timesheets table ready');

    // ── indirect_hours ────────────────────────────────────────────────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS indirect_hours (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id     INT          NOT NULL DEFAULT 1,
        log_id        VARCHAR(64)  NOT NULL UNIQUE,
        name          VARCHAR(128) NOT NULL,
        stamp_number  VARCHAR(32)  NOT NULL,
        category      VARCHAR(64)  NOT NULL,
        date_time_in  TIMESTAMP    NOT NULL,
        date_time_out TIMESTAMP    NULL,
        total_hours   DECIMAL(10,6) NULL,
        status        VARCHAR(32)  NOT NULL DEFAULT 'IN PROGRESS',
        created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_indirect_hours_tenant (tenant_id)
      )
    `);
    console.log('[migrate-wo-templates] indirect_hours table ready');

    // ── wo_mfg_counter — separate MFG-XXXX sequence per tenant ───────────────
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS wo_mfg_counter (
        tenant_id   INT NOT NULL PRIMARY KEY,
        last_number INT NOT NULL DEFAULT 0
      )
    `);
    console.log('[migrate-wo-templates] wo_mfg_counter table ready');
  } catch (err) {
    console.error('[migrate-wo-templates] failed:', String(err));
  }
}

