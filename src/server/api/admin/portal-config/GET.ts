import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { portalConfig } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

const ADMIN_ROLES = ['admin', 'system', 'owner'];

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || !ADMIN_ROLES.includes(session.role)) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }

    const key = (req.query.key as string | undefined) ?? 'role_module_permissions';

    const rows = await db
      .select({ configValue: portalConfig.configValue })
      .from(portalConfig)
      .where(and(eq(portalConfig.tenantId, tenant.id), eq(portalConfig.configKey, key)))
      .limit(1);

    const value = rows.length ? rows[0].configValue : '{}';
    return res.json({ key, value: JSON.parse(value) });
  } catch (err) {
    console.error('[portal-config GET]', err);
    return res.status(500).json({ error: 'SERVER_ERROR' });
  }
}
