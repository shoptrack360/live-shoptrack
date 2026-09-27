/**
 * GET /api/ncr/next-number?type=shop|rec
 *
 * Returns the next available NCR number, picking up from the HIGHEST of:
 *   (a) the highest existing number in the DB tables, OR
 *   (b) the tenant's counter seed (set during onboarding to match legacy numbering).
 *
 * Shop:      NCR-0001, NCR-0002 …  (from ncr_forms + ncr_workflow)
 * Receiving: RNCR-0001, RNCR-0002 … (from rec_ncr_log + rec_ncr_forms)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tenants } from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

type MxRow = { mx: number | null };
type MxResult = [MxRow[]];

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const type   = (req.query.type as string) || 'shop';

    // Fetch tenant seeds
    const tenantRows = await db
      .select({ ncrCounterSeed: tenants.ncrCounterSeed, rncrCounterSeed: tenants.rncrCounterSeed })
      .from(tenants)
      .where(eq(tenants.id, tenant.id));
    const seeds = tenantRows[0] ?? { ncrCounterSeed: 0, rncrCounterSeed: 0 };

    if (type === 'rec') {
      const [legacyRows] = (await db.execute(
        sql`SELECT MAX(CAST(SUBSTRING(rec_ncr_number, 6) AS UNSIGNED)) AS mx FROM rec_ncr_log WHERE rec_ncr_number REGEXP '^RNCR-[0-9]+'`
      ) as unknown) as MxResult;
      const [newRows] = (await db.execute(
        sql`SELECT MAX(CAST(SUBSTRING(rec_ncr_number, 6) AS UNSIGNED)) AS mx FROM rec_ncr_forms WHERE rec_ncr_number REGEXP '^RNCR-[0-9]+'`
      ) as unknown) as MxResult;

      const legacyMax = legacyRows[0]?.mx ?? 0;
      const newMax    = newRows[0]?.mx    ?? 0;
      const seed      = seeds.rncrCounterSeed ?? 0;
      const next      = Math.max(Number(legacyMax), Number(newMax), Number(seed)) + 1;
      return res.json({ number: `RNCR-${String(next).padStart(4, '0')}` });
    }

    // Shop NCR — pull max from both ncr_forms and ncr_workflow
    const [legacyRows] = (await db.execute(
      sql`SELECT MAX(CAST(SUBSTRING(ncr_number, 5) AS UNSIGNED)) AS mx FROM ncr_forms WHERE ncr_number REGEXP '^NCR-[0-9]+'`
    ) as unknown) as MxResult;
    const [newRows] = (await db.execute(
      sql`SELECT MAX(CAST(SUBSTRING(ncr_number, 5) AS UNSIGNED)) AS mx FROM ncr_workflow WHERE ncr_number REGEXP '^NCR-[0-9]+'`
    ) as unknown) as MxResult;

    const legacyMax = legacyRows[0]?.mx ?? 0;
    const newMax    = newRows[0]?.mx    ?? 0;
    const seed      = seeds.ncrCounterSeed ?? 0;
    const next      = Math.max(Number(legacyMax), Number(newMax), Number(seed)) + 1;
    return res.json({ number: `NCR-${String(next).padStart(4, '0')}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next number', message: String(err) });
  }
}
