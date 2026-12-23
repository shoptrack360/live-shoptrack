import { readFileSync } from 'fs';
import mysql from 'mysql2/promise';

const config = JSON.parse(readFileSync('/local/config.json', 'utf8'));
const db = config.DATABASE.VALUE;

const conn = await mysql.createConnection({
  host: db.HOST,
  port: Number(db.PORT) || 3306,
  user: db.USERNAME,
  password: db.PASSWORD,
  database: db.NAME,
  ssl: { rejectUnauthorized: false },
});

await conn.execute(`CREATE TABLE IF NOT EXISTS \`wo_tracker\` (
  \`id\` int AUTO_INCREMENT NOT NULL,
  \`log_id\` varchar(64) NOT NULL,
  \`name\` varchar(128) NOT NULL,
  \`stamp_number\` varchar(32) NOT NULL,
  \`work_order_number\` varchar(64) NOT NULL,
  \`aircraft_sn\` varchar(64),
  \`step_number\` varchar(64) NOT NULL,
  \`rework\` boolean NOT NULL DEFAULT false,
  \`date_time_in\` timestamp NOT NULL,
  \`date_time_out\` timestamp,
  \`total_hours\` decimal(6,2),
  \`status\` varchar(32) NOT NULL DEFAULT 'IN PROGRESS',
  \`created_at\` timestamp DEFAULT (now()),
  CONSTRAINT \`wo_tracker_id\` PRIMARY KEY(\`id\`),
  CONSTRAINT \`wo_tracker_log_id_unique\` UNIQUE(\`log_id\`)
)`);

console.log('wo_tracker table created (or already exists)');
await conn.end();
