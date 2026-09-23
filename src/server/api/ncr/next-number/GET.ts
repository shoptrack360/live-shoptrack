/**
 * GET /api/ncr/next-number?type=shop|rec
 *
 * Returns the next available NCR number, picking up from the highest
 * existing number across both the legacy table and the new workflow table.
 *
 * Shop:      NCR-0001, NCR-0002 …  (from ncr_forms + ncr_workflow)
 * Receiving: RNCR-0001, RNCR-0002 … (from rec_ncr_log + rec_ncr_forms)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const type = (req.query.type as string) || 'shop';

    if (type === 'rec') {
      // Pull max number from both legacy rec_ncr_log and new rec_ncr_forms
      const [legacyRows] = await db.execute(
        sql`SELECT MAX(CAST(SUBSTRING(rec_ncr_number, 6) AS UNSIGNED)) AS mx FROM rec_ncr_log WHERE rec_ncr_number REGEXP '^RNCR-[0-9]+'`
      ) as [Array<{ mx: number | null }>];
      const [newRows] = await db.execute(
        sql`SELECT MAX(CAST(SUBSTRING(rec_ncr_number, 6) AS UNSIGNED)) AS mx FROM rec_ncr_forms WHERE rec_ncr_number REGEXP '^RNCR-[0-9]+'`
      ) as [Array<{ mx: number | null }>];

      const legacyMax = legacyRows[0]?.mx ?? 0;
      const newMax = newRows[0]?.mx ?? 0;
      const next = Math.max(Number(legacyMax), Number(newMax)) + 1;
      const padded = String(next).padStart(4, '0');
      return res.json({ number: `RNCR-${padded}` });
    }

    // Shop NCR — pull max from both ncr_forms and ncr_workflow
    const [legacyRows] = await db.execute(
      sql`SELECT MAX(CAST(SUBSTRING(ncr_number, 5) AS UNSIGNED)) AS mx FROM ncr_forms WHERE ncr_number REGEXP '^NCR-[0-9]+'`
    ) as [Array<{ mx: number | null }>];
    const [newRows] = await db.execute(
      sql`SELECT MAX(CAST(SUBSTRING(ncr_number, 5) AS UNSIGNED)) AS mx FROM ncr_workflow WHERE ncr_number REGEXP '^NCR-[0-9]+'`
    ) as [Array<{ mx: number | null }>];

    const legacyMax = legacyRows[0]?.mx ?? 0;
    const newMax = newRows[0]?.mx ?? 0;
    const next = Math.max(Number(legacyMax), Number(newMax)) + 1;
    const padded = String(next).padStart(4, '0');
    return res.json({ number: `NCR-${padded}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next number', message: String(err) });
  }
}
