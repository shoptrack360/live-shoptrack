/**
 * POST /api/wo-template
 * Creates a new WO Template record (Step 1 initiation).
 * Required: woNumber, workOrderNumber, aircraftSN, initiatedBy
 * Optional: revLevel, serialNumberEffectivity, mroManager, plannedDate, woDescription
 */
import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { woTemplates } from '../../db/schema.js';

export default async function handler(req: Request, res: Response) {
  try {
    const {
      woNumber, workOrderNumber, aircraftSN,
      revLevel, serialNumberEffectivity, mroManager, plannedDate,
      initiatedBy, woDescription,
    } = req.body as {
      woNumber: string;
      workOrderNumber: string;
      aircraftSN: string;
      revLevel?: string;
      serialNumberEffectivity?: string;
      mroManager?: string;
      plannedDate?: string;
      initiatedBy: string;
      woDescription?: string;
    };

    if (!woNumber || !workOrderNumber || !aircraftSN || !initiatedBy) {
      return res.status(400).json({ error: 'woNumber, workOrderNumber, aircraftSN, and initiatedBy are required' });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await (db.insert(woTemplates) as any).values({
      woNumber,
      workOrderNumber,
      aircraftSN,
      taskNumber: '',
      revLevel: revLevel ?? null,
      serialNumberEffectivity: serialNumberEffectivity ?? null,
      mroManager: mroManager ?? null,
      plannedDate: plannedDate ?? null,
      initiatedBy,
      woDescription: woDescription ?? null,
      currentStep: 1,
      woStatus: 'OPEN',
    });

    const resultArr = result as Array<{ insertId?: number }>;
    const insertId = resultArr[0]?.insertId
      ?? (result as unknown as { insertId: number }).insertId;

    res.status(201).json({ ok: true, id: insertId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create WO Template', message: String(err) });
  }
}
