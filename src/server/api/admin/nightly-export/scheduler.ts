/**
 * Nightly Compliance Export Scheduler
 *
 * Fires once per day at midnight UTC (5 PM MST / 6 PM MDT).
 * Exports all tracker tables per active tenant to CSV + XLSX,
 * writes to /private/exports/{tenantId}/YYYY-MM-DD/,
 * emails to configured recipients, and prunes exports older than 90 days.
 *
 * A persistent run-date flag (/private/nightly-export-last-run.txt) prevents
 * duplicate sends when Cloud Run restarts during the same UTC day.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import fs from 'node:fs';
import path from 'node:path';
import { runNightlyExport } from './exporter.js';

// Persistent run-date file — survives server restarts so duplicate sends are prevented
const RUN_FLAG_PATH = '/private/nightly-export-last-run.txt';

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
    console.error('[nightly-export/scheduler] Could not write run flag:', e);
  }
}

function todayUtcDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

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
  const todayUtc = todayUtcDateString();

  // Guard: skip if already ran today (prevents duplicate sends on Cloud Run restart)
  const lastRun = readPersistedRunDate();
  if (lastRun === todayUtc) {
    console.log(`[nightly-export/scheduler] Already ran today (${todayUtc}) — skipping duplicate send`);
    schedulerTimer = setTimeout(() => { void runExport(); }, msUntilNextRun());
    return;
  }

  console.log('[nightly-export/scheduler] Starting nightly compliance export...');
  try {
    const results = await runNightlyExport();
    const totalTenants = results.length;
    const totalRows = results.reduce((sum, r) => sum + r.totalRows, 0);
    console.log(`[nightly-export/scheduler] Complete — ${totalTenants} tenant(s) | ${totalRows} total rows exported`);
    writePersistedRunDate(todayUtc);
  } catch (err) {
    console.error('[nightly-export/scheduler] Export run failed:', err);
    // Do NOT write the run flag on failure — allow a retry on next server restart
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
