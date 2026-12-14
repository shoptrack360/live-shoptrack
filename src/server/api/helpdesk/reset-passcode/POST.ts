/**
 * POST /api/helpdesk/reset-passcode
 *
 * Allows a helpdesk or admin user to reset another user's passcode.
 * The caller must supply their own portal token (X-Portal-Token header).
 * Admins can reset any non-admin user.
 * Helpdesk can reset any non-admin, non-helpdesk user.
 *
 * Body: { userId: number, newPasscode: string }
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { logAudit } from '../../../lib/audit.js';
import { getTenant } from '../../../middleware/tenant.js';

const PROTECTED_ROLES = ['admin', 'system'];

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Validate caller session
    const token = req.headers['x-portal-token'];
    const session = await validatePortalTokenAsync(token);
    if (!session) {
      return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', message: 'Valid portal session required' });
    }

    const callerRole = session.role;
    if (callerRole !== 'admin' && callerRole !== 'helpdesk') {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Admin or Help Desk access required' });
    }

    const { userId, newPasscode } = req.body as { userId?: number; newPasscode?: string };

    if (!userId || isNaN(Number(userId))) {
      return res.status(400).json({ error: 'userId is required' });
    }
    if (!newPasscode?.trim() || newPasscode.trim().length < 4) {
      return res.status(400).json({ error: 'New passcode must be at least 4 characters' });
    }

    // Fetch target user — scoped to this tenant
    const [target] = await db.select({
      id:       users.id,
      username: users.username,
      role:     users.role,
    }).from(users).where(and(eq(users.id, Number(userId)), eq(users.tenantId, tenant.id)));

    if (!target) return res.status(404).json({ error: 'User not found' });

    // Prevent resetting protected roles
    if (PROTECTED_ROLES.includes(target.role) || target.username === 'system') {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Cannot reset passcode for this role' });
    }

    // Helpdesk cannot reset other helpdesk accounts
    if (callerRole === 'helpdesk' && target.role === 'helpdesk') {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Help Desk cannot reset another Help Desk account' });
    }

    const passcodeHash = await bcrypt.hash(newPasscode.trim(), 12);
    await db.update(users).set({ passcodeHash })
      .where(and(eq(users.id, Number(userId)), eq(users.tenantId, tenant.id)));

    logAudit(req, res, {
      action:     'USER_PASSCODE_CHANGE',
      entityType: 'user',
      entityId:   String(userId),
      newValue:   { resetBy: session.username, resetByRole: callerRole, targetUser: target.username },
    });

    res.json({ ok: true, message: `Passcode reset for ${target.username}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reset passcode', message: String(err) });
  }
}
