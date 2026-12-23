/**
 * POST /api/receiving/rncr
 *
 * Open a Receiving NCR from a failed/held receiving inspection record.
 * Creates a rec_ncr_forms row and links it back to the receiving_log row.
 *
 * Uses nextNcrNumber() — the same atomic sequence used by the auto-RNCR
 * path in receiving/log/POST.ts — so all RNCR numbers share one counter
 * and use the year-embedded format: RNCR-26-0001.
 *
 * Body:
 *   receivingLogId   number   — id of the receiving_log row
 *   ncDescription    string   — condition description (pre-filled from conditionNotes)
 *   ncType           string   — optional
 *   severity         string   — optional
 *   initiatedBy      string   — inspector name
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { receivingLog, recNcrForms } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { nextNcrNumber } from '../../../lib/ncr-sequence.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Require a valid portal session
    const rawToken = req.headers['x-portal-token'];
    const portalToken = Array.isArray(rawToken) ? rawToken[0] : (rawToken ?? '');
    const session = await validatePortalTokenAsync(portalToken);
    if (!session) {
      return res.status(401).json({ error: 'PORTAL_AUTH_REQUIRED', message: 'Valid portal session required' });
    }
    if (['visitor'].includes(session.role.toLowerCase())) {
      return res.status(403).json({ error: 'READ_ONLY', message: 'Read-only access.' });
    }

    const { receivingLogId, ncDescription, ncType, severity, initiatedBy } = req.body as {
      receivingLogId: number;
      ncDescription?: string;
      ncType?: string;
      severity?: string;
      initiatedBy: string;
    };

    if (!receivingLogId || !initiatedBy) {
      return res.status(400).json({ error: 'receivingLogId and initiatedBy are required' });
    }

    // Fetch the source receiving_log row
    const [source] = await db
      .select()
      .from(receivingLog)
      .where(eq(receivingLog.id, Number(receivingLogId)))
      .limit(1);

    if (!source) {
      return res.status(404).json({ error: 'Receiving log record not found' });
    }
    if (source.rncrNumber) {
      return res.status(409).json({
        error: 'RNCR already opened for this record',
        rncrNumber: source.rncrNumber,
      });
    }

    const year = new Date().getFullYear();
    const recNcrNumber = await nextNcrNumber(String(tenant.id), 'RNCR', year);

    // Determine path from source record — kit-based if kitNumber present
    const recPath: 'kit' | 'part' = source.kitNumber ? 'kit' : 'part';

    // Create the RNCR — pre-populate from the receiving log
    await db.insert(recNcrForms).values({
      tenantId:        tenant.id,
      recNcrNumber,
      poNumber:        source.poNumber,
      recPath,
      kitNumber:       source.kitNumber ?? null,
      partNumber:      source.partNumber ?? null,
      partDescription: source.partDescription ?? null,
      lotNumber:       source.lotNumber ?? null,
      serialNumber:    source.serialNumber ?? null,
      quantity:        source.quantity,
      initiatedBy:     String(initiatedBy).trim(),
      ncType:          ncType  ? String(ncType).trim()  : null,
      severity:        severity ? String(severity).trim() : null,
      ncDescription:   ncDescription
                         ? String(ncDescription).trim()
                         : (source.conditionNotes ?? null),
      currentStep: 1,
      ncrStatus:   'OPEN',
    });

    // Link the RNCR number back to the receiving_log row
    await db
      .update(receivingLog)
      .set({ rncrNumber: recNcrNumber })
      .where(eq(receivingLog.id, Number(receivingLogId)));

    return res.status(201).json({ ok: true, recNcrNumber });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to create RNCR', message: String(err) });
  }
}
