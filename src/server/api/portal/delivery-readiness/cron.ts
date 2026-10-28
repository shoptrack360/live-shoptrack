/**
 * Delivery Readiness Cron
 *
 * Runs daily at 6:00 AM Pacific (America/Los_Angeles).
 * For each tenant with a qaEmail configured:
 *   - Finds aircraft whose delivery_date is TODAY or 2 days from now
 *   - Sends a delivery readiness email to the tenant's qaEmail
 *   - On delivery date: if open items remain, logs a missed delivery in delivery_events
 *   - When all items are closed: stamps actualDeliveryDate in delivery_events
 *
 * Called once at server startup from src/server/entry.ts.
 */

import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { sendEmail } from '../../../email.js';

// 6:00 AM Pacific = 14:00 UTC (standard) / 13:00 UTC (daylight)
// We use a simple UTC offset: 14:00 UTC covers both PST (UTC-8) and PDT (UTC-7) safely.
// For exact Pacific time, we check the current Pacific offset at runtime.
const CRON_HOUR_PACIFIC = 6;

let cronTimer: ReturnType<typeof setTimeout> | null = null;

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

/** Returns ms until next 6:00 AM Pacific */
function msUntilNextRun(): number {
  const now = new Date();
  // Determine Pacific offset: PDT = UTC-7, PST = UTC-8
  // Use Intl to get the current Pacific offset
  const pacificFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric', hour12: false,
    minute: 'numeric',
  });
  const parts = pacificFormatter.formatToParts(now);
  const pacificHour   = parseInt(parts.find(p => p.type === 'hour')?.value   ?? '0', 10);
  const pacificMinute = parseInt(parts.find(p => p.type === 'minute')?.value ?? '0', 10);

  // ms remaining in today's Pacific day until 6:00 AM
  const minutesUntil6am = (CRON_HOUR_PACIFIC * 60) - (pacificHour * 60 + pacificMinute);
  const msUntil = minutesUntil6am > 0
    ? minutesUntil6am * 60 * 1000
    : (minutesUntil6am + 24 * 60) * 60 * 1000; // already past 6am — schedule for tomorrow

  return msUntil;
}

/** Returns today's date in YYYY-MM-DD (Pacific) */
function todayPacific(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
}

/** Returns date N days from today in YYYY-MM-DD (Pacific) */
function datePlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);
}

