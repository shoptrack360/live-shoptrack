/**
 * GET /api/admin/kpi/workforce-events
 * Returns all workforce_events for the tenant, newest first.
 * Requires admin token (X-Admin-Token header).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { workforceEvents } from '../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select()
      .from(workforceEvents)
      .where(sql`${workforceEvents.tenantId} = ${tenant.id}`)
      .orderBy(sql`${workforceEvents.eventDate} DESC, ${workforceEvents.createdAt} DESC`);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load workforce events', message: String(err) });
  }
}
