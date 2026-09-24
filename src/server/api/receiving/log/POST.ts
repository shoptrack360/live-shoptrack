/**
 * POST /api/receiving/log
 * Create a new receiving inspection record.
 * PO # and Part # are required — nothing is received without a PO.
 * Kit # is optional.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { receivingLog } from '../../../db/schema.js';

function generateLogId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `REC-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const {
      inspectorName,
      inspectorStamp,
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
      poNumber: string;
      kitNumber?: string;
      partNumber: string;
      partDescription?: string;
      quantity?: number;
      lotNumber?: string;
      serialNumber?: string;
      conditionNotes?: string;
      result: 'PASS' | 'FAIL' | 'HOLD';
    };

    if (!inspectorName || !inspectorStamp || !poNumber || !partNumber || !result) {
      return res.status(400).json({
        error: 'Missing required fields: inspectorName, inspectorStamp, poNumber, partNumber, result',
      });
    }
    if (!['PASS', 'FAIL', 'HOLD'].includes(result)) {
      return res.status(400).json({ error: 'result must be PASS, FAIL, or HOLD' });
    }

    const logId = generateLogId();

    const [insertResult] = await db.insert(receivingLog).values({
      logId,
      inspectorName: String(inspectorName).trim(),
      inspectorStamp: String(inspectorStamp).trim(),
      poNumber: String(poNumber).trim(),
      kitNumber: kitNumber ? String(kitNumber).trim() : null,
      partNumber: String(partNumber).trim(),
      partDescription: partDescription ? String(partDescription).trim() : null,
      quantity: Number(quantity) || 1,
      lotNumber: lotNumber ? String(lotNumber).trim() : null,
      serialNumber: serialNumber ? String(serialNumber).trim() : null,
      conditionNotes: conditionNotes ? String(conditionNotes).trim() : null,
      result,
    });

    const insertId = Number((insertResult as { insertId: number }).insertId);
    const { eq } = await import('drizzle-orm');
    const [row] = await db.select().from(receivingLog).where(eq(receivingLog.id, insertId)).limit(1);

    return res.status(201).json(row);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to create receiving log', message: String(err) });
  }
}
