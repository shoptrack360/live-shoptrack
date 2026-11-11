import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { toolingCertifications } from '../../../db/schema.js';
import { recordHistory } from '../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { toolId, toolName, description, certificationDate, expiryDate, certifiedBy, changedBy } = req.body as {
      toolId: string;
      toolName: string;
      description?: string;
      certificationDate?: string;
      expiryDate?: string;
      certifiedBy?: string;
      changedBy?: string;
    };
    if (!toolId?.trim()) return res.status(400).json({ error: 'Tool ID is required' });
    if (!toolName?.trim()) return res.status(400).json({ error: 'Tool name is required' });

    const [row] = await db.insert(toolingCertifications).values({
      toolId: toolId.trim(),
      toolName: toolName.trim(),
      description: description?.trim() || null,
      certificationDate: certificationDate?.trim() || null,
      expiryDate: expiryDate?.trim() || null,
      certifiedBy: certifiedBy?.trim() || null,
      active: 1 as unknown as boolean,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(toolingCertifications).where(eq(toolingCertifications.id, row.id));
    const record = inserted[0];

    await recordHistory({
      entityType: 'aircraft', // reuse planning_history; entityType extended label
      entityId:   record.id,
      entityRef:  record.toolId,
      action:     'added',
      newValue:   [record.toolId, record.toolName].join(' | '),
      changedBy:  changedBy ?? null,
    });

    res.status(201).json(record);
  } catch (err: unknown) {
    const msg = String(err);
    if (msg.includes('Duplicate') || msg.includes('unique')) {
      return res.status(409).json({ error: 'Tool ID already exists' });
    }
    res.status(500).json({ error: 'Failed to add tooling certification', message: msg });
  }
}
