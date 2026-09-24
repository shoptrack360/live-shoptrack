import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { toolingCertifications } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordDiff } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const before = await db.select().from(toolingCertifications).where(eq(toolingCertifications.id, id));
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
      ...(toolId !== undefined && { toolId: toolId.trim() }),
      ...(toolName !== undefined && { toolName: toolName.trim() }),
      ...(description !== undefined && { description: description.trim() || null }),
      ...(certificationDate !== undefined && { certificationDate: certificationDate.trim() || null }),
      ...(expiryDate !== undefined && { expiryDate: expiryDate.trim() || null }),
      ...(certifiedBy !== undefined && { certifiedBy: certifiedBy.trim() || null }),
      ...(active !== undefined && { active }),
    }).where(eq(toolingCertifications.id, id));

    const rows = await db.select().from(toolingCertifications).where(eq(toolingCertifications.id, id));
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
