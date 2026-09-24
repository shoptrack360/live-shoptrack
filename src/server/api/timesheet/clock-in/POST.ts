import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets, qaInspections, employeeTraining, toolingCertifications } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';

function isExpired(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const parts = dateStr.split('/');
  if (parts.length !== 3) return false;
  const [mm, dd, yyyy] = parts;
  const expiry = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return expiry < today;
}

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

    // ── Qualification check ───────────────────────────────────────────────────
    // Tech must have at least one active training record for this task.
    const qualified = await db
      .select({ id: employeeTraining.id })
      .from(employeeTraining)
      .where(
        and(
          eq(employeeTraining.employeeName, String(name).trim()),
          eq(employeeTraining.taskNumber, String(taskNumber).trim()),
          eq(employeeTraining.active, true),
        )
      )
      .limit(1);

    if (qualified.length === 0) {
      return res.status(403).json({
        error: `${String(name).trim()} is not qualified for task ${String(taskNumber).trim()}. Training record required before clocking in.`,
        code: 'NOT_QUALIFIED',
      });
    }

    // ── Red-tag check ─────────────────────────────────────────────────────────
    // Block clock-in if any active tools are past their expiry date.
    const allTools = await db
      .select({ toolId: toolingCertifications.toolId, toolName: toolingCertifications.toolName, expiryDate: toolingCertifications.expiryDate })
      .from(toolingCertifications)
      .where(eq(toolingCertifications.active, true));

    const redTagged = allTools.filter(t => isExpired(t.expiryDate));
    if (redTagged.length > 0) {
      const toolList = redTagged.map(t => t.toolId).join(', ');
      return res.status(403).json({
        error: `Clock-in blocked: ${redTagged.length} red-tagged tool(s) require recertification before work can proceed: ${toolList}`,
        code: 'RED_TAGGED_TOOLS',
        redTaggedTools: redTagged,
      });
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
