/**
 * GET /api/receiving/po-lookup?po=<poNumber>
 * Returns all distinct kit numbers and part numbers previously seen under a PO.
 * Used for autocomplete on the receiving form.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { receivingLog } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { po } = req.query as { po?: string };
    if (!po || !po.trim()) {
      return res.status(400).json({ error: 'po query param required' });
    }

    const rows = await db
      .select({
        kitNumber: receivingLog.kitNumber,
        partNumber: receivingLog.partNumber,
        partDescription: receivingLog.partDescription,
      })
      .from(receivingLog)
      .where(and(eq(receivingLog.tenantId, tenant.id), eq(receivingLog.poNumber, po.trim())));

    // Deduplicate kits and parts
    const kits = [...new Set(rows.map(r => r.kitNumber).filter(Boolean))] as string[];
    const parts = [...new Map(
      rows
        .filter(r => r.partNumber)
        .map(r => [r.partNumber, { partNumber: r.partNumber, partDescription: r.partDescription }])
    ).values()];

    return res.json({ kits, parts });
  } catch (err) {
    return res.status(500).json({ error: 'PO lookup failed', message: String(err) });
  }
}
