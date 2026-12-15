import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

/**
 * GET /api/admin/employee-training/next-id?prefix=TRN&count=1
 *
 * Returns the next auto-generated Training ID(s) for the tenant.
 * Scans existing training_id values that match the prefix pattern
 * (PREFIX-NNNN) and returns the next available sequence number(s).
 *
 * Query params:
 *   prefix  — ID prefix, default "TRN"
 *   count   — how many sequential IDs to reserve (for bulk), default 1
 */
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const prefix = String(req.query.prefix ?? 'TRN').trim().toUpperCase() || 'TRN';
    const count  = Math.max(1, Math.min(500, parseInt(String(req.query.count ?? '1'), 10) || 1));

    // Pull all training IDs for this tenant so we can find the max sequence
    const rows = await db
      .select({ trainingId: employeeTraining.trainingId })
      .from(employeeTraining)
      .where(eq(employeeTraining.tenantId, tenant.id))
      .orderBy(desc(employeeTraining.id));

    // Find the highest numeric suffix for this prefix (PREFIX-NNNN)
    // eslint-disable-next-line security/detect-non-literal-regexp
    const prefixPattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`, 'i');
    let maxSeq = 0;
    for (const r of rows) {
      const m = r.trainingId?.match(prefixPattern);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    }

    // Build the list of IDs to return
    const ids: string[] = [];
    for (let i = 1; i <= count; i++) {
      ids.push(`${prefix}-${String(maxSeq + i).padStart(4, '0')}`);
    }

    res.json({ nextId: ids[0], ids, prefix, nextSeq: maxSeq + 1 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate next Training ID', message: String(err) });
  }
}
