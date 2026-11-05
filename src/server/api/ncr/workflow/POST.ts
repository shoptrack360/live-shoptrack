/**
 * POST /api/ncr/workflow
 *
 * Creates a new NCR (shop or receiving).
 * Body must include { type: 'shop'|'rec', ...fields }
 *
 * Shop NCRs: ncrNumber is now generated sequentially (NCR-YY-NNNN).
 *   Callers should NOT pass ncrNumber — it is assigned here.
 *   If a caller does pass one it is ignored.
 *
 * Rec NCRs: recNcrNumber is still caller-supplied (the receiving flow
 *   auto-creates RNCRs via the receiving/log POST; this path is for
 *   manual rec NCR creation if needed).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrWorkflow, recNcrForms, auditLog } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { nextNcrNumber } from '../../../lib/ncr-sequence.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { type, ...fields } = req.body as Record<string, unknown>;

    if (type === 'rec') {
      try {
        const {
          recNcrNumber, poNumber, recPath, kitNumber, partNumber, partDescription,
          lotNumber, serialNumber, quantity, initiatedBy, ncType, severity, ncDescription,
        } = fields as Record<string, string>;

        const path = recPath === 'part' ? 'part' : 'kit';

        if (!recNcrNumber || !poNumber || !initiatedBy) {
          return res.status(400).json({ error: 'Missing required fields: recNcrNumber, poNumber, initiatedBy' });
        }
        if (path === 'kit'  && !kitNumber)  return res.status(400).json({ error: 'Kit # is required for kit-based RNCRs' });
        if (path === 'part' && !partNumber) return res.status(400).json({ error: 'Part # is required for part-based RNCRs' });

        // Guard: duplicate RNCR number (unique constraint would throw otherwise)
        const existing = await db
          .select({ id: recNcrForms.id })
          .from(recNcrForms)
          .where(eq(recNcrForms.recNcrNumber, recNcrNumber))
          .limit(1);
        if (existing.length > 0) {
          return res.status(409).json({ error: `${recNcrNumber} already exists. Refresh the page to get a new number.` });
        }

        const [result] = await db.insert(recNcrForms).values({
          tenantId:        tenant.id,
          recNcrNumber,    poNumber,
          recPath:         path,
          kitNumber:       path === 'kit'  ? kitNumber  : null,
          partNumber:      path === 'part' ? partNumber : null,
          partDescription: partDescription || null,
          lotNumber:       path === 'part' ? (lotNumber || null) : null,
          serialNumber:    serialNumber || null,
          quantity:        Number(quantity) || 1,
          initiatedBy,
          ncType:          ncType || null,
          severity:        severity || null,
          ncDescription:   ncDescription || null,
          currentStep:     1,
          ncrStatus:       'OPEN',
        });

        return res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
      } catch (recErr) {
        return res.status(500).json({ error: 'Failed to create RNCR', message: String(recErr) });
      }
    }

    // ── Shop NCR ──────────────────────────────────────────────────────────────
    const {
      aircraftSN, taskNumber, workOrder, ncrOrigin,
      ncDescription, ncType, severity, initiatedBy,
    } = fields as Record<string, string>;

    const origin = (ncrOrigin === 'component_mfg') ? 'component_mfg' : 'aircraft_work';
    const isMfg  = origin === 'component_mfg';

    // Aircraft Work: Aircraft S/N + Task # required
    // Component MFG: WO # required; Aircraft S/N and Task # optional
    if (isMfg) {
      if (!workOrder || !initiatedBy) {
        return res.status(400).json({ error: 'Work Order # and Initiated By are required for Component MFG NCRs' });
      }
    } else {
      if (!aircraftSN || !taskNumber || !initiatedBy) {
        return res.status(400).json({ error: 'Aircraft S/N, Task #, and Initiated By are required for Aircraft Work NCRs' });
      }
    }

    const year = new Date().getFullYear();
    const ncrNumber = await nextNcrNumber(String(tenant.id), 'NCR', year);

    const [result] = await db.insert(ncrWorkflow).values({
      tenantId: tenant.id,
      ncrNumber,
      ncrOrigin: origin,
      aircraftSN: aircraftSN || (isMfg ? 'STOCK' : ''),
      taskNumber: taskNumber || null,
      workOrder: workOrder || null,
      ncDescription: ncDescription || null,
      ncType: ncType || null,
      severity: severity || null,
      initiatedBy,
      source: 'shop',
      linkedRiId: null,
      currentStep: 1,
      ncrStatus: 'OPEN',
    });

    const insertId = Number((result as { insertId: number }).insertId);

    // Audit log — NCR_CREATE
    try {
      await db.insert(auditLog).values({
        tenantId: tenant.id,
        username: String(initiatedBy).trim(),
        action: 'NCR_CREATE',
        entityType: 'ncr_workflow',
        entityId: String(insertId),
        newValue: JSON.stringify({ ncrNumber, ncrOrigin: origin, aircraftSN, taskNumber, workOrder }).slice(0, 500),
      });
    } catch { /* non-fatal */ }

    return res.status(201).json({ ok: true, id: insertId, ncrNumber });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create NCR', message: String(err) });
  }
}
