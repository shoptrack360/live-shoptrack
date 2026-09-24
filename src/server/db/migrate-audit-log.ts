/**
 * migrate-audit-log.ts
 * Idempotent — creates the audit_log table if it does not exist.
 * Called once at server startup.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateAuditLog(): Promise<void> {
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
    console.log('[migrate-audit-log] audit_log table ready');
  } catch (err) {
    console.error('[migrate-audit-log] Failed:', String(err));
  }
}
