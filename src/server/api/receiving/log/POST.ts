/**
 * POST /api/receiving/log
 *
 * Create a new receiving inspection record.
 * PO # is required. Part # OR Kit # is required (at least one must be present).
 * All other fields are optional.
 *
 * Sequential numbering:
 *   - Every record gets an RI-YY-NNNN number (atomic, per-tenant-year)
 *   - result=REJECTED auto-creates an RNCR in ncr_workflow with source='receiving'
 *     and linkedRiId pointing back to this record
 *
 * Response:
 *   { record: ReceivingLog, autoNcr?: { id: number, ncrNumber: string } }
 */
import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { receivingLog, recNcrForms, auditLog } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { nextRiNumber, nextNcrNumber } from '../../../lib/ncr-sequence.js';
import { eq } from 'drizzle-orm';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

function generateLogId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = randomInt(1000, 10000);
  return `REC-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Require a valid portal session for all write operations
    const rawToken = req.headers['x-portal-token'];
    const portalToken = Array.isArray(rawToken) ? rawToken[0] : (rawToken ?? '');
    const session = await validatePortalTokenAsync(portalToken);
    if (!session) {
      return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', message: 'Valid portal session required' });
    }
    if (['visitor'].includes(session.role.toLowerCase())) {
      return res.status(403).json({ error: 'READ_ONLY', message: 'Read-only access. Receiving log is not permitted for visitor accounts.' });
    }

    const {
      inspectorName,
      inspectorStamp,
      sessionRole,
      poNumber,
      kitNumber,
      partNumber,
      partDescription,
      quantity,
      lotNumber,
      serialNumber,
      conditionNotes,
      result,
    } = req.body as {
      inspectorName: string;
      inspectorStamp: string;
      sessionRole?: string;
      poNumber: string;
      kitNumber?: string;
      partNumber?: string;
      partDescription?: string;
      quantity?: number;
      lotNumber?: string;
      serialNumber?: string;
      conditionNotes?: string;
      result: 'APPROVED' | 'REJECTED' | 'QUARANTINE';
    };

    const isAdminRole = ['admin', 'system', 'owner'].includes((sessionRole ?? '').toLowerCase());

    if (!inspectorName || (!isAdminRole && !inspectorStamp) || !poNumber || (!partNumber && !kitNumber) || !result) {
      const missing: string[] = [];
      if (!inspectorName) missing.push('inspectorName');
      if (!isAdminRole && !inspectorStamp) missing.push('inspectorStamp');
      if (!poNumber) missing.push('poNumber');
      if (!partNumber && !kitNumber) missing.push('partNumber or kitNumber (at least one required)');
      if (!result) missing.push('result');
      return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
    }
    if (!['APPROVED', 'REJECTED', 'QUARANTINE'].includes(result)) {
      return res.status(400).json({ error: 'result must be APPROVED, REJECTED, or QUARANTINE' });
    }

    const year = new Date().getFullYear();
    const tenantKey = String(tenant.id);

    // Sequential RI number
    const riNumber = await nextRiNumber(tenantKey, year);
    const logId = generateLogId();

    const [insertResult] = await db.insert(receivingLog).values({
      tenantId: tenant.id,
      logId,
      riNumber,
      inspectorName: String(inspectorName).trim(),
      inspectorStamp: inspectorStamp ? String(inspectorStamp).trim() : 'N/A',
      poNumber: String(poNumber).trim(),
      kitNumber: kitNumber ? String(kitNumber).trim() : null,
      partNumber: partNumber ? String(partNumber).trim() : null,
      partDescription: partDescription ? String(partDescription).trim() : null,
      quantity: Number(quantity) || 1,
      lotNumber: lotNumber ? String(lotNumber).trim() : null,
      serialNumber: serialNumber ? String(serialNumber).trim() : null,
      conditionNotes: conditionNotes ? String(conditionNotes).trim() : null,
      result,
      rncrNumber: null,
    });

    const insertId = Number((insertResult as { insertId: number }).insertId);
    const [row] = await db.select().from(receivingLog).where(eq(receivingLog.id, insertId)).limit(1);

    // Audit log — RI_CREATE
    try {
      await db.insert(auditLog).values({
        tenantId: tenant.id,
        username: String(inspectorName).trim(),
        action: 'RI_CREATE',
        entityType: 'receiving_log',
        entityId: String(insertId),
        newValue: JSON.stringify({ riNumber, poNumber, partNumber }).slice(0, 500),
      });
    } catch { /* non-fatal */ }

    // Auto-RNCR on REJECTED — only when tenant has rec_ncr_enabled = 1
    let autoNcr: { id: number; ncrNumber: string } | undefined;
    if (result === 'REJECTED' && tenant.recNcrEnabled) {
      const rncrNumber = await nextNcrNumber(tenantKey, 'RNCR', year);

      const kitPart = [
        kitNumber ? `Kit ${kitNumber}` : null,
        `Part ${partNumber}`,
        lotNumber ? `Lot ${lotNumber}` : null,
        serialNumber ? `S/N ${serialNumber}` : null,
        conditionNotes ? conditionNotes.slice(0, 120) : null,
      ].filter(Boolean).join(' · ');

      // Insert into rec_ncr_forms (the correct table for receiving NCRs)
      const [ncrResult] = await db.insert(recNcrForms).values({
        tenantId:      tenant.id,
        recNcrNumber:  rncrNumber,
        poNumber:      String(poNumber ?? '').trim(),
        recPath:       kitNumber ? 'kit' : 'part',
        kitNumber:     kitNumber  ? String(kitNumber).trim()  : null,
        partNumber:    partNumber ? String(partNumber).trim() : null,
        lotNumber:     lotNumber  ? String(lotNumber).trim()  : null,
        serialNumber:  serialNumber ? String(serialNumber).trim() : null,
        quantity:      Number(quantity) || 1,
        initiatedBy:   String(inspectorName).trim(),
        ncDescription: `Receiving Rejection — PO ${poNumber} / Part ${partNumber}${kitPart ? ` · ${kitPart}` : ''}`,
        currentStep:   1,
        ncrStatus:     'OPEN',
      });

      const ncrId = Number((ncrResult as { insertId: number }).insertId);
      autoNcr = { id: ncrId, ncrNumber: rncrNumber };

      // Back-fill rncrNumber on the RI record
      await db.update(receivingLog)
        .set({ rncrNumber })
        .where(eq(receivingLog.id, insertId));

      // Audit log — RNCR_AUTO_CREATE
      try {
        await db.insert(auditLog).values({
          tenantId: tenant.id,
          username: String(inspectorName).trim(),
          action: 'RNCR_AUTO_CREATE',
          entityType: 'rec_ncr_forms',
          entityId: String(ncrId),
          newValue: JSON.stringify({ rncrNumber, riNumber, poNumber, partNumber }).slice(0, 500),
        });
      } catch { /* non-fatal */ }
    }

    return res.status(201).json({ record: row, autoNcr });
  } catch (err) {
    console.error("[receivingLog/POST] Database Error:", err);
    return res.status(500).json({ error: `Failed to create receiving log: ${String(err)}`, message: String(err) });
  }
}
