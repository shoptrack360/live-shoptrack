/**
 * GET /api/admin/import/task-planning-template
 *
 * Returns a protected .xlsx template for the Task Planning bulk import.
 * - Header row (row 1) is locked — clients cannot edit column names.
 * - Data rows are unlocked — clients fill in their task/team data.
 * - Sheet is password-protected so the header lock cannot be removed without the password.
 */
import type { Request, Response } from 'express';
import * as XLSX from 'xlsx';

// aircraftNumber removed — template rows always have blank S/N; the column
// was confusing clients. S/N is stamped later via Assign Product Structure.
const HEADERS = [
  'taskNumber',
  'revLevel',
  'plannedHours',
  'target',
  'team',
  'plannedProductivity',
  'productLine',         // optional — product line (e.g. TF-200, TF-500)
  'estimatedHours',      // optional — decimal (e.g. 8.6); dashboard use only
];

const SAMPLE_ROWS = [
  ['T-5001', 'Rev A', '120:00:00', '90.00%', '5', '85.00%', 'TF-200', '8.5'],
  ['T-5002', 'Rev B', '80:00:00',  '88.00%', '3', '82.00%', 'TF-500', '6.0'],
  ['',       '',      '',           '',       '',  '',        '',       ''   ],
];

export default function handler(_req: Request, res: Response) {
  try {
    const wb = XLSX.utils.book_new();

    // Build worksheet data: header row + sample rows
    const wsData = [HEADERS, ...SAMPLE_ROWS];
    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Column widths for readability
    ws['!cols'] = HEADERS.map((h) => ({ wch: Math.max(h.length + 4, 16) }));

    // Freeze the header row so it stays visible while scrolling
    ws['!freeze'] = { xSplit: 0, ySplit: 1 };

    // Sheet protection: lock the entire sheet, then mark data cells as unlocked.
    // xlsx 0.18.x supports the sheetProtection object directly.
    // Header row (row index 0) stays locked by default.
    // Rows 1+ (data rows) are marked with s.protection.locked = false.
    const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');

    for (let R = 1; R <= range.e.r; R++) {
      for (let C = 0; C <= range.e.c; C++) {
        const addr = XLSX.utils.encode_cell({ r: R, c: C });
        // eslint-disable-next-line security/detect-object-injection
        if (!ws[addr]) {
          // eslint-disable-next-line security/detect-object-injection
          ws[addr] = { t: 's', v: '' };
        }
        // eslint-disable-next-line security/detect-object-injection
        ws[addr].s = { protection: { locked: false } };
      }
    }

    // Apply sheet protection — password prevents clients from unlocking the header
    // XLSX's ProtectInfo type omits `sheet` but it is a valid xlsx worksheet-protection flag
    (ws as XLSX.WorkSheet & { '!protect'?: unknown })['!protect'] = {
      password:          'shoptrack360',
      formatCells:       false,
      formatColumns:     false,
      formatRows:        false,
      insertColumns:     false,
      insertRows:        true,   // allow adding rows
      insertHyperlinks:  false,
      deleteColumns:     false,
      deleteRows:        false,
      sort:              false,
      autoFilter:        false,
      pivotTables:       false,
      selectLockedCells:   true,
      selectUnlockedCells: true,
      // @ts-expect-error — `sheet` is a valid xlsx protect flag not yet in @types/xlsx
      sheet:             true,
    };

    XLSX.utils.book_append_sheet(wb, ws, 'Task Planning');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="task-planning-template.xlsx"');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate template', message: String(err) });
  }
}
