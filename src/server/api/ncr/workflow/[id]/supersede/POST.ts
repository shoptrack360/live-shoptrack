/**
 * POST /api/ncr/workflow/:id/supersede
 *
 * Creates a superseding NCR after Step 1 has been signed on the original.
 * - Marks the original with supersededBy = new NCR number
 * - Creates the new NCR with supersedes = original NCR number
 * Body: { type: 'shop'|'rec', newNumber: string, initiatedBy: string, ...step1Fields }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/index.js';
import { ncrWorkflow, recNcrForms } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const originalId = Number(req.params.id);
    const { type, newNumber, initiatedBy, ...step1Fields } = req.body as {
      type: 'shop' | 'rec';
      newNumber: string;
      initiatedBy: string;
      [key: string]: unknown;
    };

    if (!originalId || !newNumber || !initiatedBy) {
      return res.status(400).json({ error: 'originalId, newNumber, and initiatedBy are required' });
    }

    if (type === 'rec') {
      // Fetch original outside the transaction — read-only guard, no rollback needed.
      const origRows = await db.select().from(recNcrForms).where(eq(recNcrForms.id, originalId));
      if (!origRows.length) return res.status(404).json({ error: 'Original NCR not found' });
      const orig = origRows[0];

      // ── Atomic: mark original SUPERSEDED + create successor ───────────────
      // If the insert fails the original is NOT left stranded as SUPERSEDED.
      let newId: number | undefined;
      await db.transaction(async (tx) => {
        await tx.update(recNcrForms)
          .set({ supersededBy: newNumber, ncrStatus: 'SUPERSEDED' })
          .where(eq(recNcrForms.id, originalId));

        const [result] = await tx.insert(recNcrForms).values({
          tenantId: orig.tenantId,
          recNcrNumber: newNumber,
          poNumber: orig.poNumber,
          kitNumber: orig.kitNumber,
          partNumber: orig.partNumber,
          partDescription: orig.partDescription,
          lotNumber: orig.lotNumber,
          serialNumber: orig.serialNumber,
          quantity: orig.quantity,
          initiatedBy,
          ncType: (step1Fields.ncType as string) || orig.ncType,
          severity: (step1Fields.severity as string) || orig.severity,
          ncDescription: (step1Fields.ncDescription as string) || null,
          supersedes: orig.recNcrNumber,
          currentStep: 1,
          ncrStatus: 'OPEN',
        });
        newId = (result as { insertId: number }).insertId;
      });

      return res.status(201).json({ ok: true, id: newId });
    }

    // ── Shop NCR ──────────────────────────────────────────────────────────────
    // Fetch original outside the transaction — read-only guard, no rollback needed.
    const origRows = await db.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, originalId));
    if (!origRows.length) return res.status(404).json({ error: 'Original NCR not found' });
    const orig = origRows[0];

    // ── Atomic: mark original SUPERSEDED + create successor ───────────────────
    let newId: number | undefined;
    await db.transaction(async (tx) => {
      await tx.update(ncrWorkflow)
        .set({ supersededBy: newNumber, ncrStatus: 'SUPERSEDED' })
        .where(eq(ncrWorkflow.id, originalId));

      const [result] = await tx.insert(ncrWorkflow).values({
        tenantId: orig.tenantId,
        ncrNumber: newNumber,
        aircraftSN: orig.aircraftSN,
        taskNumber: orig.taskNumber ?? null,
        workOrder: orig.workOrder,
        ncDescription: (step1Fields.ncDescription as string) || null,
        ncType: (step1Fields.ncType as string) || orig.ncType,
        severity: (step1Fields.severity as string) || orig.severity,
        initiatedBy,
        supersedes: orig.ncrNumber,
        currentStep: 1,
        ncrStatus: 'OPEN',
      });
      newId = (result as { insertId: number }).insertId;
    });

    return res.status(201).json({ ok: true, id: newId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to supersede NCR', message: String(err) });
  }
}
