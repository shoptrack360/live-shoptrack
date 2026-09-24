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
        id                      INT AUTO_INCREMENT PRIMARY KEY,
        wo_number               VARCHAR(32)  NOT NULL UNIQUE,
        work_order_number       VARCHAR(64)  NOT NULL,
        aircraft_sn             VARCHAR(64)  NOT NULL,
        task_number             VARCHAR(64)  NOT NULL DEFAULT '',
        rev_level               VARCHAR(16),
        initiated_by            VARCHAR(128) NOT NULL,
        wo_description          TEXT,
        step1_signed_by         VARCHAR(128),
        step1_signed_at         TIMESTAMP NULL,
        scope_notes             TEXT,
        estimated_hours         VARCHAR(16),
        special_tooling         TEXT,
        planned_steps           TEXT,
        step2_signed_by         VARCHAR(128),
        step2_signed_at         TIMESTAMP NULL,
        parts_notes             TEXT,
        material_certs_required VARCHAR(8),
        step3_signed_by         VARCHAR(128),
        step3_signed_at         TIMESTAMP NULL,
        step_executions         TEXT,
        completion_notes        TEXT,
        actual_hours            VARCHAR(16),
        tech_stamp              VARCHAR(64),
        step4_signed_by         VARCHAR(128),
        step4_signed_at         TIMESTAMP NULL,
        qa1_result              VARCHAR(16),
        qa1_notes               TEXT,
        qa1_stamp               VARCHAR(64),
        step5_signed_by         VARCHAR(128),
        step5_signed_at         TIMESTAMP NULL,
        qa_final_result         VARCHAR(16),
        qa_final_notes          TEXT,
        qa_final_stamp          VARCHAR(64),
        step6_signed_by         VARCHAR(128),
        step6_signed_at         TIMESTAMP NULL,
        close_out_notes         TEXT,
        supervisor_stamp        VARCHAR(64),
        step7_signed_by         VARCHAR(128),
        step7_signed_at         TIMESTAMP NULL,
        current_step            INT          NOT NULL DEFAULT 1,
        wo_status               VARCHAR(32)  NOT NULL DEFAULT 'OPEN',
        created_at              TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Idempotent column additions for existing tables
    const addCols = [
      `ALTER TABLE wo_templates ADD COLUMN step_executions TEXT`,
    ];
    for (const stmt of addCols) {
      try {
        await db.execute(sql.raw(stmt));
      } catch {
        // Column already exists — ignore
      }
    }

    console.log('[migrate-wo-templates] wo_templates table ready');
  } catch (err) {
    console.error('[migrate-wo-templates] failed:', String(err));
  }
}

