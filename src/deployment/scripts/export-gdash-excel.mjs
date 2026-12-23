/**
 * export-gdash-excel.mjs
 * Pulls live task_planning data from MySQL and writes an Excel file
 * formatted to match the G-Dash Dashboard Data sheet exactly.
 * Uses SheetJS (xlsx) for reliable bulk row writing.
 * Output: /private/exports/gdash-data-export.xlsx
 */

import mysql from 'mysql2/promise';
import * as XLSX from 'xlsx';
import fs from 'fs';
import path from 'path';

// ── DB credentials ────────────────────────────────────────────────────────────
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

// ── Helpers ───────────────────────────────────────────────────────────────────
function toHMS(val) {
  if (!val || val === '0') return '0:00:00';
  const s = String(val);
  if (s.includes(':')) return s;
  const totalSecs = Math.round(parseFloat(s) * 3600);
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const sec = totalSecs % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function fmtPct(val, fallback) {
  if (!val) return fallback || '';
  const s = String(val);
  return s.includes('%') ? s : `${s}%`;
}

function fmtSN(val) {
  if (!val) return '';
  const s = String(val);
  return s.startsWith('S/N ') ? s : `S/N ${s}`;
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log('Connecting to MySQL...');
  const conn = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASS,
    database: DB_NAME,
    ssl: { rejectUnauthorized: false },
  });

  console.log('Connected. Querying task_planning...');

  const [queryResult] = await conn.query(`
    SELECT
      t.aircraft_number,
      t.task_number,
      t.team,
      t.actual_hours,
      t.status,
      t.qa_status,
      t.qa_state,
      t.rework_hours,
      t.non_rework_hours,
      t.planned_hours,
      t.productivity,
      t.planned_productivity
    FROM task_planning t
    INNER JOIN (
      SELECT aircraft_number, task_number, MAX(id) AS max_id
      FROM task_planning
      WHERE aircraft_number IS NOT NULL AND aircraft_number != ''
      GROUP BY aircraft_number, task_number
    ) latest ON t.id = latest.max_id
    ORDER BY t.aircraft_number ASC, t.task_number ASC
  `);

  await conn.end();

  // Fully materialize into plain JS strings
  const sourceRows = queryResult.map(r => ({
    aircraft_number:      String(r.aircraft_number       ?? ''),
    task_number:          String(r.task_number            ?? ''),
    team:                 String(r.team                   ?? ''),
    actual_hours:         String(r.actual_hours           ?? '0:00:00'),
    status:               String(r.status                 ?? ''),
    qa_status:            String(r.qa_status              ?? ''),
    qa_state:             String(r.qa_state               ?? ''),
    rework_hours:         String(r.rework_hours           ?? '0:00:00'),
    non_rework_hours:     String(r.non_rework_hours       ?? '0:00:00'),
    planned_hours:        String(r.planned_hours          ?? '0'),
    productivity:         String(r.productivity           ?? ''),
    planned_productivity: String(r.planned_productivity   ?? '90.00%'),
  }));

  console.log(`Fetched ${sourceRows.length} rows from task_planning.`);
  console.log('Sample row 0:', sourceRows[0]?.aircraft_number, sourceRows[0]?.task_number);
  console.log('Sample row 1:', sourceRows[1]?.aircraft_number, sourceRows[1]?.task_number);
  console.log('Sample row 2:', sourceRows[2]?.aircraft_number, sourceRows[2]?.task_number);

  if (sourceRows.length === 0) {
    console.error('No rows returned — aborting.');
    process.exit(1);
  }

  // ── Build worksheet data array ────────────────────────────────────────────
  // Row 1: warning banner
  // Row 2: headers
  // Rows 3+: data

  const wsData = [];

  // Row 1: warning banner
  wsData.push(["Don't change the data below ↓"]);

  // Row 2: headers
  wsData.push([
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

  let written = 0;
  let skipped = 0;

  for (let i = 0; i < sourceRows.length; i++) {
    const sr = sourceRows[i];
    const sn = fmtSN(sr.aircraft_number);

    if (!sn || !sr.task_number) {
      console.log(`SKIPPED [${i}]: aircraft_number="${sr.aircraft_number}" task_number="${sr.task_number}"`);
      skipped++;
      continue;
    }

    wsData.push([
      sn,
      sr.task_number,
      sr.team,
      sr.actual_hours,
      sr.status,
      sr.qa_status,
      sr.qa_state,
      sr.rework_hours,
      sr.non_rework_hours,
      toHMS(sr.planned_hours),
      fmtPct(sr.productivity, ''),
      fmtPct(sr.planned_productivity, '90.00%'),
    ]);

    written++;
  }

  // ── Create workbook ───────────────────────────────────────────────────────
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Column widths (in characters)
  ws['!cols'] = [
    { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 },
    { wch: 18 }, { wch: 16 }, { wch: 24 }, { wch: 14 },
    { wch: 18 }, { wch: 14 }, { wch: 22 }, { wch: 10 },
  ];

  // Freeze first 2 rows
  ws['!freeze'] = { xSplit: 0, ySplit: 2 };

  XLSX.utils.book_append_sheet(wb, ws, 'Data per Task');

  // ── Write output ──────────────────────────────────────────────────────────
  const outDir = '/private/exports';
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'gdash-data-export.xlsx');

  XLSX.writeFile(wb, outPath);

  // Copy to public for download route
  fs.copyFileSync(outPath, 'public/gdash-data-export.xlsx');

  // ── Reconciliation report ─────────────────────────────────────────────────
  const stats = fs.statSync(outPath);
  console.log('');
  console.log('=== RECONCILIATION ===');
  console.log(`Source rows (MySQL):      ${sourceRows.length}`);
  console.log(`Written rows:             ${written}`);
  console.log(`Skipped/rejected rows:    ${skipped}`);
  console.log(`Output file:              ${outPath}`);
  console.log(`File size:                ${(stats.size / 1024).toFixed(1)} KB`);
  console.log('======================');
  console.log('Done.');
}

main().catch(err => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
