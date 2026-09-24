import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets, qaInspections } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';

function generateLogId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `LOG-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const { name, stampNumber, aircraftNumber, taskNumber, taskRevLevel, rework } = req.body;

    if (!name || !stampNumber || !aircraftNumber || !taskNumber) {
      return res.status(400).json({ error: 'Missing required fields: name, stampNumber, aircraftNumber, taskNumber' });
    }

    // Auto-rework: check for an open QA REJECTED record for this Aircraft + Task
    // (QA rejection is the correct trigger — not a prior COMPLETE record)
    const qaRejection = await db
      .select({ id: qaInspections.id })
      .from(qaInspections)
      .where(
        and(
          eq(qaInspections.inspectionType, 'TASK'),
          eq(qaInspections.aircraftSN, String(aircraftNumber).trim()),
          eq(qaInspections.taskNumber, String(taskNumber).trim()),
          eq(qaInspections.result, 'REJECTED'),
        )
      )
      .limit(1);

    const isRework = Boolean(rework) || qaRejection.length > 0;

    const logId = generateLogId();
    const dateTimeIn = new Date();

    const result = await db.insert(taskTimesheets).values({
      logId,
      name: String(name).trim(),
      stampNumber: String(stampNumber).trim(),
      aircraftNumber: String(aircraftNumber).trim(),
      taskNumber: String(taskNumber).trim(),
      taskRevLevel: taskRevLevel ? String(taskRevLevel).trim() : null,
      rework: isRework,
      dateTimeIn,
      status: 'IN PROGRESS',
    });

    const insertId = Number(result[0].insertId);
    const [row] = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.id, insertId))
      .limit(1);

    return res.status(201).json(row);
  } catch (error) {
    return res.status(500).json({ error: 'Clock-in failed', message: String(error) });
  }
}
