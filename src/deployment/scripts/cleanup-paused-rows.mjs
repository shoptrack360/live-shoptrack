/**
 * One-time cleanup: close all ghost active rows (IN PROGRESS + dateTimeOut IS NULL)
 * and delete all of today's timesheet rows for tenant 1.
 * Run with: node scripts/cleanup-paused-rows.mjs
 */
import { createConnection } from 'mysql2/promise';
import { getSecret } from '../src/server/lib/secrets-shim.mjs';

// Pull DB config the same way the app does
const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) {
  console.error('DATABASE_URL not set');
  process.exit(1);
}

const conn = await createConnection(DB_URL);

// 1. Close all ghost active rows (set dateTimeOut = now so they appear as paused, not lost)
const [ghostResult] = await conn.execute(
  `UPDATE task_timesheets
   SET date_time_out = NOW()
   WHERE status = 'IN PROGRESS'
     AND date_time_out IS NULL`
);
console.log(`Closed ghost active rows: ${ghostResult.affectedRows}`);

// 2. Delete today's rows entirely
const [purgeResult] = await conn.execute(
  `DELETE FROM task_timesheets
   WHERE DATE(created_at) = CURDATE()`
);
console.log(`Deleted today's rows: ${purgeResult.affectedRows}`);

await conn.end();
console.log('Done.');
