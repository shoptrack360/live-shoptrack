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
      // Get original to copy header fields
      const origRows = await db.select().from(recNcrForms).where(eq(recNcrForms.id, originalId));
      if (!origRows.length) return res.status(404).json({ error: 'Original NCR not found' });
      const orig = origRows[0];

      // Mark original as superseded
      await db.update(recNcrForms).set({ supersededBy: newNumber, ncrStatus: 'SUPERSEDED' }).where(eq(recNcrForms.id, originalId));

      // Create new NCR — inherit tenantId from the original row
      const [result] = await db.insert(recNcrForms).values({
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

      return res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
    }

    // Shop NCR
    const origRows = await db.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, originalId));
    if (!origRows.length) return res.status(404).json({ error: 'Original NCR not found' });
    const orig = origRows[0];

    await db.update(ncrWorkflow).set({ supersededBy: newNumber, ncrStatus: 'SUPERSEDED' }).where(eq(ncrWorkflow.id, originalId));

    // Inherit tenantId from the original row
    const [result] = await db.insert(ncrWorkflow).values({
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

    return res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to supersede NCR', message: String(err) });
  }
}
