/**
 * migrate-super-admin.ts
 * Creates the super_admins table and seeds the OWNER_USERNAME as the first
 * super_admin if the table is empty. Idempotent — safe to run every startup.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { getSecret } from '#airo/secrets';

export async function migrateSuperAdmin(): Promise<void> {
  try {
    // 1. Create table
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS super_admins (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        username      VARCHAR(64)  NOT NULL UNIQUE,
        passcode_hash VARCHAR(255) NOT NULL,
        active        TINYINT(1)   NOT NULL DEFAULT 1,
        created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 2. Seed owner as first super_admin if table is empty
    const result = await db.execute(sql`SELECT COUNT(*) AS cnt FROM super_admins`) as unknown;
    const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
      ? result[0] as unknown[]
      : Array.isArray(result) ? result as unknown[]
      : (result as { rows?: unknown[] }).rows ?? [];
    const cnt = Number((rows[0] as Record<string, unknown>)?.cnt ?? 0);

    if (cnt === 0) {
      const ownerUsername = getSecret('OWNER_USERNAME');
      const ownerPasscode = getSecret('OWNER_PASSCODE');
      if (typeof ownerUsername === 'string' && ownerUsername && typeof ownerPasscode === 'string' && ownerPasscode) {
        const hash = await bcrypt.hash(ownerPasscode as string, 12);
        const safeUser = (ownerUsername as string).replace(/'/g, "''");
        await db.execute(sql.raw(
          `INSERT IGNORE INTO super_admins (username, passcode_hash) VALUES ('${safeUser}', '${hash}')`
        ));
        console.log(`[migrate-super-admin] Seeded super_admin: ${ownerUsername}`);
      }
    }

    console.log('[migrate-super-admin] super_admins table ready');
  } catch (err) {
    console.error('[migrate-super-admin] Failed:', String(err));
  }
}
