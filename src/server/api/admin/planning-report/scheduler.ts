/**
 * Daily Product Planning Report Scheduler
 *
 * Fires once per day at the configured time (default: 5:00 PM MST / 00:00 UTC).
 * Builds the combined Aircraft + Tasks CSV and logs it.
 * When an email integration is added, swap the console.log for the send call.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import { buildPlanningCSV } from './POST.js';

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

    // ── Email hook ─────────────────────────────────────────────────────────────
    // When the email skill is connected, replace this block with the send call:
    //
    //   await sendEmail({
    //     to: getSecret('PLANNING_REPORT_EMAIL'),
    //     subject: `ShopTrack Daily Planning Report — ${timestamp.slice(0, 10)}`,
    //     text: `Attached: ${filename}\nAircraft: ${aircraftCount} | Tasks: ${taskCount}`,
    //     attachments: [{ filename, content: csv, contentType: 'text/csv' }],
    //   });
    //
    // For now, log the intent so it is visible in the server console / ops dashboard.
    console.log(
      `[planning-report/daily] ${timestamp} | aircraft: ${aircraftCount} | tasks: ${taskCount} | file: ${filename} | rows: ${csv.split('\n').length - 1}`
    );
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
