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
import { getDatabaseCredentials } from './config.js';
import * as schema from './schema.js';

const dbConfig = getDatabaseCredentials();

// Read pool size from secret; fall back to 25 if not set or not a valid number.
const rawPoolSize = getSecret('DB_POOL_SIZE');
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
});

export const db = drizzle(poolConnection, { schema, mode: 'default' });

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
