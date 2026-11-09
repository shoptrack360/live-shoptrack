import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { MODULES } from '../access/GET.js';
import { getTenant } from '../../../middleware/tenant.js';

const TEST_USERNAMES = ['admin', 'system', 'visitor'];

function extractRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Record<string, unknown>[];
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const tenantId: number = tenant.id;

    // Find matching users
    const quotedNames = TEST_USERNAMES.map(n => `'${n}'`).join(', ');
    const userResult = await db.execute(sql.raw(
      `SELECT id, username FROM users WHERE tenant_id = ${tenantId} AND username IN (${quotedNames})`
    )) as unknown;

    const userRows = extractRows(userResult);
    if (userRows.length === 0) {
      return res.status(404).json({ error: 'No matching users found', looked_for: TEST_USERNAMES });
    }

    const results: { username: string; userId: number; modules: string[] }[] = [];

    for (const u of userRows) {
      const userId = Number(u['id']);
      const username = String(u['username']);
      const grantedModules: string[] = [];

      for (const mod of MODULES) {
        // Upsert: INSERT ... ON DUPLICATE KEY UPDATE
        await db.execute(sql.raw(
          `INSERT INTO user_module_access (tenant_id, user_id, module, approved)
           VALUES (${tenantId}, ${userId}, '${mod.key}', 1)
           ON DUPLICATE KEY UPDATE approved = 1`
        ));
        grantedModules.push(mod.key);
      }

      results.push({ username, userId, modules: grantedModules });
    }

    return res.json({
      ok: true,
      granted: results,
      totalUsers: results.length,
      totalModules: MODULES.length,
    });
  } catch (err) {
    console.error('[grant-test-access]', err);
    return res.status(500).json({ error: 'Failed to grant test access', message: String(err) });
  }
}
