import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2/promise';

const configPath = join(process.env.NOMAD_TASK_DIR || '/local', 'config.json');
if (!existsSync(configPath)) { console.error('config.json not found at', configPath); process.exit(1); }

const config = JSON.parse(readFileSync(configPath, 'utf-8'));
const db = config.DATABASE.VALUE;

const conn = await mysql.createConnection({
  host: db.HOST, port: parseInt(db.PORT, 10),
  user: db.USERNAME, password: db.PASSWORD, database: db.NAME,
  ssl: { rejectUnauthorized: false },
});

try {
  await conn.execute('ALTER TABLE task_timesheets ADD COLUMN work_order VARCHAR(64) NULL AFTER task_number');
  console.log('✓ work_order column added to task_timesheets');
} catch (e) {
  if (e.code === 'ER_DUP_FIELDNAME') console.log('✓ work_order column already exists — no change needed');
  else { console.error('✗', e.message); process.exit(1); }
}

await conn.end();
