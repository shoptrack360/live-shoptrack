/**
 * Daily QA Approval Record Scheduler
 *
 * Fires once per day at midnight UTC (5:00 PM MST / 6:00 PM MDT).
 * Builds the QA Approval Record CSV (Task Approvals + Shop NCRs + Receiving NCRs
 * approved/closed the previous day) and emails it to configured recipients.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import { buildPlanningCSV } from './POST.js';
import { sendEmail } from '../../../email.js';
import { getSecret } from '#airo/secrets';
import { db } from '../../../db/index.js';
import { tenants } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';

// Target hour in UTC (0 = midnight UTC = 5 PM MST / 6 PM MDT)
const DAILY_REPORT_HOUR_UTC = 0;

let schedulerTimer: ReturnType<typeof setTimeout> | null = null;

function msUntilNextRun(): number {
  const now  = new Date();
  const next = new Date(now);
  next.setUTCHours(DAILY_REPORT_HOUR_UTC, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}

async function runDailyReport() {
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
        const { csv, filename, taskCount, ncrCount, rncrCount, dateLabel } =
          await buildPlanningCSV(t.id); // defaults to yesterday LA time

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
          subject: 'ShopTrack QA Approval Record — ' + dateLabel + ' [' + t.name + ']',
          text: [
            'ShopTrack 360 Daily QA Approval Record',
            '',
            'Tenant: ' + t.name,
            'Report Date: ' + dateLabel,
            'Generated: ' + timestamp,
            '',
            'Record Summary:',
            '  Task Approvals:        ' + taskCount,
            '  Shop NCRs Closed:      ' + ncrCount,
            '  Receiving NCRs Closed: ' + rncrCount,
            '  Total Records:         ' + totalRecords,
            '',
            'The full approval record is attached as a CSV file.',
            'Columns: Report Date | Approval Date/Time | Product Line | Model | S/N |',
            '         Task # | WO # | NCR # | RNCR # | Tech Stamp # |',
            '         Task Completion Date | QA Stamp # | QA Inspector | QA Approval Date |',
            '         Record Type | Status',
          ].join('\n'),
          html: [
            '<div style="font-family:sans-serif;font-size:14px;max-width:600px;">',
            '  <h2 style="margin:0 0 4px;font-size:16px;color:#0ea5e9;">ShopTrack 360 — Daily QA Approval Record</h2>',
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
            '    The full approval record is attached as a CSV file.<br/>',
            '    <span style="color:#888;font-size:12px;">',
            '      Columns: Report Date | Approval Date/Time | Product Line | Model | S/N | Task # | WO # | NCR # | RNCR # | Tech Stamp # | Task Completion Date | QA Stamp # | QA Inspector | QA Approval Date | Record Type | Status',
            '    </span>',
            '  </p>',
            '</div>',
          ].join('\n'),
          attachments: [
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
          ' | emailed to: ' + recipients.join(', ') +
          ' | file: ' + filename,
        );
      } catch (tenantErr) {
        console.error('[planning-report/daily] Failed for tenant ' + t.id + ' (' + t.name + ')', tenantErr);
      }
    }
  } catch (err) {
    console.error('[planning-report/daily] Failed to run daily report', err);
  }

  schedulerTimer = setTimeout(() => { void runDailyReport(); }, msUntilNextRun());
}

export function startDailyReportScheduler() {
  if (schedulerTimer !== null) return;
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
