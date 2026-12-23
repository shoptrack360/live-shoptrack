/**
 * seed-wo-tracker.ts
 * Seeds the wo_tracker table with 25 real log entries from the client export.
 * Run: npx tsx scripts/seed-wo-tracker.ts
 */
import { createConnection } from 'mysql2/promise';

const rows = [
  { logId: '853c5b2f', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-001', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-06-29 00:28:35', dateTimeOut: '2026-06-29 00:28:52', totalHours: '0.00', status: 'Completed' },
  { logId: '8466f16d', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-001', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-06-28 17:55:11', dateTimeOut: '2026-06-28 17:55:34', totalHours: '0.00', status: 'Completed' },
  { logId: '47433b3a', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-001', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-06-28 18:19:33', dateTimeOut: '2026-06-28 18:20:01', totalHours: '0.00', status: 'Completed' },
  { logId: 'fec9d420', name: 'Emilia',     stampNumber: 'system',  workOrderNumber: 'ST-005', stepNumber: 'Step 4', rework: false, dateTimeIn: '2026-08-17 18:43:36', dateTimeOut: '2026-08-17 18:43:48', totalHours: '0.00', status: 'Completed' },
  { logId: 'a31ee7cb', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-006', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-08-17 08:17:41', dateTimeOut: '2026-08-17 08:23:35', totalHours: '0.10', status: 'Completed' },
  { logId: '118a81b7', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-006', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-08-17 08:17:59', dateTimeOut: '2026-08-17 08:23:42', totalHours: '0.10', status: 'Completed' },
  { logId: 'fed9b646', name: 'New hire',   stampNumber: 'Test',    workOrderNumber: 'ST-006', stepNumber: 'Step 3', rework: false, dateTimeIn: '2026-08-17 08:21:24', dateTimeOut: '2026-08-17 08:23:52', totalHours: '0.04', status: 'Completed' },
  { logId: '965d016f', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-006', stepNumber: 'Step 4', rework: false, dateTimeIn: '2026-08-17 08:22:00', dateTimeOut: '2026-08-17 08:24:00', totalHours: '0.03', status: 'Completed' },
  { logId: '30a17ee3', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-006', stepNumber: 'Step 5', rework: false, dateTimeIn: '2026-08-17 08:22:35', dateTimeOut: '2026-08-17 08:24:06', totalHours: '0.03', status: 'Completed' },
  { logId: 'dddd15e4', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-006', stepNumber: 'Step 5', rework: false, dateTimeIn: '2026-08-17 08:30:42', dateTimeOut: '2026-08-17 08:31:09', totalHours: '0.00', status: 'Completed' },
  { logId: '5f66cdcf', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-007', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-08-20 12:23:09', dateTimeOut: '2026-08-20 12:23:42', totalHours: '0.01', status: 'Completed' },
  { logId: 'f827eb94', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-007', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-08-20 12:23:26', dateTimeOut: '2026-08-20 12:23:56', totalHours: '0.01', status: 'Completed' },
  { logId: '3c1d5d9f', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-007', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-08-24 19:34:37', dateTimeOut: '2026-08-24 19:35:04', totalHours: '0.00', status: 'Completed' },
  { logId: '1b6cbbc5', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-002', stepNumber: 'Step 1', rework: true,  dateTimeIn: '2026-09-01 17:30:45', dateTimeOut: '2026-09-01 17:32:05', totalHours: '0.02', status: 'Completed' },
  { logId: '6a6a4023', name: 'New Hire 2', stampNumber: 'newhire', workOrderNumber: 'ST-004', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-09-02 06:03:56', dateTimeOut: '2026-09-02 06:04:34', totalHours: '0.01', status: 'Completed' },
  { logId: 'ddae2f0c', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-011', stepNumber: 'Step 5', rework: false, dateTimeIn: '2026-09-06 19:58:33', dateTimeOut: '2026-09-06 19:59:01', totalHours: '0.00', status: 'Completed' },
  { logId: '5bd084ff', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-011', stepNumber: 'Step 3', rework: false, dateTimeIn: '2026-09-07 12:50:26', dateTimeOut: '2026-09-07 12:50:48', totalHours: '0.00', status: 'Completed' },
  { logId: '40bddc1b', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-011', stepNumber: 'Step 4', rework: false, dateTimeIn: '2026-09-07 15:42:45', dateTimeOut: '2026-09-07 15:43:11', totalHours: '0.00', status: 'Completed' },
  { logId: '2c931dd0', name: 'New Hire',   stampNumber: 'Test',    workOrderNumber: 'ST-005', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-09-12 07:49:53', dateTimeOut: '2026-09-12 07:50:40', totalHours: '0.01', status: 'Completed' },
  { logId: 'd34aeb1e', name: 'New Hire 2', stampNumber: 'newhire', workOrderNumber: 'ST-005', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 07:52:31', dateTimeOut: '2026-09-12 07:53:12', totalHours: '0.01', status: 'Completed' },
  { logId: '0d36ab80', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-001', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 08:13:06', dateTimeOut: '2026-09-12 08:13:25', totalHours: '0.00', status: 'Completed' },
  { logId: '069fb9e9', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-005', stepNumber: 'Step 3', rework: false, dateTimeIn: '2026-09-12 08:38:12', dateTimeOut: '2026-09-12 08:38:32', totalHours: '0.00', status: 'Completed' },
  { logId: '5ecd6288', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-002', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 13:06:00', dateTimeOut: '2026-09-12 13:06:23', totalHours: '0.00', status: 'Completed' },
  { logId: 'fa25893a', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-004', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 23:35:02', dateTimeOut: '2026-09-12 23:35:31', totalHours: '0.00', status: 'Completed' },
  { logId: '58858778', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'ST-008', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-09-16 01:52:53', dateTimeOut: '2026-09-16 01:53:11', totalHours: '0.00', status: 'Completed' },
];

async function main() {
  const conn = await createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'app',
  });

  let inserted = 0;
  let skipped = 0;

  for (const row of rows) {
    try {
      await conn.execute(
        `INSERT INTO wo_tracker
           (log_id, name, stamp_number, work_order_number, step_number, rework,
            date_time_in, date_time_out, total_hours, status, qa_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_QA')
         ON DUPLICATE KEY UPDATE log_id = log_id`,
        [
          row.logId, row.name, row.stampNumber, row.workOrderNumber,
          row.stepNumber, row.rework ? 1 : 0,
          row.dateTimeIn, row.dateTimeOut, row.totalHours, row.status,
        ]
      );
      inserted++;
    } catch (err) {
      console.warn(`  Skipped ${row.logId}: ${String(err)}`);
      skipped++;
    }
  }

  await conn.end();
  console.log(`\nDone. Inserted/updated: ${inserted}  Skipped: ${skipped}  Source rows: ${rows.length}`);
}

main().catch(err => { console.error(err); process.exit(1); });
