/**
 * migrate-ncr-sequences.ts
 *
 * Idempotent migration:
 *   1. Creates ncr_sequences counter table
 *   2. Adds source column to ncr_workflow (DEFAULT 'shop')
 *   3. Adds linked_ri_id column to ncr_workflow
 *   4. Adds ri_number column to receiving_log
 *
 * Called at server startup from entry.ts. Safe to re-run.
 */
import { db } from './index.js';
import { sql } from 'drizzle-orm';

export async function migrateNcrSequences(): Promise<void> {
  try {
    // 1. ncr_sequences table
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS ncr_sequences (
        tenant_id VARCHAR(36)  NOT NULL,
        year      INTEGER      NOT NULL,
        prefix    VARCHAR(8)   NOT NULL,
        last_seq  INTEGER      NOT NULL DEFAULT 0,
        PRIMARY KEY (tenant_id, year, prefix)
      )
    `);
    console.log('[migrate-ncr-sequences] ncr_sequences table ready');

    // 2. ncr_workflow.source
    try {
      await db.execute(sql`
        ALTER TABLE ncr_workflow
        ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'shop'
      `);
      console.log('[migrate-ncr-sequences] ncr_workflow.source column added');
    } catch {
      // already exists or table not yet created — skip
    }

    // 3. ncr_workflow.linked_ri_id
    try {
      await db.execute(sql`
        ALTER TABLE ncr_workflow
        ADD COLUMN linked_ri_id VARCHAR(36)
      `);
      console.log('[migrate-ncr-sequences] ncr_workflow.linked_ri_id column added');
    } catch {
      // already exists or table not yet created — skip
    }

    // 4. receiving_log.ri_number
    try {
      await db.execute(sql`
        ALTER TABLE receiving_log
        ADD COLUMN ri_number VARCHAR(32)
      `);
      console.log('[migrate-ncr-sequences] receiving_log.ri_number column added');
    } catch {
      // already exists
    }

    console.log('[migrate-ncr-sequences] all migrations complete');
  } catch (err) {
    console.error('[migrate-ncr-sequences] failed:', String(err));
  }
}
