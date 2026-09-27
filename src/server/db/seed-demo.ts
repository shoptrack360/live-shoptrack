/**
 * seed-demo.ts
 *
 * Inserts demo rows on every server startup using INSERT IGNORE — safe to run
 * repeatedly; existing rows (matched by unique key) are silently skipped.
 *
 * All rows belong to tenant_id = 1 (ShopTrack 360 seed tenant).
 *
 * Tables covered:
 *   - tooling_certifications  (8 rows — synthetic)
 *   - employee_training        (12 rows — synthetic)
 *   - aircraft                 (4 rows — derived from real timesheet S/Ns)
 *   - tasks                    (22 rows — unique task numbers from real data)
 *   - task_timesheets          (40 rows — real production data)
 *   - qa_task_approvals        (23 rows — real production data)
 *   - qa_ncr_reports           (4 rows — real production data: 1050-001, 1050-002, 1050-003, 1050-006)
 *   - ncr_log                  (6 rows — real production data: 1050-001 through 1050-006)
 *   - rec_ncr_log              (2 rows — real production data: Rec_NCR-0001, Rec_NCR-0002)
 *   - receiving_inspection     (7 rows — real production data)
 *   - task_planning            (22 rows — real production data, G-Dash source)
 *   - team_hours               (67 rows — real production data, Puls-Dash source)
 *   - aircraft_summary         (50 rows — real production data, KPI dashboard source)
 *   - inventory_tracker        (17 rows — real production data)
 *   - work_orders              (8 rows — unique WO headers from real WO timesheet data)
 *   - wo_timesheets            (25 rows — real production data)
 */

import { db } from './client.js';
import {
  toolingCertifications,
  employeeTraining,
  aircraft,
  tasks,
  taskTimesheets,
  qaTaskApprovals,
  qaNcrReports,
  ncrLog,
  recNcrLog,
  receivingInspection,
  inventoryTracker,
  taskPlanning,
  teamHours,
  aircraftSummary,
  workOrders,
  woTimesheets,
} from './schema.js';
import { sql } from 'drizzle-orm';

// ── helpers ──────────────────────────────────────────────────────────────────

function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  return daysFromNow(-days);
}

/** Compute decimal hours between two datetime strings, rounded to 2dp */
function hoursDecimal(inStr: string, outStr: string): string {
  const ms = new Date(outStr).getTime() - new Date(inStr).getTime();
  return (ms / 3_600_000).toFixed(2);
}

// ── aircraft rows (derived from real S/Ns in timesheet data) ─────────────────

const aircraftRows: (typeof aircraft.$inferInsert)[] = [
  {
    tenantId: 1,
    serialNumber: 'S/N 1050',
    model: 'Regional Turboprop',
    description: 'Primary MRO aircraft — active maintenance program',
    active: true,
  },
  {
    tenantId: 1,
    serialNumber: 'S/N 1051',
    model: 'Regional Turboprop',
    description: 'Secondary MRO aircraft — phase inspection',
    active: true,
  },
  {
    tenantId: 1,
    serialNumber: 'S/N 1053',
    model: 'Regional Turboprop',
    description: 'Line maintenance aircraft',
    active: true,
  },
  {
    tenantId: 1,
    serialNumber: 'S/N 1054',
    model: 'Regional Turboprop',
    description: 'Heavy check aircraft',
    active: true,
  },
];

// ── tasks rows (unique task numbers from real timesheet data) ─────────────────

const taskRows: (typeof tasks.$inferInsert)[] = [
  { tenantId: 1, taskNumber: '01-0300', revLevel: 'Rev A', description: 'Initial inspection — section 1 panel removal', active: true },
  { tenantId: 1, taskNumber: '01-0400', revLevel: 'Rev A', description: 'Structural fastener inspection', active: true },
  { tenantId: 1, taskNumber: '01-0500', revLevel: 'Rev B', description: 'Corrosion treatment — forward section', active: true },
  { tenantId: 1, taskNumber: '01-0600', revLevel: 'Rev A', description: 'Seal replacement — access panels', active: true },
  { tenantId: 1, taskNumber: '01-0700', revLevel: 'Rev A', description: 'Wiring harness inspection — zone 1', active: true },
  { tenantId: 1, taskNumber: '02-0100', revLevel: 'Rev C', description: 'Engine mount inspection', active: true },
  { tenantId: 1, taskNumber: '02-0200', revLevel: 'Rev A', description: 'Fuel system leak check', active: true },
  { tenantId: 1, taskNumber: '02-0300', revLevel: 'Rev B', description: 'Hydraulic line inspection — main gear', active: true },
  { tenantId: 1, taskNumber: '02-0400', revLevel: 'Rev A', description: 'Landing gear actuator check', active: true },
  { tenantId: 1, taskNumber: '02-0500', revLevel: 'Rev A', description: 'Brake assembly inspection', active: true },
  { tenantId: 1, taskNumber: '02-0600', revLevel: 'Rev A', description: 'Tire and wheel assembly check', active: true },
  { tenantId: 1, taskNumber: '03-0100', revLevel: 'Rev A', description: 'Avionics bay inspection', active: true },
  { tenantId: 1, taskNumber: '03-0110', revLevel: 'Rev A', description: 'Nav/comm system functional test', active: true },
  { tenantId: 1, taskNumber: '03-0120', revLevel: 'Rev B', description: 'Flight management system check', active: true },
  { tenantId: 1, taskNumber: '03-0130', revLevel: 'Rev A', description: 'Autopilot system verification', active: true },
  { tenantId: 1, taskNumber: '04-0100', revLevel: 'Rev A', description: 'Interior cabin inspection', active: true },
  { tenantId: 1, taskNumber: '04-0110', revLevel: 'Rev A', description: 'Emergency equipment check', active: true },
  { tenantId: 1, taskNumber: '04-0200', revLevel: 'Rev A', description: 'Oxygen system inspection', active: true },
  { tenantId: 1, taskNumber: '04-0210', revLevel: 'Rev A', description: 'Fire suppression system check', active: true },
  { tenantId: 1, taskNumber: '04-0300', revLevel: 'Rev A', description: 'Galley and lavatory inspection', active: true },
  { tenantId: 1, taskNumber: '04-0400', revLevel: 'Rev A', description: 'Seat and restraint system check', active: true },
  { tenantId: 1, taskNumber: '05-0100', revLevel: 'Rev A', description: 'Final airworthiness inspection', active: true },
];

// ── task_timesheets rows (real production data — 40 rows) ─────────────────────

type TimesheetRow = typeof taskTimesheets.$inferInsert;

// Helper: build a completed row
function completed(
  logId: string,
  name: string,
  stamp: string,
  acNum: string,
  taskNum: string,
  rework: boolean,
  dtIn: string,
  dtOut: string,
): TimesheetRow {
  return {
    tenantId: 1,
    logId,
    name,
    stampNumber: stamp,
    aircraftNumber: acNum,
    taskNumber: taskNum,
    rework,
    dateTimeIn: new Date(dtIn),
    dateTimeOut: new Date(dtOut),
    totalHours: hoursDecimal(dtIn, dtOut),
    status: 'COMPLETED',
    qaStatus: 'QA_APPROVED',
  };
}

// Helper: build an in-progress row (no clock-out)
function inProgress(
  logId: string,
  name: string,
  stamp: string,
  acNum: string,
  taskNum: string,
  rework: boolean,
  dtIn: string,
  dtOut: string,
): TimesheetRow {
  return {
    tenantId: 1,
    logId,
    name,
    stampNumber: stamp,
    aircraftNumber: acNum,
    taskNumber: taskNum,
    rework,
    dateTimeIn: new Date(dtIn),
    dateTimeOut: new Date(dtOut),
    totalHours: hoursDecimal(dtIn, dtOut),
    status: 'IN PROGRESS',
    qaStatus: 'PENDING_QA',
  };
}

