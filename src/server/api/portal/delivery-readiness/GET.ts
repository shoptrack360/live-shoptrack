/**
 * GET /api/portal/delivery-readiness
 *
 * Returns open QA items per aircraft S/N for the Delivery Readiness report.
 * Open items = task_timesheets + wo_tracker rows with qaStatus != 'APPROVED'
 *              + ncr_workflow rows with ncrStatus = 'OPEN'
 *
 * Query params:
 *   sn        — filter to a single aircraft S/N (optional)
 *   period    — 'weekly' | 'monthly' (optional, filters by dateTimeIn/createdAt)
 *
 * Returns: Array<{ aircraftSn, scheduledDate, openTasks, openWOs, openNCRs, totalOpen }>
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, deliveryEvents } from '../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalToken } from '../../../lib/portal-sessions.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const token = (req.headers['x-portal-token'] as string | undefined) ?? '';
    const session = validatePortalToken(token);
    if (!session) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const tenant = getTenant(res);
    const { sn, period } = req.query as { sn?: string; period?: string };

    // ── Date filter ────────────────────────────────────────────────────────────
    let dateFilter = '';
    if (period === 'weekly') {
      dateFilter = `AND created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)`;
    } else if (period === 'monthly') {
      dateFilter = `AND created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)`;
    }

    const snFilter = sn ? `AND aircraft_number = ${db.execute.toString()}` : '';
    const snParam  = sn?.trim() ?? null;

    // ── Open task timesheet items (qaStatus != APPROVED, status = COMPLETE) ───
    const taskRows = extractRows(await db.execute(sql.raw(`
      SELECT
        aircraft_number AS aircraftSn,
        task_number     AS itemRef,
        'task'          AS itemType,
        log_id          AS logId,
        date_time_in    AS itemDate
      FROM task_timesheets
      WHERE tenant_id = ${tenant.id}
        AND status    = 'COMPLETE'
        AND qa_status != 'APPROVED'
        ${snParam ? `AND aircraft_number = '${snParam.replace(/'/g, "''")}'` : ''}
        ${period === 'weekly'  ? `AND date_time_in >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)`  : ''}
        ${period === 'monthly' ? `AND date_time_in >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)` : ''}
      ORDER BY aircraft_number, date_time_in DESC
    `)));

    // ── Open WO tracker items ─────────────────────────────────────────────────
    const woRows = extractRows(await db.execute(sql.raw(`
      SELECT
        aircraft_sn         AS aircraftSn,
        work_order_number   AS itemRef,
        'wo'                AS itemType,
        log_id              AS logId,
        date_time_in        AS itemDate
      FROM wo_tracker
      WHERE tenant_id = ${tenant.id}
        AND status    = 'COMPLETE'
        AND qa_status != 'APPROVED'
        ${snParam ? `AND aircraft_sn = '${snParam.replace(/'/g, "''")}'` : ''}
        ${period === 'weekly'  ? `AND date_time_in >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)`  : ''}
        ${period === 'monthly' ? `AND date_time_in >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)` : ''}
      ORDER BY aircraft_sn, date_time_in DESC
    `)));

    // ── Open NCRs ─────────────────────────────────────────────────────────────
    const ncrRows = extractRows(await db.execute(sql.raw(`
      SELECT
        aircraft_sn   AS aircraftSn,
        ncr_number    AS itemRef,
        'ncr'         AS itemType,
        id            AS logId,
        created_at    AS itemDate
      FROM ncr_workflow
      WHERE tenant_id = ${tenant.id}
        AND ncr_status = 'OPEN'
        ${snParam ? `AND aircraft_sn = '${snParam.replace(/'/g, "''")}'` : ''}
        ${period === 'weekly'  ? `AND created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)`  : ''}
        ${period === 'monthly' ? `AND created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)` : ''}
      ORDER BY aircraft_sn, created_at DESC
    `)));

    // ── Fetch all aircraft with delivery dates ────────────────────────────────
    const aircraftRows = extractRows(await db.execute(sql.raw(`
      SELECT serial_number AS sn, delivery_date AS deliveryDate
      FROM aircraft
      WHERE tenant_id = ${tenant.id}
        AND active = 1
        ${snParam ? `AND serial_number = '${snParam.replace(/'/g, "''")}'` : ''}
      ORDER BY serial_number ASC
    `)));

    // ── Fetch delivery_events for actual/missed stamps ────────────────────────
    const deliveryRows = extractRows(await db.execute(sql.raw(`
      SELECT aircraft_sn AS sn, scheduled_date, actual_delivery_date, missed_delivery, missed_date
      FROM delivery_events
      WHERE tenant_id = ${tenant.id}
      ORDER BY aircraft_sn ASC
    `)));
    const deliveryMap = new Map(deliveryRows.map(r => [String(r.sn), r]));

    // ── Group all open items by aircraft S/N ──────────────────────────────────
    const allItems = [...taskRows, ...woRows, ...ncrRows];
    const byAircraft = new Map<string, { tasks: string[]; wos: string[]; ncrs: string[] }>();

    for (const item of allItems) {
      const acSn = String(item.aircraftSn ?? '').trim();
      if (!acSn) continue;
      if (!byAircraft.has(acSn)) byAircraft.set(acSn, { tasks: [], wos: [], ncrs: [] });
      const bucket = byAircraft.get(acSn)!;
      const ref = String(item.itemRef ?? '');
      if (item.itemType === 'task') bucket.tasks.push(ref);
      else if (item.itemType === 'wo') bucket.wos.push(ref);
      else if (item.itemType === 'ncr') bucket.ncrs.push(ref);
    }

    // ── Build result — include all aircraft that have a delivery date OR open items ──
    const resultMap = new Map<string, object>();

    // Seed from aircraft table (those with delivery dates)
    for (const ac of aircraftRows) {
      const acSn = String(ac.sn ?? '');
      if (!acSn) continue;
      const items = byAircraft.get(acSn) ?? { tasks: [], wos: [], ncrs: [] };
      const de = deliveryMap.get(acSn);
      resultMap.set(acSn, {
        aircraftSn:          acSn,
        scheduledDate:       ac.deliveryDate ?? null,
        actualDeliveryDate:  de ? de.actual_delivery_date ?? null : null,
        missedDelivery:      de ? Number(de.missed_delivery) === 1 : false,
        missedDate:          de ? de.missed_date ?? null : null,
        openTasks:           items.tasks,
        openWOs:             items.wos,
        openNCRs:            items.ncrs,
        totalOpen:           items.tasks.length + items.wos.length + items.ncrs.length,
      });
    }

    // Also include aircraft that have open items but no delivery date row
    for (const [acSn, items] of byAircraft) {
      if (!resultMap.has(acSn)) {
        resultMap.set(acSn, {
          aircraftSn:         acSn,
          scheduledDate:      null,
          actualDeliveryDate: null,
          missedDelivery:     false,
          missedDate:         null,
          openTasks:          items.tasks,
          openWOs:            items.wos,
          openNCRs:           items.ncrs,
          totalOpen:          items.tasks.length + items.wos.length + items.ncrs.length,
        });
      }
    }

    // Sort: aircraft with open items first, then by S/N
    const results = Array.from(resultMap.values()).sort((a: Record<string, unknown>, b: Record<string, unknown>) => {
      const aOpen = Number(a.totalOpen ?? 0);
      const bOpen = Number(b.totalOpen ?? 0);
      if (bOpen !== aOpen) return bOpen - aOpen;
      return String(a.aircraftSn ?? '').localeCompare(String(b.aircraftSn ?? ''));
    });

    res.json({ results, total: results.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load delivery readiness', message: String(err) });
  }
}
