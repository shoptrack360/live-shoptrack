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

    const { key, value } = req.body as { key: string; value: unknown };
    if (!key || value === undefined) {
      return res.status(400).json({ error: 'key and value are required' });
    }

    const serialized = JSON.stringify(value);

    // Upsert: update if exists, insert if not
    const existing = await db
      .select({ id: portalConfig.id })
      .from(portalConfig)
      .where(and(eq(portalConfig.tenantId, tenant.id), eq(portalConfig.configKey, key)))
      .limit(1);

    if (existing.length) {
      await db
        .update(portalConfig)
        .set({ configValue: serialized })
        .where(and(eq(portalConfig.tenantId, tenant.id), eq(portalConfig.configKey, key)));
    } else {
      await db.insert(portalConfig).values({
        tenantId:    tenant.id,
        configKey:   key,
        configValue: serialized,
      });
    }

    return res.json({ ok: true, key });
  } catch (err) {
    console.error('[portal-config PUT]', err);
    return res.status(500).json({ error: 'SERVER_ERROR' });
  }
}
