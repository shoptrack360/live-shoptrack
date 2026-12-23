import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTemplates } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

/**
 * GET /api/wo-library/:id
 * Returns the full wo_templates record for the Read view in WO Library.
 */
export default async function handler(req: Request<{ id: string }>, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const rows = await db
      .select()
      .from(woTemplates)
      .where(and(eq(woTemplates.id, id), eq(woTemplates.tenantId, tenant.id)))
      .limit(1);

    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    return res.json({ wo: rows[0] });
  } catch (err) {
    console.error('[wo-library/:id GET]', String(err));
    return res.status(500).json({ error: 'Failed', message: String(err) });
  }
}
