import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { woTracker } from '../../../db/schema.js';
import { eq, and, ne } from 'drizzle-orm';

function generateLogId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `WO-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const { name, stampNumber, workOrderNumber, aircraftSN, stepNumber, rework } = req.body;

    if (!name || !stampNumber || !workOrderNumber || !stepNumber) {
      return res.status(400).json({ error: 'Missing required fields: name, stampNumber, workOrderNumber, stepNumber' });
    }

    // Auto-rework: if any prior COMPLETE record exists for same WO# + Step, force rework = true
    const priorComplete = await db
      .select({ id: woTracker.id })
      .from(woTracker)
      .where(
        and(
          eq(woTracker.workOrderNumber, String(workOrderNumber).trim()),
          eq(woTracker.stepNumber, String(stepNumber).trim()),
          eq(woTracker.status, 'COMPLETE'),
          ne(woTracker.rework, true),
        )
      )
      .limit(1);

    const isRework = Boolean(rework) || priorComplete.length > 0;

    const logId = generateLogId();
    const dateTimeIn = new Date();

    const result = await db.insert(woTracker).values({
      logId,
      name: String(name).trim(),
      stampNumber: String(stampNumber).trim(),
      workOrderNumber: String(workOrderNumber).trim(),
      aircraftSN: aircraftSN ? String(aircraftSN).trim() : null,
      stepNumber: String(stepNumber).trim(),
      rework: isRework,
      dateTimeIn,
      status: 'IN PROGRESS',
    });

    const insertId = Number(result[0].insertId);
    const [row] = await db
      .select()
      .from(woTracker)
      .where(eq(woTracker.id, insertId))
      .limit(1);

    return res.status(201).json(row);
  } catch (error) {
    return res.status(500).json({ error: 'Start failed', message: String(error) });
  }
}
