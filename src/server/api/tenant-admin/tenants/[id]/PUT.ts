/**
 * PUT /api/tenant-admin/tenants/:id
 * Update tenant fields: name, plan, active (suspend/reactivate).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { sql, eq } from 'drizzle-orm';
import { tenants } from '../../../../db/schema.js';
import { logAudit } from '../../../../lib/audit.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'INVALID_ID' });

    const { name, plan, active, ai_enabled, contact_email, qa_email, admin_email, shop_email, system_email } = req.body as {
      name?: string; plan?: string; active?: boolean; ai_enabled?: boolean;
      contact_email?: string | null;
      qa_email?: string | null;
      admin_email?: string | null;
      shop_email?: string | null;
      system_email?: string | null;
    };

    // Fetch before state using parameterised query
    const before = await db
      .select({ id: tenants.id, name: tenants.name, plan: tenants.plan, active: tenants.active })
      .from(tenants)
      .where(eq(tenants.id, id))
      .limit(1);

    if (!before.length) return res.status(404).json({ error: 'NOT_FOUND' });

    const updates: Record<string, unknown> = {};
    if (name          !== undefined) updates.name          = name.trim();
    if (plan          !== undefined) updates.plan          = plan.trim();
    if (active        !== undefined) updates.active        = active ? 1 : 0;
    if (ai_enabled    !== undefined) updates.ai_enabled    = ai_enabled ? 1 : 0;
    if (contact_email !== undefined) updates.contact_email = contact_email?.trim() || null;
    if (qa_email      !== undefined) updates.qa_email      = qa_email?.trim()      || null;
    if (admin_email   !== undefined) updates.admin_email   = admin_email?.trim()   || null;
    if (shop_email    !== undefined) updates.shop_email    = shop_email?.trim()    || null;
    if (system_email  !== undefined) updates.system_email  = system_email?.trim()  || null;

    if (!Object.keys(updates).length) return res.status(400).json({ error: 'NO_FIELDS' });

    // Build parameterised SET clause via Drizzle sql template
    const setClauses = Object.entries(updates).map(([col, val]) =>
      sql`${sql.raw(col)} = ${val}`
    );
    const setFragment = setClauses.reduce(
      (acc, clause, i) => i === 0 ? clause : sql`${acc}, ${clause}`
    );

    await db.execute(sql`UPDATE tenants SET ${setFragment} WHERE id = ${id}`);

    const after = await db
      .select()
      .from(tenants)
      .where(eq(tenants.id, id))
      .limit(1);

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
