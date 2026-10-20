/**
 * GET /api/admin/kpi/safety-events
 * Returns all safety_events for the tenant, newest first.
 * Requires admin token (X-Admin-Token header).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { safetyEvents } from '../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select()
      .from(safetyEvents)
      .where(sql`${safetyEvents.tenantId} = ${tenant.id}`)
      .orderBy(sql`${safetyEvents.eventDate} DESC, ${safetyEvents.createdAt} DESC`);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load safety events', message: String(err) });
  }
}
