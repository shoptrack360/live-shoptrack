/**
 * POST /api/ncr/workflow
 *
 * Creates a new NCR (shop or receiving).
 * Body must include { type: 'shop'|'rec', ...fields }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { ncrWorkflow, recNcrForms } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';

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

    // Shop NCR
    const {
      ncrNumber, aircraftSN, taskNumber, workOrder,
      ncDescription, ncType, severity, initiatedBy,
    } = fields as Record<string, string>;

    if (!ncrNumber || !aircraftSN || !taskNumber || !initiatedBy) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const [result] = await db.insert(ncrWorkflow).values({
      tenantId: tenant.id,
      ncrNumber, aircraftSN, taskNumber,
      workOrder: workOrder || null,
      ncDescription: ncDescription || null,
      ncType: ncType || null,
      severity: severity || null,
      initiatedBy,
      currentStep: 1,
      ncrStatus: 'OPEN',
    });

    return res.status(201).json({ ok: true, id: (result as { insertId: number }).insertId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create NCR', message: String(err) });
  }
}
