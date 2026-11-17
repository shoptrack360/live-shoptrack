/**
 * POST /api/tenant-admin/tenants
 * Create a new tenant + seed an owner user with admin role.
 * Body: { name, slug, plan, ownerUsername, ownerBadge, ownerPasscode }
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/index.js';
import { tenants, users } from '../../../db/schema.js';
import { logAudit } from '../../../lib/audit.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { name, slug, plan, ownerUsername, ownerBadge, ownerPasscode } = req.body as {
      name: string; slug: string; plan?: string;
      ownerUsername: string; ownerBadge: string; ownerPasscode: string;
    };

    if (!name?.trim() || !slug?.trim() || !ownerUsername?.trim() || !ownerBadge?.trim() || !ownerPasscode?.trim()) {
      return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'name, slug, ownerUsername, ownerBadge, ownerPasscode are required' });
    }

    const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const resolvedPlan = plan?.trim() || 'starter';

    // Check slug uniqueness — parameterized via Drizzle eq()
    const [existing] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, cleanSlug))
      .limit(1);

    if (existing) {
      return res.status(409).json({ error: 'SLUG_TAKEN', message: `Slug "${cleanSlug}" is already in use` });
    }

    // Insert tenant — Drizzle insert().values() is fully parameterized
    await db.insert(tenants).values({
      slug: cleanSlug,
      name: name.trim(),
      plan: resolvedPlan,
      active: true,
    });

    // Fetch the new tenant's auto-incremented id
    const [newTenant] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, cleanSlug))
      .limit(1);

    const tenantId = newTenant.id;

    // Seed owner user — Drizzle insert().values() is fully parameterized
    const hash = await bcrypt.hash(ownerPasscode.trim(), 12);
    await db.insert(users).values({
      tenantId,
      username: ownerUsername.trim(),
      badgeNumber: ownerBadge.trim(),
      passcodeHash: hash,
      role: 'admin',
      active: true,
    });

    logAudit(req, res, {
      action: 'TENANT_CREATE',
      entityType: 'tenant',
      entityId: String(tenantId),
      newValue: { slug: cleanSlug, name: name.trim(), plan: resolvedPlan, ownerUsername: ownerUsername.trim() },
    });

    res.status(201).json({ ok: true, tenantId, slug: cleanSlug });
  } catch (err) {
    res.status(500).json({ error: 'TENANT_CREATE_ERROR', message: String(err) });
  }
}
