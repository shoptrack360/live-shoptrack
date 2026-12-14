import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, auditLog } from '../../../db/schema.js';
import { and, eq, gte, lte } from 'drizzle-orm';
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

    const dryRun = req.body?.dryRun === true;
    // Require explicit confirmation to prevent accidental purges
    const confirmed = req.body?.confirmed === true;
    if (!dryRun && !confirmed) {
      return res.status(400).json({ error: 'Purge requires confirmed: true in request body.' });
    }

    // Today's date range (midnight to midnight local — use UTC day boundary)
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfDay   = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    // Count first
    const rows = await db
      .select({ id: taskTimesheets.id })
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          gte(taskTimesheets.createdAt, startOfDay),
          lte(taskTimesheets.createdAt, endOfDay),
        )
      );

    if (dryRun) {
      return res.json({ dryRun: true, wouldDelete: rows.length });
    }

    await db
      .delete(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          gte(taskTimesheets.createdAt, startOfDay),
          lte(taskTimesheets.createdAt, endOfDay),
        )
      );

    // ── Audit log — purge event ───────────────────────────────────────────────
    try {
      await db.insert(auditLog).values({
        tenantId:   tenant.id,
        username:   session.username ?? 'admin',
        action:     'PURGE_TODAY',
        entityType: 'task_timesheets',
        entityId:   null,
        newValue:   JSON.stringify({ deleted: rows.length, date: startOfDay.toISOString() }),
        ipAddress:  req.ip ?? null,
        userAgent:  req.headers['user-agent']?.slice(0, 512) ?? null,
      });
    } catch { /* non-fatal */ }

    return res.json({ ok: true, deleted: rows.length });
  } catch (error) {
    return res.status(500).json({ error: 'Purge failed', message: String(error) });
  }
}
