/**
 * POST /api/wo-template
 * Creates a new WO Template record (Section 1 initiation).
 *
 * MRO  (woType = 'mro'):  MRO-XXXX numbering — client supplies woNumber from next-number peek
 * Mfg  (woType = 'mfg'):  MFG-XXXX numbering — server generates atomically via nextMfgNumber()
 *
 * Required: initiatedBy, woType
 * MRO optional : aircraftSN, revLevel, serialNumberEffectivity,
 *                mroManager, plannedDate, targetCompletionDate, woDescription
 * Mfg optional : aircraftSN, assemblyNumber, assemblyRevLevel,
 *                plannedDate, woDescription
 *
 * SYNC: Inserts the WO number into `work_orders` so it appears in all
 * tracker dropdowns immediately. Uses INSERT IGNORE so a duplicate is
 * silently skipped rather than erroring.
 */
import type { Request, Response } from 'express';
import { db, nextMfgNumber } from '../../db/index.js';
import { getTenant } from '../../middleware/tenant.js';
import { sql } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const {
      woNumber,
      woType = 'mro',
      aircraftSN,
      assemblyNumber,
      assemblyRevLevel,
      revLevel,
      serialNumberEffectivity,
      mroManager,
      plannedDate,
      targetCompletionDate,
      initiatedBy,
      woDescription,
    } = req.body as {
      woNumber: string;
      woType?: string;
      aircraftSN?: string;
      assemblyNumber?: string;
      assemblyRevLevel?: string;
      revLevel?: string;
      serialNumberEffectivity?: string;
      mroManager?: string;
      plannedDate?: string;
      targetCompletionDate?: string;
      initiatedBy: string;
      woDescription?: string;
    };

    if (!initiatedBy) {
      return res.status(400).json({ error: 'initiatedBy is required' });
    }

    // ── For Mfg WOs, generate the number server-side (atomic, single-connection) ─
    let finalWoNumber = woNumber;
    if (woType === 'mfg') {
      const num = await nextMfgNumber(tenant.id);
      finalWoNumber = `MFG-${String(num).padStart(4, '0')}`;
    }

    if (!finalWoNumber) {
      return res.status(400).json({ error: 'woNumber is required' });
    }

    const insertResult = await db.execute(
      sql`INSERT INTO wo_templates
            (tenant_id, wo_number, work_order_number, wo_type,
             aircraft_sn, assembly_number, assembly_rev_level, task_number,
             rev_level, serial_number_effectivity, mro_manager,
             planned_date, target_completion_date,
             initiated_by, wo_description, current_step, wo_status)
          VALUES
            (${tenant.id}, ${finalWoNumber}, ${finalWoNumber}, ${woType === 'mfg' ? 'mfg' : 'mro'},
             ${aircraftSN?.trim() || null}, ${assemblyNumber?.trim() || null}, ${assemblyRevLevel?.trim() || null}, ${null},
             ${revLevel?.trim() || null},
             ${woType === 'mfg' ? null : (serialNumberEffectivity?.trim() || null)},
             ${woType === 'mfg' ? null : (mroManager?.trim() || null)},
             ${plannedDate?.trim() || null},
             ${woType === 'mfg' ? null : (targetCompletionDate?.trim() || null)},
             ${initiatedBy}, ${woDescription?.trim() || null}, ${1}, ${'OPEN'})`
    ) as unknown as { insertId?: number; rows?: unknown[] };

    // MySQL2 via Drizzle execute() returns the OkPacket as the first element
    // of a tuple when using the raw driver, or directly as the result object.
    // Normalise both shapes so insertId is always a positive integer.
    const rawResult = insertResult as unknown;
    let insertId: number | null = null;
    if (Array.isArray(rawResult) && rawResult.length > 0) {
      // [OkPacket, FieldPacket[]] tuple shape
      const okPacket = rawResult[0] as { insertId?: number };
      insertId = okPacket?.insertId ?? null;
    } else {
      const okPacket = rawResult as { insertId?: number };
      insertId = okPacket?.insertId ?? null;
    }
    // Fallback: look up by woNumber if insertId is still missing
    if (!insertId) {
      const found = await db.execute(
        sql`SELECT id FROM wo_templates WHERE wo_number = ${finalWoNumber} AND tenant_id = ${tenant.id} LIMIT 1`
      ) as unknown;
      const rows = Array.isArray(found) ? (found[0] as { id?: number }[]) : [];
      insertId = rows[0]?.id ?? null;
    }

    // ── Sync WO number into work_orders so tracker dropdowns stay current ─────
    // Phase 2: MFG WOs are NOT published to trackers at creation — only on RELEASE.
    // MRO WOs are published immediately (no release gate).
    if (woType !== 'mfg') {
      await db.execute(
        sql`INSERT IGNORE INTO work_orders (tenant_id, order_number, description, active)
            VALUES (${tenant.id}, ${finalWoNumber}, ${woDescription?.trim() || null}, true)`
      );
    }

    res.status(201).json({ ok: true, id: insertId, woNumber: finalWoNumber });
  } catch (err) {
    const msg = String(err);
    console.error('[wo-template POST]', msg);
    res.status(500).json({ error: 'Failed to create WO Plan', message: msg });
  }
}
