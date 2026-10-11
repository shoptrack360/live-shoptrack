/**
 * PATCH /api/wo-template/:id/release
 *
 * Sets wo_status = 'RELEASED' on the WO template.
 * After a successful update, auto-inserts a WO_BUYOUT task into wo_tracker
 * so it appears in the QA queue as a pending buyout inspection.
 * The buyout insert is non-fatal — WO release always succeeds even if it fails.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { woTemplates } from '../../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'WO id is required' });

    const rows = await db.select().from(woTemplates).where(eq(woTemplates.id, id)).limit(1);
    if (!rows.length) return res.status(404).json({ error: 'WO not found' });
    const wo = rows[0];

    const releasableStatuses = ['OPEN', 'STEP4_SIGNED', 'QA1_PASSED', 'FINAL_APPROVED'];
    if (!releasableStatuses.includes(wo.woStatus ?? '')) {
      return res.status(400).json({ error: `Cannot release a WO with status: ${wo.woStatus}` });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db.update(woTemplates) as any)
      .set({ woStatus: 'RELEASED' })
      .where(eq(woTemplates.id, id));

    // ── Auto-insert WO_BUYOUT task into wo_tracker (non-fatal) ────────────────
    try {
      const ts = Date.now();
      const logId = `BUY-${wo.woNumber}-${ts}`.slice(0, 64);

      await db.execute(
        sql`INSERT INTO wo_tracker
              (tenant_id, log_id, work_order_number, aircraft_sn, step_number,
               name, stamp_number, status, qa_status, rework, date_time_in)
            VALUES
              (${tenant.id}, ${logId}, ${wo.woNumber}, ${wo.aircraftSN ?? null},
               ${'BUYOUT'}, ${`QA Buyout — ${wo.woNumber}`}, ${'system'},
               ${'COMPLETE'}, ${'PENDING_QA'}, ${false}, ${new Date()})`
      );
      console.log(`[wo-template/release] WO_BUYOUT task created for ${wo.woNumber}`);
    } catch (buyoutErr) {
      console.error('[wo-template/release] WO_BUYOUT insert failed (non-fatal):', String(buyoutErr));
    }

    // Audit log (non-fatal)
    try {
      await db.execute(
        sql`INSERT INTO audit_log (tenant_id, username, action, entity_type, entity_id, new_value)
            VALUES (${tenant.id}, ${'system'}, ${'WO_RELEASED'}, ${'wo_templates'}, ${String(id)}, ${'{"woStatus":"RELEASED"}'})`
      );
    } catch { /* non-fatal */ }

    return res.json({ ok: true, woStatus: 'RELEASED' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to release WO', message: String(err) });
  }
}
