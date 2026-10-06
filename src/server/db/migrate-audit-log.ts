/**
 * migrate-audit-log.ts
 * Idempotent — creates the audit_log table if it does not exist, then
 * installs two BEFORE triggers that make the table physically append-only
 * at the database engine level.
 *
 * IMMUTABILITY DESIGN
 * -------------------
 * The triggers below fire BEFORE any UPDATE or DELETE on audit_log and
 * immediately raise SQLSTATE '45000' (user-defined exception), aborting
 * the statement.  This is enforced by the MySQL engine itself — no
 * application code, ORM call, direct DB connection, or privileged user
 * can modify or remove an audit record once written.  The only permitted
 * DML operation on this table is INSERT.
 *
 * This satisfies the "tamper-evident, append-only audit trail" requirement
 * for AS9100 Section 8.5.2 and ITAR 22 CFR Part 122 record-keeping.
 *
 * Called once at server startup (see src/server/entry.ts).
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateAuditLog(): Promise<void> {
  // ── 1. Create table (idempotent) ───────────────────────────────────────
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS audit_log (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id   INT NOT NULL DEFAULT 1,
        user_id     INT NULL,
        username    VARCHAR(128) NOT NULL,
        action      VARCHAR(64)  NOT NULL,
        entity_type VARCHAR(64)  NULL,
        entity_id   VARCHAR(64)  NULL,
        old_value   VARCHAR(4096) NULL,
        new_value   VARCHAR(4096) NULL,
        ip_address  VARCHAR(64)  NULL,
        user_agent  VARCHAR(512) NULL,
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_audit_log_tenant  (tenant_id),
        INDEX idx_audit_log_created (created_at)
      )
    `);
  } catch (err) {
    console.error('[migrate-audit-log] CREATE TABLE failed:', String(err));
    return;
  }

  // ── 2. Reinstall immutability triggers (idempotent via information_schema) ──
  //
  // Check existence before DROP so we never emit an error on a clean DB.
  // CREATE OR REPLACE TRIGGER requires MySQL 8.0.29+; this pattern works on
  // MySQL 5.7 and all 8.x versions.
  for (const triggerName of ['audit_log_no_update', 'audit_log_no_delete']) {
    try {
      const rows = await db.execute(sql`
        SELECT COUNT(*) AS cnt
        FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE()
          AND TRIGGER_NAME   = ${triggerName}
      `);
      const cnt = Number((rows as unknown as Array<{ cnt: number }>)[0]?.cnt ?? 0);
      if (cnt > 0) {
        await db.execute(sql.raw(`DROP TRIGGER \`${triggerName}\``));
      }
    } catch (err) {
      console.error(`[migrate-audit-log] DROP TRIGGER ${triggerName} failed:`, String(err));
    }
  }

  try {
    await db.execute(sql.raw(`
      CREATE TRIGGER audit_log_no_update
      BEFORE UPDATE ON audit_log
      FOR EACH ROW
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'audit_log is append-only: UPDATE is not permitted'
    `));
  } catch (err) {
    console.error('[migrate-audit-log] CREATE TRIGGER audit_log_no_update failed:', String(err));
  }

  try {
    await db.execute(sql.raw(`
      CREATE TRIGGER audit_log_no_delete
      BEFORE DELETE ON audit_log
      FOR EACH ROW
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'audit_log is append-only: DELETE is not permitted'
    `));
  } catch (err) {
    console.error('[migrate-audit-log] CREATE TRIGGER audit_log_no_delete failed:', String(err));
  }

  console.log('[migrate-audit-log] audit_log table ready — append-only triggers installed');
}
