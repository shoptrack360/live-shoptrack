/**
 * Daily Product Planning Report Scheduler
 *
 * Fires once per day at the configured time (default: 5:00 PM MST / 00:00 UTC).
 * Builds the combined Aircraft + Tasks CSV and emails it to PLANNING_REPORT_EMAIL.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import { buildPlanningCSV } from './POST.js';
import { sendEmail } from '../../../email.js';
import { getSecret } from '#airo/secrets';

// Target hour in UTC (0 = midnight UTC = 5 PM MST / 6 PM MDT)
const DAILY_REPORT_HOUR_UTC = 0;

let schedulerTimer: ReturnType<typeof setTimeout> | null = null;

function msUntilNextRun(): number {
  const now = new Date();
  const next = new Date(now);
  next.setUTCHours(DAILY_REPORT_HOUR_UTC, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}

async function runDailyReport() {
  try {
    const { csv, filename, aircraftCount, taskCount } = await buildPlanningCSV();
    const timestamp = new Date().toISOString();
    const dateLabel = timestamp.slice(0, 10);

    // Build recipient list:
    //   Slot 1 — primary internal address (COMPLIANCE_RECIPIENTS_1 secret, or hard-coded fallback)
    //   Slot 2 — client address (PLANNING_REPORT_EMAIL secret)
    // Both slots are optional; the report is sent to whichever are configured.
    const slot1 = getSecret('COMPLIANCE_RECIPIENTS_1');
    const slot2 = getSecret('PLANNING_REPORT_EMAIL');
    const recipients: string[] = [slot1, slot2]
      .filter((r): r is string => typeof r === 'string' && r.trim().length > 0);

    if (recipients.length === 0) {
      console.error('[planning-report/daily] No recipients configured (COMPLIANCE_RECIPIENTS_1 / PLANNING_REPORT_EMAIL) — skipping email send');
    } else {
      await sendEmail({
        fromName: 'ShopTrack 360',
        to: recipients,
        subject: `ShopTrack QA Task Approval Report — ${dateLabel}`,
        text: `Daily QA task approval report attached.\n\nAircraft (S/Ns): ${aircraftCount} | Tasks: ${taskCount}\nGenerated: ${timestamp}`,
        html: `
          <p style="font-family:sans-serif;font-size:14px;">
            <strong>ShopTrack Daily QA Task Approval Report</strong><br/>
            Date: ${dateLabel}<br/>
            Aircraft S/Ns: ${aircraftCount}<br/>
            Task rows: ${taskCount}<br/>
            Generated: ${timestamp}
          </p>
          <p style="font-family:sans-serif;font-size:13px;color:#666;">
            This report lists task approval status by serial number for the day.<br/>
            The full report is attached as a CSV file.
          </p>
        `,
        attachments: [
          {
            filename,
            content: Buffer.from(csv, 'utf-8'),
            contentType: 'text/csv',
          },
        ],
      });

      console.log(
        `[planning-report/daily] ${timestamp} | S/Ns: ${aircraftCount} | tasks: ${taskCount} | emailed to: ${recipients.join(', ')} | file: ${filename}`
      );
    }
  } catch (err) {
    console.error('[planning-report/daily] Failed to run daily report', err);
  }

  // Schedule the next run
  schedulerTimer = setTimeout(() => { void runDailyReport(); }, msUntilNextRun());
}

export function startDailyReportScheduler() {
  if (schedulerTimer !== null) return; // already running
  const delay = msUntilNextRun();
  const nextRun = new Date(Date.now() + delay).toISOString();
  console.log(`[planning-report/daily] Scheduler started — next run at ${nextRun} (in ${Math.round(delay / 60000)} min)`);
  schedulerTimer = setTimeout(() => { void runDailyReport(); }, delay);
}

export function stopDailyReportScheduler() {
  if (schedulerTimer !== null) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
  }
}
