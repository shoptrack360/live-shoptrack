/**
 * POST /api/portal/delivery-readiness/send-qa
 *
 * On-demand: sends the delivery readiness report for a specific aircraft S/N
 * to the tenant's qaEmail address.
 *
 * Body: { aircraftSn: string }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../../lib/portal-sessions.js';
import { sendEmail } from '../../../../email.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const token = (req.headers['x-portal-token'] as string | undefined) ?? '';
    const session = await validatePortalTokenAsync(token);
    if (!session) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const tenant = getTenant(res);
    const { aircraftSn } = req.body as { aircraftSn?: string };

    if (!aircraftSn?.trim()) {
      return res.status(400).json({ error: 'aircraftSn required' });
    }
    const sn = aircraftSn.trim();

    // ── Get tenant emails ─────────────────────────────────────────────────────
    const tenantRows = extractRows(await db.execute(sql.raw(
      `SELECT qa_email, shop_email, name FROM tenants WHERE id = ${tenant.id} LIMIT 1`
    )));
    const qaEmail   = String(tenantRows[0]?.qa_email   ?? '').trim();
    const shopEmail = String(tenantRows[0]?.shop_email ?? '').trim();
    const tenantName = String(tenantRows[0]?.name ?? 'ShopTrack 360');

    // Build recipient list: QA + Shop (deduplicated), at least one required
    const recipients = [...new Set([qaEmail, shopEmail].filter(e => e.length > 0))];
    if (recipients.length === 0) {
      return res.status(400).json({ error: 'NO_QA_EMAIL', message: 'No QA or Shop email configured for this workspace. Set them in Admin → Tenants.' });
    }

    // ── Get aircraft delivery date ────────────────────────────────────────────
    const acRows = extractRows(await db.execute(sql.raw(
      `SELECT delivery_date FROM aircraft WHERE tenant_id = ${tenant.id} AND serial_number = '${sn.replace(/'/g, "''")}' LIMIT 1`
    )));
    const deliveryDate = String(acRows[0]?.delivery_date ?? '').trim() || 'Not scheduled';

    // ── Get open items ────────────────────────────────────────────────────────
    const taskRows = extractRows(await db.execute(sql.raw(`
      SELECT task_number AS ref FROM task_timesheets
      WHERE tenant_id = ${tenant.id} AND aircraft_number = '${sn.replace(/'/g, "''")}' AND status = 'COMPLETE' AND qa_status != 'APPROVED'
    `)));
    const woRows = extractRows(await db.execute(sql.raw(`
      SELECT work_order_number AS ref FROM wo_tracker
      WHERE tenant_id = ${tenant.id} AND aircraft_sn = '${sn.replace(/'/g, "''")}' AND status = 'COMPLETE' AND qa_status != 'APPROVED'
    `)));
    const ncrRows = extractRows(await db.execute(sql.raw(`
      SELECT ncr_number AS ref FROM ncr_workflow
      WHERE tenant_id = ${tenant.id} AND aircraft_sn = '${sn.replace(/'/g, "''")}' AND ncr_status = 'OPEN'
    `)));

    const openTasks = taskRows.map(r => String(r.ref ?? ''));
    const openWOs   = woRows.map(r => String(r.ref ?? ''));
    const openNCRs  = ncrRows.map(r => String(r.ref ?? ''));
    const totalOpen = openTasks.length + openWOs.length + openNCRs.length;

    // ── Build email ───────────────────────────────────────────────────────────
    const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' });

    const subject = `Delivery Readiness Report — Aircraft ${sn} — ${today}`;

    const taskList  = openTasks.length ? openTasks.map(t => `  • Task #: ${t}`).join('\n') : '  None';
    const woList    = openWOs.length   ? openWOs.map(w => `  • WO #: ${w}`).join('\n')     : '  None';
    const ncrList   = openNCRs.length  ? openNCRs.map(n => `  • NCR #: ${n}`).join('\n')   : '  None';

    const body = `${tenantName} — Delivery Readiness Report
Generated: ${today}

Aircraft S/N:       ${sn}
Scheduled Delivery: ${deliveryDate}
Total Open Items:   ${totalOpen}

─────────────────────────────────────────
OPEN TASKS REQUIRING QA APPROVAL (${openTasks.length})
─────────────────────────────────────────
${taskList}

─────────────────────────────────────────
OPEN WORK ORDERS REQUIRING QA APPROVAL (${openWOs.length})
─────────────────────────────────────────
${woList}

─────────────────────────────────────────
OPEN NCRs (${openNCRs.length})
─────────────────────────────────────────
${ncrList}

─────────────────────────────────────────
${totalOpen === 0
  ? '✅ All items closed — aircraft is delivery-ready.'
  : `⚠ ${totalOpen} open item${totalOpen === 1 ? '' : 's'} must be resolved before delivery.`}

This report was sent from ShopTrack 360 Delivery Readiness.
`;

    await sendEmail({
      to:      recipients,
      subject,
      text:    body,
    });

    res.json({ ok: true, sentTo: recipients, totalOpen, aircraftSn: sn });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send QA email', message: String(err) });
  }
}
