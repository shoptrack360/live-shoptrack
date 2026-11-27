/**
 * Migration: extends employee_training table with new columns needed
 * for the standalone Employee Training Tracker.
 * Safe to re-run — uses IF NOT EXISTS column checks.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateEmployeeTraining(): Promise<void> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  const newCols: Array<{ col: string; ddl: string }> = [
    { col: 'email',       ddl: 'ADD COLUMN email        VARCHAR(255) NULL AFTER badge_number' },
    { col: 'department',  ddl: 'ADD COLUMN department   VARCHAR(128) NULL AFTER training_type' },
    { col: 'task_number', ddl: 'ADD COLUMN task_number  VARCHAR(64)  NULL AFTER department' },
    { col: 'course_name', ddl: 'ADD COLUMN course_name  VARCHAR(255) NULL AFTER task_number' },
    { col: 'mfg_wo',      ddl: 'ADD COLUMN mfg_wo       VARCHAR(64)  NULL AFTER task_number' },
  ];

  for (const { col, ddl } of newCols) {
    const [rows] = await conn.execute(`
      SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME   = 'employee_training'
        AND COLUMN_NAME  = ?
    `, [col]) as [Array<{ COLUMN_NAME: string }>, unknown];

    if (rows.length === 0) {
      await conn.execute(`ALTER TABLE employee_training ${ddl}`);
      console.log(`✅ employee_training.${col} added.`);
    } else {
      console.log(`ℹ️  employee_training.${col} already exists.`);
    }
  }

  await conn.end();
  console.log('Employee Training migration complete.');
}
