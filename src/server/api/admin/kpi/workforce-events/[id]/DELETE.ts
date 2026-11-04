/**
 * DELETE /api/admin/kpi/workforce-events/:id
 * Removes a workforce event. Tenant-scoped.
 * Requires admin token (X-Admin-Token header).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/index.js';
import { workforceEvents } from '../../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    await db.delete(workforceEvents)
      .where(sql`${workforceEvents.id} = ${id} AND ${workforceEvents.tenantId} = ${tenant.id}`);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete workforce event', message: String(err) });
  }
}
