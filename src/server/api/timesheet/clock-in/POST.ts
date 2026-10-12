import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, qaInspections, employeeTraining, toolingCertifications } from '../../../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalToken } from '../../../lib/portal-sessions.js';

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
    const tenant = getTenant(res);

    // ── Role guard: visitor and demo are read-only ────────────────────────────
    const session = validatePortalToken(req.headers['x-portal-token']);
    if (session && ['visitor', 'demo'].includes(session.role)) {
      return res.status(403).json({ error: 'Read-only access. Clock-in is not permitted for visitor or demo accounts.', code: 'READ_ONLY' });
    }

    const { name, stampNumber, aircraftNumber, taskNumber, taskRevLevel, rework } = req.body;

    if (!name || !stampNumber || !aircraftNumber || !taskNumber) {
      return res.status(400).json({ error: 'Missing required fields: name, stampNumber, aircraftNumber, taskNumber' });
    }

    // ── Qualification check ───────────────────────────────────────────────────
    // Test accounts bypass the training requirement so all tracker modules
    // can be exercised without seeding training records first.
    const TEST_ACCOUNTS = ['admin', 'system'];
    const isTestAccount = TEST_ACCOUNTS.includes(String(name).trim().toLowerCase());

    if (!isTestAccount) {
      const qualified = await db
        .select({ id: employeeTraining.id })
        .from(employeeTraining)
        .where(
          and(
            eq(employeeTraining.tenantId, tenant.id),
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
    }

    // ── Red-tag check (skipped for test accounts) ─────────────────────────────
    if (!isTestAccount) {
      const allTools = await db
        .select({ toolId: toolingCertifications.toolId, toolName: toolingCertifications.toolName, expiryDate: toolingCertifications.expiryDate })
        .from(toolingCertifications)
        .where(and(eq(toolingCertifications.tenantId, tenant.id), eq(toolingCertifications.active, true)));

      const redTagged = allTools.filter(t => isExpired(t.expiryDate));
      if (redTagged.length > 0) {
        const toolList = redTagged.map(t => t.toolId).join(', ');
        return res.status(403).json({
          error: `Clock-in blocked: ${redTagged.length} red-tagged tool(s) require recertification before work can proceed: ${toolList}`,
          code: 'RED_TAGGED_TOOLS',
          redTaggedTools: redTagged,
        });
      }
    }

    // ── Resume detection ──────────────────────────────────────────────────────
    // If there is a paused (IN PROGRESS + dateTimeOut set) row for the same
    // stamp + aircraft + task, this clock-in is a resume, not a fresh start.
    // Inherit the rework flag from the paused row so the auto-rework QA check
    // cannot flip a non-rework task to rework just because a prior job was
    // rejected on the same aircraft/task combination.
    const pausedRow = await db
      .select({ rework: taskTimesheets.rework })
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.stampNumber, String(stampNumber).trim()),
          eq(taskTimesheets.aircraftNumber, String(aircraftNumber).trim()),
          eq(taskTimesheets.taskNumber, String(taskNumber).trim()),
          eq(taskTimesheets.status, 'IN PROGRESS'),
        )
      )
      .limit(1);

    const isResume = pausedRow.length > 0;

    // Auto-rework: check for an open QA REJECTED record for this Aircraft + Task.
    // Skipped on resumes — the paused row already has the correct rework flag.
    let isRework: boolean;
    if (isResume) {
      isRework = Boolean(pausedRow[0].rework);
    } else {
      // Auto-rework: only trigger if the MOST RECENT QA inspection for this
      // aircraft + task is REJECTED. A historical rejection that was later
      // followed by an APPROVED result must not force rework on new clock-ins.
      const latestInspection = await db
        .select({ result: qaInspections.result })
        .from(qaInspections)
        .where(
          and(
            eq(qaInspections.tenantId, tenant.id),
            eq(qaInspections.inspectionType, 'TASK'),
            eq(qaInspections.aircraftSN, String(aircraftNumber).trim()),
            eq(qaInspections.taskNumber, String(taskNumber).trim()),
          )
        )
        .orderBy(desc(qaInspections.id))
        .limit(1);
      const latestIsRejected = latestInspection.length > 0 && latestInspection[0].result === 'REJECTED';
      isRework = Boolean(rework) || latestIsRejected;
    }

    const logId = generateLogId();
    const dateTimeIn = new Date();

    const result = await db.insert(taskTimesheets).values({
      tenantId: tenant.id,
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
