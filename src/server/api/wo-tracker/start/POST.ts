import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker, qaInspections, toolingCertifications } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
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
  return `WO-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── Role guard: visitor and demo are read-only ────────────────────────────
    const session = validatePortalToken(req.headers['x-portal-token']);
    if (session && ['visitor', 'demo'].includes(session.role)) {
      return res.status(403).json({ error: 'Read-only access. Starting a WO is not permitted for visitor or demo accounts.', code: 'READ_ONLY' });
    }

    const { name, stampNumber, workOrderNumber, aircraftSN, stepNumber, rework } = req.body;

    // Aircraft S/N is optional — some WOs are facility-level or task-level jobs
    // not tied to a specific aircraft (tooling, training, general shop tasks).
    // Hours without an S/N still save and appear in the log but are excluded
    // from the per-aircraft dashboard rollup by design.
    if (!name || !stampNumber || !workOrderNumber || !stepNumber) {
      return res.status(400).json({ error: 'Missing required fields: name, stampNumber, workOrderNumber, stepNumber' });
    }

    // ── Red-tag check (skipped for test accounts) ─────────────────────────────
    const TEST_ACCOUNTS = ['admin', 'system'];
    const isTestAccount = TEST_ACCOUNTS.includes(String(name).trim().toLowerCase());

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

    // Auto-rework: check for an open QA REJECTED record for this WO# + Step
    const qaRejection = await db
      .select({ id: qaInspections.id })
      .from(qaInspections)
      .where(
        and(
          eq(qaInspections.tenantId, tenant.id),
          eq(qaInspections.inspectionType, 'WO_STEP'),
          eq(qaInspections.workOrderNumber, String(workOrderNumber).trim()),
          eq(qaInspections.stepNumber, String(stepNumber).trim()),
          eq(qaInspections.result, 'REJECTED'),
        )
      )
      .limit(1);

    const isRework = Boolean(rework) || qaRejection.length > 0;

    const logId = generateLogId();
    const dateTimeIn = new Date();

    const result = await db.insert(woTracker).values({
      tenantId: tenant.id,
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
