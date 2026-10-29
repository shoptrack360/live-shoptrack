/**
 * POST /api/planning/product-structure/baseline
 * Body: { productLine, aircraftNumber, performedBy }
 * Stamps all template task_planning rows (aircraftNumber='') filtered by productLine
 * to the given S/N. Writes a ps_records baseline entry. Updates aircraft registry.
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { productStructures, psRecords, taskPlanning } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { productLine, aircraftNumber, performedBy } = req.body as {
      productLine: string; aircraftNumber: string; performedBy?: string;
    };
    if (!productLine || !aircraftNumber) return res.status(400).json({ error: 'productLine and aircraftNumber required' });

    // Get template rows for this product line
    const templateRows = await db.select()
      .from(taskPlanning)
      .where(and(
        eq(taskPlanning.tenantId, tenant.id),
        eq(taskPlanning.aircraftNumber, ''),
        eq(taskPlanning.productLine, productLine),
      ));

    if (templateRows.length === 0) {
      return res.status(404).json({ error: `No template rows found for productLine=${productLine}` });
    }

    // Check if S/N already has rows — skip existing, insert new
    const existingRows = await db.select({ taskNumber: taskPlanning.taskNumber })
      .from(taskPlanning)
      .where(and(
        eq(taskPlanning.tenantId, tenant.id),
        eq(taskPlanning.aircraftNumber, aircraftNumber),
      ));
    const existingTasks = new Set(existingRows.map(r => r.taskNumber));

    let inserted = 0;
    for (const tmpl of templateRows) {
      if (existingTasks.has(tmpl.taskNumber)) continue;
      await db.insert(taskPlanning).values({
        tenantId: tenant.id,
        aircraftNumber,
        taskNumber: tmpl.taskNumber,
        revLevel: tmpl.revLevel,
        team: tmpl.team,
        plannedHours: tmpl.plannedHours,
        target: tmpl.target,
        plannedProductivity: tmpl.plannedProductivity,
        productLine: tmpl.productLine,
        estimatedHours: tmpl.estimatedHours,
      });
      inserted++;
    }

    // Build snapshot JSON
    const snapshot = templateRows.map(r => ({
      taskNumber: r.taskNumber,
      revLevel: r.revLevel,
      team: r.team,
      plannedHours: r.plannedHours,
    }));

    // Write ps_records baseline entry
    await db.insert(psRecords).values({
      tenantId: tenant.id,
      eventType: 'baseline',
      productLine,
      aircraftNumber,
      taskCount: inserted,
      snapshotJson: JSON.stringify(snapshot),
      performedBy: performedBy || 'system',
      notes: `Baselined ${inserted} tasks from ${productLine} template`,
    });

    // Update product_structures status
    await db.update(productStructures)
      .set({ status: 'baselined', baselinedAt: new Date(), baselinedBy: performedBy || 'system', taskCount: inserted })
      .where(and(
        eq(productStructures.tenantId, tenant.id),
        eq(productStructures.productLine, productLine),
        eq(productStructures.aircraftNumber, aircraftNumber),
      ));

    res.json({ ok: true, inserted, aircraftNumber, productLine });
  } catch (err) {
    res.status(500).json({ error: 'Baseline failed', message: String(err) });
  }
}
