/**
 * GET /api/admin/import/wo-rev-template
 *
 * Returns a protected .xlsx template for the WO & Rev bulk import.
 * Column order mirrors Template #5 (Task Planning) with woNumber in place of taskNumber.
 * Rule: woNumber | revLevel | plannedHours | target | team | aircraftNumber | plannedProductivity
 * - team, aircraftNumber are optional (leave blank if not applicable)
 * - Header row locked/frozen; data rows unlocked; password: shoptrack360
 */
import type { Request, Response } from 'express';
import * as XLSX from 'xlsx';

const HEADERS = [
  'woNumber',
  'revLevel',
  'plannedHours',
  'target',
  'team',
  'aircraftNumber',
  'plannedProductivity',
  'productLine',         // optional — product line (e.g. TF-200, TF-500)
];

// Sample rows: woNumber | revLevel | plannedHours | target | team (opt) | aircraftNumber (opt) | plannedProductivity | productLine (opt)
const SAMPLE_ROWS = [
  ['MFG-0001', 'Rev A', '12', '85.00%', '5',  'TF200-SN-001', '85.00%', 'TF-200'],
  ['MFG-0002', 'Rev A', '8',  '85.00%', '3',  '',             '85.00%', 'TF-500'],
  ['MFG-0003', 'Rev B', '20', '90.00%', '',   '',             '90.00%', ''      ],
  ['',         '',      '',   '',        '',   '',             '',       ''      ],
];

export default function handler(_req: Request, res: Response) {
  try {
    const wb = XLSX.utils.book_new();

    const wsData = [HEADERS, ...SAMPLE_ROWS];
    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Column widths
    ws['!cols'] = HEADERS.map((h) => ({ wch: Math.max(h.length + 4, 16) }));

    // Freeze header row
    ws['!freeze'] = { xSplit: 0, ySplit: 1 };

    // Unlock data rows (rows 1+), keep header row locked
    const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');
    for (let R = 1; R <= range.e.r; R++) {
      for (let C = 0; C <= range.e.c; C++) {
        const addr = XLSX.utils.encode_cell({ r: R, c: C });
        // eslint-disable-next-line security/detect-object-injection
        if (!ws[addr]) ws[addr] = { t: 's', v: '' };
        // eslint-disable-next-line security/detect-object-injection
        ws[addr].s = { protection: { locked: false } };
      }
    }

    // Sheet protection
    // XLSX's ProtectInfo type omits `sheet` but it is a valid xlsx worksheet-protection flag
    (ws as XLSX.WorkSheet & { '!protect'?: unknown })['!protect'] = {
      password:            'shoptrack360',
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
      // @ts-expect-error — `sheet` is a valid xlsx protect flag not yet in @types/xlsx
      sheet:               true,
    };

    XLSX.utils.book_append_sheet(wb, ws, 'WO & Rev');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="wo-rev-template.xlsx"');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate WO & Rev template', message: String(err) });
  }
}
