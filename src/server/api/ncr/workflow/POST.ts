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
import { getTenant } from '../../../middleware/tenant.js';
import { nextNcrNumber } from '../../../lib/ncr-sequence.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { type, ...fields } = req.body as Record<string, unknown>;

    if (type === 'rec') {
      const {
        recNcrNumber, poNumber, kitNumber, partNumber, partDescription,
        lotNumber, serialNumber, quantity, initiatedBy, ncType, severity, ncDescription,
      } = fields as Record<string, string>;

      if (!recNcrNumber || !poNumber || !kitNumber || !partNumber || !initiatedBy) {
        return res.status(400).json({ error: 'Missing required fields' });
      }

      const [result] = await db.insert(recNcrForms).values({
        tenantId: tenant.id,
        recNcrNumber, poNumber, kitNumber, partNumber,
        partDescription: partDescription || null,
        lotNumber: lotNumber || null,
        serialNumber: serialNumber || null,
        quantity: Number(quantity) || 1,
        initiatedBy,
        ncType: ncType || null,
        severity: severity || null,
        ncDescription: ncDescription || null,
        currentStep: 1,
        ncrStatus: 'OPEN',
      });

      return res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
    }

    // ── Shop NCR ──────────────────────────────────────────────────────────────
    const {
      aircraftSN, taskNumber, workOrder,
      ncDescription, ncType, severity, initiatedBy,
    } = fields as Record<string, string>;

    if (!aircraftSN || !taskNumber || !initiatedBy) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const year = new Date().getFullYear();
    const ncrNumber = await nextNcrNumber(String(tenant.id), 'NCR', year);

    const [result] = await db.insert(ncrWorkflow).values({
      tenantId: tenant.id,
      ncrNumber,
      aircraftSN,
      taskNumber,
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
        newValue: JSON.stringify({ ncrNumber, aircraftSN, taskNumber }).slice(0, 500),
      });
    } catch { /* non-fatal */ }

    return res.status(201).json({ ok: true, id: insertId, ncrNumber });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create NCR', message: String(err) });
  }
}
