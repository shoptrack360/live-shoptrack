import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tenants } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const {
      plannedProductivity,
      ncrCounterSeed,
      rncrCounterSeed,
      woCounterSeed,
      recNcrEnabled,
    } = req.body as {
      plannedProductivity?: number;
      ncrCounterSeed?:      number;
      rncrCounterSeed?:     number;
      woCounterSeed?:       number;
      recNcrEnabled?:       boolean;
    };

    // Build update payload — only include fields that were sent
    const update: Partial<{
      plannedProductivity: number;
      ncrCounterSeed:      number;
      rncrCounterSeed:     number;
      woCounterSeed:       number;
      recNcrEnabled:       number;
    }> = {};

    if (plannedProductivity !== undefined) {
      const pp = Math.min(100, Math.max(0, Math.round(Number(plannedProductivity))));
      if (isNaN(pp)) return res.status(400).json({ error: 'plannedProductivity must be 0–100' });
      update.plannedProductivity = pp;
    }

    if (ncrCounterSeed !== undefined) {
      const v = Math.max(0, Math.round(Number(ncrCounterSeed)));
      if (isNaN(v)) return res.status(400).json({ error: 'ncrCounterSeed must be a non-negative integer' });
      update.ncrCounterSeed = v;
    }

    if (rncrCounterSeed !== undefined) {
      const v = Math.max(0, Math.round(Number(rncrCounterSeed)));
      if (isNaN(v)) return res.status(400).json({ error: 'rncrCounterSeed must be a non-negative integer' });
      update.rncrCounterSeed = v;
    }

    if (woCounterSeed !== undefined) {
      const v = Math.max(0, Math.round(Number(woCounterSeed)));
      if (isNaN(v)) return res.status(400).json({ error: 'woCounterSeed must be a non-negative integer' });
      update.woCounterSeed = v;
    }

    if (recNcrEnabled !== undefined) {
      update.recNcrEnabled = recNcrEnabled ? 1 : 0;
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    await db.update(tenants).set(update).where(eq(tenants.id, tenant.id));
    res.json({ ok: true, ...update });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update tenant settings', message: String(err) });
  }
}
