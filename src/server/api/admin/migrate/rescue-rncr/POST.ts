/**
 * POST /api/admin/migrate/rescue-rncr
 * One-shot: copies RNCR-* rows from ncr_workflow into rec_ncr_forms,
 * then deletes them from ncr_workflow so they appear in the Receiving NCR Log.
 * Safe to run multiple times — skips any recNcrNumber already in rec_ncr_forms.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { ncrWorkflow, recNcrForms } from '../../../../db/schema.js';
import { like, eq } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Find all RNCR-* rows in ncr_workflow for this tenant
    const ghosts = await db
      .select()
      .from(ncrWorkflow)
      .where(like(ncrWorkflow.ncrNumber, 'RNCR-%'));

    if (ghosts.length === 0) {
      return res.json({ ok: true, message: 'No ghost RNCR rows found in ncr_workflow', migrated: 0 });
    }

    // Check which ones already exist in rec_ncr_forms (idempotency guard)
    const existing = await db
      .select({ recNcrNumber: recNcrForms.recNcrNumber })
      .from(recNcrForms)
      .where(eq(recNcrForms.tenantId, tenant.id));
    const existingSet = new Set(existing.map(r => r.recNcrNumber));

    const toMigrate = ghosts.filter(g => !existingSet.has(g.ncrNumber));
    const skipped   = ghosts.filter(g =>  existingSet.has(g.ncrNumber));

    const migrated: string[] = [];
    const failed:   { ncrNumber: string; err: string }[] = [];

    for (const ghost of toMigrate) {
      try {
        // Insert into rec_ncr_forms — map ncr_workflow fields to rec_ncr_forms fields
        await db.insert(recNcrForms).values({
          tenantId:      tenant.id,
          recNcrNumber:  ghost.ncrNumber,
          poNumber:      ghost.workOrder ?? '',          // workOrder held the PO number
          recPath:       'kit',                          // default; was not stored on ghost
          kitNumber:     null,
          partNumber:    null,
          lotNumber:     null,
          serialNumber:  null,
          quantity:      1,
          initiatedBy:   ghost.initiatedBy ?? 'System',
          ncDescription: ghost.ncDescription ?? null,
          // Carry over any workflow steps already signed
          step1SignedBy: ghost.step1SignedBy ?? null,
          step1SignedAt: ghost.step1SignedAt ?? null,
          ncDetailedDesc:       ghost.ncDetailedDesc ?? null,
          step2SignedBy:        ghost.step2SignedBy ?? null,
          step2SignedAt:        ghost.step2SignedAt ?? null,
          disposition:          ghost.disposition ?? null,
          dispositionNotes:     ghost.dispositionNotes ?? null,
          rootCauseCategory:    ghost.rootCauseCategory ?? null,
          rootCauseDescription: ghost.rootCauseDescription ?? null,
          step3SignedBy:        ghost.step3SignedBy ?? null,
          step3SignedAt:        ghost.step3SignedAt ?? null,
          correctiveAction:     ghost.correctiveAction ?? null,
          responsibleParty:     ghost.responsibleParty ?? null,
          dueDate:              ghost.dueDate ?? null,
          step4SignedBy:        ghost.step4SignedBy ?? null,
          step4SignedAt:        ghost.step4SignedAt ?? null,
          techStamp:            ghost.techStamp ?? null,
          step5SignedBy:        ghost.step5SignedBy ?? null,
          step5SignedAt:        ghost.step5SignedAt ?? null,
          qaApprovalStamp:      ghost.qaApprovalStamp ?? null,
          step6SignedBy:        ghost.step6SignedBy ?? null,
          step6SignedAt:        ghost.step6SignedAt ?? null,
          currentStep:   ghost.currentStep ?? 1,
          ncrStatus:     ghost.ncrStatus ?? 'OPEN',
        });

        // Delete the ghost row from ncr_workflow
        await db.delete(ncrWorkflow).where(eq(ncrWorkflow.id, ghost.id));

        migrated.push(ghost.ncrNumber);
      } catch (e) {
        failed.push({ ncrNumber: ghost.ncrNumber, err: (e as Error).message });
      }
    }

    return res.json({
      ok: failed.length === 0,
      migrated,
      skipped: skipped.map(s => s.ncrNumber),
      failed,
    });
  } catch (e) {
    return res.status(500).json({ error: 'Migration failed', message: (e as Error).message });
  }
}
