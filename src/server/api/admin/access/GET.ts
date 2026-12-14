import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users, userModuleAccess } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { sql } from 'drizzle-orm';

const ADMIN_ROLES = ['admin', 'system', 'owner'];

// All defined tracker modules
// IMPORTANT: keys must match the module= value used in ModuleLoginGate / portal/module-access
export const MODULES = [
  { key: 'timesheet',    label: 'Task Timesheet' },
  { key: 'qa',           label: 'QA Approval Tracker' },
  { key: 'wo-tracker',   label: 'WO Tracker' },
  { key: 'ncr',          label: 'NCR Tracker' },
  { key: 'actual_hours', label: 'Actual Hours' },
  { key: 'p_planning',   label: 'P Planning' },
];

/** One-time migration: rename legacy 'wiseverse' module key → 'wo-tracker' */
async function migrateWoTrackerKey(): Promise<void> {
  try {
    await db.execute(
      sql`UPDATE user_module_access SET module = 'wo-tracker' WHERE module = 'wiseverse'`
    );
  } catch {
    // Non-fatal — migration may have already run or table may be empty
  }
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── Auth guard: admin/system/owner only ───────────────────────────────────
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || !ADMIN_ROLES.includes(session.role)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Admin access required' });
    }

    // Migrate legacy 'wiseverse' key → 'wo-tracker' (idempotent, non-fatal)
    await migrateWoTrackerKey();

    const allUsers = await db.select({
      id: users.id,
      username: users.username,
      stampNumber: users.stampNumber,
      role: users.role,
      active: users.active,
    }).from(users)
      .where(eq(users.tenantId, tenant.id))
      .orderBy(asc(users.username));

    const allAccess = await db.select().from(userModuleAccess)
      .where(eq(userModuleAccess.tenantId, tenant.id));

    // Build a map: userId → { module → approved }
    const accessMap: Record<number, Record<string, boolean>> = {};
    for (const row of allAccess) {
      if (!accessMap[row.userId]) accessMap[row.userId] = {};
      accessMap[row.userId][row.module] = row.approved;
    }

    const result = allUsers.map(u => ({
      ...u,
      modules: MODULES.map(m => ({
        key: m.key,
        label: m.label,
        approved: accessMap[u.id]?.[m.key] ?? false,
      })),
    }));

    res.json({ users: result, modules: MODULES });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch access data', message: String(err) });
  }
}
