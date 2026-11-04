/**
 * POST /api/admin/purge-demo-seed
 * One-shot: deletes the onboarding placeholder aircraft, tasks, and work orders
 * seeded with names starting with "Demo " for the calling user's tenant.
 * Owner/system/admin only. Remove this route after use.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalToken } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  const tenant = getTenant(res);
  const rawHeader = req.headers['x-portal-token'];
  const portalToken = Array.isArray(rawHeader) ? rawHeader[0] : (rawHeader ?? '');
  const session = validatePortalToken(portalToken);
  if (!session || !['owner', 'system', 'admin'].includes(session.role.toLowerCase())) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  try {
    const tenantId = tenant.id;

    const woResult  = await db.execute(sql.raw(
      `DELETE FROM work_orders WHERE tenant_id = ${tenantId} AND description LIKE 'Demo %'`
    ));
    const taskResult = await db.execute(sql.raw(
      `DELETE FROM tasks WHERE tenant_id = ${tenantId} AND description LIKE 'Demo %'`
    ));
    const acResult  = await db.execute(sql.raw(
      `DELETE FROM aircraft WHERE tenant_id = ${tenantId} AND model LIKE 'Demo %'`
    ));

    const affected = {
      workOrders: (woResult as unknown as { affectedRows?: number }[])[0]?.affectedRows ?? 0,
      tasks:      (taskResult as unknown as { affectedRows?: number }[])[0]?.affectedRows ?? 0,
      aircraft:   (acResult as unknown as { affectedRows?: number }[])[0]?.affectedRows ?? 0,
    };

    res.json({ ok: true, deleted: affected });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
}
