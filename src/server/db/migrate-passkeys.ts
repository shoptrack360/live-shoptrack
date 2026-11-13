/**
 * migrate-passkeys.ts
 *
 * Idempotent migration: creates the user_passkeys table if it doesn't exist.
 * Stores one WebAuthn credential per user (single-device passkey).
 * Runs on server startup.
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migratePasskeys(): Promise<void> {
  try {
    const [rows] = await db.execute(sql.raw(`
      SELECT COUNT(*) as cnt
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'user_passkeys'
    `)) as unknown as [{ cnt: number }[]];

    if (rows[0]?.cnt > 0) {
      // Table exists — repair any rows with cross-device transports (hybrid/cable/ble/nfc)
      // These were saved by an earlier bug; platform-authenticator registrations must use 'internal'.
      await db.execute(sql.raw(`
        UPDATE user_passkeys
        SET transports = 'internal'
        WHERE transports IS NULL
           OR transports = ''
           OR transports REGEXP '(hybrid|cable|ble|nfc)'
      `));
      return;
    }

    await db.execute(sql.raw(`
      CREATE TABLE user_passkeys (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        user_id          INT NOT NULL,
        tenant_id        INT NOT NULL DEFAULT 1,
        credential_id    VARCHAR(512) NOT NULL UNIQUE,
        public_key       TEXT NOT NULL,
        counter          BIGINT NOT NULL DEFAULT 0,
        device_type      VARCHAR(32) NOT NULL DEFAULT 'singleDevice',
        backed_up        BOOLEAN NOT NULL DEFAULT FALSE,
        transports       VARCHAR(255),
        created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_passkeys_user (user_id),
        INDEX idx_passkeys_tenant (tenant_id)
      )
    `));

    console.log('[migrate-passkeys] user_passkeys table created');
  } catch (err) {
    console.error('[migrate-passkeys] error:', err);
  }
}
