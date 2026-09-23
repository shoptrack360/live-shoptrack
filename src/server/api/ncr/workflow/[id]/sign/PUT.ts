/**
 * PUT /api/ncr/workflow/:id/sign
 *
 * Signs a specific step on an NCR. Locks that section permanently.
 * Body: { type: 'shop'|'rec', step: 1|2|3|4|5|6, signedBy: string,
 *         stampNumber?: string, fields?: Record<string,unknown> }
 *
 * Step 4 sign also sets ncrStatus = 'STEP4_SIGNED' (triggers blue in log).
 * Step 6 sign sets ncrStatus = 'CLOSED'.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/client.js';
import { ncrWorkflow, recNcrForms } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { type, step, signedBy, stampNumber, fields } = req.body as {
      type: 'shop' | 'rec';
      step: number;
      signedBy: string;
      stampNumber?: string;
      fields?: Record<string, unknown>;
    };

    if (!id || !step || !signedBy) {
      return res.status(400).json({ error: 'id, step, and signedBy are required' });
    }

    const now = new Date();
    const table = type === 'rec' ? recNcrForms : ncrWorkflow;

    // Build the update payload
    const update: Record<string, unknown> = {
      currentStep: step + 1,
      ...fields,
    };

    switch (step) {
      case 1:
        update.step1SignedBy = signedBy;
        update.step1SignedAt = now;
        break;
      case 2:
        update.step2SignedBy = signedBy;
        update.step2SignedAt = now;
        break;
      case 3:
        update.step3SignedBy = signedBy;
        update.step3SignedAt = now;
        break;
      case 4:
        update.step4SignedBy = signedBy;
        update.step4SignedAt = now;
        update.ncrStatus = 'STEP4_SIGNED'; // triggers blue highlight in log
        break;
      case 5:
        update.step5SignedBy = signedBy;
        update.step5SignedAt = now;
        if (stampNumber) update.techStamp = stampNumber;
        break;
      case 6:
        update.step6SignedBy = signedBy;
        update.step6SignedAt = now;
        if (stampNumber) update.qaApprovalStamp = stampNumber;
        update.ncrStatus = 'CLOSED';
        break;
      default:
        return res.status(400).json({ error: 'Invalid step number' });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db.update(table) as any).set(update).where(eq(table.id, id));

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to sign step', message: String(err) });
  }
}
