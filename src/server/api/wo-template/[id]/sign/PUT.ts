/**
 * PUT /api/wo-template/:id/sign
 *
 * Signs a step on a WO Template. Locks that section permanently.
 * Body: { step: 1–7, signedBy: string, stampNumber?: string,
 *         fields?: Record<string, unknown> }
 *
 * Status transitions:
 *   Step 4 sign → STEP4_SIGNED
 *   Step 5 sign → QA1_PASSED | QA1_FAILED  (based on fields.qa1Result: APPROVED | REJECTED)
 *   Step 6 sign → FINAL_APPROVED | FINAL_REJECTED  (based on fields.qaFinalResult)
 *   Step 7 sign → CLOSED  + compliance email fires
 *
 * Print unlocks: steps 5, 6, 7 (frontend checks woStatus)
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { woTemplates, qaInspections, woSteps } from '../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { sendEmail } from '../../../../email.js';
import { getComplianceRecipients } from '../../../../lib/compliance-recipients.js';
import { getSecret } from '#airo/secrets';

async function sendWoClosureEmail(
  id: number,
  signedBy: string,
  stampNumber: string | undefined,
  closedAt: Date,
  isMfg = false,
) {
  try {
    const base = getComplianceRecipients();
    const plannerEmail = getSecret('PLANNING_REPORT_EMAIL') as string | undefined;
    const recipients = [...new Set([...base, ...(plannerEmail ? [plannerEmail] : [])])];
    const rows = await db.select().from(woTemplates).where(eq(woTemplates.id, id)).limit(1);
    if (!rows.length) return;
    const w = rows[0];

    const dateStr = closedAt.toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric',
    });

    const summaryLines = [
      `WO Template #:   ${w.woNumber}`,
      `WO Type:         ${isMfg ? 'Manufacturing (MFG)' : 'MRO / Maintenance'}`,
      `Work Order #:    ${w.workOrderNumber}`,
      `Aircraft S/N:    ${w.aircraftSN ?? '—'}`,
      `Task #:          ${w.taskNumber}`,
      `Rev Level:       ${w.revLevel ?? '—'}`,
      `Initiated By:    ${w.initiatedBy}`,
      `Est. Hours:      ${w.estimatedHours ?? '—'}`,
      `Actual Hours:    ${w.actualHours ?? '—'}`,
      `Tech Stamp:      ${w.techStamp ?? '—'}`,
      `QA1 Result:      ${w.qa1Result ?? '—'}`,
      `Final QA Result: ${w.qaFinalResult ?? '—'}`,
      `QA Final Stamp:  ${w.qaFinalStamp ?? '—'}`,
      `Closed By:       ${signedBy}${stampNumber ? ` (Stamp: ${stampNumber})` : ''}`,
      `Closed At:       ${closedAt.toISOString()}`,
    ];

    const closureStep = isMfg
      ? 'Step 6 (QA Final Sign-Off)'
      : 'Step 7 (Supervisor Close-Out)';
    const woTypeLabel = isMfg ? 'Manufacturing WO' : 'Work Order Template';

    const summaryHtml = summaryLines
      .map(l => {
        const colonIdx = l.indexOf(':');
        const lbl = l.slice(0, colonIdx);
        const val = l.slice(colonIdx + 1).trim();
        return `<tr>
          <td style="padding:3px 12px 3px 0;color:#888;font-size:11px;white-space:nowrap;">${lbl}:</td>
          <td style="padding:3px 0;font-size:12px;color:#111;">${val}</td>
        </tr>`;
      })
      .join('');

    await sendEmail({
      to: recipients,
      subject: `[ShopTrack 360] Work Order #${w.woNumber} CLOSED — ${dateStr}`,
      fromName: 'ShopTrack 360 Compliance',
      sameDomainFallback: true,
      html: `
        <div style="font-family:monospace;font-size:13px;color:#111;max-width:560px;">
          <p style="margin:0 0 12px;">
            <strong>ShopTrack 360 — ${woTypeLabel} Closed</strong>
          </p>
          <p style="margin:0 0 16px;font-size:12px;color:#444;">
            The following ${woTypeLabel} has completed all workflow steps and has been
            <strong>CLOSED</strong> by ${closureStep} sign-off.
          </p>
          <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
            ${summaryHtml}
          </table>
          <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />
          <p style="font-size:11px;color:#888;">
            This notification was sent automatically when ${closureStep} was
            completed in the ShopTrack 360 portal.
          </p>
        </div>
      `,
      text: [
        `ShopTrack 360 — ${woTypeLabel} CLOSED`,
        ``,
        ...summaryLines,
        ``,
        `This notification was sent automatically when ${closureStep} was completed.`,
      ].join('\n'),
    });
  } catch (emailErr) {
    console.error('[wo-template/sign] Closure email failed:', String(emailErr));
  }
}

// Role gates mirror WO_STEP_ROLE_GATES in the frontend — kept in sync here.
const STEP_ROLE_GATES: Record<number, string[]> = {
  1: ['inspector', 'manufacturing_engineer', 'admin', 'system', 'owner'],
  2: ['manufacturing_engineer', 'admin', 'system', 'owner'],
  3: ['manufacturing_engineer', 'admin', 'system', 'owner'],
  4: ['tech', 'manufacturing_engineer', 'admin', 'system', 'owner'],
  5: ['qa', 'admin', 'system', 'owner'],
  6: ['qa', 'admin', 'system', 'owner'],
  7: ['admin', 'system', 'owner'],
};

export default async function handler(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { step, signedBy, stampNumber, fields, role } = req.body as {
      step: number;
      signedBy: string;
      stampNumber?: string;
      fields?: Record<string, unknown>;
      role?: string;
    };

    if (!id || !step || !signedBy) {
      return res.status(400).json({ error: 'id, step, and signedBy are required' });
    }

    // ── Guard 1: step must be in range ────────────────────────────────────────
    if (step < 1 || step > 7) {
      return res.status(400).json({ error: 'Invalid step number (1–7)' });
    }

    // ── Guard 2: fetch current WO state and verify step order ─────────────────
    const woRows = await db
      .select({ currentStep: woTemplates.currentStep, woType: woTemplates.woType })
      .from(woTemplates)
      .where(eq(woTemplates.id, id))
      .limit(1);

    if (!woRows.length) {
      return res.status(404).json({ error: 'WO not found' });
    }

    const { currentStep, woType } = woRows[0];

    if (currentStep !== step) {
      return res.status(409).json({
        error: `Step out of order — WO is on step ${currentStep}, cannot sign step ${step}`,
      });
    }

    // ── Guard 2b: verify all prior steps are signed (sequential enforcement) ──
    // Fetch the full WO row to check prior step signatures
    const fullWoRows = await db
      .select()
      .from(woTemplates)
      .where(eq(woTemplates.id, id))
      .limit(1);
    if (fullWoRows.length) {
      const w = fullWoRows[0] as Record<string, unknown>;
      for (let s = 1; s < step; s++) {
        if (!w[`step${s}SignedBy`]) {
          return res.status(409).json({
            error: `Section ${s} must be signed before signing Section ${step}`,
          });
        }
      }
    }

    // ── Guard 3: role must be permitted for this step ─────────────────────────
    // eslint-disable-next-line security/detect-object-injection
    const allowedRoles = STEP_ROLE_GATES[step] ?? [];
    if (role && !allowedRoles.includes(role)) {
      return res.status(403).json({
        error: `Role '${role}' is not permitted to sign step ${step}`,
      });
    }

    const isMfg = woType === 'mfg';
    const now = new Date();
    const update: Record<string, unknown> = {
      currentStep: step + 1,
      ...fields,
    };

    switch (step) {
      case 1:
        update.step1SignedBy = signedBy;
        update.step1SignedAt = now;
        break;
      case 2:
        update.step2SignedBy = signedBy;
        update.step2SignedAt = now;
        break;
      case 3:
        update.step3SignedBy = signedBy;
        update.step3SignedAt = now;
        break;
      case 4:
        update.step4SignedBy = signedBy;
        update.step4SignedAt = now;
        if (stampNumber) update.techStamp = stampNumber;
        update.woStatus = 'STEP4_SIGNED';
        break;
      case 5: {
        update.step5SignedBy = signedBy;
        update.step5SignedAt = now;
        if (stampNumber) update.qa1Stamp = stampNumber;
        const qa1 = (fields?.qa1Result as string | undefined) ?? 'APPROVED';
        update.woStatus = qa1 === 'REJECTED' ? 'QA1_FAILED' : 'QA1_PASSED';

        // Write qaInspections rows for each planned step so the WO Tracker
        // dropdown (wo-steps/GET) sees these approvals and filters accordingly.
        // stepResults from the frontend carries per-step results when available;
        // otherwise fall back to the overall qa1Result for all planned steps.
        try {
          const stepResults = Array.isArray(fields?.stepResults)
            ? (fields.stepResults as { stepNumber: string | number; result: string }[])
            : [];

          // Fetch planned steps for this WO
          const woRow = await db.select({
            workOrderNumber: woTemplates.workOrderNumber,
            woNumber: woTemplates.woNumber,
            plannedSteps: woTemplates.plannedSteps,
            tenantId: woTemplates.tenantId,
          }).from(woTemplates).where(eq(woTemplates.id, id)).limit(1);

          if (woRow.length) {
            const { workOrderNumber: woNum, woNumber, plannedSteps, tenantId: woTenantId } = woRow[0];
            const effectiveWoNum = woNum ?? woNumber;

            // Parse planned steps from JSON or fall back to wo_steps table
            let plannedStepList: { seq: number }[] = [];
            try {
              plannedStepList = (JSON.parse(plannedSteps ?? '[]') as { seq: number }[]);
            } catch { plannedStepList = []; }

            if (plannedStepList.length === 0) {
              const woStepRows = await db
                .select({ stepNumber: woSteps.stepNumber })
                .from(woSteps)
                .where(and(eq(woSteps.tenantId, woTenantId), eq(woSteps.woId, id)));
              plannedStepList = woStepRows.map(r => ({ seq: r.stepNumber }));
            }

            // Write one qaInspections row per planned step
            for (const ps of plannedStepList) {
              const stepNum = String(ps.seq);
              // Use per-step result if provided, otherwise use overall qa1Result
              const perStep = stepResults.find(sr => String(sr.stepNumber) === stepNum);
              const stepResult = perStep?.result ?? qa1;

              // Avoid duplicate: skip if an APPROVED row already exists for this step
              const existing = await db
                .select({ id: qaInspections.id })
                .from(qaInspections)
                .where(and(
                  eq(qaInspections.tenantId, woTenantId),
                  eq(qaInspections.inspectionType, 'WO_STEP'),
                  eq(qaInspections.workOrderNumber, effectiveWoNum ?? ''),
                  eq(qaInspections.stepNumber, stepNum),
                  eq(qaInspections.result, 'APPROVED'),
                ))
                .limit(1);

              if (existing.length === 0) {
                const inspId = `WO-QA5-${effectiveWoNum}-S${stepNum}-${Date.now()}`;
                await db.insert(qaInspections).values({
                  tenantId: woTenantId,
                  inspectionId: inspId,
                  inspectorName: signedBy,
                  inspectorStamp: stampNumber ?? '',
                  inspectionType: 'WO_STEP',
                  workOrderNumber: effectiveWoNum ?? '',
                  stepNumber: stepNum,
                  result: stepResult,
                  ncrRequired: false,
                  notes: (fields?.qa1Notes as string | undefined) ?? null,
                });
              }
            }
          }
        } catch (qaWriteErr) {
          // Non-fatal — log but don't block the sign-off
          console.error('[wo-template/sign step5] qaInspections write failed:', String(qaWriteErr));
        }
        break;
      }
      case 6: {
        update.step6SignedBy = signedBy;
        update.step6SignedAt = now;
        if (stampNumber) update.qaFinalStamp = stampNumber;
        const qaFinal = (fields?.qaFinalResult as string | undefined) ?? 'APPROVED';
        // For Mfg WOs (no step 7), step 6 sign-off closes the WO
        if (isMfg) {
          update.woStatus = qaFinal === 'REJECTED' ? 'FINAL_REJECTED' : 'CLOSED';
        } else {
          update.woStatus = qaFinal === 'REJECTED' ? 'FINAL_REJECTED' : 'FINAL_APPROVED';
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (db.update(woTemplates) as any).set(update).where(eq(woTemplates.id, id));
        // MFG closes at step 6 — fire closure email now (non-blocking)
        if (isMfg && update.woStatus === 'CLOSED') {
          void sendWoClosureEmail(id, signedBy, stampNumber, now, true);
        }
        return res.json({ ok: true });
      }
      case 7:
        update.step7SignedBy = signedBy;
        update.step7SignedAt = now;
        if (stampNumber) update.supervisorStamp = stampNumber;
        update.woStatus = 'CLOSED';
        break;
      default:
        return res.status(400).json({ error: 'Invalid step number (1–7)' });
    }

    // Steps 1–5 and 7 fall through here; step 6 returns early above.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db.update(woTemplates) as any).set(update).where(eq(woTemplates.id, id));

    // MRO step 7 → fire closure email (non-blocking); MFG fires early-return in case 6
    if (step === 7) {
      void sendWoClosureEmail(id, signedBy, stampNumber, now, false);
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to sign WO Template step', message: String(err) });
  }
}
