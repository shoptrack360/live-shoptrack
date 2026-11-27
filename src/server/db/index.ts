/**
 * Database connection — configurable pool wrapper.
 *
 * All server code should import from here, NOT from ./client directly.
 *
 * Pool size is controlled by the DB_POOL_SIZE secret (default: 25).
 * To change it without a code deploy, update the DB_POOL_SIZE secret
 * and restart the server.
 */

import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { getSecret } from '#airo/secrets';
import { getDatabaseCredentials as getDatabaseCredentialsAiro } from './config.js';
import { getDatabaseCredentials as getDatabaseCredentialsGcp } from './config-gcp.js';
import * as schema from './schema.js';

// On Airo (NOMAD_TASK_DIR set) use the file-based config; everywhere else (Cloud Run) use env vars.
// Both imports are kept so the bundler includes both; the branch is resolved at runtime only.
const getDatabaseCredentials: () => ReturnType<typeof getDatabaseCredentialsAiro> =
  process.env.NOMAD_TASK_DIR
    ? getDatabaseCredentialsAiro
    : (getDatabaseCredentialsGcp as unknown as typeof getDatabaseCredentialsAiro);

const dbConfig = getDatabaseCredentials();

// Read pool size from secret or env var; fall back to 25 if not set or not a valid number.
const rawPoolSize = getSecret('DB_POOL_SIZE') ?? process.env.DB_POOL_SIZE;
const parsedPoolSize = rawPoolSize ? parseInt(String(rawPoolSize), 10) : NaN;
const connectionLimit = Number.isFinite(parsedPoolSize) && parsedPoolSize > 0 ? parsedPoolSize : 25;

const poolConnection = mysql.createPool({
  host: dbConfig.host,
  port: dbConfig.port,
  user: dbConfig.user,
  password: dbConfig.password,
  database: dbConfig.database,
  ssl: {
    rejectUnauthorized: false,
  },
  waitForConnections: true,
  connectionLimit,
  queueLimit: 0,
  // Keep idle connections alive so the MySQL server's wait_timeout
  // does not silently drop them and cause EPIPE / ER_CLIENT_INTERACTION_TIMEOUT
  // on the next query (which manifests as buttons hanging indefinitely).
  enableKeepAlive: true,
  keepAliveInitialDelay: 30_000, // ping every 30 s
});

export const db = drizzle(poolConnection, { schema, mode: 'default' });

/**
 * Atomically increment the MFG WO counter for a tenant and return the new value.
 * Uses a dedicated connection so UPDATE + SELECT are guaranteed on the same socket.
 */
export async function nextMfgNumber(tenantId: number): Promise<number> {
  const conn = await poolConnection.getConnection();
  try {
    await conn.execute(
      'INSERT IGNORE INTO wo_mfg_counter (tenant_id, last_number) VALUES (?, 0)',
      [tenantId]
    );
    await conn.execute(
      'UPDATE wo_mfg_counter SET last_number = last_number + 1 WHERE tenant_id = ?',
      [tenantId]
    );
    const [rows] = await conn.execute(
      'SELECT last_number FROM wo_mfg_counter WHERE tenant_id = ?',
      [tenantId]
    ) as [Array<{ last_number: number }>, unknown];
    return Number(rows[0]?.last_number ?? 1);
  } finally {
    conn.release();
  }
}

export async function testConnection(): Promise<boolean> {
  try {
    const connection = await poolConnection.getConnection();
    await connection.ping();
    connection.release();
    return true;
  } catch {
    return false;
  }
}

export async function closeConnection(): Promise<void> {
  await poolConnection.end();
}
