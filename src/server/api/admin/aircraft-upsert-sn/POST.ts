/**
 * POST /api/admin/aircraft-upsert-sn
 * One-shot: insert aircraft rows that don't exist yet, skip if already present.
 * Used to add QF-2004 and QF-2005 without relying on $returningId().
 * Owner-only via OWNER_PASSCODE header.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft } from '../../../db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { getSecret } from '#airo/secrets';

export default async function handler(req: Request, res: Response): Promise<void> {
  // Simple passcode gate — owner only
  const passcode = req.headers['x-owner-passcode'];
  if (!passcode || passcode !== getSecret('OWNER_PASSCODE')) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  try {
    const tenant = getTenant(res);

    const rows = req.body as Array<{
      serialNumber: string;
      model: string;
      productLine: string;
    }>;

    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Body must be a non-empty array' });
      return;
    }

    const sns = rows.map(r => r.serialNumber.trim());

    // Check which already exist
    const existing = await db
      .select({ serialNumber: aircraft.serialNumber })
      .from(aircraft)
      .where(and(eq(aircraft.tenantId, tenant.id), inArray(aircraft.serialNumber, sns)));

    const existingSet = new Set(existing.map(r => r.serialNumber));
    const toInsert = rows.filter(r => !existingSet.has(r.serialNumber.trim()));

    const inserted: string[] = [];
    const skipped: string[] = [...existingSet].filter(sn => sns.includes(sn));

    for (const row of toInsert) {
      await db.insert(aircraft).values({
        tenantId:     tenant.id,
        serialNumber: row.serialNumber.trim(),
        model:        row.model?.trim() || null,
        productLine:  row.productLine?.trim() || null,
        active:       1 as unknown as boolean,
      });
      inserted.push(row.serialNumber.trim());
    }

    res.json({ inserted, skipped, message: `Inserted ${inserted.length}, skipped ${skipped.length} (already existed)` });
  } catch (err) {
    res.status(500).json({ error: 'Failed', message: String(err) });
  }
}
