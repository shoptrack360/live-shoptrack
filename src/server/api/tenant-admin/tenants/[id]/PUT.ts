/**
 * PUT /api/tenant-admin/tenants/:id
 * Update tenant fields: name, plan, active (suspend/reactivate).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { sql } from 'drizzle-orm';
import { logAudit } from '../../../../lib/audit.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'INVALID_ID' });

    const { name, plan, active } = req.body as { name?: string; plan?: string; active?: boolean };

    // Fetch before state
    const before = extractRows(await db.execute(sql.raw(
      `SELECT id, name, plan, active FROM tenants WHERE id = ${id} LIMIT 1`
    )));
    if (!before.length) return res.status(404).json({ error: 'NOT_FOUND' });

    const sets: string[] = [];
    if (name  !== undefined) sets.push(`name = '${name.trim().replace(/'/g, "''")}'`);
    if (plan  !== undefined) sets.push(`plan = '${plan.trim().replace(/'/g, "''")}'`);
    if (active !== undefined) sets.push(`active = ${active ? 1 : 0}`);

    if (!sets.length) return res.status(400).json({ error: 'NO_FIELDS' });

    await db.execute(sql.raw(`UPDATE tenants SET ${sets.join(', ')} WHERE id = ${id}`));

    const after = extractRows(await db.execute(sql.raw(
      `SELECT id, slug, name, plan, active, created_at FROM tenants WHERE id = ${id} LIMIT 1`
    )));

    const action = active !== undefined
      ? (active ? 'TENANT_ACTIVATE' : 'TENANT_SUSPEND')
      : 'TENANT_UPDATE';

    logAudit(req, res, {
      action,
      entityType: 'tenant',
      entityId: String(id),
      oldValue: before[0],
      newValue: after[0],
    });

    res.json(after[0]);
  } catch (err) {
    res.status(500).json({ error: 'TENANT_UPDATE_ERROR', message: String(err) });
  }
}
