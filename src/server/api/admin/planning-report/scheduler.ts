/**
 * Daily QA Approval Record Scheduler
 *
 * Fires once per day at midnight UTC (5:00 PM MST / 6:00 PM MDT).
 * Builds the QA Approval Record (Task Approvals + Shop NCRs + Receiving NCRs
 * approved/closed the previous day) and emails it to configured recipients.
 *
 * CATCH-UP: On startup, if today's scheduled run was missed (server restarted
 * after midnight UTC), the scheduler fires immediately for yesterday's data
 * rather than waiting until the next midnight UTC window.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import { buildPlanningCSV } from './POST.js';
import { buildEmailBody, buildHtmlReport } from './POST.js';
import { sendEmail } from '../../../email.js';
import { getSecret } from '#airo/secrets';
import { db } from '../../../db/index.js';
import { tenants } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';

// Target hour in UTC (0 = midnight UTC = 5 PM MST / 6 PM MDT)
const DAILY_REPORT_HOUR_UTC = 0;

// Persistent key to track the last date the report ran (YYYY-MM-DD UTC)
let lastRunDateUtc: string | null = null;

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
  const runDate = targetDate ?? undefined; // undefined = yesterday (default in buildPlanningCSV)
  try {
    const timestamp = new Date().toISOString();

    const slot1 = getSecret('COMPLIANCE_RECIPIENTS_1');
    const slot2 = getSecret('PLANNING_REPORT_EMAIL');
    const recipients: string[] = [slot1, slot2]
      .filter((r): r is string => typeof r === 'string' && r.trim().length > 0);

    const activeTenants = await db
      .select({ id: tenants.id, name: tenants.name })
      .from(tenants)
      .where(eq(tenants.active, 1 as unknown as boolean));

    for (const t of activeTenants) {
      try {
        const result = await buildPlanningCSV(t.id, runDate);
        const { csv, filename, taskCount, ncrCount, rncrCount, dateLabel, taskRows, shopNcrRows, recNcrRows } = result;

        if (recipients.length === 0) {
          console.error(
            '[planning-report/daily] No recipients configured — skipping email for tenant ' +
            t.id + ' (' + t.name + ')',
          );
          continue;
        }

        const total = taskCount + ncrCount + rncrCount;
        const subject = 'ShopTrack QA Approval Record \u2014 ' + dateLabel + ' [' + t.name + ']';

        const emailHtml = buildEmailBody({
          dateLabel,
          tenantName: t.name,
          taskCount,
          ncrCount,
          rncrCount,
          total,
          htmlFilename: filename.replace('.csv', '.html'),
        });

        const reportHtml = buildHtmlReport({
          dateLabel,
          tenantName: t.name,
          taskCount,
          ncrCount,
          rncrCount,
          total,
          taskRows,
          shopNcrRows,
          recNcrRows,
        });

        await sendEmail({
          fromName: 'ShopTrack 360',
          to: recipients,
          subject,
          html: emailHtml,
          attachments: [
            {
              filename: filename.replace('.csv', '.html'),
              content: Buffer.from(reportHtml, 'utf-8'),
              contentType: 'application/octet-stream',
            },
            {
              filename,
              content: Buffer.from(csv, 'utf-8'),
              contentType: 'text/csv',
            },
          ],
        });

        console.log(
          '[planning-report/daily] ' + timestamp +
          ' | tenant: ' + t.id + ' (' + t.name + ')' +
          ' | tasks: ' + taskCount +
          ' | NCRs: ' + ncrCount +
          ' | RNCRs: ' + rncrCount +
          ' | total: ' + total +
          ' | emailed to: ' + recipients.join(', ') +
          ' | file: ' + filename +
          (targetDate ? ' | CATCH-UP for: ' + targetDate : ''),
        );
      } catch (tenantErr) {
        console.error('[planning-report/daily] Failed for tenant ' + t.id + ' (' + t.name + ')', tenantErr);
      }
    }

    // Record that today's run completed
    lastRunDateUtc = todayUtcDateString();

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

  // Catch-up check: if the server started after midnight UTC today and we haven't
  // run yet today, fire immediately for yesterday's data.
  const hourUtc = now.getUTCHours();
  const missedTodaysRun = hourUtc >= DAILY_REPORT_HOUR_UTC && lastRunDateUtc !== todayUtc;

  if (missedTodaysRun) {
    // Calculate yesterday's date string for the catch-up run
    const yesterday = new Date(now);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    console.log(
      '[planning-report/daily] CATCH-UP: Server started after scheduled window. ' +
      'Firing immediately for missed date: ' + yesterdayStr,
    );

    // Fire immediately (non-blocking), then the normal schedule continues inside runDailyReport
    void runDailyReport(yesterdayStr);
    return; // runDailyReport will re-schedule itself after completing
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
