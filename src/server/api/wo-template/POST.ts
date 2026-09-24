/**
 * POST /api/wo-template
 * Creates a new WO Template record (Step 1 initiation).
 * Body: { woNumber, workOrderNumber, aircraftSN, taskNumber, revLevel,
 *         initiatedBy, woDescription }
 */
import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { woTemplates } from '../../db/schema.js';

export default async function handler(req: Request, res: Response) {
  try {
    const {
      woNumber, workOrderNumber, aircraftSN, taskNumber,
      revLevel, initiatedBy, woDescription,
    } = req.body as {
      woNumber: string;
      workOrderNumber: string;
      aircraftSN: string;
      taskNumber: string;
      revLevel?: string;
      initiatedBy: string;
      woDescription?: string;
    };

    if (!woNumber || !workOrderNumber || !aircraftSN || !taskNumber || !initiatedBy) {
      return res.status(400).json({ error: 'woNumber, workOrderNumber, aircraftSN, taskNumber, and initiatedBy are required' });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await (db.insert(woTemplates) as any).values({
      woNumber,
      workOrderNumber,
      aircraftSN,
      taskNumber,
      revLevel: revLevel ?? null,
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
