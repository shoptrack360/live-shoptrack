/**
 * POST /api/wo-template/seed-tracker
 * One-time seed endpoint: inserts WO Tracker rows, QA Inspection rows, and WO Templates.
 * Uses INSERT IGNORE so it is safe to call multiple times.
 * Protected: only callable with the OWNER_PASSCODE header or the seed token.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getSecret } from '#airo/secrets';

const QA_ROWS = [
  { logId: '818fc075', name: 'Emilia',     stamp: 'system',  wo: 'MRO-001', step: 'Step 1', result: 'APPROVED',  date: '2026-07-05' },
  { logId: 'fbe656b5', name: 'Emilia',     stamp: 'system',  wo: 'MRO-005', step: 'Step 4', result: 'REJECTED',  date: '2026-08-17' },
  { logId: '83edaf09', name: 'Mike',       stamp: 'admin',   wo: 'MRO-006', step: 'Step 1', result: 'APPROVED',  date: '2026-08-17' },
  { logId: '20412f3a', name: 'Mike',       stamp: 'admin',   wo: 'MRO-006', step: 'Step 2', result: 'APPROVED',  date: '2026-08-17' },
  { logId: 'bde57700', name: 'Mike',       stamp: 'admin',   wo: 'MRO-006', step: 'Step 3', result: 'REJECTED',  date: '2026-08-17' },
  { logId: '82597162', name: 'Mike',       stamp: 'admin',   wo: 'MRO-006', step: 'Step 4', result: 'APPROVED',  date: '2026-08-17' },
  { logId: '48656d6f', name: 'Mike',       stamp: 'admin',   wo: 'MRO-006', step: 'Step 3', result: 'APPROVED',  date: '2026-08-17' },
  { logId: '724bb5b9', name: 'Mike',       stamp: 'admin',   wo: 'MRO-006', step: 'Step 5', result: 'APPROVED',  date: '2026-08-17' },
  { logId: 'ee9db903', name: 'Mike',       stamp: 'admin',   wo: 'MRO-007', step: 'Step 1', result: 'APPROVED',  date: '2026-08-20' },
  { logId: 'e4b85f5e', name: 'Mike',       stamp: 'admin',   wo: 'MRO-007', step: 'Step 2', result: 'REJECTED',  date: '2026-08-20' },
  { logId: '4767c466', name: 'Mike',       stamp: 'admin',   wo: 'MRO-007', step: 'Step 2', result: 'APPROVED',  date: '2026-08-24' },
  { logId: 'a8a721fd', name: 'Mike',       stamp: 'admin',   wo: 'MRO-005', step: 'Step 4', result: 'APPROVED',  date: '2026-08-29' },
  { logId: 'a91c0850', name: 'Mike',       stamp: 'admin',   wo: 'MRO-011', step: 'Step 5', result: 'APPROVED',  date: '2026-09-06' },
  { logId: 'c557faa0', name: 'Mike',       stamp: 'admin',   wo: 'MRO-011', step: 'Step 3', result: 'APPROVED',  date: '2026-09-07' },
  { logId: '8ab60d3e', name: 'Mike',       stamp: 'admin',   wo: 'MRO-011', step: 'Step 4', result: 'APPROVED',  date: '2026-09-07' },
  { logId: 'e536a6f9', name: 'Mike',       stamp: 'admin',   wo: 'MRO-002', step: 'Step 1', result: 'APPROVED',  date: '2026-09-07' },
  { logId: '3c9920d2', name: 'Mike',       stamp: 'admin',   wo: 'MRO-005', step: 'Step 1', result: 'APPROVED',  date: '2026-09-12' },
  { logId: '57bcb4a8', name: 'New Hire 2', stamp: 'newhire', wo: 'MRO-005', step: 'Step 2', result: 'APPROVED',  date: '2026-09-12' },
  { logId: 'cf812ab5', name: 'New Hire 2', stamp: 'newhire', wo: 'MRO-004', step: 'Step 1', result: 'APPROVED',  date: '2026-09-12' },
  { logId: 'eed4de4f', name: 'Mike',       stamp: 'admin',   wo: 'MRO-001', step: 'Step 2', result: 'APPROVED',  date: '2026-09-12' },
  { logId: '05e9c3ed', name: 'Mike',       stamp: 'admin',   wo: 'MRO-005', step: 'Step 3', result: 'APPROVED',  date: '2026-09-12' },
  { logId: 'e949264a', name: 'Mike',       stamp: 'admin',   wo: 'MRO-002', step: 'Step 2', result: 'APPROVED',  date: '2026-09-12' },
  { logId: '36d81fcf', name: 'Mike',       stamp: 'admin',   wo: 'MRO-004', step: 'Step 2', result: 'REJECTED',  date: '2026-09-12' },
  { logId: '4c983cfe', name: 'Mike',       stamp: 'admin',   wo: 'MRO-008', step: 'Step 1', result: 'APPROVED',  date: '2026-09-16' },
];

const SEED_ROWS = [
  { logId: '853c5b2f', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-001', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-06-29 00:28:35', dateTimeOut: '2026-06-29 00:28:52', totalHours: '0.00', status: 'Completed' },
  { logId: '8466f16d', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-001', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-06-28 17:55:11', dateTimeOut: '2026-06-28 17:55:34', totalHours: '0.00', status: 'Completed' },
  { logId: '47433b3a', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-001', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-06-28 18:19:33', dateTimeOut: '2026-06-28 18:20:01', totalHours: '0.00', status: 'Completed' },
  { logId: 'fec9d420', name: 'Emilia',     stampNumber: 'system',  workOrderNumber: 'MRO-005', stepNumber: 'Step 4', rework: false, dateTimeIn: '2026-08-17 18:43:36', dateTimeOut: '2026-08-17 18:43:48', totalHours: '0.00', status: 'Completed' },
  { logId: 'a31ee7cb', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-006', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-08-17 08:17:41', dateTimeOut: '2026-08-17 08:23:35', totalHours: '0.10', status: 'Completed' },
  { logId: '118a81b7', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-006', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-08-17 08:17:59', dateTimeOut: '2026-08-17 08:23:42', totalHours: '0.10', status: 'Completed' },
  { logId: 'fed9b646', name: 'New hire',   stampNumber: 'Test',    workOrderNumber: 'MRO-006', stepNumber: 'Step 3', rework: false, dateTimeIn: '2026-08-17 08:21:24', dateTimeOut: '2026-08-17 08:23:52', totalHours: '0.04', status: 'Completed' },
  { logId: '965d016f', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-006', stepNumber: 'Step 4', rework: false, dateTimeIn: '2026-08-17 08:22:00', dateTimeOut: '2026-08-17 08:24:00', totalHours: '0.03', status: 'Completed' },
  { logId: '30a17ee3', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-006', stepNumber: 'Step 5', rework: false, dateTimeIn: '2026-08-17 08:22:35', dateTimeOut: '2026-08-17 08:24:06', totalHours: '0.03', status: 'Completed' },
  { logId: 'dddd15e4', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-006', stepNumber: 'Step 5', rework: false, dateTimeIn: '2026-08-17 08:30:42', dateTimeOut: '2026-08-17 08:31:09', totalHours: '0.00', status: 'Completed' },
  { logId: '5f66cdcf', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-007', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-08-20 12:23:09', dateTimeOut: '2026-08-20 12:23:42', totalHours: '0.01', status: 'Completed' },
  { logId: 'f827eb94', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-007', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-08-20 12:23:26', dateTimeOut: '2026-08-20 12:23:56', totalHours: '0.01', status: 'Completed' },
  { logId: '3c1d5d9f', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-007', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-08-24 19:34:37', dateTimeOut: '2026-08-24 19:35:04', totalHours: '0.00', status: 'Completed' },
  { logId: '1b6cbbc5', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-002', stepNumber: 'Step 1', rework: true,  dateTimeIn: '2026-09-01 17:30:45', dateTimeOut: '2026-09-01 17:32:05', totalHours: '0.02', status: 'Completed' },
  { logId: '6a6a4023', name: 'New Hire 2', stampNumber: 'newhire', workOrderNumber: 'MRO-004', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-09-02 06:03:56', dateTimeOut: '2026-09-02 06:04:34', totalHours: '0.01', status: 'Completed' },
  { logId: 'ddae2f0c', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-011', stepNumber: 'Step 5', rework: false, dateTimeIn: '2026-09-06 19:58:33', dateTimeOut: '2026-09-06 19:59:01', totalHours: '0.00', status: 'Completed' },
  { logId: '5bd084ff', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-011', stepNumber: 'Step 3', rework: false, dateTimeIn: '2026-09-07 12:50:26', dateTimeOut: '2026-09-07 12:50:48', totalHours: '0.00', status: 'Completed' },
  { logId: '40bddc1b', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-011', stepNumber: 'Step 4', rework: false, dateTimeIn: '2026-09-07 15:42:45', dateTimeOut: '2026-09-07 15:43:11', totalHours: '0.00', status: 'Completed' },
  { logId: '2c931dd0', name: 'New Hire',   stampNumber: 'Test',    workOrderNumber: 'MRO-005', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-09-12 07:49:53', dateTimeOut: '2026-09-12 07:50:40', totalHours: '0.01', status: 'Completed' },
  { logId: 'd34aeb1e', name: 'New Hire 2', stampNumber: 'newhire', workOrderNumber: 'MRO-005', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 07:52:31', dateTimeOut: '2026-09-12 07:53:12', totalHours: '0.01', status: 'Completed' },
  { logId: '0d36ab80', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-001', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 08:13:06', dateTimeOut: '2026-09-12 08:13:25', totalHours: '0.00', status: 'Completed' },
  { logId: '069fb9e9', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-005', stepNumber: 'Step 3', rework: false, dateTimeIn: '2026-09-12 08:38:12', dateTimeOut: '2026-09-12 08:38:32', totalHours: '0.00', status: 'Completed' },
  { logId: '5ecd6288', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-002', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 13:06:00', dateTimeOut: '2026-09-12 13:06:23', totalHours: '0.00', status: 'Completed' },
  { logId: 'fa25893a', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-004', stepNumber: 'Step 2', rework: false, dateTimeIn: '2026-09-12 23:35:02', dateTimeOut: '2026-09-12 23:35:31', totalHours: '0.00', status: 'Completed' },
  { logId: '58858778', name: 'Mike',       stampNumber: 'admin',   workOrderNumber: 'MRO-008', stepNumber: 'Step 1', rework: false, dateTimeIn: '2026-09-16 01:52:53', dateTimeOut: '2026-09-16 01:53:11', totalHours: '0.00', status: 'Completed' },
];

export default async function handler(req: Request, res: Response) {
  // Simple auth guard — accept either OWNER_PASSCODE or the hardcoded seed token
  const ownerPasscode = getSecret('OWNER_PASSCODE');
  const authHeader = req.headers['x-seed-auth'];
  const SEED_TOKEN = 'lst-seed-2026';
  if (authHeader !== SEED_TOKEN && (!ownerPasscode || authHeader !== ownerPasscode)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const row of SEED_ROWS) {
    try {
      await db.execute(sql`
        INSERT IGNORE INTO wo_tracker
          (log_id, name, stamp_number, work_order_number, step_number, rework,
           date_time_in, date_time_out, total_hours, status, qa_status)
        VALUES (
          ${row.logId}, ${row.name}, ${row.stampNumber}, ${row.workOrderNumber},
          ${row.stepNumber}, ${row.rework ? 1 : 0},
          ${row.dateTimeIn}, ${row.dateTimeOut}, ${row.totalHours},
          ${row.status}, 'PENDING_QA'
        )
      `);
      inserted++;
    } catch (err) {
      skipped++;
      errors.push(`${row.logId}: ${String(err)}`);
    }
  }

  // Also seed wo_templates from the WO export (8 real WOs)
  const woRows = [
    { logId: 'b3250a6e', workOrderNumber: 'MRO-001', description: 'WO Testing',                         numSteps: 8, revision: 'A', serialEffectivity: 'N/A', mroManager: 'ES', plannedDate: '2026-08-13' },
    { logId: '152f6cb9', workOrderNumber: 'MRO-011', description: 'Paint',                              numSteps: 5, revision: 'B', serialEffectivity: 'N/A', mroManager: 'MM', plannedDate: '2026-08-15' },
    { logId: '21165d34', workOrderNumber: 'MRO-002', description: 'Test',                               numSteps: 2, revision: 'A', serialEffectivity: 'N/A', mroManager: 'ES', plannedDate: '2026-08-15' },
    { logId: 'f570197b', workOrderNumber: 'MRO-004', description: 'Test',                               numSteps: 4, revision: 'A', serialEffectivity: 'N/A', mroManager: 'ES', plannedDate: '2026-08-15' },
    { logId: '2cd4ffe7', workOrderNumber: 'MRO-005', description: 'App Testing',                        numSteps: 4, revision: 'B', serialEffectivity: 'N/A', mroManager: 'ES', plannedDate: '2026-08-15' },
    { logId: 'eacf0cd0', workOrderNumber: 'MRO-006', description: 'Remove and replace the entry door.', numSteps: 5, revision: 'A', serialEffectivity: 'N/A', mroManager: 'MM', plannedDate: '2026-08-17' },
    { logId: '239d661a', workOrderNumber: 'MRO-007', description: 'R/H Engine removal.',                numSteps: 2, revision: 'A', serialEffectivity: '5544', mroManager: 'MM', plannedDate: '2026-08-20' },
    { logId: '8392929f', workOrderNumber: 'MRO-008', description: 'Engin run',                          numSteps: 1, revision: 'A', serialEffectivity: '5465', mroManager: 'Mike', plannedDate: '2026-09-16' },
  ];

  // Step descriptions from the export for ST-005 and ST-006
  const stepDescriptions: Record<string, string[]> = {
    'MRO-005': ['This is Step 1 description', 'This is Step 2 description', 'This is Step 3 description', 'This is Step 4 description'],
    'MRO-006': [
      'Remove the cabin door per Eng Drawing and Maintenance Manual XXXX, chapter #5, and move the removed door to the MRB staging area.',
      'Inspect and prepare the door hinge area and all latches and safety locks per maintenance manual XXXX , chapter #6. Correct any issues as needed.',
      'QA approval to install the new door per maintenance manual XXXX, chapter # 6.',
      'Install the new door per Maintenance Manual XXXX, Chapter 6. Prepare the door function for QA review.',
      'Complete all functional requirements per maintenance manual XXXX, Chapter #9, prior to the maintenance flight.',
    ],
    'MRO-007': ['Remove the L/H Engine', 'Install new Eng'],
    'MRO-008': ['Engin F/T'],
  };

  const mmData: Record<string, { manual: string; manualNumber: string; chapters: string[] }> = {
    'MRO-007': { manual: 'Cessna 750 Maintenance Manual Rev B', manualNumber: 'Chapter # 8  propulsion.', chapters: ['Chapter # 8  propulsion.', 'Chapter # 12  Engine ground Testing'] },
    'MRO-008': { manual: 'Cessna 750', manualNumber: '#22', chapters: [] },
  };

  let woInserted = 0;
  let woSkipped = 0;

  // Get current max WOT number
  const existingRaw = await db.execute(sql`SELECT wo_number, work_order_number FROM wo_templates`);
  const existingRows = existingRaw as unknown as Array<{ wo_number: string; work_order_number: string }>;
  const existingWoNums = new Set(existingRows.map(r => r.wo_number));
  const existingWorkOrders = new Set(existingRows.map(r => r.work_order_number));

  // Find next WOT number
  let maxNum = 0;
  for (const n of existingWoNums) {
    if (!n) continue;
    const m = n.match(/WOT-(\d+)/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }

  for (const wo of woRows) {
    if (existingWorkOrders.has(wo.workOrderNumber)) {
      woSkipped++;
      continue;
    }
    maxNum++;
    const woNumber = `WOT-${String(maxNum).padStart(4, '0')}`;
    const steps = stepDescriptions[wo.workOrderNumber] ?? Array.from({ length: wo.numSteps }, (_, i) => `Step ${i + 1}`);
    const plannedSteps = JSON.stringify(steps.map((d, i) => ({ seq: i + 1, description: d })));
    const mm = mmData[wo.workOrderNumber];
    const chapters = mm ? JSON.stringify(mm.chapters.map((c, i) => ({ seq: i + 1, description: c }))) : null;

    try {
      await db.execute(sql`
        INSERT INTO wo_templates
          (wo_number, work_order_number, aircraft_sn, task_number, rev_level,
           serial_number_effectivity, mro_manager, planned_date, initiated_by,
           wo_description, planned_steps, maintenance_manual, maintenance_manual_number,
           chapters, current_step, wo_status)
        VALUES (
          ${woNumber}, ${wo.workOrderNumber}, 'N/A', '', ${wo.revision},
          ${wo.serialEffectivity}, ${wo.mroManager}, ${wo.plannedDate}, 'system',
          ${wo.description}, ${plannedSteps},
          ${mm?.manual ?? null}, ${mm?.manualNumber ?? null},
          ${chapters}, 1, 'OPEN'
        )
      `);
      woInserted++;
    } catch (err) {
      woSkipped++;
      errors.push(`WO ${wo.workOrderNumber}: ${String(err)}`);
    }
  }

  res.json({
    ok: true,
    trackerRows: { source: SEED_ROWS.length, inserted, skipped },
    qaInspections: await (async () => {
      let qaInserted = 0;
      let qaSkipped = 0;
      for (const row of QA_ROWS) {
        try {
          await db.execute(sql`
            INSERT IGNORE INTO qa_inspections
              (inspection_id, inspector_name, inspector_stamp, inspection_type,
               work_order_number, step_number, result, ncr_required, created_at)
            VALUES (
              ${row.logId}, ${row.name}, ${row.stamp}, 'WO_STEP',
              ${row.wo}, ${row.step}, ${row.result}, 0,
              ${row.date + ' 12:00:00'}
            )
          `);
          qaInserted++;
        } catch (err) {
          qaSkipped++;
          errors.push(`QA ${row.logId}: ${String(err)}`);
        }
      }
      return { source: QA_ROWS.length, inserted: qaInserted, skipped: qaSkipped };
    })(),
    woTemplates: { source: woRows.length, inserted: woInserted, skipped: woSkipped },
    errors: errors.length ? errors : undefined,
  });
}
