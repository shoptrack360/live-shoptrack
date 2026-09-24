/**
 * migrate-lockout.ts
 *
 * Idempotent migration: adds failed_attempts and locked_until columns to the
 * users table for account-level brute-force lockout.
 * Called once at server startup from entry.ts.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateLockout(): Promise<void> {
  try {
    const addCols = [
      `ALTER TABLE users ADD COLUMN failed_attempts INT NOT NULL DEFAULT 0`,
      `ALTER TABLE users ADD COLUMN locked_until TIMESTAMP NULL DEFAULT NULL`,
    ];

    for (const stmt of addCols) {
      try {
        await db.execute(sql.raw(stmt));
      } catch {
        // Column already exists — ignore
      }
    }

    console.log('[migrate-lockout] Lockout columns ready on users table');
  } catch (err) {
    console.error('[migrate-lockout] Failed:', String(err));
  }
}
