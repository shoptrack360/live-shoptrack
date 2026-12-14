import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/index.js';
import { users } from '../../../db/schema.js';
import { logAudit } from '../../../lib/audit.js';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

const ADMIN_ROLES = ['admin', 'system', 'owner'];

// Roles that require a stamp number
const STAMP_ROLES = ['tech', 'inspector', 'manufacturing_engineer', 'mrb_engineer'];

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── Auth guard: admin/system/owner only ───────────────────────────────────
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || !ADMIN_ROLES.includes(session.role)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Admin access required' });
    }
    const { username, badgeNumber, stampNumber, passcode, role } = req.body as {
      username:    string;
      badgeNumber: string;
      stampNumber?: string;
      passcode:    string;
      role?:       string;
    };

    if (!username?.trim() || !badgeNumber?.trim() || !passcode?.trim()) {
      return res.status(400).json({ error: 'Username, badge number, and passcode are required' });
    }

    const resolvedRole = role?.trim() || 'tech';

    // Stamp number required for tech / inspector
    if (STAMP_ROLES.includes(resolvedRole) && !stampNumber?.trim()) {
      return res.status(400).json({ error: 'Stamp number is required for Tech and Inspector roles' });
    }

    // Hash the passcode before storing
    const passcodeHash = await bcrypt.hash(passcode.trim(), 12);

    const [row] = await db.insert(users).values({
      tenantId:    tenant.id,
      username:    username.trim(),
      badgeNumber: badgeNumber.trim(),
      stampNumber: stampNumber?.trim() || null,
      passcodeHash,
      role:        resolvedRole,
      active:      1 as unknown as boolean,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select({
      id:          users.id,
      username:    users.username,
      badgeNumber: users.badgeNumber,
      stampNumber: users.stampNumber,
      role:        users.role,
      active:      users.active,
      createdAt:   users.createdAt,
    }).from(users).where(eq(users.id, row.id));

    logAudit(req, res, {
      action:     'USER_CREATE',
      entityType: 'user',
      entityId:   String(row.id),
      newValue:   { username: username.trim(), role: resolvedRole, badgeNumber: badgeNumber.trim() },
    });

    res.status(201).json(inserted[0]);
  } catch (err: unknown) {
    const msg = String(err);
    if (msg.includes('Duplicate') || msg.includes('unique')) {
      return res.status(409).json({ error: 'Username already exists' });
    }
    res.status(500).json({ error: 'Failed to add user', message: msg });
  }
}
