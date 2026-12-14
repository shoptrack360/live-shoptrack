import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

const ADMIN_ROLES = ['admin', 'system', 'owner'];

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── Auth guard: admin/system/owner only ───────────────────────────────────
    // Use async variant so the session cache is guaranteed loaded on cold start.
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || !ADMIN_ROLES.includes(session.role)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Admin access required' });
    }

    const rows = await db.select({
      id:           users.id,
      username:     users.username,
      badgeNumber:  users.badgeNumber,
      stampNumber:  users.stampNumber,
      role:         users.role,
      active:       users.active,
      productLines: users.productLines,
      createdAt:    users.createdAt,
    }).from(users)
      .where(eq(users.tenantId, tenant.id))
      .orderBy(asc(users.username));

    // hasPasscode is always true for DB users (passcodeHash is NOT NULL)
    const safe = rows.map((r) => ({ ...r, hasPasscode: true }));

    res.json(safe);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users', message: String(err) });
  }
}
