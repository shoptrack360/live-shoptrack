import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../../db/index.js';
import { users } from '../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { logAudit } from '../../../../lib/audit.js';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { username, badgeNumber, stampNumber, passcode, role, active, productLines } = req.body as {
      username?:     string;
      badgeNumber?:  string;
      stampNumber?:  string;
      passcode?:     string;
      role?:         string;
      active?:       boolean;
      productLines?: string | null;  // comma-separated e.g. "TF-200,TF-500"; null = all lines
    };

    // Fetch current state — scoped to this tenant
    const before = await db.select({
      id:          users.id,
      username:    users.username,
      badgeNumber: users.badgeNumber,
      stampNumber: users.stampNumber,
      role:        users.role,
      active:      users.active,
    }).from(users).where(and(eq(users.id, id), eq(users.tenantId, tenant.id)));

    if (!before.length) return res.status(404).json({ error: 'Not found' });

    // Hash the new passcode if one was provided
    let passcodeHash: string | undefined;
    if (passcode !== undefined) {
      passcodeHash = await bcrypt.hash(passcode.trim(), 12);
    }

    await db.update(users).set({
      ...(username      !== undefined && { username:     username.trim() }),
      ...(badgeNumber   !== undefined && { badgeNumber:  badgeNumber.trim() }),
      ...(stampNumber   !== undefined && { stampNumber:  stampNumber ? stampNumber.trim() || null : null }),
      ...(passcodeHash  !== undefined && { passcodeHash }),
      ...(role          !== undefined && { role: role.trim() }),
      ...(active        !== undefined && { active: (active ? 1 : 0) as unknown as boolean }),
      ...(productLines  !== undefined && { productLines: productLines ? productLines.trim() || null : null }),
    }).where(and(eq(users.id, id), eq(users.tenantId, tenant.id)));

    const rows = await db.select({
      id:           users.id,
      username:     users.username,
      badgeNumber:  users.badgeNumber,
      stampNumber:  users.stampNumber,
      role:         users.role,
      active:       users.active,
      productLines: users.productLines,
      createdAt:    users.createdAt,
    }).from(users).where(and(eq(users.id, id), eq(users.tenantId, tenant.id)));

    if (!rows.length) return res.status(404).json({ error: 'Not found' });

    // Determine action label
    let action = 'USER_UPDATE';
    if (passcode !== undefined) action = 'USER_PASSCODE_CHANGE';
    else if (role !== undefined && role.trim() !== before[0].role) action = 'USER_ROLE_CHANGE';
    else if (active !== undefined && active !== before[0].active) action = active ? 'USER_ACTIVATE' : 'USER_DEACTIVATE';

    logAudit(req, res, {
      action,
      entityType: 'user',
      entityId:   String(id),
      oldValue:   { username: before[0].username, role: before[0].role, active: before[0].active },
      newValue:   { username: rows[0].username,   role: rows[0].role,   active: rows[0].active,
                    passcodeChanged: passcode !== undefined },
    });

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user', message: String(err) });
  }
}
