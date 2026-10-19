/**
 * GET /api/tooling/red-tagged
 * Returns all tools whose expiry date has passed today (red-tagged).
 * Date format stored: MM/DD/YYYY
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { toolingCertifications } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

function isExpired(dateStr: string | null): boolean {
  if (!dateStr) return false;
  // Stored as MM/DD/YYYY
  const parts = dateStr.split('/');
  if (parts.length !== 3) return false;
  const [mm, dd, yyyy] = parts;
  const expiry = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return expiry < today;
}

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select()
      .from(toolingCertifications)
      .where(and(eq(toolingCertifications.tenantId, tenant.id), eq(toolingCertifications.active, 1 as unknown as boolean)));

    const redTagged = rows.filter(r => isExpired(r.expiryDate));
    res.json(redTagged);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch red-tagged tools', message: String(err) });
  }
}
