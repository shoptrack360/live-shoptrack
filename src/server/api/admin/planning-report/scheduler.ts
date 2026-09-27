/**
 * Daily Product Planning Report Scheduler
 *
 * Fires once per day at the configured time (default: 5:00 PM MST / 00:00 UTC).
 * Builds the combined Aircraft + Tasks CSV and emails it to PLANNING_REPORT_EMAIL.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import { buildPlanningCSV } from './POST.js';
import { sendEmail } from '@/server/email';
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

    const recipient = getSecret('PLANNING_REPORT_EMAIL');
    if (!recipient || typeof recipient !== 'string') {
      console.error('[planning-report/daily] PLANNING_REPORT_EMAIL not configured — skipping email send');
    } else {
      await sendEmail({
        fromName: 'ShopTrack 360',
        to: recipient,
        subject: `ShopTrack Daily Planning Report — ${dateLabel}`,
        text: `Daily planning report attached.\n\nAircraft: ${aircraftCount} | Tasks: ${taskCount}\nGenerated: ${timestamp}`,
        html: `
          <p style="font-family:sans-serif;font-size:14px;">
            <strong>ShopTrack Daily Planning Report</strong><br/>
            Date: ${dateLabel}<br/>
            Aircraft records: ${aircraftCount}<br/>
            Task records: ${taskCount}<br/>
            Generated: ${timestamp}
          </p>
          <p style="font-family:sans-serif;font-size:13px;color:#666;">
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
        `[planning-report/daily] ${timestamp} | aircraft: ${aircraftCount} | tasks: ${taskCount} | emailed to: ${recipient} | file: ${filename}`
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
