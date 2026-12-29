/**
 * Daily QA Approval Record Scheduler
 *
 * Fires once per day at 15:00 UTC (8:00 AM MST / Arizona time).
 * Builds the QA Approval Record CSV (Task Approvals + Shop NCRs + Receiving NCRs
 * approved/closed the previous day) and emails it to configured recipients.
 *
 * CATCH-UP: On startup, if today's scheduled run was missed (server restarted
 * after midnight UTC), the scheduler fires immediately for yesterday's data
 * rather than waiting until the next midnight UTC window.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import fs from 'node:fs';
import path from 'node:path';
import { buildPlanningCSV } from './POST.js';
import { sendEmail } from '../../../email.js';
import { getSecret } from '#airo/secrets';
import { db } from '../../../db/index.js';
import { tenants } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';

// Target hour in UTC (15 = 8 AM MST / 9 AM MDT)
const DAILY_REPORT_HOUR_UTC = 15;

// Persistent run-date file — survives server restarts so catch-up fires only once per day
const RUN_FLAG_PATH = '/private/qa-report-last-run.txt';

function readPersistedRunDate(): string | null {
  try {
    return fs.readFileSync(RUN_FLAG_PATH, 'utf-8').trim() || null;
  } catch {
    return null;
  }
}

function writePersistedRunDate(dateStr: string): void {
  try {
    fs.mkdirSync(path.dirname(RUN_FLAG_PATH), { recursive: true });
    fs.writeFileSync(RUN_FLAG_PATH, dateStr, 'utf-8');
  } catch (e) {
    console.error('[planning-report/daily] Could not write run flag:', e);
  }
}

let schedulerTimer: ReturnType<typeof setTimeout> | null = null;

function todayUtcDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function msUntilNextRun(): number {
  const now  = new Date();
  const next = new Date(now);
  next.setUTCHours(DAILY_REPORT_HOUR_UTC, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}

async function runDailyReport(targetDate?: string) {
  try {
    const timestamp = new Date().toISOString();

    const slot1 = getSecret('COMPLIANCE_RECIPIENTS_1');
    const slot2 = getSecret('PLANNING_REPORT_EMAIL');
    const slot3 = getSecret('QA_MANAGER_EMAIL');
    // Validate each address: strip control chars, trim, check basic mailbox format,
    // deduplicate. The gateway returns "request invalid" (HTTP 400) when any
    // recipient in the array fails its mailbox check.
    function sanitizeEmail(raw: string | undefined): string {
      if (typeof raw !== 'string') return '';
      // Remove CR, LF, TAB that can sneak in from env var storage
      let s = '';
      for (let i = 0; i < raw.length; i++) {
        const c = raw.charCodeAt(i);
        // eslint-disable-next-line security/detect-object-injection
        if (c !== 13 && c !== 10 && c !== 9) s += raw[i];
      }
      return s.trim();
    }
    function isValidEmail(addr: string): boolean {
      const at = addr.indexOf('@');
      if (at < 1) return false;
      const dot = addr.lastIndexOf('.');
      return dot > at + 1 && dot < addr.length - 1;
    }
    const recipients: string[] = [...new Set(
      [slot1, slot2, slot3]
        .map(sanitizeEmail)
        .filter((r) => r.length > 0 && isValidEmail(r))
    )];

    const allTenants = await db
      .select({ id: tenants.id, name: tenants.name })
      .from(tenants)
      .where(eq(tenants.active, 1 as unknown as boolean));
    const activeTenants = allTenants.filter(t => !/live.?demo/i.test(t.name ?? ''));

    for (const t of activeTenants) {
      try {
        const { csv, filename, taskCount, ncrCount, rncrCount, dateLabel } =
          await buildPlanningCSV(t.id, targetDate);

        if (recipients.length === 0) {
          console.error(
            '[planning-report/daily] No recipients configured — skipping email for tenant ' +
            t.id + ' (' + t.name + ')',
          );
          continue;
        }

        const totalRecords = taskCount + ncrCount + rncrCount;

        await sendEmail({
          fromName: 'ShopTrack 360',
          to: recipients,
          subject: 'ShopTrack QA Approval Record \u2014 ' + dateLabel + ' [' + t.name + ']',
          html: [
            '<div style="font-family:sans-serif;font-size:14px;max-width:600px;">',
            '  <h2 style="margin:0 0 4px;font-size:16px;color:#0ea5e9;">ShopTrack 360 \u2014 Daily QA Approval Record</h2>',
            '  <p style="margin:0 0 16px;font-size:13px;color:#666;">' + t.name + ' &nbsp;|&nbsp; ' + dateLabel + ' &nbsp;|&nbsp; Generated: ' + timestamp + '</p>',
            '  <table style="border-collapse:collapse;width:100%;font-size:13px;">',
            '    <tr style="background:#f0f4f8;">',
            '      <td style="padding:8px 12px;border:1px solid #ddd;font-weight:600;">Task Approvals</td>',
            '      <td style="padding:8px 12px;border:1px solid #ddd;">' + taskCount + '</td>',
            '    </tr>',
            '    <tr>',
            '      <td style="padding:8px 12px;border:1px solid #ddd;font-weight:600;">Shop NCRs Closed</td>',
            '      <td style="padding:8px 12px;border:1px solid #ddd;">' + ncrCount + '</td>',
            '    </tr>',
            '    <tr style="background:#f0f4f8;">',
            '      <td style="padding:8px 12px;border:1px solid #ddd;font-weight:600;">Receiving NCRs Closed</td>',
            '      <td style="padding:8px 12px;border:1px solid #ddd;">' + rncrCount + '</td>',
            '    </tr>',
            '    <tr style="font-weight:700;">',
            '      <td style="padding:8px 12px;border:1px solid #ddd;">Total Records</td>',
            '      <td style="padding:8px 12px;border:1px solid #ddd;">' + totalRecords + '</td>',
            '    </tr>',
            '  </table>',
            '  <p style="margin:16px 0 4px;font-size:13px;color:#444;">',
            '    Columns: Report Date | Approval Date/Time | Product Line | Model | S/N | Task # | WO # | NCR # | RNCR # | Tech Stamp # | Task Completion Date | QA Stamp # | QA Inspector | QA Approval Date | Record Type | Status',
            '  </p>',
            '  <p style="margin:4px 0 0;font-size:11px;color:#999;">CONFIDENTIAL \u2014 ShopTrack 360 QA Compliance System</p>',
            '</div>',
          ].join('\n'),
        });

        console.log(
          '[planning-report/daily] ' + timestamp +
          ' | tenant: ' + t.id + ' (' + t.name + ')' +
          ' | tasks: ' + taskCount +
          ' | NCRs: ' + ncrCount +
          ' | RNCRs: ' + rncrCount +
          ' | emailed to: ' + recipients.join(', ') +
          ' | file: ' + filename +
          (targetDate ? ' | CATCH-UP for: ' + targetDate : ''),
        );

        void csv; // CSV generated but not attached (gateway rejects text/csv attachments)

      } catch (tenantErr) {
        console.error('[planning-report/daily] Failed for tenant ' + t.id + ' (' + t.name + ')', tenantErr);
      }
    }

    // Record that today's run completed (persisted so restarts don't re-fire)
    writePersistedRunDate(todayUtcDateString());

  } catch (err) {
    console.error('[planning-report/daily] Failed to run daily report', err);
  }

  // Schedule next run
  schedulerTimer = setTimeout(() => { void runDailyReport(); }, msUntilNextRun());
}

export function startDailyReportScheduler() {
  if (schedulerTimer !== null) return;

  const now = new Date();
  const todayUtc = todayUtcDateString();

  // Catch-up check: if the server started after the scheduled hour UTC today and
  // the persistent flag shows we haven't run yet today, fire once for yesterday's data.
  const hourUtc = now.getUTCHours();
  const persistedRunDate = readPersistedRunDate();
  const missedTodaysRun = hourUtc >= DAILY_REPORT_HOUR_UTC && persistedRunDate !== todayUtc;

  if (missedTodaysRun) {
    const yesterday = new Date(now);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    // Delay catch-up by 15 seconds to allow the email gateway sidecar to
    // finish initializing before the first send attempt. Firing at startup
    // races the gateway and produces "request invalid" (HTTP 400) even when
    // the recipient address is valid.
    const GATEWAY_WARMUP_MS = 15_000;
    console.log(
      '[planning-report/daily] CATCH-UP: Server started after scheduled window. ' +
      'Firing in ' + (GATEWAY_WARMUP_MS / 1000) + 's for missed date: ' + yesterdayStr,
    );

    schedulerTimer = setTimeout(() => { void runDailyReport(yesterdayStr); }, GATEWAY_WARMUP_MS);
    return;
  }

  const delay   = msUntilNextRun();
  const nextRun = new Date(Date.now() + delay).toISOString();
  console.log('[planning-report/daily] Scheduler started — next run at ' + nextRun + ' (in ' + Math.round(delay / 60000) + ' min)');
  schedulerTimer = setTimeout(() => { void runDailyReport(); }, delay);
}

export function stopDailyReportScheduler() {
  if (schedulerTimer !== null) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
  }
}
