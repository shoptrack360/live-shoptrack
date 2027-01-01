/**
 * POST /api/reports/pir-book
 * Tenant-session-gated. Returns the full PIR E-Book data for a given S/N.
 * Body: { sn: string }
 *
 * Sections returned:
 *   aircraft, productionSummary, laborRecords, woLog, ncrLog, qaApprovals,
 *   receivingInspections, receivingNcrs, qaInspections, taskPlanning,
 *   stockroomMovements, toolingCerts, employeeTraining, complianceSummary
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

// All dates in the PIR E-Book are displayed in America/Phoenix (MST, UTC-7, no DST)
// so they match the Arizona calendar day on which the work was performed.
const PHX_TZ = 'America/Phoenix';

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-US', { timeZone: PHX_TZ, year: 'numeric', month: 'short', day: 'numeric' });
}

function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString('en-US', { timeZone: PHX_TZ, year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn } = req.body as { sn?: string };
    if (!sn || !sn.trim()) {
      return res.status(400).json({ error: 'Serial number (sn) is required.' });
    }
    const snClean = sn.trim().toUpperCase();
    const tenantId = tenant.id;

    // ── 1. Aircraft Identity ───────────────────────────────────────────────────
    const aircraftRows = await db.execute(sql`
      SELECT serial_number, model, product_line, promise_delivery_date, delivery_date, active, created_at
      FROM aircraft
      WHERE tenant_id = ${tenantId} AND serial_number = ${snClean}
      LIMIT 1
    `);
    const rawAircraft = ((aircraftRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;
    if (!rawAircraft.length) {
      return res.status(404).json({ error: `Serial number ${snClean} not found.` });
    }
    const ac = rawAircraft[0];

    // ── 2. Task Timesheets (labor records) ────────────────────────────────────
    const tsRows = await db.execute(sql`
      SELECT id, name, stamp_number, aircraft_number, task_number, work_order,
             task_rev_level, rework, date_time_in, date_time_out, total_hours, status, qa_status, ncr_number
      FROM task_timesheets
      WHERE tenant_id = ${tenantId}
        AND TRIM(REPLACE(aircraft_number, 'S/N ', '')) = ${snClean}
      ORDER BY date_time_in ASC
    `);
    const laborRows = ((tsRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 3. WO Tracker ─────────────────────────────────────────────────────────
    const woRows = await db.execute(sql`
      SELECT id, name, stamp_number, work_order_number, aircraft_sn, step_number,
             rework, date_time_in, date_time_out, total_hours, status, qa_status
      FROM wo_tracker
      WHERE tenant_id = ${tenantId} AND aircraft_sn = ${snClean}
      ORDER BY date_time_in ASC
    `);
    const woLog = ((woRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 4. NCR Workflow (closed only) ─────────────────────────────────────────
    const ncrRows = await db.execute(sql`
      SELECT id, ncr_number, ncr_origin, task_number, work_order, nc_description, nc_type, severity,
             initiated_by, step1_signed_by, step1_signed_at,
             step2_signed_by, step2_signed_at, disposition, disposition_notes,
             root_cause_category, root_cause_description,
             step3_signed_by, step3_signed_at, corrective_action, responsible_party, due_date,
             step4_signed_by, step4_signed_at, tech_stamp,
             step5_signed_by, step5_signed_at, qa_approval_stamp,
             step6_signed_by, step6_signed_at, ncr_status, current_step, created_at
      FROM ncr_workflow
      WHERE tenant_id = ${tenantId}
        AND aircraft_sn = ${snClean}
        AND step6_signed_at IS NOT NULL
      ORDER BY created_at ASC
    `);
    const ncrLog = ((ncrRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 5. QA Task Approvals ──────────────────────────────────────────────────
    const qaRows = await db.execute(sql`
      SELECT name, stamp_number, aircraft_number, task_number, ncr_number, status, date_time
      FROM qa_task_approvals
      WHERE tenant_id = ${tenantId}
        AND TRIM(REPLACE(aircraft_number, 'S/N ', '')) = ${snClean}
      ORDER BY date_time ASC
    `);
    const qaApprovals = ((qaRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 6. Receiving NCRs ─────────────────────────────────────────────────────
    const recNcrRows = await db.execute(sql`
      SELECT id, rec_ncr_number, po_number, kit_number, part_number, part_description,
             nc_type, severity, disposition, root_cause_category,
             initiated_by, step1_signed_by, step1_signed_at,
             step2_signed_by, step2_signed_at,
             step3_signed_by, step3_signed_at,
             step4_signed_by, step4_signed_at,
             step5_signed_by, step5_signed_at,
             step6_signed_by, step6_signed_at,
             ncr_status, created_at
      FROM rec_ncr_forms
      WHERE tenant_id = ${tenantId}
        AND serial_number = ${snClean}
      ORDER BY created_at ASC
    `);
    const receivingNcrs = ((recNcrRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 7. QA Inspections (formal inspection records, scoped to this S/N) ──────
    const qaInspRows = await db.execute(sql`
      SELECT inspection_id, inspector_name, inspector_stamp, inspection_type,
             aircraft_sn, task_number, work_order_number, step_number,
             result, notes, created_at
      FROM qa_inspections
      WHERE tenant_id = ${tenantId}
        AND aircraft_sn = ${snClean}
      ORDER BY created_at ASC
    `);
    const qaInspections = ((qaInspRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 8. Task Planning ──────────────────────────────────────────────────────
    const taskPlanRows = await db.execute(sql`
      SELECT task_number, aircraft_number, team, planned_hours,
             rev_level, target, planned_productivity, product_line, estimated_hours
      FROM task_planning
      WHERE tenant_id = ${tenantId}
        AND (
          aircraft_number = ${snClean}
          OR aircraft_number = ${'S/N ' + snClean}
          OR task_number IN (
            SELECT DISTINCT task_number FROM task_timesheets
            WHERE tenant_id = ${tenantId}
              AND TRIM(REPLACE(aircraft_number, 'S/N ', '')) = ${snClean}
          )
        )
      ORDER BY task_number ASC
    `);
    const taskPlanning = ((taskPlanRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 9. Stockroom Movements (filtered by WO numbers linked to this S/N) ────
    // Build WO number list from wo_tracker results already fetched above
    const woNumbers = [...new Set(woLog.map(r => String(r.work_order_number ?? '')).filter(Boolean))];
    const taskNumbers = [...new Set(laborRows.map(r => String(r.task_number ?? '')).filter(Boolean))];

    let stockroomMovements: Array<Record<string, unknown>> = [];
    if (woNumbers.length > 0 || taskNumbers.length > 0) {
      // Fetch all movements for tenant, then filter in application code to avoid nested subquery issues
      const stockRows = await db.execute(sql`
        SELECT sm.id, sm.movement_type, sm.part_number, sm.kit_number, sm.quantity,
               sm.performed_by, sm.reference_wo, sm.reference_task, sm.reference_ac_sn,
               sm.notes, sm.created_at,
               si.part_description AS item_description
        FROM stockroom_movements sm
        LEFT JOIN stockroom_inventory si
          ON si.tenant_id = sm.tenant_id
          AND (
            (sm.part_number IS NOT NULL AND si.part_number = sm.part_number)
            OR (sm.kit_number IS NOT NULL AND si.kit_number = sm.kit_number)
          )
        WHERE sm.tenant_id = ${tenantId}
        ORDER BY sm.created_at ASC
        LIMIT 5000
      `);
      const allMovements = ((stockRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;
      const woSet = new Set(woNumbers);
      const taskSet = new Set(taskNumbers);
      stockroomMovements = allMovements.filter(r =>
        woSet.has(String(r.reference_wo ?? '')) ||
        taskSet.has(String(r.reference_task ?? ''))
      );
    }

    // ── 10. Tooling Certifications (tenant-wide — tools used during production) ─
    const allTooling = await db.execute(sql`
      SELECT tool_id, tool_name, certification_date, expiry_date, certified_by, created_at
      FROM tooling_certifications
      WHERE tenant_id = ${tenantId}
      ORDER BY certification_date DESC
      LIMIT 500
    `);
    const toolingCerts = ((allTooling as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 11. Employee Training (for techs who worked this S/N) ─────────────────
    // Fetch all training for tenant, filter by tech name in application code to avoid
    // SQL injection risk with dynamic IN clauses containing user-supplied names.
    const techNames = [...new Set(laborRows.map(r => String(r.name ?? '')).filter(Boolean))];
    let employeeTraining: Array<Record<string, unknown>> = [];
    if (techNames.length > 0) {
      const allTrainingRows = await db.execute(sql`
        SELECT training_id, employee_name, badge_number, training_type,
               task_number, course_name, completion_date, expiry_date,
               instructor, department, created_at
        FROM employee_training
        WHERE tenant_id = ${tenantId}
        ORDER BY completion_date DESC
        LIMIT 2000
      `);
      const allTraining = ((allTrainingRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;
      const techNameSet = new Set(techNames.map(n => n.toLowerCase()));
      employeeTraining = allTraining.filter(r =>
        techNameSet.has(String(r.employee_name ?? '').toLowerCase())
      );
    }

    // ── 12. Receiving Inspection (linked via rec_ncr po_number or stockroom kit) ─
    const recNcrPoNumbers = [...new Set(receivingNcrs.map(r => String(r.po_number ?? '')).filter(s => s && s !== '—'))];
    let receivingInspections: Array<Record<string, unknown>> = [];
    if (recNcrPoNumbers.length > 0) {
      const recInspRows = await db.execute(sql`
        SELECT id, po_number, kit_number, NULL AS part_number, NULL AS part_description, quantity,
               NULL AS vendor, name AS received_by, date_time AS received_at, status AS inspection_result, name AS inspector_name,
               stamp_number AS inspector_stamp, NULL AS notes, created_at
        FROM receiving_inspection
        WHERE tenant_id = ${tenantId}
          AND po_number IN (${sql.raw(recNcrPoNumbers.map(p => `'${p.replace(/'/g, "''")}`).join(','))})
        ORDER BY created_at ASC
      `);
      receivingInspections = ((recInspRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;
    }

    // ── 13. Production Summary ────────────────────────────────────────────────
    const totalHours = laborRows.reduce((sum, r) => sum + (parseFloat(String(r.total_hours ?? 0)) || 0), 0);
    const reworkHours = laborRows.filter(r => r.rework).reduce((sum, r) => sum + (parseFloat(String(r.total_hours ?? 0)) || 0), 0);
    const reworkCount = laborRows.filter(r => r.rework).length;
    const completedTasks = laborRows.filter(r => r.status === 'COMPLETE').length;
    const totalEntries = laborRows.length;
    const uniqueTasks = new Set(laborRows.map(r => String(r.task_number))).size;
    const uniqueTechs = new Set(laborRows.map(r => String(r.name))).size;
    const qaApproved = qaApprovals.filter(r => r.status === 'Approved').length;
    const qaRework = qaApprovals.filter(r => r.status === 'Rework').length;
    const firstPassYield = qaApprovals.length > 0 ? Math.round((qaApproved / qaApprovals.length) * 100) : null;
    const openNcrs = ncrLog.filter(r => r.ncr_status !== 'CLOSED').length;
    const openRecNcrs = receivingNcrs.filter(r => r.ncr_status !== 'CLOSED').length;
    const partsIssued = stockroomMovements.filter(r => r.movement_type === 'ISSUE').length;

    // ── 14. Format for response ───────────────────────────────────────────────
    const formattedLabor = laborRows.map(r => ({
      name: r.name,
      stampNumber: r.stamp_number,
      taskNumber: r.task_number,
      workOrder: r.work_order ?? '—',
      rework: !!r.rework,
      dateTimeIn: fmtDateTime(r.date_time_in as string),
      dateTimeOut: fmtDateTime(r.date_time_out as string),
      totalHours: r.total_hours ? parseFloat(String(r.total_hours)).toFixed(2) : '—',
      status: r.status,
      qaStatus: r.qa_status,
      ncrNumber: r.ncr_number ?? null,
    }));

    const formattedWo = woLog.map(r => ({
      name: r.name,
      stampNumber: r.stamp_number,
      workOrderNumber: r.work_order_number,
      stepNumber: r.step_number,
      rework: !!r.rework,
      dateTimeIn: fmtDateTime(r.date_time_in as string),
      dateTimeOut: fmtDateTime(r.date_time_out as string),
      totalHours: r.total_hours ? parseFloat(String(r.total_hours)).toFixed(4) : '—',
      status: r.status,
      qaStatus: r.qa_status,
    }));

    const formattedNcr = ncrLog.map(r => ({
      ncrNumber: r.ncr_number,
      ncrOrigin: r.ncr_origin ?? 'aircraft_work',
      taskNumber: r.task_number ?? '—',
      workOrder: r.work_order ?? '—',
      ncDescription: r.nc_description ?? '—',
      ncType: r.nc_type ?? '—',
      severity: r.severity ?? '—',
      initiatedBy: r.initiated_by,
      step1SignedBy: r.step1_signed_by ?? '—',
      step1SignedAt: fmtDateTime(r.step1_signed_at as string),
      step2SignedBy: r.step2_signed_by ?? '—',
      step2SignedAt: fmtDateTime(r.step2_signed_at as string),
      disposition: r.disposition ?? '—',
      dispositionNotes: r.disposition_notes ?? '—',
      rootCauseCategory: r.root_cause_category ?? '—',
      rootCauseDescription: r.root_cause_description ?? '—',
      step3SignedBy: r.step3_signed_by ?? '—',
      step3SignedAt: fmtDateTime(r.step3_signed_at as string),
      correctiveAction: r.corrective_action ?? '—',
      responsibleParty: r.responsible_party ?? '—',
      dueDate: r.due_date ?? '—',
      step4SignedBy: r.step4_signed_by ?? '—',
      step4SignedAt: fmtDateTime(r.step4_signed_at as string),
      techStamp: r.tech_stamp ?? '—',
      step5SignedBy: r.step5_signed_by ?? '—',
      step5SignedAt: fmtDateTime(r.step5_signed_at as string),
      qaApprovalStamp: r.qa_approval_stamp ?? '—',
      step6SignedBy: r.step6_signed_by ?? '—',
      step6SignedAt: fmtDateTime(r.step6_signed_at as string),
      ncrStatus: r.ncr_status,
      createdAt: fmtDate(r.created_at as string),
    }));

    const formattedQa = qaApprovals.map(r => ({
      name: r.name,
      stampNumber: r.stamp_number,
      taskNumber: r.task_number,
      ncrNumber: r.ncr_number ?? null,
      status: r.status,
      dateTime: fmtDateTime(r.date_time as string),
    }));

    const formattedRecInsp = receivingInspections.map(r => ({
      poNumber: r.po_number ?? '—',
      kitNumber: r.kit_number ?? '—',
      partNumber: r.part_number ?? '—',
      partDescription: r.part_description ?? '—',
      quantity: r.quantity ?? '—',
      vendor: r.vendor ?? '—',
      receivedBy: r.received_by ?? '—',
      receivedAt: fmtDateTime(r.received_at as string),
      inspectionResult: r.inspection_result ?? '—',
      inspectorName: r.inspector_name ?? '—',
      inspectorStamp: r.inspector_stamp ?? '—',
      notes: r.notes ?? '—',
      createdAt: fmtDate(r.created_at as string),
    }));

    const formattedRecNcr = receivingNcrs.map(r => ({
      recNcrNumber: r.rec_ncr_number,
      poNumber: r.po_number ?? '—',
      kitNumber: r.kit_number ?? '—',
      partNumber: r.part_number ?? '—',
      partDescription: r.part_description ?? '—',
      ncType: r.nc_type ?? '—',
      severity: r.severity ?? '—',
      disposition: r.disposition ?? '—',
      rootCauseCategory: r.root_cause_category ?? '—',
      initiatedBy: r.initiated_by ?? '—',
      step1SignedBy: r.step1_signed_by ?? '—',
      step1SignedAt: fmtDateTime(r.step1_signed_at as string),
      step6SignedBy: r.step6_signed_by ?? '—',
      step6SignedAt: fmtDateTime(r.step6_signed_at as string),
      ncrStatus: r.ncr_status ?? '—',
      createdAt: fmtDate(r.created_at as string),
    }));

    const formattedQaInsp = qaInspections.map(r => ({
      inspectionId: r.inspection_id ?? '—',
      inspectorName: r.inspector_name ?? '—',
      inspectorStamp: r.inspector_stamp ?? '—',
      inspectionType: r.inspection_type ?? '—',
      taskNumber: r.task_number ?? '—',
      workOrderNumber: r.work_order_number ?? '—',
      stepNumber: r.step_number ?? '—',
      result: r.result ?? '—',
      notes: r.notes ?? '—',
      createdAt: fmtDateTime(r.created_at as string),
    }));

    const formattedTaskPlan = taskPlanning.map(r => ({
      taskNumber: r.task_number ?? '—',
      aircraftNumber: r.aircraft_number ?? '—',
      team: r.team ?? '—',
      plannedHours: r.planned_hours ?? '—',
      revLevel: r.rev_level ?? '—',
      target: r.target ?? '—',
      estimatedHours: r.estimated_hours ?? '—',
    }));

    const formattedStockroom = stockroomMovements.map(r => ({
      movementType: r.movement_type ?? '—',
      partNumber: r.part_number ?? '—',
      kitNumber: r.kit_number ?? '—',
      itemDescription: r.item_description ?? '—',
      quantity: String(r.quantity ?? '—'),
      performedBy: r.performed_by ?? '—',
      referenceWo: r.reference_wo ?? '—',
      referenceTask: r.reference_task ?? '—',
      notes: r.notes ?? '—',
      createdAt: fmtDateTime(r.created_at as string),
    }));

    const formattedTooling = toolingCerts.map(r => ({
      toolId: r.tool_id ?? '—',
      toolName: r.tool_name ?? '—',
      certificationDate: fmtDate(r.certification_date as string),
      expiryDate: fmtDate(r.expiry_date as string),
      certifiedBy: r.certified_by ?? '—',
    }));

    const formattedTraining = employeeTraining.map(r => ({
      trainingId: r.training_id ?? '—',
      employeeName: r.employee_name ?? '—',
      badgeNumber: r.badge_number ?? '—',
      trainingType: r.training_type ?? '—',
      taskNumber: r.task_number ?? '—',
      courseName: r.course_name ?? '—',
      completionDate: fmtDate(r.completion_date as string),
      expiryDate: fmtDate(r.expiry_date as string),
      instructor: r.instructor ?? '—',
      department: r.department ?? '—',
    }));

    return res.json({
      generatedAt: new Date().toISOString(),
      aircraft: {
        serialNumber: ac.serial_number,
        model: ac.model ?? '—',
        productLine: ac.product_line ?? '—',
        promiseDeliveryDate: fmtDate(ac.promise_delivery_date as string),
        deliveryDate: fmtDate(ac.delivery_date as string),
        active: !!ac.active,
        createdAt: fmtDate(ac.created_at as string),
      },
      productionSummary: {
        totalLaborEntries: totalEntries,
        completedEntries: completedTasks,
        uniqueTasks,
        uniqueTechs,
        totalHours: totalHours.toFixed(2),
        reworkHours: reworkHours.toFixed(2),
        reworkCount,
        woEntries: woLog.length,
        ncrCount: ncrLog.length,
        openNcrs,
        recNcrCount: receivingNcrs.length,
        openRecNcrs,
        qaApprovals: qaApprovals.length,
        qaApproved,
        qaRework,
        firstPassYield,
        receivingInspections: receivingInspections.length,
        partsIssued,
        toolingCerts: toolingCerts.length,
        trainingRecords: employeeTraining.length,
      },
      laborRecords: formattedLabor,
      woLog: formattedWo,
      ncrLog: formattedNcr,
      qaApprovals: formattedQa,
      receivingInspections: formattedRecInsp,
      receivingNcrs: formattedRecNcr,
      qaInspections: formattedQaInsp,
      taskPlanning: formattedTaskPlan,
      stockroomMovements: formattedStockroom,
      toolingCerts: formattedTooling,
      employeeTraining: formattedTraining,
      complianceSummary: {
        totalHours: totalHours.toFixed(2),
        reworkHours: reworkHours.toFixed(2),
        reworkPct: totalHours > 0 ? ((reworkHours / totalHours) * 100).toFixed(1) : '0.0',
        openNcrs,
        closedNcrs: ncrLog.length,
        openRecNcrs,
        closedRecNcrs: receivingNcrs.filter(r => r.ncr_status === 'CLOSED').length,
        firstPassYield: firstPassYield !== null ? `${firstPassYield}%` : 'N/A',
        qaApproved,
        qaRework,
        partsIssued,
        toolingCerts: toolingCerts.length,
        trainingRecords: employeeTraining.length,
      },
    });
  } catch (err) {
    console.error('[POST /api/reports/pir-book]', err);
    return res.status(500).json({ error: 'Failed to generate PIR E-Book.', detail: String(err) });
  }
}
