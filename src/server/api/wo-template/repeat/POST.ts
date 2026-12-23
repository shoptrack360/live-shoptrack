/**
 * POST /api/wo-template/repeat/:id
 *
 * "Repeat this WO" — clones a RELEASED or CLOSED MFG WO into a brand-new
 * MFG WO.  Copies Sections 1–3 data verbatim but:
 *   • Assigns a new MFG-XXXX sequence number (atomic, server-side)
 *   • Sets plannedDate to today (UTC date)
 *   • Clears all signatures, stamps, QA fields, and status fields
 *   • Sets currentStep = 1, woStatus = 'OPEN'
 *   • Does NOT insert into work_orders (Phase 2: only release does that)
 */
import type { Request, Response } from 'express';
import { db, nextMfgNumber } from '../../../db/index.js';
import { woTemplates } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { sql } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'WO id is required' });

    const rows = await db
      .select()
      .from(woTemplates)
      .where(and(eq(woTemplates.id, id), eq(woTemplates.tenantId, tenant.id)))
      .limit(1);

    if (!rows.length) return res.status(404).json({ error: 'WO not found' });
    const src = rows[0];

    if (src.woType !== 'mfg') {
      return res.status(400).json({ error: 'Only MFG WOs can be repeated' });
    }
    if (!['RELEASED', 'CLOSED'].includes(src.woStatus ?? '')) {
      return res.status(400).json({ error: 'Only RELEASED or CLOSED MFG WOs can be repeated' });
    }

    const num = await nextMfgNumber(tenant.id);
    const newWoNumber = `MFG-${String(num).padStart(4, '0')}`;
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    const insertResult = await db.execute(
      sql`INSERT INTO wo_templates
            (tenant_id, wo_number, work_order_number, wo_type,
             aircraft_sn, assembly_number, assembly_rev_level,
             rev_level, planned_date, initiated_by, wo_description,
             scope_notes, estimated_hours, planned_steps,
             maintenance_manual, maintenance_manual_number, chapters,
             drawings, special_tooling,
             parts, parts_notes, material_certs_required,
             current_step, wo_status)
          VALUES
            (${tenant.id}, ${newWoNumber}, ${newWoNumber}, 'mfg',
             ${src.aircraftSN ?? null}, ${src.assemblyNumber ?? null}, ${src.assemblyRevLevel ?? null},
             ${src.revLevel ?? null}, ${today}, ${src.initiatedBy}, ${src.woDescription ?? null},
             ${src.scopeNotes ?? null}, ${src.estimatedHours ?? null}, ${src.plannedSteps ?? null},
             ${src.maintenanceManual ?? null}, ${src.maintenanceManualNumber ?? null}, ${src.chapters ?? null},
             ${src.drawings ?? null}, ${src.specialTooling ?? null},
             ${src.parts ?? null}, ${src.partsNotes ?? null}, ${src.materialCertsRequired ?? null},
             1, 'OPEN')`
    ) as unknown;

    let insertId: number | null = null;
    if (Array.isArray(insertResult) && insertResult.length > 0) {
      insertId = (insertResult[0] as { insertId?: number })?.insertId ?? null;
    } else {
      insertId = (insertResult as { insertId?: number })?.insertId ?? null;
    }
    if (!insertId) {
      const found = await db
        .select({ id: woTemplates.id })
        .from(woTemplates)
        .where(and(eq(woTemplates.woNumber, newWoNumber), eq(woTemplates.tenantId, tenant.id)))
        .limit(1);
      insertId = found[0]?.id ?? null;
    }

    // Audit log (non-fatal)
    try {
      await db.execute(
        sql`INSERT INTO audit_log (tenant_id, username, action, entity_type, entity_id, new_value)
            VALUES (${tenant.id}, 'system', 'WO_REPEATED', 'wo_templates', ${String(insertId ?? 0)},
                    ${JSON.stringify({ sourceWoNumber: src.woNumber, newWoNumber })})`
      );
    } catch { /* non-fatal */ }

    return res.status(201).json({ ok: true, id: insertId, woNumber: newWoNumber });
  } catch (err) {
    console.error('[wo-template/repeat POST]', String(err));
    return res.status(500).json({ error: 'Failed to repeat WO', message: String(err) });
  }
}
