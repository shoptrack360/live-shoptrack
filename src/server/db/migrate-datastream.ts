/**
 * One-time migration: creates the datastream_sync_log table.
 * Run with: npx tsx src/server/db/migrate-datastream.ts
 */
import { getDatabaseCredentials } from './config.js';
import mysql from 'mysql2/promise';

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

  console.log('Connected to database. Running migration...');

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS datastream_sync_log (
      id            INT AUTO_INCREMENT PRIMARY KEY,
      table_name    VARCHAR(64)  NOT NULL,
      event_type    VARCHAR(32)  NOT NULL,
      row_count     INT          NULL,
      since_filter  VARCHAR(32)  NULL,
      status_code   INT          NULL,
      message       VARCHAR(512) NULL,
      triggered_by  VARCHAR(64)  NULL,
      created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
    )
  `);

  console.log('✅ datastream_sync_log table created (or already exists).');
  await conn.end();
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
