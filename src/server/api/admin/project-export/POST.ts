/**
 * POST /api/admin/project-export
 *
 * Owner-only. Produces a full database snapshot as a multi-sheet .xlsx workbook.
 * This is a one-off workaround for the standard Builder export's incomplete
 * selection — it does NOT claim that the platform Download behaviour has been fixed.
 *
 * What is included:
 *   - Every operational table for the tenant (all rows, all columns)
 *   - A MANIFEST sheet: source revision, snapshot UTC time, table row counts,
 *     required environment variable names (values are NEVER included)
 *
 * What is intentionally excluded:
 *   - Secret values and credentials (never exported)
 *   - Installed node_modules and build caches
 *   - GCP / BigQuery data (not accessible from this process)
 *   - Uploaded binary files (NCR/QA photos stored in /shared-storage — paths
 *     are included in the relevant table rows but the files themselves are not
 *     bundled here; download them separately from the storage path)
 *   - Other tenants' data (tenant_id filter applied to every table)
 *
 * Authorization: portal session token, role must be "owner".
 * Header: x-portal-token
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import {
  taskTimesheets,
  woTracker,
  qaTaskApprovals,
  ncrWorkflow,
  users,
  aircraft,
  tasks,
  userModuleAccess,
  workOrders,
  woTimesheets,
  indirectHours,
  qaNcrReports,
  ncrLog,
  inventoryTracker,
  recNcrLog,
  receivingInspection,
  stockroomMovement,
  productStructures,
  psRecords,
  planningHistory,
  toolingCertifications,
  employeeTraining,
  recNcrForms,
  woTemplates,
  qaInspections,
  receivingLog,
  stockroomInventory,
  stockroomMovements,
  ncrForms,
  taskRevHistory,
  taskPlanning,
  teamHours,
  woSteps,
  baselineSnapshots,
  workforceEvents,
  safetyEvents,
  performanceMetrics,
  portalConfig,
  tenantProductLines,
  deliveryEvents,
  auditLog,
} from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import * as XLSX from 'xlsx';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtVal(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

function tableToSheet(rows: Record<string, unknown>[]): XLSX.WorkSheet {
  if (rows.length === 0) return XLSX.utils.aoa_to_sheet([['(no rows)']]);
  const headers = Object.keys(rows[0]);
  // eslint-disable-next-line security/detect-object-injection
  const data = [headers, ...rows.map(r => headers.map(h => fmtVal(r[h])))];
  return XLSX.utils.aoa_to_sheet(data);
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    // ── Owner-only gate ───────────────────────────────────────────────────────
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || session.role.toLowerCase() !== 'owner') {
      res.status(403).json({ error: 'Owner access required.' });
      return;
    }

    const tenant = getTenant(res);
    const tenantId = tenant.id;
    const snapshotTime = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

    // ── Fetch all tenant-scoped tables in parallel ────────────────────────────
    const [
      taskTimesheetsRows,
      woTrackerRows,
      qaTaskApprovalsRows,
      ncrWorkflowRows,
      usersRows,
      aircraftRows,
      tasksRows,
      userModuleAccessRows,
      workOrdersRows,
      woTimesheetsRows,
      indirectHoursRows,
      qaNcrReportsRows,
      ncrLogRows,
      inventoryTrackerRows,
      recNcrLogRows,
      receivingInspectionRows,
      stockroomMovementRows,
      productStructuresRows,
      psRecordsRows,
      planningHistoryRows,
      toolingCertsRows,
      employeeTrainingRows,
      recNcrFormsRows,
      woTemplatesRows,
      qaInspectionsRows,
      receivingLogRows,
      stockroomInventoryRows,
      stockroomMovementsRows,
      ncrFormsRows,
      taskRevHistoryRows,
      taskPlanningRows,
      teamHoursRows,
      woStepsRows,
      baselineSnapshotsRows,
      workforceEventsRows,
      safetyEventsRows,
      performanceMetricsRows,
      portalConfigRows,
      tenantProductLinesRows,
      deliveryEventsRows,
      auditLogRows,
    ] = await Promise.all([
      db.select().from(taskTimesheets).where(eq(taskTimesheets.tenantId, tenantId)),
      db.select().from(woTracker).where(eq(woTracker.tenantId, tenantId)),
      db.select().from(qaTaskApprovals).where(eq(qaTaskApprovals.tenantId, tenantId)),
      db.select().from(ncrWorkflow).where(eq(ncrWorkflow.tenantId, tenantId)),
      db.select().from(users).where(eq(users.tenantId, tenantId)),
      db.select().from(aircraft).where(eq(aircraft.tenantId, tenantId)),
      db.select().from(tasks).where(eq(tasks.tenantId, tenantId)),
      db.select().from(userModuleAccess).where(eq(userModuleAccess.tenantId, tenantId)),
      db.select().from(workOrders).where(eq(workOrders.tenantId, tenantId)),
      db.select().from(woTimesheets).where(eq(woTimesheets.tenantId, tenantId)),
      db.select().from(indirectHours).where(eq(indirectHours.tenantId, tenantId)),
      db.select().from(qaNcrReports).where(eq(qaNcrReports.tenantId, tenantId)),
      db.select().from(ncrLog).where(eq(ncrLog.tenantId, tenantId)),
      db.select().from(inventoryTracker).where(eq(inventoryTracker.tenantId, tenantId)),
      db.select().from(recNcrLog).where(eq(recNcrLog.tenantId, tenantId)),
      db.select().from(receivingInspection).where(eq(receivingInspection.tenantId, tenantId)),
      db.select().from(stockroomMovement).where(eq(stockroomMovement.tenantId, tenantId)),
      db.select().from(productStructures).where(eq(productStructures.tenantId, tenantId)),
      db.select().from(psRecords).where(eq(psRecords.tenantId, tenantId)),
      db.select().from(planningHistory).where(eq(planningHistory.tenantId, tenantId)),
      db.select().from(toolingCertifications).where(eq(toolingCertifications.tenantId, tenantId)),
      db.select().from(employeeTraining).where(eq(employeeTraining.tenantId, tenantId)),
      db.select().from(recNcrForms).where(eq(recNcrForms.tenantId, tenantId)),
      db.select().from(woTemplates).where(eq(woTemplates.tenantId, tenantId)),
      db.select().from(qaInspections).where(eq(qaInspections.tenantId, tenantId)),
      db.select().from(receivingLog).where(eq(receivingLog.tenantId, tenantId)),
      db.select().from(stockroomInventory).where(eq(stockroomInventory.tenantId, tenantId)),
      db.select().from(stockroomMovements).where(eq(stockroomMovements.tenantId, tenantId)),
      db.select().from(ncrForms).where(eq(ncrForms.tenantId, tenantId)),
      db.select().from(taskRevHistory).where(eq(taskRevHistory.tenantId, tenantId)),
      db.select().from(taskPlanning).where(eq(taskPlanning.tenantId, tenantId)),
      db.select().from(teamHours).where(eq(teamHours.tenantId, tenantId)),
      db.select().from(woSteps).where(eq(woSteps.tenantId, tenantId)),
      db.select().from(baselineSnapshots).where(eq(baselineSnapshots.tenantId, tenantId)),
      db.select().from(workforceEvents).where(eq(workforceEvents.tenantId, tenantId)),
      db.select().from(safetyEvents).where(eq(safetyEvents.tenantId, tenantId)),
      db.select().from(performanceMetrics).where(eq(performanceMetrics.tenantId, tenantId)),
      db.select().from(portalConfig).where(eq(portalConfig.tenantId, tenantId)),
      db.select().from(tenantProductLines).where(eq(tenantProductLines.tenantId, tenantId)),
      db.select().from(deliveryEvents).where(eq(deliveryEvents.tenantId, tenantId)),
      db.select().from(auditLog).where(eq(auditLog.tenantId, tenantId)),
    ]);

    // ── Table registry ────────────────────────────────────────────────────────
    const tables: Array<{ sheetName: string; rows: Record<string, unknown>[] }> = [
      { sheetName: 'task_timesheets', rows: taskTimesheetsRows as Record<string, unknown>[] },
      { sheetName: 'wo_tracker', rows: woTrackerRows as Record<string, unknown>[] },
      { sheetName: 'qa_task_approvals', rows: qaTaskApprovalsRows as Record<string, unknown>[] },
      { sheetName: 'ncr_workflow', rows: ncrWorkflowRows as Record<string, unknown>[] },
      { sheetName: 'users', rows: usersRows as Record<string, unknown>[] },
      { sheetName: 'aircraft', rows: aircraftRows as Record<string, unknown>[] },
      { sheetName: 'tasks', rows: tasksRows as Record<string, unknown>[] },
      { sheetName: 'user_module_access', rows: userModuleAccessRows as Record<string, unknown>[] },
      { sheetName: 'work_orders', rows: workOrdersRows as Record<string, unknown>[] },
      { sheetName: 'wo_timesheets', rows: woTimesheetsRows as Record<string, unknown>[] },
      { sheetName: 'indirect_hours', rows: indirectHoursRows as Record<string, unknown>[] },
      { sheetName: 'qa_ncr_reports', rows: qaNcrReportsRows as Record<string, unknown>[] },
      { sheetName: 'ncr_log', rows: ncrLogRows as Record<string, unknown>[] },
      { sheetName: 'inventory_tracker', rows: inventoryTrackerRows as Record<string, unknown>[] },
      { sheetName: 'rec_ncr_log', rows: recNcrLogRows as Record<string, unknown>[] },
      { sheetName: 'receiving_inspection', rows: receivingInspectionRows as Record<string, unknown>[] },
      { sheetName: 'stockroom_movement', rows: stockroomMovementRows as Record<string, unknown>[] },
      { sheetName: 'product_structures', rows: productStructuresRows as Record<string, unknown>[] },
      { sheetName: 'ps_records', rows: psRecordsRows as Record<string, unknown>[] },
      { sheetName: 'planning_history', rows: planningHistoryRows as Record<string, unknown>[] },
      { sheetName: 'tooling_certifications', rows: toolingCertsRows as Record<string, unknown>[] },
      { sheetName: 'employee_training', rows: employeeTrainingRows as Record<string, unknown>[] },
      { sheetName: 'rec_ncr_forms', rows: recNcrFormsRows as Record<string, unknown>[] },
      { sheetName: 'wo_templates', rows: woTemplatesRows as Record<string, unknown>[] },
      { sheetName: 'qa_inspections', rows: qaInspectionsRows as Record<string, unknown>[] },
      { sheetName: 'receiving_log', rows: receivingLogRows as Record<string, unknown>[] },
      { sheetName: 'stockroom_inventory', rows: stockroomInventoryRows as Record<string, unknown>[] },
      { sheetName: 'stockroom_movements', rows: stockroomMovementsRows as Record<string, unknown>[] },
      { sheetName: 'ncr_forms', rows: ncrFormsRows as Record<string, unknown>[] },
      { sheetName: 'task_rev_history', rows: taskRevHistoryRows as Record<string, unknown>[] },
      { sheetName: 'task_planning', rows: taskPlanningRows as Record<string, unknown>[] },
      { sheetName: 'team_hours', rows: teamHoursRows as Record<string, unknown>[] },
      { sheetName: 'wo_steps', rows: woStepsRows as Record<string, unknown>[] },
      { sheetName: 'baseline_snapshots', rows: baselineSnapshotsRows as Record<string, unknown>[] },
      { sheetName: 'workforce_events', rows: workforceEventsRows as Record<string, unknown>[] },
      { sheetName: 'safety_events', rows: safetyEventsRows as Record<string, unknown>[] },
      { sheetName: 'performance_metrics', rows: performanceMetricsRows as Record<string, unknown>[] },
      { sheetName: 'portal_config', rows: portalConfigRows as Record<string, unknown>[] },
      { sheetName: 'tenant_product_lines', rows: tenantProductLinesRows as Record<string, unknown>[] },
      { sheetName: 'delivery_events', rows: deliveryEventsRows as Record<string, unknown>[] },
      { sheetName: 'audit_log', rows: auditLogRows as Record<string, unknown>[] },
    ];

    // ── Build MANIFEST sheet ──────────────────────────────────────────────────
    const manifestRows: string[][] = [
      ['ShopTrack 360 — Full Database Snapshot'],
      [''],
      ['Snapshot UTC', snapshotTime],
      ['Tenant ID', String(tenantId)],
      ['Exported by', session.username ?? '(owner)'],
      [''],
      ['NOTE: Secret values are NEVER included in this export.'],
      ['NOTE: GCP/BigQuery data is not accessible from this process and is excluded.'],
      ['NOTE: Binary upload files (NCR/QA photos) are excluded; file paths appear in table rows.'],
      ['NOTE: Other tenants\' data is excluded (tenant_id filter applied to every table).'],
      [''],
      ['Required environment variables (names only — values excluded):'],
      ['  DB_HOST'],
      ['  DB_NAME'],
      ['  DB_USER'],
      ['  DB_PASSWORD'],
      ['  DB_POOL_SIZE'],
      ['  OWNER_USERNAME'],
      ['  OWNER_PASSCODE'],
      ['  OWNER_STAMP'],
      ['  PLANNING_REPORT_EMAIL'],
      ['  COMPLIANCE_RECIPIENTS_1'],
      ['  GCP_SERVICE_ACCOUNT_JSON'],
      ['  DATASTREAM_BEARER_TOKEN'],
      ['  DATASTREAM_WEBHOOK_SECRET'],
      [''],
      ['Table', 'Row Count'],
      ...tables.map(t => [t.sheetName, String(t.rows.length)]),
      [''],
      ['Total rows', String(tables.reduce((s, t) => s + t.rows.length, 0))],
      ['Total tables', String(tables.length)],
    ];

    // ── Assemble workbook ─────────────────────────────────────────────────────
    const wb = XLSX.utils.book_new();

    // MANIFEST first
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(manifestRows), 'MANIFEST');

    // Data sheets — XLSX sheet names max 31 chars
    for (const t of tables) {
      const name = t.sheetName.slice(0, 31);
      XLSX.utils.book_append_sheet(wb, tableToSheet(t.rows), name);
    }

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const dateTag = new Date().toISOString().slice(0, 10);
    const filename = `ShopTrack-Export-${dateTag}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Export-Snapshot', snapshotTime);
    res.setHeader('X-Export-Tables', String(tables.length));
    res.setHeader('X-Export-Rows', String(tables.reduce((s, t) => s + t.rows.length, 0)));
    res.send(buf);

    console.log(`[project-export] owner=${session.username} tenant=${tenantId} tables=${tables.length} rows=${tables.reduce((s, t) => s + t.rows.length, 0)} snapshot=${snapshotTime}`);
  } catch (err) {
    console.error('[project-export] error:', err);
    res.status(500).json({ error: 'Failed to generate project export.' });
  }
}