const timesheetRows: TimesheetRow[] = [
  // ── S/N 1050 — Feb 2026 ──────────────────────────────────────────────────
  completed ('7b890b25', 'Admin (Old)', 'admin (old)', 'S/N 1050', '01-0500', false, '2/5/2026 16:42:29',  '2/5/2026 16:44:31'),
  completed ('c7447018', 'Admin (Old)', 'admin (old)', 'S/N 1050', '01-0300', false, '2/5/2026 17:10:20',  '2/5/2026 17:10:43'),
  inProgress('5027660b', 'Admin (Old)', 'admin (old)', 'S/N 1050', '01-0600', true,  '2/6/2026 18:04:06',  '2/6/2026 18:04:45'),
  completed ('829ebc59', 'Admin (Old)', 'admin (old)', 'S/N 1050', '01-0600', false, '2/6/2026 18:04:47',  '2/6/2026 18:05:10'),
  inProgress('3477ae73', 'Admin (Old)', 'admin (old)', 'S/N 1050', '01-0700', false, '2/6/2026 18:11:30',  '2/6/2026 18:12:36'),
  completed ('f4280b45', 'Admin (Old)', 'admin (old)', 'S/N 1050', '01-0700', false, '2/6/2026 18:17:59',  '2/6/2026 18:18:24'),
  completed ('894bffcf', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0100', false, '2/7/2026 14:51:08',  '2/7/2026 14:52:25'),
  inProgress('751bfe1d', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0200', false, '2/7/2026 15:55:51',  '2/7/2026 15:56:23'),

  // ── S/N 1050 — Feb 21 (Test User) ───────────────────────────────────────
  completed ('82c0b943', 'Test User',   'Test001',     'S/N 1050', '02-0100', false, '2/21/2026 20:34:08', '2/21/2026 20:34:26'),

  // ── S/N 1050 — Mar 2026 ──────────────────────────────────────────────────
  completed ('8ac839df', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0300', false, '3/21/2026 0:28:28',  '3/21/2026 0:29:14'),
  completed ('11a5f8f6', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0400', false, '3/21/2026 1:17:19',  '3/21/2026 1:18:09'),
  completed ('6829a284', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0400', false, '3/21/2026 1:29:51',  '3/21/2026 1:30:25'),
  inProgress('8f67b9cb', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0300', true,  '3/24/2026 19:39:58', '3/24/2026 19:43:34'),
  completed ('aac601e8', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0300', false, '3/24/2026 19:52:47', '3/24/2026 19:53:47'),
  completed ('d55d4ac3', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0200', false, '3/24/2026 20:19:32', '3/24/2026 20:25:27'),
  completed ('860452f2', 'Admin (Old)', 'admin (old)', 'S/N 1050', '03-0100', false, '3/26/2026 17:11:10', '3/26/2026 17:12:04'),
  completed ('819bd02a', 'Admin (Old)', 'admin (old)', 'S/N 1050', '03-0100', false, '3/26/2026 17:19:09', '3/26/2026 17:19:44'),
  inProgress('ba399c57', 'Admin (Old)', 'admin (old)', 'S/N 1050', '03-0110', false, '3/27/2026 7:40:41',  '3/27/2026 7:41:24'),
  inProgress('9c7f5db7', 'Admin (Old)', 'admin (old)', 'S/N 1050', '03-0120', false, '3/27/2026 14:52:41', '3/27/2026 14:53:49'),
  inProgress('5f2d7136', 'Admin (Old)', 'admin (old)', 'S/N 1050', '03-0130', false, '3/27/2026 14:53:12', '3/27/2026 14:53:56'),
  inProgress('f95b03e8', 'Admin (Old)', 'admin (old)', 'S/N 1050', '04-0100', true,  '3/27/2026 14:53:59', '3/27/2026 14:55:52'),
  completed ('f0756b24', 'Admin (Old)', 'admin (old)', 'S/N 1050', '03-0120', false, '3/27/2026 15:21:47', '3/27/2026 15:22:21'),
  completed ('f61fe403', 'Admin (Old)', 'admin (old)', 'S/N 1050', '04-0110', false, '3/27/2026 15:23:03', '3/27/2026 15:23:37'),
  inProgress('e515d7c9', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0500', true,  '3/27/2026 18:42:08', '3/27/2026 18:55:48'),
  completed ('99ca3699', 'Admin (Old)', 'admin (old)', 'S/N 1050', '02-0600', true,  '3/27/2026 18:42:32', '3/27/2026 18:55:55'),

  // ── S/N 1051 — Mar 2026 ──────────────────────────────────────────────────
  completed ('dc2548ed', 'Admin (Old)', 'admin (old)', 'S/N 1051', '01-0300', false, '3/28/2026 15:40:29', '3/28/2026 15:43:30'),
  inProgress('4ff3be5c', 'Admin (Old)', 'admin (old)', 'S/N 1051', '01-0400', false, '3/28/2026 15:40:43', '3/28/2026 15:43:38'),
  completed ('d7c446c0', 'Admin (Old)', 'admin (old)', 'S/N 1051', '01-0500', true,  '3/28/2026 15:40:57', '3/28/2026 15:43:44'),
  completed ('2242c1b4', 'Admin (Old)', 'admin (old)', 'S/N 1051', '01-0400', false, '3/28/2026 15:48:06', '3/28/2026 15:48:31'),
  completed ('1e299fd5', 'Admin (Old)', 'admin (old)', 'S/N 1051', '01-0500', false, '3/28/2026 15:49:13', '3/28/2026 15:49:45'),

  // ── S/N 1054 — May–Jun 2026 ──────────────────────────────────────────────
  completed ('fb0edc9e', 'Admin (Old)', 'admin (old)', 'S/N 1054', '02-0100', false, '5/29/2026 14:27:33', '6/3/2026 16:54:11'),

  // ── S/N 1053 — Jul 2026 ──────────────────────────────────────────────────
  completed ('85b57578', 'Admin (Old)', 'admin (old)', 'S/N 1053', '01-0300', false, '7/18/2026 11:32:41', '7/18/2026 11:33:32'),
  inProgress('fb2e69b7', 'Admin (Old)', 'admin (old)', 'S/N 1053', '01-0500', false, '7/18/2026 11:34:15', '7/18/2026 11:34:54'),
  completed ('524b344f', 'Admin (Old)', 'admin (old)', 'S/N 1053', '01-0500', false, '7/18/2026 11:35:06', '7/18/2026 11:35:32'),
  completed ('3a970d6a', 'Admin (Old)', 'admin (old)', 'S/N 1053', '01-0500', false, '7/18/2026 11:37:00', '7/18/2026 11:37:30'),
  completed ('71aa8122', 'Admin (Old)', 'admin (old)', 'S/N 1053', '01-0500', false, '7/18/2026 11:39:45', '7/18/2026 11:40:28'),
  completed ('cc0445b3', 'Admin (Old)', 'admin (old)', 'S/N 1054', '01-0700', false, '7/18/2026 11:41:44', '7/18/2026 11:45:08'),

  // ── S/N 1050 — Sep 2026 (most recent) ───────────────────────────────────
  inProgress('1838c587', 'Admin (Old)', 'admin (old)', 'S/N 1050', '03-0120', false, '9/18/2026 15:29:43', '9/18/2026 15:30:19'),
  completed ('10a7f8ca', 'Admin',       'admin',       'S/N 1050', '03-0120', false, '9/18/2026 15:31:20', '9/18/2026 15:31:38'),
  completed ('3efc2e27', 'Admin',       'admin',       'S/N 1050', '03-0130', false, '9/22/2026 11:04:21', '9/22/2026 11:04:55'),
];

// ── qa_task_approvals rows (real production data — 23 rows) ───────────────────

type QaApprovalRow = typeof qaTaskApprovals.$inferInsert;

const qaApprovalRows: QaApprovalRow[] = [
  { logId: '111be570', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0300', ncrNumber: null,     status: 'Approved',            dateTime: new Date('2/5/2026 15:38:50')  },
  { logId: 'b1b8a19d', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0300', ncrNumber: null,     status: 'Approved',            dateTime: new Date('2/5/2026 16:39:31')  },
  { logId: '098ff43d', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0300', ncrNumber: null,     status: 'Approved',            dateTime: new Date('2/5/2026 16:44:50')  },
  { logId: 'f7bc8b89', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0400', ncrNumber: null,     status: 'Approved',            dateTime: new Date('2/5/2026 16:45:17')  },
  { logId: 'a6dc1ef3', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0500', ncrNumber: null,     status: 'Approved',            dateTime: new Date('2/5/2026 16:45:38')  },
  { logId: 'dd32a579', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0600', ncrNumber: null,     status: 'Rejected - need NCR', dateTime: new Date('2/6/2026 17:47:03')  },
  { logId: '2cfeb035', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0600', ncrNumber: '1050-001', status: 'Approved',          dateTime: new Date('2/6/2026 17:53:14')  },
  { logId: '8f6aa8ea', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0600', ncrNumber: null,     status: 'Approved',            dateTime: new Date('2/6/2026 18:05:31')  },
  { logId: 'e656371b', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '01-0700', ncrNumber: null,     status: 'Rejected - need NCR', dateTime: new Date('2/6/2026 18:12:47')  },
  { logId: 'ee27e235', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '02-0100', ncrNumber: null,     status: 'Rejected - need NCR', dateTime: new Date('2/7/2026 14:52:33')  },
  { logId: '17b8c870', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '02-0200', ncrNumber: null,     status: 'Rejected - need NCR', dateTime: new Date('2/7/2026 15:56:35')  },
  { logId: '3a1e6969', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '02-0300', ncrNumber: null,     status: 'Rejected',            dateTime: new Date('3/21/2026 0:19:20')  },
  { logId: '56b11382', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '02-0300', ncrNumber: null,     status: 'Approved',            dateTime: new Date('3/21/2026 0:34:20')  },
  { logId: '6729b52f', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '02-0400', ncrNumber: null,     status: 'Approved',            dateTime: new Date('3/21/2026 1:21:49')  },
  { logId: '3312b9a8', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '01-0700', ncrNumber: '1050-002', status: 'Approved',          dateTime: new Date('3/23/2026 20:02:01') },
  { logId: '12915ab2', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '02-0100', ncrNumber: null,     status: 'Approved',            dateTime: new Date('3/24/2026 20:00:37') },
  { logId: '5a8076a6', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '02-0200', ncrNumber: null,     status: 'Approved',            dateTime: new Date('3/24/2026 20:25:38') },
  { logId: '83aaf8c6', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '02-0500', ncrNumber: null,     status: 'Rejected - need NCR', dateTime: new Date('3/27/2026 18:38:16') },
  { logId: '0b64e133', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '02-0600', ncrNumber: null,     status: 'Rejected - need NCR', dateTime: new Date('3/27/2026 18:38:46') },
  { logId: '93133a21', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1050', taskNumber: '03-0100', ncrNumber: null,     status: 'Rejected',            dateTime: new Date('3/27/2026 18:46:01') },
  { logId: 'd930d0ce', name: 'Admin',       stampNumber: 'admin',       aircraftNumber: 'S/N 1054', taskNumber: '01-0300', ncrNumber: '1054-035', status: 'Approved',          dateTime: new Date('4/11/2026 8:09:09')  },
  { logId: 'de98bbc9', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '03-0120', ncrNumber: null,     status: 'Approved',            dateTime: new Date('9/18/2026 15:32:22') },
  { logId: 'e622e66c', name: 'Admin (old)', stampNumber: 'admin (old)', aircraftNumber: 'S/N 1050', taskNumber: '03-0130', ncrNumber: null,     status: 'Approved',            dateTime: new Date('9/22/2026 11:07:20') },
];

// ── task_planning rows (G-Dash source — real production data — 22 rows) ────────

type PlanningRow = typeof taskPlanning.$inferInsert;

const taskPlanningRows: PlanningRow[] = [
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '01-0300', team: 'Team 5', actualHours: '0:00:23', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:00:23', plannedHours: '0:15:00', productivity: '2.56%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '01-0400', team: 'Team 5', actualHours: '0:02:38', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:02:38', plannedHours: '1:00:00', productivity: '4.39%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '01-0500', team: 'Team 5', actualHours: '0:02:02', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:02:02', plannedHours: '0:45:00', productivity: '4.52%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '01-0600', team: 'Team 5', actualHours: '0:01:02', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:39', nonReworkHours: '0:00:23', plannedHours: '1:05:00', productivity: '1.59%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '01-0700', team: 'Team 5', actualHours: '0:02:06', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:02:06', plannedHours: '0:30:00', productivity: '7.00%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '02-0100', team: 'Team 5', actualHours: '0:01:35', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:01:35', plannedHours: '0:15:00', productivity: '10.56%', plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '02-0200', team: 'Team 5', actualHours: '0:06:27', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:06:27', plannedHours: '1:00:00', productivity: '10.75%', plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '02-0300', team: 'Team 5', actualHours: '0:05:22', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:03:36', nonReworkHours: '0:01:46', plannedHours: '0:45:00', productivity: '11.93%', plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '02-0400', team: 'Team 5', actualHours: '0:01:24', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:01:24', plannedHours: '1:05:00', productivity: '2.15%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '02-0500', team: 'Team 5', actualHours: '0:13:40', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Rejected - need NCR', reworkHours: '0:13:40', nonReworkHours: '0:00:00', plannedHours: '0:30:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '02-0600', team: 'Team 5', actualHours: '0:13:23', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Rejected - need NCR', reworkHours: '0:13:23', nonReworkHours: '0:00:00', plannedHours: '0:15:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '03-0100', team: 'Team 5', actualHours: '0:20:36', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Rejected',            reworkHours: '0:01:22', nonReworkHours: '0:19:14', plannedHours: '1:00:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '03-0110', team: 'Team 5', actualHours: '0:00:43', status: 'In Progress',    qaStatus: 'Not Started', qaState: null,                reworkHours: '0:00:00', nonReworkHours: '0:00:43', plannedHours: '0:45:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '03-0120', team: 'Team 5', actualHours: '0:02:36', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:02:36', plannedHours: '1:05:00', productivity: '4.00%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '03-0130', team: 'Team 5', actualHours: '0:01:18', status: 'Quality Review', qaStatus: 'Completed', qaState: 'Approved',            reworkHours: '0:00:00', nonReworkHours: '0:01:18', plannedHours: '0:30:00', productivity: '4.33%',  plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '04-0100', team: 'Team 4', actualHours: '0:01:53', status: 'In Progress',    qaStatus: 'Not Started', qaState: null,                reworkHours: '0:01:53', nonReworkHours: '0:00:00', plannedHours: '0:15:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '04-0110', team: 'Team 4', actualHours: '0:00:34', status: 'Completed',      qaStatus: 'Not Started', qaState: null,                reworkHours: '0:00:00', nonReworkHours: '0:00:34', plannedHours: '1:00:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '04-0200', team: 'Team 4', actualHours: '0:00:00', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,                reworkHours: '0:00:00', nonReworkHours: '0:00:00', plannedHours: '0:45:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '04-0210', team: 'Team 4', actualHours: '0:00:00', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,                reworkHours: '0:00:00', nonReworkHours: '0:00:00', plannedHours: '1:05:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '04-0300', team: 'Team 4', actualHours: '0:00:00', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,                reworkHours: '0:00:00', nonReworkHours: '0:00:00', plannedHours: '0:30:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '04-0400', team: 'Team 4', actualHours: '0:00:00', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,                reworkHours: '0:00:00', nonReworkHours: '0:00:00', plannedHours: '0:15:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
  { tenantId: 1, aircraftNumber: 'S/N 1050', taskNumber: '05-0100', team: 'Team 3', actualHours: '0:00:00', status: 'Not Started',    qaStatus: 'Not Started', qaState: null,                reworkHours: '0:00:00', nonReworkHours: '0:00:00', plannedHours: '1:00:00', productivity: null,      plannedProductivity: '90.00%', target: '90.00%' },
];

// ── aircraft_summary rows (KPI dashboard — real production data — 50 rows) ─────

type AircraftSummaryRow = typeof aircraftSummary.$inferInsert;

// Helper: zero-row for aircraft with no activity yet
const zeroSn = (sn: string): AircraftSummaryRow => ({
  tenantId: 1, aircraftNumber: sn,
  productivityPerSn: null,
  ncrCount: 0, qaInspector: 0, mfgEng: 0, mrbEng: 0, mfgEngPlan: 0,
  correctionBy: 0, qaApproval: 0, closedNcrs: 0,
  invInStock: 0, invTempUnavailable: 0, invRepurchaseNeeded: 0,
  invStockRoom: 0, invMovedToShop: 0, invQuarantine: 0,
  promiseDeliveryDate: '05-10-2026',
});

const aircraftSummaryRows: AircraftSummaryRow[] = [
  // S/N 1050 — real production data
  {
    tenantId: 1, aircraftNumber: 'S/N 1050',
    productivityPerSn: '5.43%',
    ncrCount: 4, qaInspector: 0, mfgEng: 0, mrbEng: 0, mfgEngPlan: 0,
    correctionBy: 1, qaApproval: 1, closedNcrs: 2,
    invInStock: 17, invTempUnavailable: 3, invRepurchaseNeeded: 3,
    invStockRoom: 12, invMovedToShop: 5, invQuarantine: 3,
    promiseDeliveryDate: '05-10-2026',
  },
  // S/N 1051–1099 — zero rows (not yet started)
  ...(['S/N 1051','S/N 1052','S/N 1053','S/N 1054','S/N 1055',
       'S/N 1056','S/N 1057','S/N 1058','S/N 1059','S/N 1060',
       'S/N 1061','S/N 1062','S/N 1063','S/N 1064','S/N 1065',
       'S/N 1066','S/N 1067','S/N 1068','S/N 1069','S/N 1070',
       'S/N 1071','S/N 1072','S/N 1073','S/N 1074','S/N 1075',
       'S/N 1076','S/N 1077','S/N 1078','S/N 1079','S/N 1080',
       'S/N 1081','S/N 1082','S/N 1083','S/N 1084','S/N 1085',
       'S/N 1086','S/N 1087','S/N 1088','S/N 1089','S/N 1090',
       'S/N 1091','S/N 1092','S/N 1093','S/N 1094','S/N 1095',
       'S/N 1096','S/N 1097','S/N 1098','S/N 1099'] as const).map(zeroSn),
];

// ── team_hours rows (Puls-Dash source — real production data — 67 rows) ────────

type TeamHoursRow = typeof teamHours.$inferInsert;

const teamHoursRows: TeamHoursRow[] = [
  // S/N 1050
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1050', actualHours: '1:15:15',   plannedHours: '10:45:00' },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1050', actualHours: '0:02:27',   plannedHours: '3:50:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1050', actualHours: '0:00:00',   plannedHours: '6:25:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1050', actualHours: '0:00:00',   plannedHours: '6:05:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1050', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1051
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1051', actualHours: '0:06:21',   plannedHours: '8:55:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1051', actualHours: '0:00:00',   plannedHours: '7:30:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1051', actualHours: '0:00:00',   plannedHours: '3:50:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1051', actualHours: '0:00:00',   plannedHours: '6:05:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1051', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1052
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1052', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1052', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1052', actualHours: '0:00:00',   plannedHours: '7:30:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1052', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1052', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1053
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1053', actualHours: '0:00:51',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1053', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1053', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1053', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1053', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1054
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1054', actualHours: '122:30:02', plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1054', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1054', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1054', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1054', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1055
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1055', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1055', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1055', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1055', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1055', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1056
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1056', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1056', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1056', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1056', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1056', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1057
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1057', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1057', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1057', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1057', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1057', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1058
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1058', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1058', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1058', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1058', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1058', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1059
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1059', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1059', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1059', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1059', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1059', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1060
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1060', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1060', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1060', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1060', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1060', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1061
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1061', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1061', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1061', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1061', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1061', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1062
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1062', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1062', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1062', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
  { tenantId: 1, team: 'Team 2', aircraftNumber: 'S/N 1062', actualHours: '0:00:00',   plannedHours: '6:50:00'  },
  { tenantId: 1, team: 'Team 1', aircraftNumber: 'S/N 1062', actualHours: '0:00:00',   plannedHours: '1:35:00'  },
  // S/N 1063 (2 rows provided — seeding exactly what was given)
  { tenantId: 1, team: 'Team 5', aircraftNumber: 'S/N 1063', actualHours: '0:00:00',   plannedHours: '7:55:00'  },
  { tenantId: 1, team: 'Team 4', aircraftNumber: 'S/N 1063', actualHours: '0:00:00',   plannedHours: '4:05:00'  },
  { tenantId: 1, team: 'Team 3', aircraftNumber: 'S/N 1063', actualHours: '0:00:00',   plannedHours: '6:45:00'  },
];

// ── inventory_tracker rows (real production data — 17 rows) ──────────────────

type InvRow = typeof inventoryTracker.$inferInsert;

const inventoryRows: InvRow[] = [
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #01', poNumber: '1050 WP-1',  itemDescription: 'Kit for 01-0300', status: 'In stock',               stock: 12, kitState: 'Stock Room'     },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #02', poNumber: '1050 WP-1',  itemDescription: 'Kit for 01-0400', status: 'Temporarily unavailable', stock: 2,  kitState: 'Quarantine'     },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #03', poNumber: '1050 WP-1',  itemDescription: 'Kit for 01-0500', status: 'Temporarily unavailable', stock: 1,  kitState: 'Quarantine'     },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #04', poNumber: '1050 WP-1',  itemDescription: 'Kit for 01-0600', status: 'In stock',               stock: 5,  kitState: 'Moved to Shop'  },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #05', poNumber: '1050 WP-1',  itemDescription: 'Kit for 01-0700', status: 'Re-purchase needed',      stock: 3,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #06', poNumber: '1050 WP-2',  itemDescription: 'Kit for 02-0100', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #07', poNumber: '1050 WP-2',  itemDescription: 'Kit for 02-0200', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #08', poNumber: '1050 WP-2',  itemDescription: 'Kit for 02-0300', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #09', poNumber: '1050 WP-2',  itemDescription: 'Kit for 02-0400', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #10', poNumber: '1050 WP-2',  itemDescription: 'Kit for 02-0500', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #11', poNumber: '1050 WP-2',  itemDescription: 'Kit for 02-0600', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #12', poNumber: '1050 WP-3',  itemDescription: 'Kit for 03-0100', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #13', poNumber: '1050 WP-3',  itemDescription: 'Kit for 03-0110', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #14', poNumber: '1050 WP-3',  itemDescription: 'Kit for 03-0120', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #15', poNumber: '1050 WP-3',  itemDescription: 'Kit for 03-0130', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #16', poNumber: '1050 WP-4',  itemDescription: 'Kit for 04-0100', status: 'In stock',               stock: 0,  kitState: null             },
  { aircraftNumber: 'S/N 1050', itemName: 'KIT #17', poNumber: '1050 WP-4',  itemDescription: 'Kit for 04-0110', status: 'In stock',               stock: 0,  kitState: null             },
];

// ── work_orders header rows (unique WOs from real timesheet data) ─────────────

const workOrderRows: (typeof workOrders.$inferInsert)[] = [
  { tenantId: 1, orderNumber: 'ST-001', customerName: 'ShopTrack Demo', description: 'Assembly work order — multi-step build sequence', active: true },
  { tenantId: 1, orderNumber: 'ST-002', customerName: 'ShopTrack Demo', description: 'Rework order — corrective action sequence',          active: true },
  { tenantId: 1, orderNumber: 'ST-004', customerName: 'ShopTrack Demo', description: 'Inspection work order — receiving/verification',      active: true },
  { tenantId: 1, orderNumber: 'ST-005', customerName: 'ShopTrack Demo', description: 'Process work order — multi-technician flow',          active: true },
  { tenantId: 1, orderNumber: 'ST-006', customerName: 'ShopTrack Demo', description: 'Full-cycle work order — 5-step production run',       active: true },
  { tenantId: 1, orderNumber: 'ST-007', customerName: 'ShopTrack Demo', description: 'Short-run work order — 2-step assembly',              active: true },
  { tenantId: 1, orderNumber: 'ST-008', customerName: 'ShopTrack Demo', description: 'Single-step work order — initial entry',              active: true },
  { tenantId: 1, orderNumber: 'ST-011', customerName: 'ShopTrack Demo', description: 'Multi-step work order — steps 3–5 active',            active: true },
];

// ── wo_timesheets rows (real production data — 25 rows) ───────────────────────

type WoTimesheetRow = typeof woTimesheets.$inferInsert;

function woRow(
  logId: string,
  name: string,
  stamp: string,
  workOrder: string,
  stepNumber: string,
  rework: boolean,
  dtIn: string,
  dtOut: string,
): WoTimesheetRow {
  return {
    tenantId: 1,
    logId,
    name,
    stampNumber: stamp,
    workOrder,
    stepNumber,
    rework,
    dateTimeIn:  new Date(dtIn),
    dateTimeOut: new Date(dtOut),
    totalHours:  hoursDecimal(dtIn, dtOut),
    status:      'COMPLETED',
  };
}

const woTimesheetRows: WoTimesheetRow[] = [
  // ── ST-001 ───────────────────────────────────────────────────────────────
  woRow('8466f16d', 'Mike',       'admin',   'ST-001', 'Step 1', false, '6/28/2026 17:55:11', '6/28/2026 17:55:34'),
  woRow('47433b3a', 'Mike',       'admin',   'ST-001', 'Step 2', false, '6/28/2026 18:19:33', '6/28/2026 18:20:01'),
  woRow('853c5b2f', 'Mike',       'admin',   'ST-001', 'Step 2', false, '6/29/2026 0:28:35',  '6/29/2026 0:28:52'),
  woRow('0d36ab80', 'Mike',       'admin',   'ST-001', 'Step 2', false, '9/12/2026 8:13:06',  '9/12/2026 8:13:25'),
  // ── ST-002 ───────────────────────────────────────────────────────────────
  woRow('1b6cbbc5', 'Mike',       'admin',   'ST-002', 'Step 1', true,  '9/1/2026 17:30:45',  '9/1/2026 17:32:05'),
  woRow('5ecd6288', 'Mike',       'admin',   'ST-002', 'Step 2', false, '9/12/2026 13:06:00', '9/12/2026 13:06:23'),
  // ── ST-004 ───────────────────────────────────────────────────────────────
  woRow('6a6a4023', 'New Hire 2', 'newhire', 'ST-004', 'Step 1', false, '9/2/2026 6:03:56',   '9/2/2026 6:04:34'),
  woRow('fa25893a', 'Mike',       'admin',   'ST-004', 'Step 2', false, '9/12/2026 23:35:02', '9/12/2026 23:35:31'),
  // ── ST-005 ───────────────────────────────────────────────────────────────
  woRow('fec9d420', 'Emilia',     'system',  'ST-005', 'Step 4', false, '8/17/2026 18:43:36', '8/17/2026 18:43:48'),
  woRow('2c931dd0', 'New Hire',   'Test',    'ST-005', 'Step 1', false, '9/12/2026 7:49:53',  '9/12/2026 7:50:40'),
  woRow('d34aeb1e', 'New Hire 2', 'newhire', 'ST-005', 'Step 2', false, '9/12/2026 7:52:31',  '9/12/2026 7:53:12'),
  woRow('069fb9e9', 'Mike',       'admin',   'ST-005', 'Step 3', false, '9/12/2026 8:38:12',  '9/12/2026 8:38:32'),
  // ── ST-006 ───────────────────────────────────────────────────────────────
  woRow('a31ee7cb', 'Mike',       'admin',   'ST-006', 'Step 1', false, '8/17/2026 8:17:41',  '8/17/2026 8:23:35'),
  woRow('118a81b7', 'Mike',       'admin',   'ST-006', 'Step 2', false, '8/17/2026 8:17:59',  '8/17/2026 8:23:42'),
  woRow('fed9b646', 'New hire',   'Test',    'ST-006', 'Step 3', false, '8/17/2026 8:21:24',  '8/17/2026 8:23:52'),
  woRow('965d016f', 'Mike',       'admin',   'ST-006', 'Step 4', false, '8/17/2026 8:22:00',  '8/17/2026 8:24:00'),
  woRow('30a17ee3', 'Mike',       'admin',   'ST-006', 'Step 5', false, '8/17/2026 8:22:35',  '8/17/2026 8:24:06'),
  woRow('dddd15e4', 'Mike',       'admin',   'ST-006', 'Step 5', false, '8/17/2026 8:30:42',  '8/17/2026 8:31:09'),
  // ── ST-007 ───────────────────────────────────────────────────────────────
  woRow('5f66cdcf', 'Mike',       'admin',   'ST-007', 'Step 1', false, '8/20/2026 12:23:09', '8/20/2026 12:23:42'),
  woRow('f827eb94', 'Mike',       'admin',   'ST-007', 'Step 2', false, '8/20/2026 12:23:26', '8/20/2026 12:23:56'),
  woRow('3c1d5d9f', 'Mike',       'admin',   'ST-007', 'Step 2', false, '8/24/2026 19:34:37', '8/24/2026 19:35:04'),
  // ── ST-008 ───────────────────────────────────────────────────────────────
  woRow('58858778', 'Mike',       'admin',   'ST-008', 'Step 1', false, '9/16/2026 1:52:53',  '9/16/2026 1:53:11'),
  // ── ST-011 ───────────────────────────────────────────────────────────────
  woRow('ddae2f0c', 'Mike',       'admin',   'ST-011', 'Step 5', false, '9/6/2026 19:58:33',  '9/6/2026 19:59:01'),
  woRow('5bd084ff', 'Mike',       'admin',   'ST-011', 'Step 3', false, '9/7/2026 12:50:26',  '9/7/2026 12:50:48'),
  woRow('40bddc1b', 'Mike',       'admin',   'ST-011', 'Step 4', false, '9/7/2026 15:42:45',  '9/7/2026 15:43:11'),
];

// ── qa_ncr_reports rows (real production data — 4 aircraft NCRs) ──────────────

type NcrRow = typeof qaNcrReports.$inferInsert;

const ncrRows: NcrRow[] = [
  {
    // 1050-001: Broken Glass — fully closed (all 6 steps complete)
    logId:            'c80920ad',
    ncrNumber:        '1050-001',
    aircraftNumber:   'S/N 1050',
    poNumber:         null,
    taskNumber:       '01-0600',
    dwgNumber:        '123456',
    kitNumber:        '123456',
    partNumber:       null,
    reportedBy:       'Admin',
    reportedDate:     new Date('2026-02-06'),
    description:      'Broken Glass',
    step1Date:        new Date('2026-02-06'),
    step1By:          'Admin',
    mrbEngineer:      'NA',
    step2Date:        new Date('2026-02-06'),
    step2By:          'Admin',
    disposition:      'Replace the Glass',
    step3Date:        new Date('2026-02-06'),
    step3By:          'Admin',
    writtenPlan:      null,
    correctiveAction: null,
    step4Date:        new Date('2026-02-06'),
    step4By:          'Admin',
    correctionBy:     'Mike M',
    step5Date:        new Date('2026-02-06'),
    step5By:          'Admin',
    qaApproval:       'Approved',
    step6Date:        new Date('2026-02-06'),
    step6By:          'Admin (old)',
    sentByEmail:      true,
    emailCount:       2,
    status:           'Closed',
  },
  {
    // 1050-002: XXXXXX — fully closed (all 6 steps complete)
    logId:            'd590f2f2',
    ncrNumber:        '1050-002',
    aircraftNumber:   'S/N 1050',
    poNumber:         null,
    taskNumber:       '01-0700',
    dwgNumber:        '1234',
    kitNumber:        '1234',
    partNumber:       null,
    reportedBy:       'Admin',
    reportedDate:     new Date('2026-02-07'),
    description:      'XXXXXX',
    step1Date:        new Date('2026-02-07'),
    step1By:          'Admin',
    mrbEngineer:      'XXXXXXXX',
    step2Date:        new Date('2026-02-07'),
    step2By:          'Admin',
    disposition:      'xxxxxxxxxx',
    step3Date:        new Date('2026-02-07'),
    step3By:          'Admin',
    writtenPlan:      'xxxxxxxxxxxxxxxxxx',
    correctiveAction: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    step4Date:        new Date('2026-02-07'),
    step4By:          'Admin',
    correctionBy:     'mike M',
    step5Date:        new Date('2026-02-07'),
    step5By:          'Admin',
    qaApproval:       'Approved',
    step6Date:        new Date('2026-03-23'),
    step6By:          'Admin',
    sentByEmail:      true,
    emailCount:       1,
    status:           'Closed',
  },
  {
    // 1050-003: Low Hydraulic pressure — steps 1–3 complete, steps 4–6 pending
    logId:            '0e4fb4bc',
    ncrNumber:        '1050-003',
    aircraftNumber:   'S/N 1050',
    poNumber:         null,
    taskNumber:       '02-0200',
    dwgNumber:        '1234',
    kitNumber:        '1234',
    partNumber:       null,
    reportedBy:       'Admin',
    reportedDate:     new Date('2026-02-07'),
    description:      'Low Hydraulic pressure',
    step1Date:        new Date('2026-02-13'),
    step1By:          'Admin',
    mrbEngineer:      'Defective',
    step2Date:        new Date('2026-03-21'),
    step2By:          'Admin',
    disposition:      'Remove and Replace',
    step3Date:        new Date('2026-03-21'),
    step3By:          'Admin',
    writtenPlan:      null,
    correctiveAction: null,
    step4Date:        null,
    step4By:          null,
    correctionBy:     null,
    step5Date:        null,
    step5By:          null,
    qaApproval:       null,
    step6Date:        null,
    step6By:          null,
    sentByEmail:      false,
    emailCount:       0,
    status:           'Open',
  },
  {
    // 1050-006: Auto-pilot not engaging — steps 1–4 complete, steps 5–6 pending
    logId:            'b09e65c8',
    ncrNumber:        '1050-006',
    aircraftNumber:   'S/N 1050',
    poNumber:         null,
    taskNumber:       '02-0100',
    dwgNumber:        '1234',
    kitNumber:        '1234',
    partNumber:       null,
    reportedBy:       'Admin',
    reportedDate:     new Date('2026-03-23'),
    description:      'Auto-pilot is not getting engaged',
    step1Date:        new Date('2026-03-24'),
    step1By:          'Admin',
    mrbEngineer:      'Bad AP computer',
    step2Date:        new Date('2026-03-24'),
    step2By:          'Admin',
    disposition:      'R&R',
    step3Date:        new Date('2026-03-24'),
    step3By:          'Admin',
    writtenPlan:      null,
    correctiveAction: null,
    step4Date:        new Date('2026-03-24'),
    step4By:          'Admin',
    correctionBy:     'admin',
    step5Date:        null,
    step5By:          null,
    qaApproval:       null,
    step6Date:        null,
    step6By:          null,
    sentByEmail:      false,
    emailCount:       0,
    status:           'Open',
  },
];

// ── ncr_log rows (real production data — 6 rows) ─────────────────────────────

type NcrLogRow = typeof ncrLog.$inferInsert;

const ncrLogRows: NcrLogRow[] = [
  {
    aircraftNumber:   'S/N 1050',
    ncrNumber:        '1050-001',
    generatingDoc:    'A/C Squawk Sheet',
    mePlanningNumber: null,
    discrepancy:      'Broken Glass',
    techClosingSig:   'Admin',
    qaClosingSign:    'admin (old)',
    dateClosed:       new Date('2026-02-06'),
  },
  {
    aircraftNumber:   'S/N 1050',
    ncrNumber:        '1050-002',
    generatingDoc:    'A/C Squawk Sheet',
    mePlanningNumber: null,
    discrepancy:      'Written plan: xxxxxxXXXXXXXXXX... XXXXXX',
    techClosingSig:   'Admin',
    qaClosingSign:    'admin',
    dateClosed:       new Date('2026-03-23'),
  },
  {
    aircraftNumber:   'S/N 1050',
    ncrNumber:        '1050-003',
    generatingDoc:    'A/C Squawk Sheet',
    mePlanningNumber: null,
    discrepancy:      'Low Hydraulic pressure',
    techClosingSig:   null,
    qaClosingSign:    null,
    dateClosed:       null,
  },
  {
    aircraftNumber:   'S/N 1050',
    ncrNumber:        '1050-004',
    generatingDoc:    'A/C Squawk Sheet',
    mePlanningNumber: null,
    discrepancy:      null,
    techClosingSig:   null,
    qaClosingSign:    null,
    dateClosed:       null,
  },
  {
    aircraftNumber:   'S/N 1050',
    ncrNumber:        '1050-005',
    generatingDoc:    'A/C Squawk Sheet',
    mePlanningNumber: null,
    discrepancy:      null,
    techClosingSig:   null,
    qaClosingSign:    null,
    dateClosed:       null,
  },
  {
    aircraftNumber:   'S/N 1050',
    ncrNumber:        '1050-006',
    generatingDoc:    'A/C Squawk Sheet',
    mePlanningNumber: null,
    discrepancy:      'Auto-pilot is not getting engaged',
    techClosingSig:   'Admin',
    qaClosingSign:    null,
    dateClosed:       null,
  },
];

// ── receiving_inspection rows (real production data — 7 rows) ────────────────

type RecInspRow = typeof receivingInspection.$inferInsert;

const recInspRows: RecInspRow[] = [
  {
    logId:        'b4e97166',
    name:         'Admin (old)',
    stampNumber:  'admin (old)',
    poNumber:     '1050 WP-1',
    kitNumber:    'Kit #01',
    recNcrNumber: null,
    status:       'Approved - move to Stockroom',
    dateTime:     new Date('2026-02-05T15:39:21'),
  },
  {
    logId:        '9d5a3d65',
    name:         'Admin (old)',
    stampNumber:  'admin (old)',
    poNumber:     '1051 WP-1',
    kitNumber:    'Kit #01',
    recNcrNumber: 'Rec_NCR-0001',
    status:       'Rejected - need NCR',
    dateTime:     new Date('2026-02-07T14:43:09'),
  },
  {
    logId:        '1253ddee',
    name:         'Admin (old)',
    stampNumber:  'admin (old)',
    poNumber:     '1050 WP-2',
    kitNumber:    'KIT #06',
    recNcrNumber: 'Rec_NCR-0002',
    status:       'Rejected - need NCR',
    dateTime:     new Date('2026-02-07T15:29:38'),
  },
  {
    logId:        'e0d12ae7',
    name:         'Admin',
    stampNumber:  'admin',
    poNumber:     '1050 WP-6',
    kitNumber:    'KIT #29',
    recNcrNumber: null,
    status:       'Rejected - return to Vender',
    dateTime:     new Date('2026-03-21T00:18:46'),
  },
  {
    logId:        'aef46c9a',
    name:         'Admin',
    stampNumber:  'admin',
    poNumber:     '1050 WP-2',
    kitNumber:    'KIT #11',
    recNcrNumber: null,
    status:       'Rejected - need NCR',
    dateTime:     new Date('2026-03-27T19:11:42'),
  },
  {
    logId:        '29ccf8c4',
    name:         'Admin',
    stampNumber:  'admin',
    poNumber:     '1050 WP-2',
    kitNumber:    'KIT #10',
    recNcrNumber: null,
    status:       'Rejected - return to Vender',
    dateTime:     new Date('2026-03-27T19:12:24'),
  },
  {
    logId:        'be9238eb',
    name:         'Admin',
    stampNumber:  'admin',
    poNumber:     '1050 WP-2',
    kitNumber:    'KIT #09',
    recNcrNumber: null,
    status:       'Rejected - move to Quarantine',
    dateTime:     new Date('2026-03-27T19:12:51'),
  },
];

// ── rec_ncr_log rows (real production data — 2 receiving NCRs) ────────────────

type RecNcrRow = typeof recNcrLog.$inferInsert;

const recNcrRows: RecNcrRow[] = [
  {
    // Rec_NCR-0001: S/N 1051 — no discrepancy text, no close date
    recNcrNumber:  'Rec_NCR-0001',
    poNumber:      '1051 WP- 1',
    kitNumber:     'Kit #01',
    discrepancy:   'No Task # available',
    qaClosingSign: null,
    dateClosed:    null,
  },
  {
    // Rec_NCR-0002: S/N 1050 — partial steps completed through step 2
    recNcrNumber:  'Rec_NCR-0002',
    poNumber:      '1050 WP- 2',
    kitNumber:     'KIT #06',
    discrepancy:   'Xxxxxx',
    qaClosingSign: null,
    dateClosed:    null,
  },
];

const toolingRows: (typeof toolingCertifications.$inferInsert)[] = [
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-001',
    toolName: 'Torque Wrench Set — 50–250 Nm',
    description: 'Snap-on TECH3FR250 series; calibrated to ASME B107.300',
    certificationDate: daysAgo(180),
    expiryDate: daysFromNow(185),
    certifiedBy: 'R. Castillo',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-002',
    toolName: 'Digital Micrometer — 0–25 mm',
    description: 'Mitutoyo 293-831-30; resolution 0.001 mm',
    certificationDate: daysAgo(90),
    expiryDate: daysFromNow(275),
    certifiedBy: 'M. Torres',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-003',
    toolName: 'Hydraulic Press — 20-Ton',
    description: 'Enerpac P-Series; annual recertification required',
    certificationDate: daysAgo(400),
    expiryDate: daysAgo(35),
    certifiedBy: 'J. Nguyen',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-004',
    toolName: 'CMM Probe — Renishaw TP20',
    description: 'Coordinate measuring machine stylus; ISO 10360-5',
    certificationDate: daysAgo(60),
    expiryDate: daysFromNow(12),
    certifiedBy: 'R. Castillo',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-005',
    toolName: 'Ultrasonic Thickness Gauge',
    description: 'Olympus 38DL PLUS; calibrated per ASTM E797',
    certificationDate: daysAgo(30),
    expiryDate: daysFromNow(335),
    certifiedBy: 'S. Patel',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-006',
    toolName: 'Dial Indicator — 0.001" Resolution',
    description: 'Starrett 25-441J; used on fixture verification jigs',
    certificationDate: daysAgo(120),
    expiryDate: daysFromNow(245),
    certifiedBy: 'M. Torres',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-007',
    toolName: 'Hardness Tester — Rockwell HRC',
    description: 'Wilson Series 500; ASTM E18 compliance',
    certificationDate: daysAgo(200),
    expiryDate: daysFromNow(165),
    certifiedBy: 'J. Nguyen',
    active: true,
  },
  {
    tenantId: 1,
    toolId: 'DEMO-TOOL-008',
    toolName: 'Laser Alignment System',
    description: 'PRÜFTECHNIK ROTALIGN Ultra; shaft alignment',
    certificationDate: daysAgo(15),
    expiryDate: daysFromNow(350),
    certifiedBy: 'S. Patel',
    active: true,
  },
];

// ── employee training demo rows ───────────────────────────────────────────────

const trainingRows: (typeof employeeTraining.$inferInsert)[] = [
  {
    tenantId: 1, trainingId: 'DEMO-TRN-001', employeeName: 'Ana Reyes',
    badgeNumber: 'B-1042', email: 'a.reyes@shoptrack360.com',
    trainingType: 'Certification', department: 'Quality Assurance',
    taskNumber: 'QA-101', courseName: 'AS9100D Internal Auditor',
    completionDate: daysAgo(45), expiryDate: daysFromNow(320),
    instructor: 'R. Castillo', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-002', employeeName: 'Derek Holt',
    badgeNumber: 'B-1078', email: 'd.holt@shoptrack360.com',
    trainingType: 'On-the-Job', department: 'Quality Assurance',
    taskNumber: 'QA-204', courseName: 'First Article Inspection (FAI) — AS9102',
    completionDate: daysAgo(10), expiryDate: daysFromNow(355),
    instructor: 'M. Torres', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-003', employeeName: 'Priya Nair',
    badgeNumber: 'B-1055', email: 'p.nair@shoptrack360.com',
    trainingType: 'Refresher', department: 'Quality Assurance',
    taskNumber: 'QA-101', courseName: 'AS9100D Internal Auditor',
    completionDate: daysAgo(380), expiryDate: daysAgo(15),
    instructor: 'R. Castillo', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-004', employeeName: 'Carlos Mendez',
    badgeNumber: 'B-2011', email: 'c.mendez@shoptrack360.com',
    trainingType: 'Certification', department: 'Manufacturing',
    taskNumber: 'MFG-310', courseName: 'CNC Mill Operation — Haas VF-2',
    completionDate: daysAgo(60), expiryDate: daysFromNow(305),
    instructor: 'J. Nguyen', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-005', employeeName: 'Tanya Brooks',
    badgeNumber: 'B-2034', email: 't.brooks@shoptrack360.com',
    trainingType: 'On-the-Job', department: 'Manufacturing',
    taskNumber: 'MFG-415', courseName: 'Composite Layup — Wet Process',
    completionDate: daysAgo(25), expiryDate: daysFromNow(340),
    instructor: 'S. Patel', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-006', employeeName: 'Luis Vargas',
    badgeNumber: 'B-2067', email: 'l.vargas@shoptrack360.com',
    trainingType: 'Refresher', department: 'Manufacturing',
    taskNumber: 'MFG-310', courseName: 'CNC Mill Operation — Haas VF-2',
    completionDate: daysAgo(5), expiryDate: daysFromNow(20),
    instructor: 'J. Nguyen', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-007', employeeName: 'Sarah Kim',
    badgeNumber: 'B-3008', email: 's.kim@shoptrack360.com',
    trainingType: 'Certification', department: 'Engineering',
    taskNumber: 'ENG-502', courseName: 'GD&T — ASME Y14.5 Fundamentals',
    completionDate: daysAgo(90), expiryDate: daysFromNow(275),
    instructor: 'M. Torres', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-008', employeeName: 'Omar Farouk',
    badgeNumber: 'B-3021', email: 'o.farouk@shoptrack360.com',
    trainingType: 'On-the-Job', department: 'Engineering',
    taskNumber: 'ENG-610', courseName: 'DFM Review Process',
    completionDate: daysAgo(120), expiryDate: daysFromNow(245),
    instructor: 'R. Castillo', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-009', employeeName: 'Mei Lin',
    badgeNumber: 'B-3045', email: 'm.lin@shoptrack360.com',
    trainingType: 'Certification', department: 'Engineering',
    taskNumber: 'ENG-502', courseName: 'GD&T — ASME Y14.5 Fundamentals',
    completionDate: daysAgo(200), expiryDate: daysFromNow(165),
    instructor: 'M. Torres', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-010', employeeName: 'James Okafor',
    badgeNumber: 'B-4003', email: 'j.okafor@shoptrack360.com',
    trainingType: 'Certification', department: 'Operations',
    taskNumber: 'OPS-701', courseName: 'Forklift Operator — OSHA 29 CFR 1910.178',
    completionDate: daysAgo(30), expiryDate: daysFromNow(335),
    instructor: 'S. Patel', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-011', employeeName: 'Rachel Gomez',
    badgeNumber: 'B-4019', email: 'r.gomez@shoptrack360.com',
    trainingType: 'Refresher', department: 'Operations',
    taskNumber: 'OPS-701', courseName: 'Forklift Operator — OSHA 29 CFR 1910.178',
    completionDate: daysAgo(370), expiryDate: daysAgo(5),
    instructor: 'S. Patel', active: true,
  },
  {
    tenantId: 1, trainingId: 'DEMO-TRN-012', employeeName: 'Kevin Tran',
    badgeNumber: 'B-4031', email: 'k.tran@shoptrack360.com',
    trainingType: 'On-the-Job', department: 'Operations',
    taskNumber: 'OPS-820', courseName: 'Receiving Inspection Procedure',
    completionDate: daysAgo(15), expiryDate: daysFromNow(350),
    instructor: 'J. Nguyen', active: true,
  },
];

// ── main export ───────────────────────────────────────────────────────────────

export async function seedDemoData(): Promise<void> {
  try {
    // 1. Aircraft
    for (const row of aircraftRows) {
      await db.execute(sql`
        INSERT IGNORE INTO aircraft
          (tenant_id, serial_number, model, description, active)
        VALUES
          (${row.tenantId}, ${row.serialNumber}, ${row.model ?? null},
           ${row.description ?? null}, ${row.active ? 1 : 0})
      `);
    }

    // 2. Tasks
    for (const row of taskRows) {
      await db.execute(sql`
        INSERT IGNORE INTO tasks
          (tenant_id, task_number, rev_level, description, active)
        VALUES
          (${row.tenantId}, ${row.taskNumber}, ${row.revLevel},
           ${row.description ?? null}, ${row.active ? 1 : 0})
      `);
    }

    // 3. Task Timesheets (real production data)
    for (const row of timesheetRows) {
      const dtIn  = row.dateTimeIn instanceof Date
        ? row.dateTimeIn.toISOString().slice(0, 19).replace('T', ' ')
        : row.dateTimeIn;
      const dtOut = row.dateTimeOut instanceof Date
        ? (row.dateTimeOut as Date).toISOString().slice(0, 19).replace('T', ' ')
        : row.dateTimeOut ?? null;

      await db.execute(sql`
        INSERT IGNORE INTO task_timesheets
          (tenant_id, log_id, name, stamp_number, aircraft_number,
           task_number, rework, date_time_in, date_time_out,
           total_hours, status, qa_status)
        VALUES
          (${row.tenantId}, ${row.logId}, ${row.name}, ${row.stampNumber},
           ${row.aircraftNumber}, ${row.taskNumber}, ${row.rework ? 1 : 0},
           ${dtIn}, ${dtOut},
           ${row.totalHours ?? null}, ${row.status}, ${row.qaStatus})
      `);
    }

    // 4. QA Task Approvals (real production data)
    for (const row of qaApprovalRows) {
      const dt = row.dateTime instanceof Date
        ? row.dateTime.toISOString().slice(0, 19).replace('T', ' ')
        : row.dateTime;
      await db.execute(sql`
        INSERT IGNORE INTO qa_task_approvals
          (log_id, name, stamp_number, aircraft_number, task_number, ncr_number, status, date_time)
        VALUES
          (${row.logId}, ${row.name}, ${row.stampNumber}, ${row.aircraftNumber},
           ${row.taskNumber}, ${row.ncrNumber ?? null}, ${row.status}, ${dt})
      `);
    }

    // 5. QA NCR Reports (real production data)
    for (const row of ncrRows) {
      await db.execute(sql`
        INSERT IGNORE INTO qa_ncr_reports
          (log_id, ncr_number, aircraft_number, po_number, task_number,
           dwg_number, kit_number, part_number, reported_by, reported_date,
           description, step1_date, step1_by, mrb_engineer,
           step2_date, step2_by, disposition,
           step3_date, step3_by, written_plan, corrective_action,
           step4_date, step4_by, correction_by,
           step5_date, step5_by, qa_approval,
           step6_date, step6_by, sent_by_email, email_count, status)
        VALUES
          (${row.logId}, ${row.ncrNumber}, ${row.aircraftNumber}, ${row.poNumber ?? null},
           ${row.taskNumber}, ${row.dwgNumber ?? null}, ${row.kitNumber ?? null},
           ${row.partNumber ?? null}, ${row.reportedBy ?? null}, ${row.reportedDate ?? null},
           ${row.description ?? null}, ${row.step1Date ?? null}, ${row.step1By ?? null},
           ${row.mrbEngineer ?? null}, ${row.step2Date ?? null}, ${row.step2By ?? null},
           ${row.disposition ?? null}, ${row.step3Date ?? null}, ${row.step3By ?? null},
           ${row.writtenPlan ?? null}, ${row.correctiveAction ?? null},
           ${row.step4Date ?? null}, ${row.step4By ?? null}, ${row.correctionBy ?? null},
           ${row.step5Date ?? null}, ${row.step5By ?? null}, ${row.qaApproval ?? null},
           ${row.step6Date ?? null}, ${row.step6By ?? null},
           ${row.sentByEmail ? 1 : 0}, ${row.emailCount ?? 0}, ${row.status})
      `);
    }

    // 6. NCR Log (real production data)
    for (const row of ncrLogRows) {
      const dc = row.dateClosed instanceof Date
        ? (row.dateClosed as Date).toISOString().slice(0, 10)
        : row.dateClosed ?? null;
      await db.execute(sql`
        INSERT IGNORE INTO ncr_log
          (aircraft_number, ncr_number, generating_doc, me_planning_number,
           discrepancy, tech_closing_sig, qa_closing_sign, date_closed)
        VALUES
          (${row.aircraftNumber}, ${row.ncrNumber}, ${row.generatingDoc ?? null},
           ${row.mePlanningNumber ?? null}, ${row.discrepancy ?? null},
           ${row.techClosingSig ?? null}, ${row.qaClosingSign ?? null}, ${dc})
      `);
    }

    // 7. Rec NCR Log (real production data)
    for (const row of recNcrRows) {
      await db.execute(sql`
        INSERT IGNORE INTO rec_ncr_log
          (rec_ncr_number, po_number, kit_number, discrepancy, qa_closing_sign, date_closed)
        VALUES
          (${row.recNcrNumber}, ${row.poNumber}, ${row.kitNumber ?? null},
           ${row.discrepancy ?? null}, ${row.qaClosingSign ?? null}, ${row.dateClosed ?? null})
      `);
    }

    // 8. Receiving Inspection (real production data)
    for (const row of recInspRows) {
      const dt = row.dateTime instanceof Date
        ? (row.dateTime as Date).toISOString().slice(0, 19).replace('T', ' ')
        : row.dateTime;
      await db.execute(sql`
        INSERT IGNORE INTO receiving_inspection
          (log_id, name, stamp_number, po_number, kit_number, rec_ncr_number, status, date_time)
        VALUES
          (${row.logId}, ${row.name}, ${row.stampNumber}, ${row.poNumber},
           ${row.kitNumber ?? null}, ${row.recNcrNumber ?? null}, ${row.status}, ${dt})
      `);
    }

    // 10. Task Planning / G-Dash (real production data)
    for (const row of taskPlanningRows) {
      await db.execute(sql`
        INSERT IGNORE INTO task_planning
          (tenant_id, aircraft_number, task_number, team, actual_hours, status,
           qa_status, qa_state, rework_hours, non_rework_hours, planned_hours,
           productivity, planned_productivity, target)
        VALUES
          (${row.tenantId}, ${row.aircraftNumber}, ${row.taskNumber}, ${row.team ?? null},
           ${row.actualHours}, ${row.status}, ${row.qaStatus}, ${row.qaState ?? null},
           ${row.reworkHours}, ${row.nonReworkHours}, ${row.plannedHours},
           ${row.productivity ?? null}, ${row.plannedProductivity ?? null}, ${row.target})
      `);
    }

    // 11. Team Hours / Puls-Dash (real production data)
    for (const row of teamHoursRows) {
      await db.execute(sql`
        INSERT IGNORE INTO team_hours
          (tenant_id, team, aircraft_number, actual_hours, planned_hours)
        VALUES
          (${row.tenantId}, ${row.team}, ${row.aircraftNumber},
           ${row.actualHours}, ${row.plannedHours})
      `);
    }

    // 12. Aircraft Summary / KPI dashboard (real production data)
    for (const row of aircraftSummaryRows) {
      await db.execute(sql`
        INSERT IGNORE INTO aircraft_summary
          (tenant_id, aircraft_number, productivity_per_sn,
           ncr_count, qa_inspector, mfg_eng, mrb_eng, mfg_eng_plan,
           correction_by, qa_approval, closed_ncrs,
           inv_in_stock, inv_temp_unavailable, inv_repurchase_needed,
           inv_stock_room, inv_moved_to_shop, inv_quarantine,
           promise_delivery_date)
        VALUES
          (${row.tenantId}, ${row.aircraftNumber}, ${row.productivityPerSn ?? null},
           ${row.ncrCount}, ${row.qaInspector}, ${row.mfgEng}, ${row.mrbEng}, ${row.mfgEngPlan},
           ${row.correctionBy}, ${row.qaApproval}, ${row.closedNcrs},
           ${row.invInStock}, ${row.invTempUnavailable}, ${row.invRepurchaseNeeded},
           ${row.invStockRoom}, ${row.invMovedToShop}, ${row.invQuarantine},
           ${row.promiseDeliveryDate})
      `);
    }

    // 13. Inventory Tracker (real production data)
    for (const row of inventoryRows) {
      await db.execute(sql`
        INSERT IGNORE INTO inventory_tracker
          (aircraft_number, item_name, po_number, item_description, status, stock, kit_state)
        VALUES
          (${row.aircraftNumber}, ${row.itemName}, ${row.poNumber ?? null},
           ${row.itemDescription ?? null}, ${row.status}, ${row.stock}, ${row.kitState ?? null})
      `);
    }

    // 14. Work Order headers
    for (const row of workOrderRows) {
      await db.execute(sql`
        INSERT IGNORE INTO work_orders
          (tenant_id, order_number, customer_name, description, active)
        VALUES
          (${row.tenantId}, ${row.orderNumber}, ${row.customerName ?? null},
           ${row.description ?? null}, ${row.active ? 1 : 0})
      `);
    }

    // 9. WO Timesheets (real production data)
    for (const row of woTimesheetRows) {
      const dtIn  = row.dateTimeIn instanceof Date
        ? row.dateTimeIn.toISOString().slice(0, 19).replace('T', ' ')
        : row.dateTimeIn;
      const dtOut = row.dateTimeOut instanceof Date
        ? (row.dateTimeOut as Date).toISOString().slice(0, 19).replace('T', ' ')
        : row.dateTimeOut ?? null;
      await db.execute(sql`
        INSERT IGNORE INTO wo_timesheets
          (tenant_id, log_id, name, stamp_number, work_order, step_number,
           rework, date_time_in, date_time_out, total_hours, status)
        VALUES
          (${row.tenantId}, ${row.logId}, ${row.name}, ${row.stampNumber},
           ${row.workOrder}, ${row.stepNumber}, ${row.rework ? 1 : 0},
           ${dtIn}, ${dtOut}, ${row.totalHours ?? null}, ${row.status})
      `);
    }

    // 15. Tooling Certifications
    for (const row of toolingRows) {
      await db.execute(sql`
        INSERT IGNORE INTO tooling_certifications
          (tenant_id, tool_id, tool_name, description,
           certification_date, expiry_date, certified_by, active)
        VALUES
          (${row.tenantId}, ${row.toolId}, ${row.toolName}, ${row.description ?? null},
           ${row.certificationDate ?? null}, ${row.expiryDate ?? null},
           ${row.certifiedBy ?? null}, ${row.active ? 1 : 0})
      `);
    }

    // 16. Employee Training
    for (const row of trainingRows) {
      await db.execute(sql`
        INSERT IGNORE INTO employee_training
          (tenant_id, training_id, employee_name, badge_number, email,
           training_type, department, task_number, course_name,
           completion_date, expiry_date, instructor, active)
        VALUES
          (${row.tenantId}, ${row.trainingId}, ${row.employeeName}, ${row.badgeNumber},
           ${row.email ?? null}, ${row.trainingType}, ${row.department ?? null},
           ${row.taskNumber ?? null}, ${row.courseName ?? null},
           ${row.completionDate ?? null}, ${row.expiryDate ?? null},
           ${row.instructor ?? null}, ${row.active ? 1 : 0})
      `);
    }

    console.log('[seed-demo] Demo data seeded — aircraft(4), tasks(22), timesheets(40), qa_approvals(23), ncr_reports(4), ncr_log(6), rec_ncr(2), rec_inspection(7), task_planning(22), team_hours(67), aircraft_summary(50), inventory(17), work_orders(8), wo_timesheets(25), tooling(8), training(12). INSERT IGNORE — duplicates skipped.');
  } catch (err) {
    console.error('[seed-demo] Demo seed failed (non-fatal):', err);
  }
}
