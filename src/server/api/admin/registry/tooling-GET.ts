import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { toolingCertifications } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });
    const rows = await db.select().from(toolingCertifications).where(eq(toolingCertifications.tenantId, tenant.id)).orderBy(asc(toolingCertifications.toolId));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tooling certs', message: String(err) });
  }
}
