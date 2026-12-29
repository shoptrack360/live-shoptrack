/**
 * PUT /api/ncr/workflow/:id/sign
 *
 * Signs a specific step on an NCR. Locks that section permanently.
 * Body: { type: 'shop'|'rec', step: 1|2|3|4|5|6, signedBy: string,
 *         stampNumber?: string, fields?: Record<string,unknown> }
 *
 * Step 4 sign also sets ncrStatus = 'STEP4_SIGNED' (triggers blue in log).
 * Step 6 sign sets ncrStatus = 'CLOSED' and fires a closure email to
 * compliance recipients (see src/server/lib/compliance-recipients.ts).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/index.js';
import { ncrWorkflow, recNcrForms, tenants } from '../../../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { sendEmail } from '../../../../../email.js';
import { getComplianceRecipients } from '../../../../../lib/compliance-recipients.js';

async function sendNcrClosureEmail(
  type: 'shop' | 'rec',
  id: number,
  signedBy: string,
  stampNumber: string | undefined,
  closedAt: Date,
  tenantQaEmail?: string | null,
  tenantShopEmail?: string | null,
) {
  try {
    // Compliance recipients (global) + tenant QA + tenant Shop
    const base = getComplianceRecipients();
    const extra = [tenantQaEmail, tenantShopEmail]
      .filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
      .map(e => e.trim());
    const recipients = [...new Set([...base, ...extra])];

    // Fetch the full record for context
    let ncrNum = '';
    let summaryLines: string[] = [];

    if (type === 'rec') {
      const rows = await db.select().from(recNcrForms).where(eq(recNcrForms.id, id)).limit(1);
      if (rows.length) {
        const r = rows[0];
        ncrNum = r.recNcrNumber;
        summaryLines = [
          `RNCR #:          ${r.recNcrNumber}`,
          `PO #:            ${r.poNumber}`,
          `Kit #:           ${r.kitNumber}`,
          `Part #:          ${r.partNumber}`,
          `Part Desc:       ${r.partDescription ?? '—'}`,
          `NC Type:         ${r.ncType ?? '—'}`,
          `Severity:        ${r.severity ?? '—'}`,
          `Disposition:     ${r.disposition ?? '—'}`,
          `Root Cause:      ${r.rootCauseCategory ?? '—'}`,
          `Initiated By:    ${r.initiatedBy}`,
          `QA Sign-Off By:  ${signedBy}${stampNumber ? ` (Stamp: ${stampNumber})` : ''}`,
          `Closed At:       ${closedAt.toISOString()}`,
        ];
      }
    } else {
      const rows = await db.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, id)).limit(1);
      if (rows.length) {
        const r = rows[0];
        ncrNum = r.ncrNumber;
        summaryLines = [
          `NCR #:           ${r.ncrNumber}`,
          `Aircraft S/N:    ${r.aircraftSN}`,
          `Task #:          ${r.taskNumber ?? '—'}`,
          `Work Order:      ${r.workOrder ?? '—'}`,
          `NC Type:         ${r.ncType ?? '—'}`,
          `Severity:        ${r.severity ?? '—'}`,
          `Disposition:     ${r.disposition ?? '—'}`,
          `Root Cause:      ${r.rootCauseCategory ?? '—'}`,
          `Corrective Act:  ${r.correctiveAction ? r.correctiveAction.slice(0, 120) + (r.correctiveAction.length > 120 ? '…' : '') : '—'}`,
          `Initiated By:    ${r.initiatedBy}`,
          `QA Sign-Off By:  ${signedBy}${stampNumber ? ` (Stamp: ${stampNumber})` : ''}`,
          `Closed At:       ${closedAt.toISOString()}`,
        ];
      }
    }

    const label = type === 'rec' ? 'Rec-NCR' : 'NCR';
    const dateStr = closedAt.toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric',
    });

    const summaryHtml = summaryLines
      .map(l => `<tr><td style="padding:3px 12px 3px 0;color:#888;font-size:11px;white-space:nowrap;">${l.split(':')[0]}:</td><td style="padding:3px 0;font-size:12px;color:#111;">${l.split(':').slice(1).join(':').trim()}</td></tr>`)
      .join('');

    await sendEmail({
      to: recipients,
      subject: `[ShopTrack 360] ${label} CLOSED — ${ncrNum || `ID #${id}`} — ${dateStr}`,
      fromName: 'ShopTrack 360 Compliance',
      sameDomainFallback: true,
      html: `
        <div style="font-family:monospace;font-size:13px;color:#111;max-width:560px;">
          <p style="margin:0 0 12px;">
            <strong>ShopTrack 360 — ${label} Closed</strong>
          </p>
          <p style="margin:0 0 16px;font-size:12px;color:#444;">
            The following ${label} has completed all workflow steps and has been
            <strong>CLOSED</strong> by QA sign-off.
          </p>
          <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
            ${summaryHtml}
          </table>
          <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />
          <p style="font-size:11px;color:#888;">
            This notification was sent automatically when Step 6 (QA Sign-Off) was
            completed in the ShopTrack 360 portal.
          </p>
        </div>
      `,
      text: [
        `ShopTrack 360 — ${label} CLOSED`,
        ``,
        ...summaryLines,
        ``,
        `This notification was sent automatically when Step 6 (QA Sign-Off) was completed.`,
      ].join('\n'),
    });
  } catch (emailErr) {
    // Non-fatal — log but don't fail the sign request
    console.error('[ncr/sign] Closure email failed:', String(emailErr));
  }
}

// Role gates — each step requires the specific qualified role.
// admin, owner, and system are included in every step: they authenticate through
// NcrLogin like all other roles and may sign any step.
// Role is pulled from the authenticated NCR module session (ncrRole in body).
// Keep in sync with STEP_ROLE_GATES in NcrWorkflow.tsx.
const STEP_ROLE_GATES: Record<number, string[]> = {
  1: ['inspector', 'admin', 'owner', 'system'],
  2: ['manufacturing_engineer', 'admin', 'owner', 'system'],
  3: ['mrb_engineer', 'admin', 'owner', 'system'],
  4: ['manufacturing_engineer', 'admin', 'owner', 'system'],
  5: ['tech', 'admin', 'owner', 'system'],
  6: ['qa', 'inspector', 'admin', 'owner', 'system'],
};

export default async function handler(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { type, step, signedBy, stampNumber, fields } = req.body as {
      type: 'shop' | 'rec';
      step: number;
      signedBy: string;
      stampNumber?: string;
      fields?: Record<string, unknown>;
    };

    if (!id || !step || !signedBy) {
      return res.status(400).json({ error: 'id, step, and signedBy are required' });
    }

    // ── Guard 0: resolve role from NCR module session (verified by /api/ncr/auth) ──
    // The NCR module has its own login gate — role is authenticated there, not via
    // the gateway portal token. The client sends ncrRole from the NCR session.
    const ncrRole = (req.body as Record<string, unknown>).ncrRole as string | undefined;
    if (!ncrRole) {
      return res.status(401).json({ error: 'NCR_SESSION_REQUIRED', message: 'NCR module session required' });
    }
    const sessionRole = ncrRole;

    // ── Guard 1: step must be in range ────────────────────────────────────────
    if (step < 1 || step > 6) {
      return res.status(400).json({ error: 'Invalid step number (1–6)' });
    }

    const table = type === 'rec' ? recNcrForms : ncrWorkflow;

    // ── Guard 2: fetch current NCR state and verify step order ────────────────
    const currentRows = await db
      .select({ currentStep: (table as typeof ncrWorkflow).currentStep })
      .from(table as typeof ncrWorkflow)
      .where(eq(table.id, id))
      .limit(1) as { currentStep: number }[];

    if (!currentRows.length) {
      return res.status(404).json({ error: 'NCR not found' });
    }

    const { currentStep } = currentRows[0];

    if (currentStep !== step) {
      return res.status(409).json({
        error: `Step out of order — NCR is on step ${currentStep}, cannot sign step ${step}`,
      });
    }

    // ── Guard 3: role from session must be permitted for this step ────────────
    // admin, owner, and system are included in every step's gate.
    // eslint-disable-next-line security/detect-object-injection
    const allowedRoles = STEP_ROLE_GATES[step] ?? [];
    if (!allowedRoles.includes(sessionRole)) {
      return res.status(403).json({
        error: `Role '${sessionRole}' is not permitted to sign step ${step}`,
      });
    }

    const now = new Date();

    // Build the update payload
    const update: Record<string, unknown> = {
      currentStep: step + 1,
      ...fields,
    };

    switch (step) {
      case 1:
        update.step1SignedBy = signedBy;
        update.step1SignedAt = now;
        // Step 1 signer IS the inspector who initiated the NCR — correct any
        // gateway-username placeholder that was stored at creation time.
        update.initiatedBy = signedBy;
        // Serialize photoUrls array to JSON string for TEXT column storage
        if (Array.isArray(update.photoUrls)) {
          update.photoUrls = JSON.stringify(update.photoUrls);
        }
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
        update.ncrStatus = 'STEP4_SIGNED'; // triggers blue highlight in log
        break;
      case 5:
        update.step5SignedBy = signedBy;
        update.step5SignedAt = now;
        if (stampNumber) update.techStamp = stampNumber;
        // currentStep advances to 6 (set above), which is what the QA queue
        // queries — no separate qaStatus column exists on these tables.
        break;
      case 6:
        update.step6SignedBy = signedBy;
        update.step6SignedAt = now;
        if (stampNumber) update.qaApprovalStamp = stampNumber;
        update.ncrStatus = 'CLOSED';
        break;
      default:
        return res.status(400).json({ error: 'Invalid step number' });
    }

    // ── Atomic transaction: NCR step update + legacy log sync (step 6 only) ──
    // Wrapping both writes together means a log-sync failure rolls back the
    // status update too — the NCR never appears CLOSED without a log entry.
    // The closure email is deferred until after the transaction commits so it
    // never fires for a rolled-back sign operation.
    let pendingEmail = false;

    await db.transaction(async (tx) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (tx.update(table) as any).set(update).where(eq(table.id, id));

      // ── Step 6 only: sync to legacy log tables ──────────────────────────
      // The NCR Log report and nightly compliance export read from ncr_log /
      // rec_ncr_log. INSERT IGNORE silently skips if the NCR number already
      // exists (e.g. imported from AppSheet). Never overwrites existing data.
      if (step === 6) {
        if (type === 'rec') {
          const rows = await tx.select().from(recNcrForms).where(eq(recNcrForms.id, id)).limit(1);
          if (rows.length) {
            const r = rows[0];
            await tx.execute(
              sql`INSERT IGNORE INTO rec_ncr_log
                    (tenant_id, rec_ncr_number, po_number, kit_number, discrepancy,
                     qa_closing_sign, date_closed)
                  VALUES
                    (${r.tenantId}, ${r.recNcrNumber}, ${r.poNumber}, ${r.kitNumber ?? null},
                     ${r.ncDescription ?? null}, ${signedBy}, ${now})`
            );
          }
        } else {
          const rows = await tx.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, id)).limit(1);
          if (rows.length) {
            const r = rows[0];
            await tx.execute(
              sql`INSERT IGNORE INTO ncr_log
                    (tenant_id, aircraft_number, ncr_number, generating_doc,
                     discrepancy, qa_closing_sign, date_closed)
                  VALUES
                    (${r.tenantId}, ${r.aircraftSN}, ${r.ncrNumber}, ${r.workOrder ?? null},
                     ${r.ncDescription ?? null}, ${signedBy}, ${now})`
            );
          }
        }
        // Flag the email to fire after the transaction commits (see below).
        pendingEmail = true;
      }
    }); // ── end db.transaction ────────────────────────────────────────────────

    // ── Step 6 closure email — fires only after the transaction has committed ─
    if (pendingEmail) {
      // Fetch tenant emails for per-tenant routing (non-fatal if missing).
      let tenantQaEmail: string | null = null;
      let tenantShopEmail: string | null = null;
      try {
        const ncrRow = type === 'rec'
          ? (await db.select({ tenantId: recNcrForms.tenantId }).from(recNcrForms).where(eq(recNcrForms.id, id)).limit(1))[0]
          : (await db.select({ tenantId: ncrWorkflow.tenantId }).from(ncrWorkflow).where(eq(ncrWorkflow.id, id)).limit(1))[0];
        if (ncrRow?.tenantId) {
          const tRows = await db.select({ qaEmail: tenants.qaEmail, shopEmail: tenants.shopEmail })
            .from(tenants).where(eq(tenants.id, ncrRow.tenantId)).limit(1);
          if (tRows.length) {
            tenantQaEmail   = tRows[0].qaEmail   ?? null;
            tenantShopEmail = tRows[0].shopEmail ?? null;
          }
        }
      } catch (tenantErr) {
        console.warn('[ncr/sign] Could not fetch tenant emails:', String(tenantErr));
      }
      void sendNcrClosureEmail(type, id, signedBy, stampNumber, now, tenantQaEmail, tenantShopEmail);
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to sign step', message: String(err) });
  }
}
