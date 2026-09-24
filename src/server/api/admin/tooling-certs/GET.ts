import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { toolingCertifications } from '../../../db/schema.js';
import { asc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db.select().from(toolingCertifications).orderBy(asc(toolingCertifications.toolId));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tooling certifications', message: String(err) });
  }
}
