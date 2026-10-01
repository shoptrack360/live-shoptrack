/**
 * Nightly Compliance Export Scheduler
 *
 * Fires once per day at midnight UTC (7 PM EST / 4 PM PST).
 * Exports all 11 tracker tables per active tenant to CSV,
 * writes to /private/exports/{tenantId}/YYYY-MM-DD/,
 * emails to PLANNING_REPORT_EMAIL, and prunes exports older than 90 days.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import { runNightlyExport } from './exporter.js';

// Midnight UTC
const EXPORT_HOUR_UTC = 0;
const EXPORT_MINUTE_UTC = 0;

let schedulerTimer: ReturnType<typeof setTimeout> | null = null;

function msUntilNextRun(): number {
  const now = new Date();
  const next = new Date(now);
  next.setUTCHours(EXPORT_HOUR_UTC, EXPORT_MINUTE_UTC, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}

async function runExport(): Promise<void> {
  console.log('[nightly-export/scheduler] Starting nightly compliance export...');
  try {
    const results = await runNightlyExport();
    const totalTenants = results.length;
    const totalRows = results.reduce((sum, r) => sum + r.totalRows, 0);
    console.log(`[nightly-export/scheduler] Complete — ${totalTenants} tenant(s) | ${totalRows} total rows exported`);
  } catch (err) {
    console.error('[nightly-export/scheduler] Export run failed:', err);
  }

  // Schedule the next run
  schedulerTimer = setTimeout(() => { void runExport(); }, msUntilNextRun());
}

export function startNightlyExportScheduler(): void {
  if (schedulerTimer !== null) return; // already running
  const delay = msUntilNextRun();
  const nextRun = new Date(Date.now() + delay).toISOString();
  console.log(`[nightly-export/scheduler] Started — next run at ${nextRun} (in ${Math.round(delay / 60000)} min)`);
  schedulerTimer = setTimeout(() => { void runExport(); }, delay);
}

export function stopNightlyExportScheduler(): void {
  if (schedulerTimer !== null) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
  }
}

export function getNextRunTime(): Date {
  const now = new Date();
  const next = new Date(now);
  next.setUTCHours(EXPORT_HOUR_UTC, EXPORT_MINUTE_UTC, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}
