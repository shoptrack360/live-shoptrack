/**
 * DELETE /api/admin/kpi/safety-events/:id
 * Removes a safety event. Tenant-scoped.
 * Requires admin token (X-Admin-Token header).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/index.js';
import { safetyEvents } from '../../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    await db.delete(safetyEvents)
      .where(sql`${safetyEvents.id} = ${id} AND ${safetyEvents.tenantId} = ${tenant.id}`);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete safety event', message: String(err) });
  }
}
