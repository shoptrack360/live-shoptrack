/**
 * GET /api/portal/module-access?module=<key>
 *
 * Checks whether the authenticated portal user has matrix-approved access
 * to a specific tracker module. Used by ModuleLoginGate as a fallback for
 * roles not listed in ALLOWED_ROLES (e.g. 'visitor', 'demo').
 *
 * Auth: X-Portal-Token header (same token issued on portal login).
 * Returns: { approved: boolean }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users, userModuleAccess } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { validatePortalToken } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const session = validatePortalToken(req.headers['x-portal-token']);
    if (!session) {
      return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', approved: false });
    }

    const module = (req.query.module as string | undefined)?.trim();
    if (!module) {
      return res.status(400).json({ error: 'MODULE_REQUIRED', approved: false });
    }

    // Resolve userId from username + tenantId
    const userRows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.username, session.username), eq(users.tenantId, session.tenantId)));

    if (!userRows.length) {
      return res.json({ approved: false });
    }

    const userId = userRows[0].id;

    const accessRows = await db
      .select({ approved: userModuleAccess.approved })
      .from(userModuleAccess)
      .where(
        and(
          eq(userModuleAccess.userId, userId),
          eq(userModuleAccess.module, module),
          eq(userModuleAccess.tenantId, session.tenantId),
        ),
      );

    const approved = accessRows.length > 0 && accessRows[0].approved === true;
    return res.json({ approved });
  } catch (err) {
    res.status(500).json({ error: 'MODULE_ACCESS_ERROR', approved: false, message: String(err) });
  }
}
