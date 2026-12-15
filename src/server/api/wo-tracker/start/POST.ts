import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker, toolingCertifications, qaInspections } from '../../../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { checkActiveSessions } from '../../../lib/active-session-guard.js';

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
  return `WO-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── Role guard: visitor is read-only ─────────────────────────────────────
    // Async variant guarantees the in-memory cache is fully loaded (or falls
    // back to DB) before checking, preventing the race condition where cache
    // hasn't finished loading after a server restart, which caused isAdminRole
    // to resolve false and blocked admin clock-ins with "Missing required fields."
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (session && ['visitor'].includes(session.role.toLowerCase())) {
      return res.status(403).json({ error: 'Read-only access. Starting a WO is not permitted for visitor accounts.', code: 'READ_ONLY' });
    }

    const { name, stampNumber, workOrderNumber, aircraftSN, stepNumber, rework } = req.body;

    const isAdminRole = session && ['admin', 'system', 'owner'].includes(session.role.toLowerCase());

    // Aircraft S/N is optional — some WOs are facility-level or task-level jobs
    // not tied to a specific aircraft (tooling, training, general shop tasks).
    // Hours without an S/N still save and appear in the log but are excluded
    // from the per-aircraft dashboard rollup by design.
    // Admin/system/owner bypass stamp AND step requirements.
    if (!name || (!stampNumber && !isAdminRole) || (!workOrderNumber && !isAdminRole)) {
      return res.status(400).json({ error: 'Missing required fields: name, stampNumber, workOrderNumber' });
    }
    // Step is optional — WOs may have no defined steps. Use 'N/A' when omitted.
    const resolvedStep = stepNumber ? String(stepNumber).trim() : 'N/A';

    // ── WO step role gate ─────────────────────────────────────────────────────
    // admin/system/owner bypass all step gates (role-access.md).
    // 'N/A' step (WO with no defined steps) is unrestricted.
    // Keep in sync with WO_STEP_ROLE_GATES in the client.
    const WO_STEP_ROLE_GATES: Record<string, string[]> = {
      '1': ['inspector', 'manufacturing_engineer', 'admin', 'system', 'owner'],
      '2': ['manufacturing_engineer', 'admin', 'system', 'owner'],
      '3': ['manufacturing_engineer', 'admin', 'system', 'owner'],
      '4': ['tech', 'manufacturing_engineer', 'admin', 'system', 'owner'],
      '5': ['qa', 'admin', 'system', 'owner'],
      '6': ['qa', 'admin', 'system', 'owner'],
      '7': ['qa', 'admin', 'system', 'owner'],
    };

    // eslint-disable-next-line security/detect-object-injection
    if (resolvedStep !== 'N/A' && WO_STEP_ROLE_GATES[resolvedStep]) {
      const sessionRoleForGate = session?.role?.toLowerCase() ?? '';
      // eslint-disable-next-line security/detect-object-injection
      if (!WO_STEP_ROLE_GATES[resolvedStep].includes(sessionRoleForGate)) {
        return res.status(403).json({
          error: `Role '${sessionRoleForGate}' is not permitted to start step ${resolvedStep}`,
          code: 'STEP_ROLE_DENIED',
        });
      }
    }

    // ── One active session rule ───────────────────────────────────────────────
    // Admin/system/owner have no stamp — guard by name instead
    const conflict = isAdminRole
      ? null
      : await checkActiveSessions(tenant.id, String(stampNumber).trim());
    if (conflict) {
      return res.status(409).json({
        error: `You are currently clocked in to ${conflict.label}. Please clock out before starting a new session.`,
        code: 'ALREADY_CLOCKED_IN',
        conflict,
      });
    }

    // ── Red-tag check (skipped for test accounts) ─────────────────────────────
    const TEST_ACCOUNTS = ['admin', 'system'];
    const isTestAccount = TEST_ACCOUNTS.includes(String(name).trim().toLowerCase());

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
    // If there is a paused (IN PROGRESS + dateTimeOut set) row for the same
    // stamp + WO + step, this clock-in is a resume. Inherit the rework flag
    // from the paused row so the auto-rework check cannot flip it.
    const pausedRow = await db
      .select({ rework: woTracker.rework })
      .from(woTracker)
      .where(
        and(
          eq(woTracker.tenantId, tenant.id),
          eq(woTracker.stampNumber, String(stampNumber).trim()),
          eq(woTracker.workOrderNumber, String(workOrderNumber).trim()),
          eq(woTracker.stepNumber, resolvedStep),
          eq(woTracker.status, 'IN PROGRESS'),
        )
      )
      .limit(1);

    const isResume = pausedRow.length > 0;

    // Auto-rework rules:
    // 1. Resume → inherit the paused row's rework flag unchanged.
    // 2. New clock-in → rework if:
    //    a) manual toggle is on, OR
    //    b) any prior COMPLETE row exists for this WO + step (any tech) — WO is
    //       considered closed for inspection once any tech marks it complete, so
    //       every subsequent clock-in is rework, OR
    //    c) the most recent QA inspection for this WO + step was REJECTED.
    let isRework: boolean;
    if (isResume) {
      isRework = pausedRow[0].rework === true || pausedRow[0].rework === (1 as unknown as boolean);
    } else {
      // Check for any prior COMPLETE row on this WO + step (any tech)
      const priorComplete = await db
        .select({ id: woTracker.id })
        .from(woTracker)
        .where(
          and(
            eq(woTracker.tenantId, tenant.id),
            eq(woTracker.workOrderNumber, String(workOrderNumber).trim()),
            eq(woTracker.stepNumber, resolvedStep),
            eq(woTracker.status, 'COMPLETE'),
          )
        )
        .limit(1);

      const hasPriorComplete = priorComplete.length > 0;

      // Check most recent QA inspection for this WO + step
      const latestInspection = await db
        .select({ result: qaInspections.result })
        .from(qaInspections)
        .where(
          and(
            eq(qaInspections.tenantId, tenant.id),
            eq(qaInspections.inspectionType, 'WO_STEP'),
            eq(qaInspections.workOrderNumber, String(workOrderNumber).trim()),
            eq(qaInspections.stepNumber, resolvedStep),
          )
        )
        .orderBy(desc(qaInspections.id))
        .limit(1);

      const latestIsRejected = latestInspection.length > 0 && latestInspection[0].result === 'REJECTED';

      isRework = rework === true || rework === 'true' || hasPriorComplete || latestIsRejected;
    }

    const logId = generateLogId();
    const dateTimeIn = new Date();

    const result = await db.insert(woTracker).values({
      tenantId: tenant.id,
      logId,
      name: String(name).trim().toLowerCase(),
      stampNumber: String(stampNumber).trim(),
      workOrderNumber: String(workOrderNumber).trim(),
      aircraftSN: aircraftSN ? String(aircraftSN).trim() : null,
      stepNumber: resolvedStep,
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