/** Returns the next calendar day in YYYY-MM-DD */
function nextDay(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function runDeliveryReadinessCron() {
  try {
    const today    = todayPacific();
    const twoDays  = datePlusDays(2);

    console.log(`[delivery-cron] Running at ${today} Pacific`);

    // ── Get all tenants with a qaEmail ────────────────────────────────────────
    const tenantRows = extractRows(await db.execute(sql.raw(`
      SELECT id, name, qa_email FROM tenants WHERE active = 1 AND qa_email IS NOT NULL AND qa_email != ''
    `)));

    for (const tenant of tenantRows) {
      const tenantId   = Number(tenant.id);
      const tenantName = String(tenant.name ?? 'ShopTrack 360');
      const qaEmail    = String(tenant.qa_email ?? '').trim();
      if (!qaEmail) continue;

      // ── Find aircraft with delivery_date = today or today+2 ──────────────
      const acRows = extractRows(await db.execute(sql.raw(`
        SELECT serial_number AS sn, delivery_date AS deliveryDate
        FROM aircraft
        WHERE tenant_id = ${tenantId}
          AND active = 1
          AND delivery_date IN ('${today}', '${twoDays}')
      `)));

      for (const ac of acRows) {
        const sn           = String(ac.sn ?? '').trim();
        const deliveryDate = String(ac.deliveryDate ?? '').trim();
        if (!sn) continue;

        // ── Get open items ────────────────────────────────────────────────
        const taskRows = extractRows(await db.execute(sql.raw(`
          SELECT task_number AS ref FROM task_timesheets
          WHERE tenant_id = ${tenantId} AND aircraft_number = '${sn.replace(/'/g, "''")}' AND status = 'COMPLETE' AND qa_status != 'APPROVED'
        `)));
        const woRows = extractRows(await db.execute(sql.raw(`
          SELECT work_order_number AS ref FROM wo_tracker
          WHERE tenant_id = ${tenantId} AND aircraft_sn = '${sn.replace(/'/g, "''")}' AND status = 'COMPLETE' AND qa_status != 'APPROVED'
        `)));
        const ncrRows = extractRows(await db.execute(sql.raw(`
          SELECT ncr_number AS ref FROM ncr_workflow
          WHERE tenant_id = ${tenantId} AND aircraft_sn = '${sn.replace(/'/g, "''")}' AND ncr_status = 'OPEN'
        `)));

        const openTasks = taskRows.map(r => String(r.ref ?? ''));
        const openWOs   = woRows.map(r => String(r.ref ?? ''));
        const openNCRs  = ncrRows.map(r => String(r.ref ?? ''));
        const totalOpen = openTasks.length + openWOs.length + openNCRs.length;

        const isDeliveryDay = deliveryDate === today;
        const isTwoDayWarning = deliveryDate === twoDays;

        // ── Missed delivery logic (on delivery date) ──────────────────────
        if (isDeliveryDay && totalOpen > 0) {
          const missed = nextDay(today);
          await db.execute(sql.raw(`
            INSERT INTO delivery_events (tenant_id, aircraft_sn, scheduled_date, missed_delivery, missed_date)
            VALUES (${tenantId}, '${sn.replace(/'/g, "''")}', '${deliveryDate}', 1, '${missed}')
            ON DUPLICATE KEY UPDATE
              scheduled_date  = VALUES(scheduled_date),
              missed_delivery = 1,
              missed_date     = VALUES(missed_date),
              updated_at      = CURRENT_TIMESTAMP
          `));
          console.log(`[delivery-cron] Missed delivery logged: tenant=${tenantId} sn=${sn} missedDate=${missed}`);
        }

        // ── Send email (2-day warning OR delivery day with open items) ────
        if (isTwoDayWarning || (isDeliveryDay && totalOpen > 0)) {
          const label    = isTwoDayWarning ? '2-Day Delivery Warning' : 'Delivery Date — Open Items Remain';
          const subject  = `${label} — Aircraft ${sn} — Delivery: ${deliveryDate}`;
          const taskList = openTasks.length ? openTasks.map(t => `  • Task #: ${t}`).join('\n') : '  None';
          const woList   = openWOs.length   ? openWOs.map(w => `  • WO #: ${w}`).join('\n')     : '  None';
          const ncrList  = openNCRs.length  ? openNCRs.map(n => `  • NCR #: ${n}`).join('\n')   : '  None';

          const body = `${tenantName} — Delivery Readiness Alert
${label}

Aircraft S/N:       ${sn}
Scheduled Delivery: ${deliveryDate}
Report Date:        ${today}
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

This alert was sent automatically by ShopTrack 360 Delivery Readiness.
`;

          await sendEmail({ to: qaEmail, subject, text: body });
          console.log(`[delivery-cron] Email sent: tenant=${tenantId} sn=${sn} to=${qaEmail} type=${label}`);
        }
      }
    }

    console.log(`[delivery-cron] Run complete`);
  } catch (err) {
    console.error('[delivery-cron] Error:', String(err));
  } finally {
    // Schedule next run
    cronTimer = setTimeout(async () => {
      await runDeliveryReadinessCron();
    }, msUntilNextRun());
  }
}

export function startDeliveryReadinessCron(): void {
  if (cronTimer) return; // already running
  const ms = msUntilNextRun();
  const hours = Math.round(ms / 1000 / 60 / 60 * 10) / 10;
  console.log(`[delivery-cron] Scheduled — next run in ${hours}h (6:00 AM Pacific)`);
  cronTimer = setTimeout(async () => {
    await runDeliveryReadinessCron();
  }, ms);
}
