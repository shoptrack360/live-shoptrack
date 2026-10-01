/**
 * export-gdash-excel.mjs
 * Pulls live task_planning data from MySQL and writes an Excel file
 * formatted to match the G-Dash Dashboard Data sheet exactly.
 * Output: /private/exports/gdash-data-export.xlsx
 */

import mysql from 'mysql2/promise';
import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';

// ── Resolve DB credentials from /local/config.json ───────────────────────────
let DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME;
try {
  const config = JSON.parse(fs.readFileSync('/local/config.json', 'utf8'));
  const db = config.DATABASE.VALUE;
  DB_HOST = db.HOST;
  DB_PORT = parseInt(db.PORT);
  DB_USER = db.USERNAME;
  DB_PASS = db.PASSWORD;
  DB_NAME = db.NAME;
} catch (e) {
  console.error('Could not read /local/config.json:', e.message);
  process.exit(1);
}

async function main() {
  console.log('Connecting to MySQL...');
  const conn = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASS,
    database: DB_NAME,
  });

  console.log('Connected. Querying task_planning...');

  const [rows] = await conn.execute(`
    SELECT
      aircraft_number,
      task_number,
      team,
      actual_hours,
      status,
      qa_status,
      qa_state,
      rework_hours,
      non_rework_hours,
      planned_hours,
      productivity,
      planned_productivity
    FROM task_planning
    ORDER BY aircraft_number ASC, task_number ASC
  `);

  await conn.end();

  console.log(`Fetched ${rows.length} rows from task_planning.`);

  if (rows.length === 0) {
    console.error('No rows returned — aborting.');
    process.exit(1);
  }

  // ── Build Excel workbook ──────────────────────────────────────────────────
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ShopTrack 360';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Data per Task');

  // Row 1: warning banner (matches original sheet)
  sheet.addRow(["Don't change the data below ↓"]);
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFCC0000' } };

  // Row 2: headers
  const headerRow = sheet.addRow([
    'Aircraft S/N #',
    'Task',
    'Team',
    'Actual Hours',
    'Status',
    'QA Status',
    'QA State',
    'Rework Hours',
    'Non-rework Hours',
    'Planned Hours',
    'Productivity per Task',
    'Target',
  ]);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1F3864' }, // dark navy — matches G-Dash style
  };
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };

  // Column widths
  sheet.columns = [
    { key: 'sn',           width: 14 },
    { key: 'task',         width: 12 },
    { key: 'team',         width: 12 },
    { key: 'actual',       width: 14 },
    { key: 'status',       width: 18 },
    { key: 'qaStatus',     width: 16 },
    { key: 'qaState',      width: 24 },
    { key: 'rework',       width: 14 },
    { key: 'nonRework',    width: 18 },
    { key: 'planned',      width: 14 },
    { key: 'productivity', width: 22 },
    { key: 'target',       width: 10 },
  ];

  // ── Data rows ─────────────────────────────────────────────────────────────
  let written = 0;
  let skipped = 0;

  for (const row of rows) {
    const sn = row.aircraft_number
      ? row.aircraft_number.startsWith('S/N ')
        ? row.aircraft_number
        : `S/N ${row.aircraft_number}`
      : '';

    // Convert plain decimal hours (e.g. "12") to HH:MM:SS if needed
    const toHMS = (val) => {
      if (!val || val === '0') return '0:00:00';
      if (String(val).includes(':')) return val; // already HH:MM:SS
      const totalSecs = Math.round(parseFloat(val) * 3600);
      const h = Math.floor(totalSecs / 3600);
      const m = Math.floor((totalSecs % 3600) / 60);
      const s = totalSecs % 60;
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };
    const productivity = row.productivity
      ? (row.productivity.includes('%') ? row.productivity : `${row.productivity}%`)
      : '';
    const target = row.planned_productivity
      ? (row.planned_productivity.includes('%') ? row.planned_productivity : `${row.planned_productivity}%`)
      : '90.00%';

    if (!sn || !row.task_number) {
      console.log(`SKIPPED: aircraft_number="${row.aircraft_number}" task_number="${row.task_number}"`);
      skipped++;
      continue;
    }

    const dataRow = sheet.addRow([
      sn,
      row.task_number,
      row.team || '',
      row.actual_hours || '0:00:00',
      row.status || '',
      row.qa_status || '',
      row.qa_state || '',
      row.rework_hours || '0:00:00',
      row.non_rework_hours || '0:00:00',
      toHMS(row.planned_hours),
      productivity,
      target,
    ]);

    // Alternate row shading for readability
    if (written % 2 === 1) {
      dataRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF2F2F2' },
      };
    }

    written++;
  }

  // ── Freeze header rows ────────────────────────────────────────────────────
  sheet.views = [{ state: 'frozen', ySplit: 2 }];

  // ── Write output ──────────────────────────────────────────────────────────
  const outDir = '/private/exports';
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'gdash-data-export.xlsx');

  await workbook.xlsx.writeFile(outPath);

  // ── Reconciliation report ─────────────────────────────────────────────────
  console.log('');
  console.log('=== RECONCILIATION ===');
  console.log(`Source rows (MySQL):      ${rows.length}`);
  console.log(`Written rows:             ${written}`);
  console.log(`Skipped/rejected rows:    ${skipped}`);
  const stats = fs.statSync(outPath);
  console.log(`Output file:              ${outPath}`);
  console.log(`File size:                ${(stats.size / 1024).toFixed(1)} KB`);
  console.log('======================');

  if (written !== rows.length - skipped) {
    console.error('RECONCILIATION MISMATCH — check skipped rows above.');
    process.exit(1);
  }

  console.log('Done.');
}

main().catch(err => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
