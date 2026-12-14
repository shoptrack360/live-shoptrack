import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { and, eq, isNull } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Admin-gate
    const rawHeader = req.headers['x-portal-token'];
    const portalToken = Array.isArray(rawHeader) ? rawHeader[0] : (rawHeader ?? '');
    const session = await validatePortalTokenAsync(portalToken);
    if (!session || !['admin', 'system', 'owner'].includes(session.role.toLowerCase())) {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const { stampNumber } = req.body ?? {};

    // Build where clause — if stampNumber provided, close only that stamp's ghost rows;
    // otherwise close ALL ghost active rows for this tenant.
    const conditions = stampNumber
      ? and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.stampNumber, String(stampNumber).trim()),
          eq(taskTimesheets.status, 'IN PROGRESS'),
          isNull(taskTimesheets.dateTimeOut),
        )
      : and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status, 'IN PROGRESS'),
          isNull(taskTimesheets.dateTimeOut),
        );

    // Find affected rows first
    const stuck = await db
      .select({ id: taskTimesheets.id, stampNumber: taskTimesheets.stampNumber })
      .from(taskTimesheets)
      .where(conditions);

    if (stuck.length === 0) {
      return res.json({ ok: true, closed: 0, message: 'No stuck sessions found' });
    }

    const now = new Date();
    await db
      .update(taskTimesheets)
      .set({ dateTimeOut: now, status: 'IN PROGRESS' }) // keep IN PROGRESS so they show as paused, not lost
      .where(conditions);

    return res.json({ ok: true, closed: stuck.length, rows: stuck });
  } catch (error) {
    return res.status(500).json({ error: 'Fix stuck sessions failed', message: String(error) });
  }
}
