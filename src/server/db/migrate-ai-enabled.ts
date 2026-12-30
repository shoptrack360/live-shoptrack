/**
 * migrate-ai-enabled.ts
 *
 * Idempotent migration — adds ai_enabled TINYINT(1) DEFAULT 0 to the tenants table.
 * Runs once at server startup.
 */
import { db } from './index.js';
import { sql } from 'drizzle-orm';

async function columnExists(table: string, column: string): Promise<boolean> {
  const result = await db.execute(sql.raw(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = '${table}'
       AND COLUMN_NAME  = '${column}'`
  )) as unknown;
  const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
    ? result[0] as unknown[]
    : Array.isArray(result) ? result : [];
  const cnt = (rows[0] as Record<string, unknown> | undefined)?.cnt;
  return Number(cnt ?? 0) > 0;
}

export async function migrateAiEnabled(): Promise<void> {
  try {
    const hasCol = await columnExists('tenants', 'ai_enabled');
    if (!hasCol) {
      await db.execute(sql.raw(
        'ALTER TABLE `tenants` ADD COLUMN ai_enabled TINYINT(1) NOT NULL DEFAULT 0'
      ));
      console.log('[migrate-ai-enabled] Added ai_enabled column to tenants');
    } else {
      console.log('[migrate-ai-enabled] ai_enabled already present — skipping');
    }
  } catch (err) {
    console.error('[migrate-ai-enabled] Migration failed:', String(err));
  }
}
