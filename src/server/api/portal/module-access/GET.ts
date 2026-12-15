/**
 * GET /api/portal/module-access?module=<key>
 *
 * Checks whether the authenticated portal user has matrix-approved access
 * to a specific tracker module. Used by ModuleLoginGate as a fallback for
 * roles not listed in ALLOWED_ROLES (e.g. 'visitor').
 *
 * Auth: X-Portal-Token header (same token issued on portal login).
 * Returns: { approved: boolean }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users, userModuleAccess } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session) {
      return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', approved: false });
    }

    const module = (req.query.module as string | undefined)?.trim();
    if (!module) {
      return res.status(400).json({ error: 'MODULE_REQUIRED', approved: false });
    }

    // Legacy key alias: 'wo-tracker' was stored as 'wiseverse' before the migration
    const LEGACY_KEY_MAP: Record<string, string> = {
      'wo-tracker': 'wiseverse',
    };
    // eslint-disable-next-line security/detect-object-injection
    const legacyKey = LEGACY_KEY_MAP[module];

    // Resolve userId from username + tenantId
    const userRows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.username, session.username), eq(users.tenantId, session.tenantId)));

    if (!userRows.length) {
      return res.json({ approved: false });
    }

    const userId = userRows[0].id;

    // Check canonical key first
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

    // MySQL TINYINT(1) returns 0/1, not false/true — coerce explicitly
    const isApproved = (val: unknown) =>
      val === true || val === (1 as unknown as boolean);

    if (accessRows.length > 0 && isApproved(accessRows[0].approved)) {
      return res.json({ approved: true });
    }

    // Fall back to legacy key (e.g. 'wiseverse' for 'wo-tracker') if not yet migrated
    if (legacyKey) {
      const legacyRows = await db
        .select({ approved: userModuleAccess.approved })
        .from(userModuleAccess)
        .where(
          and(
            eq(userModuleAccess.userId, userId),
            eq(userModuleAccess.module, legacyKey),
            eq(userModuleAccess.tenantId, session.tenantId),
          ),
        );
      if (legacyRows.length > 0 && isApproved(legacyRows[0].approved)) {
        return res.json({ approved: true });
      }
    }

    return res.json({ approved: false });
  } catch (err) {
    res.status(500).json({ error: 'MODULE_ACCESS_ERROR', approved: false, message: String(err) });
  }
}
