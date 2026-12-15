/**
 * GET /api/admin/import/wo-rev-template
 *
 * Returns a protected .xlsx template for the WO & Rev bulk import.
 * Column order: woNumber | revLevel | plannedHours | target | team | aircraftNumber | plannedProductivity | productLine
 * - Header row locked/frozen; data rows unlocked; password: shoptrack360
 */
import type { Request, Response } from 'express';
import ExcelJS from 'exceljs';

const HEADERS = [
  'woNumber',
  'revLevel',
  'plannedHours',
  'target',
  'team',
  'aircraftNumber',
  'plannedProductivity',
  'productLine',
];

const SAMPLE_ROWS = [
  ['MFG-0001', 'Rev A', '12', '85.00%', '5',  'TF200-SN-001', '85.00%', 'TF-200'],
  ['MFG-0002', 'Rev A', '8',  '85.00%', '3',  '',             '85.00%', 'TF-500'],
  ['MFG-0003', 'Rev B', '20', '90.00%', '',   '',             '90.00%', ''      ],
  ['',         '',      '',   '',        '',   '',             '',       ''      ],
];

export default async function handler(_req: Request, res: Response): Promise<void> {
  try {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('WO & Rev');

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
    res.setHeader('Content-Disposition', 'attachment; filename="wo-rev-template.xlsx"');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate WO & Rev template', message: String(err) });
  }
}
