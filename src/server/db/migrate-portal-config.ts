/**
 * Migration: creates portal_config table.
 * Safe to call at startup — uses CREATE TABLE IF NOT EXISTS.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migratePortalConfig(): Promise<void> {
  try {
    await migrate();
  } catch (err) {
    console.error('migratePortalConfig failed:', err);
  }
}

async function migrate() {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  console.log('Connected. Running Portal Config migration...');

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS portal_config (
      id           INT AUTO_INCREMENT PRIMARY KEY,
      tenant_id    INT          NOT NULL DEFAULT 1,
      config_key   VARCHAR(64)  NOT NULL,
      config_value TEXT         NOT NULL DEFAULT '{}',
      updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_portal_config (tenant_id, config_key),
      KEY idx_portal_config_tenant (tenant_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  console.log('portal_config table ready.');
  await conn.end();
}
