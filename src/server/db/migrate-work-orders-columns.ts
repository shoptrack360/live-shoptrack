import { db } from './index.js';
import { sql } from 'drizzle-orm';

/**
 * Ensures work_orders has all columns defined in schema.ts.
 * MySQL does not support ADD COLUMN IF NOT EXISTS, so we check
 * information_schema first for each column.
 * Non-fatal — wrapped in try/catch so connection exhaustion at startup
 * does not crash the server.
 */
export async function migrateWorkOrdersColumns(): Promise<void> {
  try {
    const columnsToAdd: Array<{ name: string; ddl: string }> = [
      { name: 'order_number',  ddl: "ADD COLUMN order_number  VARCHAR(64)  NOT NULL DEFAULT '' AFTER tenant_id" },
      { name: 'customer_name', ddl: 'ADD COLUMN customer_name VARCHAR(128) NULL AFTER order_number' },
      { name: 'description',   ddl: 'ADD COLUMN description   VARCHAR(255) NULL AFTER customer_name' },
      { name: 'rev_level',     ddl: 'ADD COLUMN rev_level     VARCHAR(32)  NULL AFTER description' },
      { name: 'active',        ddl: 'ADD COLUMN active        TINYINT(1)   NOT NULL DEFAULT 1 AFTER rev_level' },
      { name: 'created_at',    ddl: 'ADD COLUMN created_at    TIMESTAMP    NULL DEFAULT CURRENT_TIMESTAMP AFTER active' },
    ];

    for (const col of columnsToAdd) {
      try {
        const rows = await db.execute(sql.raw(
          `SELECT COUNT(*) AS cnt
           FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE()
             AND TABLE_NAME   = 'work_orders'
             AND COLUMN_NAME  = '${col.name}'`
        )) as unknown;
        const cnt = (Array.isArray(rows) && Array.isArray(rows[0]) && rows[0][0])
          ? Number((rows[0][0] as Record<string, unknown>).cnt ?? 0)
          : 0;
        if (cnt === 0) {
          await db.execute(sql.raw(`ALTER TABLE work_orders ${col.ddl}`));
          console.log(`[migrate-work-orders-columns] Added column: ${col.name}`);
        }
      } catch {
        // Column may already exist or table not yet created — skip
      }
    }
    console.log('[migrate-work-orders-columns] work_orders columns verified.');
  } catch (err) {
    console.warn('[migrate-work-orders-columns] skipped (non-fatal):', String(err));
  }
}
