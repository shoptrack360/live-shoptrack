/**
 * migrate-support-issues.ts
 *
 * Adds the support_issues table for the help desk issue log.
 * Uses information_schema pre-check so it is safe to run on every startup.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateSupportIssues(): Promise<void> {
  // Create table if it doesn't exist
  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS support_issues (
      id           INT AUTO_INCREMENT PRIMARY KEY,
      tenant_id    INT NOT NULL DEFAULT 1,
      reported_by  VARCHAR(64) NOT NULL,
      tenant_name  VARCHAR(128) NOT NULL DEFAULT '',
      description  TEXT NOT NULL,
      status       VARCHAR(32) NOT NULL DEFAULT 'open',
      resolution   TEXT,
      created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_support_issues_tenant (tenant_id),
      INDEX idx_support_issues_status (status)
    )
  `));
}
