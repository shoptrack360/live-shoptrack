/**
 * GET /api/ncr/next-number?type=shop|rec
 *
 * Returns the next available NCR/RNCR number using the same atomic
 * ncr_sequences counter that all other creation paths use, so every
 * path produces the same year-embedded format:
 *   Shop:      NCR-26-0001
 *   Receiving: RNCR-26-0001
 *
 * This endpoint is used for the preview badge shown before the user
 * submits the form.  The actual insert uses nextNcrNumber() again, so
 * a race between two concurrent form opens is handled by the duplicate-
 * check guard in the workflow POST handler.
 */
import type { Request, Response } from 'express';
import { getTenant } from '../../../middleware/tenant.js';
import { nextNcrNumber } from '../../../lib/ncr-sequence.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const type   = (req.query.type as string) || 'shop';
    const year   = new Date().getFullYear();

    if (type === 'rec') {
      const number = await nextNcrNumber(String(tenant.id), 'RNCR', year);
      return res.json({ number });
    }

    const number = await nextNcrNumber(String(tenant.id), 'NCR', year);
    return res.json({ number });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next number', message: String(err) });
  }
}
