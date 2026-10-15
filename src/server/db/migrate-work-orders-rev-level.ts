import { db } from './index.js';
import { sql } from 'drizzle-orm';

export async function migrateWorkOrdersRevLevel(): Promise<void> {
  try {
    await db.execute(sql`
      ALTER TABLE work_orders
      ADD COLUMN IF NOT EXISTS rev_level VARCHAR(32) NULL
    `);
  } catch {
    // column may already exist — safe to ignore
  }
}
