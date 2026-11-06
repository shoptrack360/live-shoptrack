/**
 * migrate-core-tables.ts
 *
 * Ensures the 15 core tables that were never covered by any startup migration
 * are created on every server boot. All statements use CREATE TABLE IF NOT EXISTS
 * so this is fully idempotent and safe to run against a live database.
 *
 * Tables covered:
 *   task_timesheets, users, aircraft, tasks, user_module_access,
 *   work_orders, qa_task_approvals, planning_history, tooling_certifications,
 *   employee_training, ncr_workflow, rec_ncr_forms, wo_tracker, ncr_forms,
 *   portal_sessions
 *
 * Column sets match schema.ts exactly as of v3.2.0. Additive columns added by
 * later migrations (migrate-kpi-events, migrate-ncr-origin, etc.) are still
 * handled by those migrations via ALTER TABLE — this file only guarantees the
 * base table exists so those ALTERs never fail on a fresh DB.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateCoreTables(): Promise<void> {
  try {
    // ── task_timesheets ───────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS task_timesheets (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id       INT NOT NULL DEFAULT 1,
        log_id          VARCHAR(64) NOT NULL UNIQUE,
        name            VARCHAR(128) NOT NULL,
        stamp_number    VARCHAR(32) NOT NULL,
        aircraft_number VARCHAR(64) NOT NULL,
        task_number     VARCHAR(64) NOT NULL,
        work_order      VARCHAR(64) NULL,
        task_rev_level  VARCHAR(32) NULL,
        product_line    VARCHAR(50) NULL,
        rework          TINYINT(1) NOT NULL DEFAULT 0,
        ncr_number      VARCHAR(32) NULL,
        po_number       VARCHAR(64) NULL,
        kit_number      VARCHAR(64) NULL,
        part_number     VARCHAR(64) NULL,
        date_time_in    TIMESTAMP NOT NULL,
        date_time_out   TIMESTAMP NULL,
        prior_seconds   INT NOT NULL DEFAULT 0,
        total_hours     DECIMAL(6,2) NULL,
        status          VARCHAR(32) NOT NULL DEFAULT 'IN PROGRESS',
        qa_status       VARCHAR(16) NOT NULL DEFAULT 'PENDING_QA',
        created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_task_timesheets_tenant (tenant_id)
      )
    `));

    // ── users ─────────────────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS users (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id      INT NOT NULL DEFAULT 1,
        username       VARCHAR(64) NOT NULL UNIQUE,
        badge_number   VARCHAR(32) NOT NULL,
        stamp_number   VARCHAR(32) NULL,
        passcode_hash  VARCHAR(255) NOT NULL,
        role           VARCHAR(32) NOT NULL DEFAULT 'tech',
        active         TINYINT(1) NOT NULL DEFAULT 1,
        hire_date      VARCHAR(32) NULL,
        department     VARCHAR(128) NULL,
        product_lines  VARCHAR(200) NULL,
        created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_users_tenant (tenant_id)
      )
    `));

    // ── aircraft ──────────────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS aircraft (
        id                    INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id             INT NOT NULL DEFAULT 1,
        serial_number         VARCHAR(64) NOT NULL UNIQUE,
        model                 VARCHAR(128) NULL,
        description           VARCHAR(255) NULL,
        product_line          VARCHAR(50) NULL,
        active                TINYINT(1) NOT NULL DEFAULT 1,
        promise_delivery_date VARCHAR(16) NULL,
        delivery_date         VARCHAR(10) NULL,
        created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_aircraft_tenant (tenant_id)
      )
    `));

    // ── tasks ─────────────────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS tasks (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id   INT NOT NULL DEFAULT 1,
        task_number VARCHAR(32) NOT NULL,
        rev_level   VARCHAR(16) NOT NULL DEFAULT 'Rev A',
        description VARCHAR(255) NULL,
        active      TINYINT(1) NOT NULL DEFAULT 1,
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_tasks_tenant (tenant_id)
      )
    `));

    // ── user_module_access ────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS user_module_access (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id  INT NOT NULL DEFAULT 1,
        user_id    INT NOT NULL,
        module     VARCHAR(64) NOT NULL,
        approved   TINYINT(1) NOT NULL DEFAULT 0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user_module_access_tenant (tenant_id)
      )
    `));

    // ── work_orders ───────────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS work_orders (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id     INT NOT NULL DEFAULT 1,
        order_number  VARCHAR(64) NOT NULL,
        customer_name VARCHAR(128) NULL,
        description   VARCHAR(255) NULL,
        product_line  VARCHAR(50) NULL,
        rev_level     VARCHAR(32) NULL,
        active        TINYINT(1) NOT NULL DEFAULT 1,
        created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_work_orders_tenant (tenant_id)
      )
    `));

    // ── qa_task_approvals ─────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS qa_task_approvals (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id       INT NOT NULL DEFAULT 1,
        log_id          VARCHAR(64) NOT NULL UNIQUE,
        name            VARCHAR(128) NOT NULL,
        stamp_number    VARCHAR(32) NOT NULL,
        aircraft_number VARCHAR(64) NOT NULL,
        task_number     VARCHAR(64) NOT NULL,
        ncr_number      VARCHAR(64) NULL,
        status          VARCHAR(64) NOT NULL DEFAULT 'Approved',
        date_time       TIMESTAMP NOT NULL,
        created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_qa_task_approvals_tenant (tenant_id)
      )
    `));

    // ── planning_history ──────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS planning_history (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id   INT NOT NULL DEFAULT 1,
        entity_type VARCHAR(16) NOT NULL,
        entity_id   INT NOT NULL,
        entity_ref  VARCHAR(128) NOT NULL,
        action      VARCHAR(32) NOT NULL,
        field       VARCHAR(64) NULL,
        old_value   VARCHAR(255) NULL,
        new_value   VARCHAR(255) NULL,
        changed_by  VARCHAR(64) NULL,
        changed_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_planning_history_tenant (tenant_id)
      )
    `));

    // ── tooling_certifications ────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS tooling_certifications (
        id                 INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id          INT NOT NULL DEFAULT 1,
        tool_id            VARCHAR(64) NOT NULL UNIQUE,
        tool_name          VARCHAR(128) NOT NULL,
        description        VARCHAR(255) NULL,
        certification_date VARCHAR(16) NULL,
        expiry_date        VARCHAR(16) NULL,
        certified_by       VARCHAR(128) NULL,
        active             TINYINT(1) NOT NULL DEFAULT 1,
        created_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_tooling_certifications_tenant (tenant_id)
      )
    `));

    // ── employee_training ─────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS employee_training (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id       INT NOT NULL DEFAULT 1,
        training_id     VARCHAR(64) NOT NULL UNIQUE,
        employee_name   VARCHAR(128) NOT NULL,
        badge_number    VARCHAR(32) NOT NULL,
        email           VARCHAR(255) NULL,
        training_type   VARCHAR(128) NOT NULL,
        department      VARCHAR(128) NULL,
        task_number     VARCHAR(64) NULL,
        mfg_wo          VARCHAR(64) NULL,
        course_name     VARCHAR(255) NULL,
        completion_date VARCHAR(16) NULL,
        expiry_date     VARCHAR(16) NULL,
        instructor      VARCHAR(128) NULL,
        active          TINYINT(1) NOT NULL DEFAULT 1,
        created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_employee_training_tenant (tenant_id)
      )
    `));

    // ── ncr_workflow ──────────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS ncr_workflow (
        id                     INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id              INT NOT NULL DEFAULT 1,
        ncr_number             VARCHAR(32) NOT NULL UNIQUE,
        ncr_origin             VARCHAR(32) NULL DEFAULT 'aircraft_work',
        aircraft_sn            VARCHAR(64) NOT NULL,
        task_number            VARCHAR(64) NULL,
        work_order             VARCHAR(64) NULL,
        nc_description         TEXT NULL,
        nc_type                VARCHAR(64) NULL,
        severity               VARCHAR(32) NULL,
        step1_signed_by        VARCHAR(128) NULL,
        step1_signed_at        TIMESTAMP NULL,
        nc_detailed_desc       TEXT NULL,
        step2_signed_by        VARCHAR(128) NULL,
        step2_signed_at        TIMESTAMP NULL,
        disposition            VARCHAR(64) NULL,
        disposition_notes      TEXT NULL,
        root_cause_category    VARCHAR(64) NULL,
        root_cause_description TEXT NULL,
        step3_signed_by        VARCHAR(128) NULL,
        step3_signed_at        TIMESTAMP NULL,
        corrective_action      TEXT NULL,
        responsible_party      VARCHAR(128) NULL,
        due_date               VARCHAR(16) NULL,
        step4_signed_by        VARCHAR(128) NULL,
        step4_signed_at        TIMESTAMP NULL,
        tech_stamp             VARCHAR(64) NULL,
        step5_signed_by        VARCHAR(128) NULL,
        step5_signed_at        TIMESTAMP NULL,
        qa_approval_stamp      VARCHAR(64) NULL,
        step6_signed_by        VARCHAR(128) NULL,
        step6_signed_at        TIMESTAMP NULL,
        current_step           INT NOT NULL DEFAULT 1,
        ncr_status             VARCHAR(32) NOT NULL DEFAULT 'OPEN',
        supersedes             VARCHAR(32) NULL,
        superseded_by          VARCHAR(32) NULL,
        initiated_by           VARCHAR(128) NOT NULL,
        source                 VARCHAR(16) NOT NULL DEFAULT 'shop',
        linked_ri_id           VARCHAR(36) NULL,
        photo_urls             TEXT NULL,
        created_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ncr_workflow_tenant (tenant_id)
      )
    `));

    // ── rec_ncr_forms ─────────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS rec_ncr_forms (
        id                     INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id              INT NOT NULL DEFAULT 1,
        rec_ncr_number         VARCHAR(32) NOT NULL UNIQUE,
        po_number              VARCHAR(64) NOT NULL,
        rec_path               VARCHAR(16) NOT NULL DEFAULT 'kit',
        kit_number             VARCHAR(64) NULL,
        part_number            VARCHAR(64) NULL,
        part_description       VARCHAR(255) NULL,
        lot_number             VARCHAR(64) NULL,
        serial_number          VARCHAR(64) NULL,
        quantity               INT NOT NULL DEFAULT 1,
        initiated_by           VARCHAR(128) NOT NULL,
        nc_type                VARCHAR(64) NULL,
        severity               VARCHAR(32) NULL,
        nc_description         TEXT NULL,
        step1_signed_by        VARCHAR(128) NULL,
        step1_signed_at        TIMESTAMP NULL,
        nc_detailed_desc       TEXT NULL,
        step2_signed_by        VARCHAR(128) NULL,
        step2_signed_at        TIMESTAMP NULL,
        disposition            VARCHAR(64) NULL,
        disposition_notes      TEXT NULL,
        root_cause_category    VARCHAR(64) NULL,
        root_cause_description TEXT NULL,
        step3_signed_by        VARCHAR(128) NULL,
        step3_signed_at        TIMESTAMP NULL,
        corrective_action      TEXT NULL,
        responsible_party      VARCHAR(128) NULL,
        due_date               VARCHAR(16) NULL,
        step4_signed_by        VARCHAR(128) NULL,
        step4_signed_at        TIMESTAMP NULL,
        tech_stamp             VARCHAR(64) NULL,
        step5_signed_by        VARCHAR(128) NULL,
        step5_signed_at        TIMESTAMP NULL,
        qa_approval_stamp      VARCHAR(64) NULL,
        step6_signed_by        VARCHAR(128) NULL,
        step6_signed_at        TIMESTAMP NULL,
        current_step           INT NOT NULL DEFAULT 1,
        ncr_status             VARCHAR(32) NOT NULL DEFAULT 'OPEN',
        supersedes             VARCHAR(32) NULL,
        superseded_by          VARCHAR(32) NULL,
        created_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_rec_ncr_forms_tenant (tenant_id)
      )
    `));

    // ── wo_tracker ────────────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS wo_tracker (
        id                INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id         INT NOT NULL DEFAULT 1,
        log_id            VARCHAR(64) NOT NULL UNIQUE,
        name              VARCHAR(128) NOT NULL,
        stamp_number      VARCHAR(32) NOT NULL,
        work_order_number VARCHAR(64) NOT NULL,
        aircraft_sn       VARCHAR(64) NULL,
        step_number       VARCHAR(64) NOT NULL,
        rework            TINYINT(1) NOT NULL DEFAULT 0,
        ncr_number        VARCHAR(32) NULL,
        date_time_in      TIMESTAMP NOT NULL,
        date_time_out     TIMESTAMP NULL,
        total_hours       DECIMAL(10,6) NULL,
        status            VARCHAR(32) NOT NULL DEFAULT 'IN PROGRESS',
        qa_status         VARCHAR(16) NOT NULL DEFAULT 'PENDING_QA',
        created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_wo_tracker_tenant (tenant_id)
      )
    `));

    // ── ncr_forms (legacy Datastream-populated read-only table) ───────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS ncr_forms (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id   INT NOT NULL DEFAULT 1,
        ncr_number  VARCHAR(32) NULL,
        aircraft_sn VARCHAR(64) NULL,
        task_number VARCHAR(64) NULL,
        work_order  VARCHAR(64) NULL,
        description TEXT NULL,
        status      VARCHAR(32) NULL,
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ncr_forms_tenant (tenant_id)
      )
    `));

    // ── portal_sessions ───────────────────────────────────────────────────────
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS portal_sessions (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id  INT NOT NULL DEFAULT 1,
        token      VARCHAR(255) NOT NULL UNIQUE,
        user_id    INT NOT NULL,
        username   VARCHAR(64) NOT NULL,
        role       VARCHAR(32) NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_portal_sessions_tenant (tenant_id),
        INDEX idx_portal_sessions_token (token)
      )
    `));

    console.log('[migrate-core-tables] \u2705 All 15 core tables verified/created');
  } catch (err) {
    console.error('[migrate-core-tables] \u274c Migration failed:', err);
    throw err;
  }
}
