/**
 * GET /api/admin/import/task-planning-template
 *
 * Returns a protected .xlsx template for the Task Planning bulk import.
 * - Header row (row 1) is locked — clients cannot edit column names.
 * - Data rows are unlocked — clients fill in their task/team data.
 * - Sheet is password-protected so the header lock cannot be removed without the password.
 */
import type { Request, Response } from 'express';
import ExcelJS from 'exceljs';

const HEADERS = [
  'taskNumber',
  'revLevel',
  'plannedHours',
  'target',
  'team',
  'plannedProductivity',
  'productLine',
  'estimatedHours',
];

const SAMPLE_ROWS = [
  ['T-5001', 'Rev A', '120:00:00', '90.00%', '5', '85.00%', 'TF-200', '8.5'],
  ['T-5002', 'Rev B', '80:00:00',  '88.00%', '3', '82.00%', 'TF-500', '6.0'],
  ['',       '',      '',           '',       '',  '',        '',       ''   ],
];

export default async function handler(_req: Request, res: Response): Promise<void> {
  try {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Task Planning');

    // Column definitions with widths
    ws.columns = HEADERS.map(h => ({ header: h, key: h, width: Math.max(h.length + 4, 16) }));

    // Add sample rows
    for (const row of SAMPLE_ROWS) ws.addRow(row);

    // Freeze header row
    ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 1 }];

    // Lock header row cells (row 1)
    ws.getRow(1).eachCell(cell => {
      cell.protection = { locked: true };
    });

    // Unlock all data rows
    for (let r = 2; r <= ws.rowCount; r++) {
      ws.getRow(r).eachCell({ includeEmpty: true }, cell => {
        cell.protection = { locked: false };
      });
    }

    // Sheet protection — header row stays locked, data rows editable
    await ws.protect('shoptrack360', {
      formatCells:         false,
      formatColumns:       false,
      formatRows:          false,
      insertColumns:       false,
      insertRows:          true,
      insertHyperlinks:    false,
      deleteColumns:       false,
      deleteRows:          false,
      sort:                false,
      autoFilter:          false,
      pivotTables:         false,
      selectLockedCells:   true,
      selectUnlockedCells: true,
    });

    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="task-planning-template.xlsx"');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate template', message: String(err) });
  }
}
