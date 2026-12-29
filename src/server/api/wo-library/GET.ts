import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { woTemplates, workOrders } from '../../db/schema.js';
import { eq, and, inArray, desc } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

/**
 * GET /api/wo-library
 * Returns all WOs for the read-only WO Library from two sources:
 *   1. wo_templates — 360-built WOs with status RELEASED or CLOSED
 *   2. work_orders  — bulk-imported WOs (MRP/client numbers)
 * Both sets are merged and sorted by createdAt descending.
 * Each row carries a "source" field: "template" | "import"
 * Accessible to all authenticated roles — no role gate.
 */
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── 1. 360-built WOs from wo_templates ────────────────────────────────────
    const templateRows = await db
      .select({
        id:               woTemplates.id,
        woNumber:         woTemplates.woNumber,
        woType:           woTemplates.woType,
        woStatus:         woTemplates.woStatus,
        aircraftSN:       woTemplates.aircraftSN,
        assemblyNumber:   woTemplates.assemblyNumber,
        woDescription:    woTemplates.woDescription,
        initiatedBy:      woTemplates.initiatedBy,
        plannedDate:      woTemplates.plannedDate,
        targetCompletionDate: woTemplates.targetCompletionDate,
        estimatedHours:   woTemplates.estimatedHours,
        step1SignedBy:    woTemplates.step1SignedBy,
        step2SignedBy:    woTemplates.step2SignedBy,
        step3SignedBy:    woTemplates.step3SignedBy,
        step6SignedBy:    woTemplates.step6SignedBy,
        step7SignedBy:    woTemplates.step7SignedBy,
        createdAt:        woTemplates.createdAt,
      })
      .from(woTemplates)
      .where(
        and(
          eq(woTemplates.tenantId, tenant.id),
          inArray(woTemplates.woStatus, ['RELEASED', 'CLOSED']),
        ),
      )
      .orderBy(desc(woTemplates.createdAt));

    // ── 2. Bulk-imported WOs from work_orders ─────────────────────────────────
    const importRows = await db
      .select({
        id:          workOrders.id,
        orderNumber: workOrders.orderNumber,
        productLine: workOrders.productLine,
        revLevel:    workOrders.revLevel,
        description: workOrders.description,
        customerName: workOrders.customerName,
        createdAt:   workOrders.createdAt,
      })
      .from(workOrders)
      .where(eq(workOrders.tenantId, tenant.id))
      .orderBy(desc(workOrders.createdAt));

    // ── 3. Normalize to a common shape ────────────────────────────────────────
    type WoLibraryRow = {
      source:       'template' | 'import';
      id:           number;
      woNumber:     string;
      woType:       string | null;
      woStatus:     string | null;
      aircraftSN:   string | null;
      productLine:  string | null;
      revLevel:     string | null;
      woDescription: string | null;
      initiatedBy:  string | null;
      createdAt:    Date | null;
    };

    const normalized: WoLibraryRow[] = [
      ...templateRows.map(r => ({
        source:       'template' as const,
        id:           r.id,
        woNumber:     r.woNumber,
        woType:       r.woType ?? null,
        woStatus:     r.woStatus ?? null,
        aircraftSN:   r.aircraftSN ?? null,
        productLine:  null,
        revLevel:     null,
        woDescription: r.woDescription ?? null,
        initiatedBy:  r.initiatedBy ?? null,
        createdAt:    r.createdAt ?? null,
      })),
      ...importRows.map(r => ({
        source:       'import' as const,
        id:           r.id,
        woNumber:     r.orderNumber,
        woType:       null,
        woStatus:     null,
        aircraftSN:   null,
        productLine:  r.productLine ?? null,
        revLevel:     r.revLevel ?? null,
        woDescription: r.description ?? null,
        initiatedBy:  r.customerName ?? null,
        createdAt:    r.createdAt ?? null,
      })),
    ];

    // Sort merged list by createdAt descending (nulls last)
    normalized.sort((a, b) => {
      const ta = a.createdAt?.getTime() ?? 0;
      const tb = b.createdAt?.getTime() ?? 0;
      return tb - ta;
    });

    return res.json({ wos: normalized });
  } catch (err) {
    console.error('[wo-library GET]', String(err));
    return res.status(500).json({ error: 'Failed to fetch WO library', message: String(err) });
  }
}
