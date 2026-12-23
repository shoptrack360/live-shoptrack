import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { toolingCertifications } from '../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { recordDiff } from '../../planning-history.js';
import { getTenant } from '../../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../../lib/portal-sessions.js';

export default async function handler(req: Request<{ id: string }>, res: Response) {
  try {
    const tenant = getTenant(res);

    // Require a valid portal session with admin/owner/system role
    const rawToken = req.headers['x-portal-token'];
    const portalToken = Array.isArray(rawToken) ? rawToken[0] : (rawToken ?? '');
    const session = await validatePortalTokenAsync(portalToken);
    if (!session) {
      return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', message: 'Valid portal session required' });
    }
    if (!['admin', 'system', 'owner'].includes(session.role.toLowerCase())) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Admin access required to update tooling certifications.' });
    }

    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const before = await db.select().from(toolingCertifications)
      .where(and(eq(toolingCertifications.id, id), eq(toolingCertifications.tenantId, tenant.id)));
    if (!before.length) return res.status(404).json({ error: 'Not found' });
    const prev = before[0];

    const { toolId, toolName, description, certificationDate, expiryDate, certifiedBy, active, changedBy } = req.body as {
      toolId?: string;
      toolName?: string;
      description?: string;
      certificationDate?: string;
      expiryDate?: string;
      certifiedBy?: string;
      active?: boolean;
      changedBy?: string;
    };

    await db.update(toolingCertifications).set({
      ...(toolId != null && { toolId: toolId.trim() }),
      ...(toolName != null && { toolName: toolName.trim() }),
      ...(description !== undefined && { description: description != null ? description.trim() || null : null }),
      ...(certificationDate !== undefined && { certificationDate: certificationDate != null ? certificationDate.trim() || null : null }),
      ...(expiryDate !== undefined && { expiryDate: expiryDate != null ? expiryDate.trim() || null : null }),
      ...(certifiedBy !== undefined && { certifiedBy: certifiedBy != null ? certifiedBy.trim() || null : null }),
      ...(active !== undefined && { active: (active ? 1 : 0) as unknown as boolean }),
    }).where(and(eq(toolingCertifications.id, id), eq(toolingCertifications.tenantId, tenant.id)));

    const rows = await db.select().from(toolingCertifications)
      .where(and(eq(toolingCertifications.id, id), eq(toolingCertifications.tenantId, tenant.id)));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const updated = rows[0];

    await recordDiff(
      'aircraft',
      id,
      updated.toolId,
      { toolId: prev.toolId, toolName: prev.toolName, description: prev.description, certificationDate: prev.certificationDate, expiryDate: prev.expiryDate, certifiedBy: prev.certifiedBy, active: prev.active },
      { toolId: updated.toolId, toolName: updated.toolName, description: updated.description, certificationDate: updated.certificationDate, expiryDate: updated.expiryDate, certifiedBy: updated.certifiedBy, active: updated.active },
      ['toolId', 'toolName', 'description', 'certificationDate', 'expiryDate', 'certifiedBy', 'active'],
      changedBy ?? null,
    );

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update tooling certification', message: String(err) });
  }
}
