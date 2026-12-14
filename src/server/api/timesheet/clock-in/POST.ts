import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, qaInspections, employeeTraining, toolingCertifications, ncrWorkflow, recNcrForms, auditLog } from '../../../db/schema.js';
import { eq, and, desc, isNull, or, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { checkActiveSessions, checkActiveSessionsByName } from '../../../lib/active-session-guard.js';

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
  const rand = randomInt(1000, 10000);
  return `LOG-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── Resolve session once — used for role guard + admin bypass ────────────
    const rawHeader = req.headers['x-portal-token'];
    const portalToken = Array.isArray(rawHeader) ? rawHeader[0] : (rawHeader ?? '');
    // Use async variant — guarantees the in-memory cache is fully loaded before
    // checking, then falls back to a direct DB lookup. This prevents the race
    // condition where the cache hasn't finished loading after a server restart,
    // which caused isAdminRole to resolve false and blocked admin clock-ins with
    // "Missing required fields: stampNumber".
    const session = await validatePortalTokenAsync(portalToken);

    if (session && ['visitor'].includes(session.role.toLowerCase())) {
      return res.status(403).json({ error: 'Read-only access. Clock-in is not permitted for visitor accounts.', code: 'READ_ONLY' });
    }

    // Admin/system/owner roles are never required to supply a stamp number
    // Normalize role to lowercase — tokens issued before the auth fix may carry 'Admin'
    const isAdminRole = session ? ['admin', 'system', 'owner'].includes(session.role.toLowerCase()) : false;

    // mode: 'task' (default) | 'shop-ncr' | 'rec-ncr'
    const mode: string = String(req.body.mode ?? 'task').trim();

    // ── Auto-pause any currently active session ─────────────────────────────
    // When a tech clocks in to a second task, their currently active session is
    // automatically paused rather than blocked. This allows two (or more) paused
    // cards to coexist — the tech can resume either one independently.
    // Only active rows (dateTimeOut IS NULL, status IN PROGRESS) are auto-paused;
    // already-paused rows are left untouched.
    const rawStamp = String(req.body.stampNumber ?? '').trim();
    let autoPausedRow: { id: number; logId: string; taskNumber: string | null; aircraftNumber: string | null } | null = null;

    if (rawStamp) {
      const conflict = await checkActiveSessions(tenant.id, rawStamp);
      if (conflict) {
        // Auto-pause the active row by writing dateTimeOut = now
        const now = new Date();
        const [activeRow] = await db
          .select({ id: taskTimesheets.id, logId: taskTimesheets.logId, taskNumber: taskTimesheets.taskNumber, aircraftNumber: taskTimesheets.aircraftNumber, dateTimeIn: taskTimesheets.dateTimeIn, priorSeconds: taskTimesheets.priorSeconds })
          .from(taskTimesheets)
          .where(and(
            eq(taskTimesheets.tenantId, tenant.id),
            eq(taskTimesheets.stampNumber, rawStamp),
            eq(taskTimesheets.status, 'IN PROGRESS'),
            isNull(taskTimesheets.dateTimeOut),
          ))
          .limit(1);
        if (activeRow) {
          const segMs = now.getTime() - new Date(activeRow.dateTimeIn).getTime();
          const totalMs = segMs + (activeRow.priorSeconds ?? 0) * 1000;
          const totalHours = (totalMs / (1000 * 60 * 60)).toFixed(2);
          await db.update(taskTimesheets)
            .set({ dateTimeOut: now, totalHours, status: 'IN PROGRESS' })
            .where(eq(taskTimesheets.id, activeRow.id));
          autoPausedRow = { id: activeRow.id, logId: activeRow.logId, taskNumber: activeRow.taskNumber, aircraftNumber: activeRow.aircraftNumber };
        }
      }
    } else if (isAdminRole && session) {
      const adminName = String(req.body.name ?? session.username ?? '').trim();
      if (adminName) {
        const conflict = await checkActiveSessionsByName(tenant.id, adminName);
        if (conflict) {
          const now = new Date();
          const [activeRow] = await db
            .select({ id: taskTimesheets.id, logId: taskTimesheets.logId, taskNumber: taskTimesheets.taskNumber, aircraftNumber: taskTimesheets.aircraftNumber, dateTimeIn: taskTimesheets.dateTimeIn, priorSeconds: taskTimesheets.priorSeconds })
            .from(taskTimesheets)
            .where(and(
              eq(taskTimesheets.tenantId, tenant.id),
              sql`LOWER(name) = ${adminName.toLowerCase()}`,
              eq(taskTimesheets.status, 'IN PROGRESS'),
              isNull(taskTimesheets.dateTimeOut),
            ))
            .limit(1);
          if (activeRow) {
            const segMs = now.getTime() - new Date(activeRow.dateTimeIn).getTime();
            const totalMs = segMs + (activeRow.priorSeconds ?? 0) * 1000;
            const totalHours = (totalMs / (1000 * 60 * 60)).toFixed(2);
            await db.update(taskTimesheets)
              .set({ dateTimeOut: now, totalHours, status: 'IN PROGRESS' })
              .where(eq(taskTimesheets.id, activeRow.id));
            autoPausedRow = { id: activeRow.id, logId: activeRow.logId, taskNumber: activeRow.taskNumber, aircraftNumber: activeRow.aircraftNumber };
          }
        }
      }
    }

    // ── T-01/W-02 server-side 2-card limit ───────────────────────────────────
    // After the auto-pause above, count how many open cards this stamp still has.
    // "Open" = IN PROGRESS with no dateTimeOut (actively running or paused-but-open).
    // If already at 2, reject — the UI limit is now enforced server-side as well.
    // Admin/system/owner are exempt (they clock in by name, not stamp, and are
    // typically doing oversight work rather than holding multiple open tasks).
    if (rawStamp && !isAdminRole) {
      const [{ openCount }] = await db
        .select({ openCount: sql<number>`COUNT(*)` })
        .from(taskTimesheets)
        .where(and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.stampNumber, rawStamp),
          eq(taskTimesheets.status, 'IN PROGRESS'),
          isNull(taskTimesheets.dateTimeOut),
        ));
      if (Number(openCount) >= 2) {
        return res.status(409).json({
          error: 'Maximum of 2 active cards reached. Clock out or close an existing task before starting a new one.',
          code: 'MAX_CARDS_REACHED',
        });
      }
    }

    // ── SHOP NCR clock-in ─────────────────────────────────────────────────────
    if (mode === 'shop-ncr') {
      const { name, stampNumber, ncrNumber } = req.body;
      if (!name || (!stampNumber && !isAdminRole) || !ncrNumber) {
        return res.status(400).json({ error: 'Missing required fields: name, stampNumber, ncrNumber' });
      }

      // Verify NCR exists and is active
      const [ncr] = await db
        .select({ ncrNumber: ncrWorkflow.ncrNumber, aircraftSN: ncrWorkflow.aircraftSN, taskNumber: ncrWorkflow.taskNumber })
        .from(ncrWorkflow)
        .where(
          and(
            eq(ncrWorkflow.tenantId, tenant.id),
            eq(ncrWorkflow.ncrNumber, String(ncrNumber).trim()),
            or(eq(ncrWorkflow.ncrStatus, 'OPEN'), eq(ncrWorkflow.ncrStatus, 'STEP4_SIGNED')),
            isNull(ncrWorkflow.supersededBy),
          )
        )
        .limit(1);

      if (!ncr) {
        return res.status(404).json({ error: `NCR ${ncrNumber} not found or is not active.` });
      }

      const logId = generateLogId();
      const result = await db.insert(taskTimesheets).values({
        tenantId:      tenant.id,
        logId,
        name:          String(name).trim().toLowerCase(),
        stampNumber:   String(stampNumber).trim(),
        aircraftNumber: ncr.aircraftSN,
        taskNumber:    ncr.taskNumber ?? '',
        ncrNumber:     ncr.ncrNumber,
        rework:        true,   // ALL NCR hours are rework — hardcoded, no toggle
        dateTimeIn:    new Date(),
        status:        'IN PROGRESS',
      });

      const insertId = Number(result[0].insertId);
      const [row] = await db.select().from(taskTimesheets).where(eq(taskTimesheets.id, insertId)).limit(1);

      // Audit log — shop-ncr clock-in
      try {
        await db.insert(auditLog).values({
          tenantId:   tenant.id,
          username:   String(name).trim().toLowerCase(),
          action:     'CLOCK_IN',
          entityType: 'task_timesheets',
          entityId:   String(logId),
          newValue:   JSON.stringify({ ncrNumber: String(ncrNumber).trim(), mode: 'shop-ncr', rework: true }),
          ipAddress:  req.ip ?? null,
          userAgent:  req.headers['user-agent']?.slice(0, 512) ?? null,
        });
      } catch { /* non-fatal */ }

      return res.status(201).json({ ...row, autoPausedRow });
    }

    // ── REC NCR clock-in ──────────────────────────────────────────────────────
    if (mode === 'rec-ncr') {
      const { name, stampNumber, recNcrNumber } = req.body;
      if (!name || (!stampNumber && !isAdminRole) || !recNcrNumber) {
        return res.status(400).json({ error: 'Missing required fields: name, stampNumber, recNcrNumber' });
      }

      // Verify Rec NCR exists and is active — auto-populate PO/Kit/Part
      const [rncr] = await db
        .select({
          recNcrNumber: recNcrForms.recNcrNumber,
          poNumber:     recNcrForms.poNumber,
          kitNumber:    recNcrForms.kitNumber,
          partNumber:   recNcrForms.partNumber,
        })
        .from(recNcrForms)
        .where(
          and(
            eq(recNcrForms.tenantId, tenant.id),
            eq(recNcrForms.recNcrNumber, String(recNcrNumber).trim()),
            or(eq(recNcrForms.ncrStatus, 'OPEN'), eq(recNcrForms.ncrStatus, 'STEP4_SIGNED')),
            isNull(recNcrForms.supersededBy),
          )
        )
        .limit(1);

      if (!rncr) {
        return res.status(404).json({ error: `Rec NCR ${recNcrNumber} not found or is not active.` });
      }

      const logId = generateLogId();
      const result = await db.insert(taskTimesheets).values({
        tenantId:      tenant.id,
        logId,
        name:          String(name).trim().toLowerCase(),
        stampNumber:   String(stampNumber).trim(),
        // No aircraftSN for Rec NCRs — use a sentinel so the row is identifiable
        aircraftNumber: `REC-NCR`,
        taskNumber:    rncr.recNcrNumber,
        ncrNumber:     rncr.recNcrNumber,
        poNumber:      rncr.poNumber,
        kitNumber:     rncr.kitNumber,
        partNumber:    rncr.partNumber ?? null,
        rework:        true,   // ALL Rec NCR rework hours are rework — hardcoded
        dateTimeIn:    new Date(),
        status:        'IN PROGRESS',
      });

      const insertId = Number(result[0].insertId);
      const [row] = await db.select().from(taskTimesheets).where(eq(taskTimesheets.id, insertId)).limit(1);

      // Audit log — rec-ncr clock-in
      try {
        await db.insert(auditLog).values({
          tenantId:   tenant.id,
          username:   String(name).trim().toLowerCase(),
          action:     'CLOCK_IN',
          entityType: 'task_timesheets',
          entityId:   String(logId),
          newValue:   JSON.stringify({ recNcrNumber: String(recNcrNumber).trim(), mode: 'rec-ncr', rework: true }),
          ipAddress:  req.ip ?? null,
          userAgent:  req.headers['user-agent']?.slice(0, 512) ?? null,
        });
      } catch { /* non-fatal */ }

      return res.status(201).json({ ...row, autoPausedRow });
    }

    // ── TASK clock-in (default) ───────────────────────────────────────────────
    const { name, stampNumber, aircraftNumber, taskNumber, taskRevLevel, rework } = req.body;

    if (!name || (!stampNumber && !isAdminRole) || !aircraftNumber || !taskNumber) {
      return res.status(400).json({ error: 'Missing required fields: name, stampNumber, aircraftNumber, taskNumber' });
    }

    // ── Qualification check ───────────────────────────────────────────────────
    const TEST_ACCOUNTS = ['admin', 'system', 'owner'];
    const isTestAccount = TEST_ACCOUNTS.includes(String(name).trim().toLowerCase());

    if (!isTestAccount) {
      const qualified = await db
        .select({ id: employeeTraining.id })
        .from(employeeTraining)
        .where(
          and(
            eq(employeeTraining.tenantId, tenant.id),
            sql`LOWER(${employeeTraining.employeeName}) = LOWER(${String(name).trim()})`,
            eq(employeeTraining.taskNumber, String(taskNumber).trim()),
            eq(employeeTraining.active, 1 as unknown as boolean),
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
        .where(and(eq(toolingCertifications.tenantId, tenant.id), eq(toolingCertifications.active, 1 as unknown as boolean)));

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
    const pausedRow = await db
      .select({
        rework:       taskTimesheets.rework,
        dateTimeIn:   taskTimesheets.dateTimeIn,
        dateTimeOut:  taskTimesheets.dateTimeOut,
        priorSeconds: taskTimesheets.priorSeconds,
      })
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

    // Accumulate seconds from the paused segment so clock-out can sum all segments.
    let accumulatedPriorSeconds = 0;
    if (isResume && pausedRow[0].dateTimeOut) {
      const segMs = new Date(pausedRow[0].dateTimeOut).getTime() - new Date(pausedRow[0].dateTimeIn).getTime();
      const segSeconds = Math.max(0, Math.floor(segMs / 1000));
      accumulatedPriorSeconds = (pausedRow[0].priorSeconds ?? 0) + segSeconds;
    }

    // Auto-rework: most-recent QA inspection only — not any historical rejection
    // Also: any return to a previously COMPLETE task is automatically rework
    let isRework: boolean;
    if (isResume) {
      isRework = Boolean(pausedRow[0].rework);
    } else {
      // Check for a prior COMPLETE row on the same aircraft + task (any worker)
      const priorComplete = await db
        .select({ id: taskTimesheets.id })
        .from(taskTimesheets)
        .where(
          and(
            eq(taskTimesheets.tenantId, tenant.id),
            eq(taskTimesheets.aircraftNumber, String(aircraftNumber).trim()),
            eq(taskTimesheets.taskNumber, String(taskNumber).trim()),
            eq(taskTimesheets.status, 'COMPLETE'),
          )
        )
        .limit(1);

      const hasPriorComplete = priorComplete.length > 0;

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

      // Force rework if: manual toggle, QA rejection, OR prior COMPLETE exists
      isRework = Boolean(rework) || latestIsRejected || hasPriorComplete;
    }

    const logId = generateLogId();
    const dateTimeIn = new Date();

    const result = await db.insert(taskTimesheets).values({
      tenantId: tenant.id,
      logId,
      name: String(name).trim().toLowerCase(),
      stampNumber: String(stampNumber).trim(),
      aircraftNumber: String(aircraftNumber).trim(),
      taskNumber: String(taskNumber).trim(),
      taskRevLevel: taskRevLevel ? String(taskRevLevel).trim() : null,
      rework: isRework,
      dateTimeIn,
      priorSeconds: accumulatedPriorSeconds,
      status: 'IN PROGRESS',
    });

    const insertId = Number(result[0].insertId);
    const [row] = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.id, insertId))
      .limit(1);

    // ── Audit log — clock-in event ────────────────────────────────────────────
    try {
      await db.insert(auditLog).values({
        tenantId:   tenant.id,
        username:   String(name).trim().toLowerCase(),
        action:     'CLOCK_IN',
        entityType: 'task_timesheets',
        entityId:   String(logId),
        newValue:   JSON.stringify({
          aircraftNumber: String(aircraftNumber).trim(),
          taskNumber:     String(taskNumber).trim(),
          rework:         isRework,
          mode:           'task',
        }),
        ipAddress:  req.ip ?? null,
        userAgent:  req.headers['user-agent']?.slice(0, 512) ?? null,
      });
    } catch { /* non-fatal — don't fail the clock-in */ }

    return res.status(201).json({ ...row, autoPausedRow });
  } catch (error) {
    return res.status(500).json({ error: 'Clock-in failed', message: String(error) });
  }
}
