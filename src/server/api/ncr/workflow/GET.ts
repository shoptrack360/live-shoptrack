/**
 * GET /api/ncr/workflow?type=shop|rec&id=<id>
 *
 * type=shop  → list all shop NCRs (ncr_workflow) or single by id
 * type=rec   → list all rec NCRs (rec_ncr_forms) or single by id
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrWorkflow, recNcrForms } from '../../../db/schema.js';
import { eq, desc, asc, and, notLike } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const type = (req.query.type as string) || 'shop';
    const id = req.query.id ? Number(req.query.id) : null;

    if (type === 'rec') {
      if (id) {
        const rows = await db.select().from(recNcrForms).where(and(eq(recNcrForms.tenantId, tenant.id), eq(recNcrForms.id, id)));
        if (!rows.length) return res.status(404).json({ error: 'Not found' });
        return res.json(rows[0]);
      }
      const rows = await db.select().from(recNcrForms)
        .where(eq(recNcrForms.tenantId, tenant.id))
        .orderBy(desc(recNcrForms.createdAt), asc(recNcrForms.poNumber), asc(recNcrForms.kitNumber), asc(recNcrForms.partNumber));
      return res.json(rows);
    }

    if (id) {
      const rows = await db.select().from(ncrWorkflow).where(and(eq(ncrWorkflow.tenantId, tenant.id), eq(ncrWorkflow.id, id)));
      if (!rows.length) return res.status(404).json({ error: 'Not found' });
      const row = rows[0];
      return res.json({
        ...row,
        photoUrls: row.photoUrls ? (() => { try { return JSON.parse(row.photoUrls as string); } catch { return null; } })() : null,
      });
    }
    // Exclude rows auto-created by the old receiving log path (ncrNumber starts with 'RNCR-').
    // Those belong to rec_ncr_forms and are served by type=rec.
    const rows = await db.select().from(ncrWorkflow)
      .where(and(eq(ncrWorkflow.tenantId, tenant.id), notLike(ncrWorkflow.ncrNumber, 'RNCR-%')))
      .orderBy(desc(ncrWorkflow.createdAt), asc(ncrWorkflow.aircraftSN), asc(ncrWorkflow.taskNumber), asc(ncrWorkflow.workOrder));
    return res.json(rows.map(r => ({
      ...r,
      photoUrls: r.photoUrls ? (() => { try { return JSON.parse(r.photoUrls as string); } catch { return null; } })() : null,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch NCR workflow', message: String(err) });
  }
}
