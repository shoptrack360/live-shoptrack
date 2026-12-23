/**
 * GET /api/mro/work-orders
 * MRO WOs from wo_templates + client MRP WOs from work_orders, newest first.
 * Optional query: ?status=OPEN|PLANNING|RELEASED|CLOSED|CLIENT
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTemplates, workOrders } from '../../../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;

    // ── MRO WOs from wo_templates ─────────────────────────────────────────────
    const mroConditions = [
      eq(woTemplates.tenantId, tenant.id),
      eq(woTemplates.woType, 'mro'),
    ];
    if (statusFilter && statusFilter !== 'CLIENT') {
      mroConditions.push(eq(woTemplates.woStatus, statusFilter));
    }

    const mroRows = statusFilter === 'CLIENT' ? [] : await db
      .select({
        id:               woTemplates.id,
        woNumber:         woTemplates.woNumber,
        workOrderNumber:  woTemplates.workOrderNumber,
        woStatus:         woTemplates.woStatus,
        aircraftSN:       woTemplates.aircraftSN,
        assemblyNumber:   woTemplates.assemblyNumber,
        assemblyRevLevel: woTemplates.assemblyRevLevel,
        taskNumber:       woTemplates.taskNumber,
        woDescription:    woTemplates.woDescription,
        initiatedBy:      woTemplates.initiatedBy,
        mroManager:       woTemplates.mroManager,
        plannedDate:      woTemplates.plannedDate,
        targetCompletionDate: woTemplates.targetCompletionDate,
        estimatedHours:   woTemplates.estimatedHours,
        actualHours:      woTemplates.actualHours,
        currentStep:      woTemplates.currentStep,
        step1SignedBy:    woTemplates.step1SignedBy,
        step2SignedBy:    woTemplates.step2SignedBy,
        step3SignedBy:    woTemplates.step3SignedBy,
        step4SignedBy:    woTemplates.step4SignedBy,
        step5SignedBy:    woTemplates.step5SignedBy,
        step6SignedBy:    woTemplates.step6SignedBy,
        step7SignedBy:    woTemplates.step7SignedBy,
        qa1Result:        woTemplates.qa1Result,
        qaFinalResult:    woTemplates.qaFinalResult,
        createdAt:        woTemplates.createdAt,
      })
      .from(woTemplates)
      .where(and(...mroConditions))
      .orderBy(desc(woTemplates.createdAt));

    // ── Client MRP WOs from work_orders ──────────────────────────────────────
    const clientRows = (statusFilter && statusFilter !== 'CLIENT') ? [] : await db
      .select({
        id:          workOrders.id,
        orderNumber: workOrders.orderNumber,
        customerName: workOrders.customerName,
        description: workOrders.description,
        productLine: workOrders.productLine,
        revLevel:    workOrders.revLevel,
        active:      workOrders.active,
        createdAt:   workOrders.createdAt,
      })
      .from(workOrders)
      .where(eq(workOrders.tenantId, tenant.id))
      .orderBy(desc(workOrders.createdAt));

    // ── Normalise client rows to a common shape ───────────────────────────────
    type MroWo = typeof mroRows[number] & { _source: 'mro' };
    type ClientWo = {
      _source: 'client';
      id: number;
      woNumber: string;
      workOrderNumber: string | null;
      woStatus: string;
      aircraftSN: string | null;
      assemblyNumber: string | null;
      assemblyRevLevel: string | null;
      taskNumber: string | null;
      woDescription: string | null;
      initiatedBy: string;
      mroManager: string | null;
      plannedDate: string | null;
      targetCompletionDate: string | null;
      estimatedHours: string | null;
      actualHours: string | null;
      currentStep: number;
      step1SignedBy: string | null;
      step2SignedBy: string | null;
      step3SignedBy: string | null;
      step4SignedBy: string | null;
      step5SignedBy: string | null;
      step6SignedBy: string | null;
      step7SignedBy: string | null;
      qa1Result: string | null;
      qaFinalResult: string | null;
      createdAt: Date | null;
    };

    const normalised: (MroWo | ClientWo)[] = [
      ...mroRows.map(r => ({ ...r, _source: 'mro' as const })),
      ...clientRows.map(r => ({
        _source:          'client' as const,
        id:               r.id,
        woNumber:         r.orderNumber,
        workOrderNumber:  r.orderNumber,
        woStatus:         r.active ? 'CLIENT' : 'CLIENT-INACTIVE',
        aircraftSN:       null,
        assemblyNumber:   null,
        assemblyRevLevel: r.revLevel ?? null,
        taskNumber:       null,
        woDescription:    r.description ?? null,
        initiatedBy:      r.customerName ?? 'Client Import',
        mroManager:       null,
        plannedDate:      null,
        targetCompletionDate: null,
        estimatedHours:   null,
        actualHours:      null,
        currentStep:      0,
        step1SignedBy:    null,
        step2SignedBy:    null,
        step3SignedBy:    null,
        step4SignedBy:    null,
        step5SignedBy:    null,
        step6SignedBy:    null,
        step7SignedBy:    null,
        qa1Result:        null,
        qaFinalResult:    null,
        createdAt:        r.createdAt,
      })),
    ];

    // Sort merged list newest first
    normalised.sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

    return res.json(normalised);
  } catch (err) {
    console.error('[mro/work-orders GET]', String(err));
    return res.status(500).json({ error: 'Failed to fetch MRO work orders', message: String(err) });
  }
}
