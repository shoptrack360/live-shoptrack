/**
 * Migration: demo_sessions table
 * Tracks every row inserted by the demo seed so they can be deleted cleanly.
 * Safe to re-run — uses CREATE TABLE IF NOT EXISTS.
 */
import { getDatabaseCredentials } from './config.js';
import mysql from 'mysql2/promise';

export async function migrateDemoSessions(): Promise<void> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host, port: creds.port, user: creds.user,
    password: creds.password, database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS demo_sessions (
      id           INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
      table_name   VARCHAR(64)  NOT NULL,
      row_id       INT          NOT NULL,
      seeded_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_demo_sessions_table (table_name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  console.log('✅ demo_sessions table ready.');
  await conn.end();
}
