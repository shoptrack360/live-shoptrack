/**
 * POST /api/planning/product-structure/rev-update
 * Body: { productLine, taskNumber, fromRev, toRev, effectiveSn, performedBy, notes? }
 * Updates revLevel on all task_planning rows for this task where aircraftNumber >= effectiveSn
 * (lexicographic sort — works for zero-padded S/Ns). Writes ps_records rev_change entry.
 * Also updates aircraft registry revLevel for affected S/Ns.
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { psRecords, taskPlanning } from '../../db/schema.js';
import { eq, and, gte } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { productLine, taskNumber, fromRev, toRev, effectiveSn, performedBy, notes } = req.body as {
      productLine: string; taskNumber: string; fromRev: string; toRev: string;
      effectiveSn: string; performedBy?: string; notes?: string;
    };
    if (!productLine || !taskNumber || !toRev || !effectiveSn) {
      return res.status(400).json({ error: 'productLine, taskNumber, toRev, effectiveSn required' });
    }

    // Get all rows for this task in this product line with S/N >= effectiveSn
    const rows = await db.select({ id: taskPlanning.id, aircraftNumber: taskPlanning.aircraftNumber })
      .from(taskPlanning)
      .where(and(
        eq(taskPlanning.tenantId, tenant.id),
        eq(taskPlanning.taskNumber, taskNumber),
        eq(taskPlanning.productLine, productLine),
        gte(taskPlanning.aircraftNumber, effectiveSn),
      ));

    // Update revLevel on matching rows
    let updated = 0;
    for (const row of rows) {
      if (row.aircraftNumber === '') continue; // skip template rows
      await db.update(taskPlanning)
        .set({ revLevel: toRev })
        .where(eq(taskPlanning.id, row.id));
      updated++;
    }

    // Write ps_records rev_change entry
    await db.insert(psRecords).values({
      tenantId: tenant.id,
      eventType: 'rev_change',
      productLine,
      taskNumber,
      fromRev: fromRev || null,
      toRev,
      effectiveSn,
      taskCount: updated,
      performedBy: performedBy || 'system',
      notes: notes || `Rev ${fromRev || '?'} → ${toRev} effective S/N ${effectiveSn}`,
    });

    res.json({ ok: true, updated, taskNumber, toRev, effectiveSn });
  } catch (err) {
    res.status(500).json({ error: 'Rev update failed', message: String(err) });
  }
}
