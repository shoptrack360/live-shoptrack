/**
 * POST /api/wo-template
 * Creates a new WO Template record (Step 1 initiation).
 * Required: woNumber, initiatedBy
 * Optional: workOrderNumber, aircraftSN, revLevel, serialNumberEffectivity,
 *           mroManager, plannedDate, woDescription
 *
 * SYNC: Also inserts the woNumber into `work_orders` so it appears in all
 * tracker dropdowns immediately. Uses INSERT IGNORE so a duplicate (e.g. a
 * manually pre-inserted WO) is silently skipped rather than erroring.
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { woTemplates } from '../../db/schema.js';
import { getTenant } from '../../middleware/tenant.js';
import { sql } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const {
      woNumber, workOrderNumber, aircraftSN,
      revLevel, serialNumberEffectivity, mroManager, plannedDate,
      targetCompletionDate, initiatedBy, woDescription,
    } = req.body as {
      woNumber: string;
      workOrderNumber?: string;
      aircraftSN?: string;
      revLevel?: string;
      serialNumberEffectivity?: string;
      mroManager?: string;
      plannedDate?: string;
      targetCompletionDate?: string;
      initiatedBy: string;
      woDescription?: string;
    };

    if (!woNumber || !initiatedBy) {
      return res.status(400).json({ error: 'woNumber and initiatedBy are required' });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await (db.insert(woTemplates) as any).values({
      tenantId: tenant.id,
      woNumber,
      workOrderNumber: workOrderNumber?.trim() || null,
      aircraftSN: aircraftSN?.trim() || null,
      taskNumber: null,
      revLevel: revLevel?.trim() || null,
      serialNumberEffectivity: serialNumberEffectivity?.trim() || null,
      mroManager: mroManager?.trim() || null,
      plannedDate: plannedDate?.trim() || null,
      targetCompletionDate: targetCompletionDate?.trim() || null,
      initiatedBy,
      woDescription: woDescription?.trim() || null,
      currentStep: 1,
      woStatus: 'OPEN',
    });

    const resultArr = result as Array<{ insertId?: number }>;
    const insertId = resultArr[0]?.insertId
      ?? (result as unknown as { insertId: number }).insertId;

    // ── Sync to work_orders so tracker dropdowns stay current ─────────────────
    // INSERT IGNORE: silently skips if this orderNumber already exists for this
    // tenant (e.g. manually pre-inserted). Never overwrites existing data.
    await db.execute(
      sql`INSERT IGNORE INTO work_orders (tenant_id, order_number, description, active)
          VALUES (${tenant.id}, ${woNumber}, ${woDescription?.trim() || null}, true)`
    );

    res.status(201).json({ ok: true, id: insertId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create WO Template', message: String(err) });
  }
}
