/**
 * Nightly Compliance Export — Core Engine
 *
 * Exports all 11 operational tracker tables for a given tenant to:
 *   - Individual CSV files written to /private/exports/{tenantId}/YYYY-MM-DD/
 *   - A single multi-sheet .xlsx workbook (one sheet per table) emailed as
 *     one attachment to all configured recipients
 *
 * Recipients:
 *   - COMPLIANCE_RECIPIENTS_1 — dedicated compliance inbox (primary archive)
 *   - PLANNING_REPORT_EMAIL   — client QA lead / secondary recipient
 *
 * Enforces a 90-day rolling retention window on the on-platform CSV archive.
 *
 * Designed for AS9100 Rev D Clause 7.5 (documented information protection)
 * and FAA Part 145 records retention requirements.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { db } from '../../../db/index.js';
import {
  tenants,
  taskTimesheets,
  workOrders,
  qaInspections,
  qaTaskApprovals,
  ncrLog,
  ncrWorkflow,
  recNcrForms,
  receivingInspection,
  toolingCertifications,
  employeeTraining,
  taskPlanning,
  stockroomMovement,
  inventoryTracker,
} from '../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';
import { sendEmail } from '../../../email.js';
import { getSecret } from '#airo/secrets';

// ── Constants ──────────────────────────────────────────────────────────────────

const EXPORT_BASE = '/private/exports';
const RETENTION_DAYS = 90;

// ── CSV helpers ────────────────────────────────────────────────────────────────

function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = value instanceof Date ? value.toISOString() : String(value);
  // Wrap in quotes if the value contains comma, quote, or newline
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.join(','),
    // eslint-disable-next-line security/detect-object-injection
    ...rows.map(row => headers.map(h => escapeCell(row[h])).join(',')),
  ];
  return lines.join('\n');
}

// ── Table definitions ──────────────────────────────────────────────────────────

interface TrackerTable {
  label: string;
  filename: string;
  fetch: (tenantId: number) => Promise<Record<string, unknown>[]>;
}

function makeTrackers(tenantId: number): TrackerTable[] {
  return [
    {
      label: 'Task Timesheets',
      filename: 'task-timesheets.csv',
      fetch: (tid) => db.select().from(taskTimesheets).where(eq(taskTimesheets.tenantId, tid)).orderBy(desc(taskTimesheets.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Work Orders',
      filename: 'work-orders.csv',
      fetch: (tid) => db.select().from(workOrders).where(eq(workOrders.tenantId, tid)).orderBy(desc(workOrders.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'QA Inspections',
      filename: 'qa-inspections.csv',
      fetch: (tid) => db.select().from(qaInspections).where(eq(qaInspections.tenantId, tid)).orderBy(desc(qaInspections.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'QA Task Approvals',
      filename: 'qa-task-approvals.csv',
      fetch: (tid) => db.select().from(qaTaskApprovals).where(eq(qaTaskApprovals.tenantId, tid)).orderBy(desc(qaTaskApprovals.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'NCR Log',
      filename: 'ncr-log.csv',
      fetch: (tid) => db.select().from(ncrLog).where(eq(ncrLog.tenantId, tid)).orderBy(desc(ncrLog.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'NCR Workflow',
      filename: 'ncr-workflow.csv',
      fetch: (tid) => db.select().from(ncrWorkflow).where(eq(ncrWorkflow.tenantId, tid)).orderBy(desc(ncrWorkflow.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Rec NCR Forms',
      filename: 'rec-ncr-forms.csv',
      fetch: (tid) => db.select().from(recNcrForms).where(eq(recNcrForms.tenantId, tid)).orderBy(desc(recNcrForms.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Receiving Inspection',
      filename: 'receiving-inspection.csv',
      fetch: (tid) => db.select().from(receivingInspection).where(eq(receivingInspection.tenantId, tid)).orderBy(desc(receivingInspection.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Tooling Certifications',
      filename: 'tooling-certifications.csv',
      fetch: (tid) => db.select().from(toolingCertifications).where(eq(toolingCertifications.tenantId, tid)).orderBy(desc(toolingCertifications.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Employee Training',
      filename: 'employee-training.csv',
      fetch: (tid) => db.select().from(employeeTraining).where(eq(employeeTraining.tenantId, tid)).orderBy(desc(employeeTraining.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Task Planning',
      filename: 'task-planning.csv',
      fetch: (tid) => db.select().from(taskPlanning).where(eq(taskPlanning.tenantId, tid)).orderBy(desc(taskPlanning.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Stockroom Movement',
      filename: 'stockroom-movement.csv',
      fetch: (tid) => db.select().from(stockroomMovement).where(eq(stockroomMovement.tenantId, tid)).orderBy(desc(stockroomMovement.id)) as Promise<Record<string, unknown>[]>,
    },
    {
      label: 'Inventory Tracker',
      filename: 'inventory-tracker.csv',
      // inventory_tracker has no tenant_id — export full table; scoped via aircraft S/N join in live queries
      fetch: (_tid) => db.select().from(inventoryTracker).orderBy(desc(inventoryTracker.id)) as Promise<Record<string, unknown>[]>,
    },
  ];
}

// ── Retention cleanup ──────────────────────────────────────────────────────────

async function pruneOldExports(tenantDir: string): Promise<void> {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const entries = await fs.readdir(tenantDir);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);

    for (const entry of entries) {
      // Folder names are YYYY-MM-DD
      if (!/^\d{4}-\d{2}-\d{2}$/.test(entry)) continue;
      const folderDate = new Date(entry);
      if (folderDate < cutoff) {
        await fs.rm(path.join(tenantDir, entry), { recursive: true, force: true });
        console.log(`[nightly-export] Pruned old export: ${entry}`);
      }
    }
  } catch {
    // Non-fatal — retention cleanup failure should not block the export
  }
}

// ── Main export function ───────────────────────────────────────────────────────

export interface ExportResult {
  tenantId: number;
  tenantName: string;
  dateLabel: string;
  exportDir: string;
  tables: { label: string; filename: string; rowCount: number }[];
  totalRows: number;
  emailedTo: string[];
  skippedEmail: boolean;
  skipReason?: string;
  recipientCount: number;
  attachmentCount: number;
  emailAccepted: boolean;
  messageId?: string;
}

export async function runNightlyExport(): Promise<ExportResult[]> {
  const allTenants = await db.select({ id: tenants.id, name: tenants.name, active: tenants.active, qa_email: tenants.qaEmail }).from(tenants);
  const activeTenants = allTenants.filter(t => t.active && !/live.?demo/i.test(t.name ?? ''));

  const results: ExportResult[] = [];

  for (const tenant of activeTenants) {
    try {
      const now = new Date();
      const dateLabel = now.toISOString().slice(0, 10); // YYYY-MM-DD
      const tenantDir = path.join(EXPORT_BASE, String(tenant.id));
      const exportDir = path.join(tenantDir, dateLabel);

      // Ensure directories exist
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      await fs.mkdir(exportDir, { recursive: true });

      // Prune exports older than 90 days
      await pruneOldExports(tenantDir);

      const trackers = makeTrackers(tenant.id);
      const tableResults: ExportResult['tables'] = [];

      // Fetch each table once — reuse the same rows for both the CSV on disk
      // and the xlsx workbook. A second fetch would double DB load and risk
      // data drift between the two outputs.
      const fetchedRows: Map<string, Record<string, unknown>[]> = new Map();

      for (const tracker of trackers) {
        try {
          const rows = await tracker.fetch(tenant.id);
          fetchedRows.set(tracker.label, rows);
          const csv = rowsToCsv(rows);
          const filePath = path.join(exportDir, tracker.filename);
          // eslint-disable-next-line security/detect-non-literal-fs-filename
          await fs.writeFile(filePath, csv, 'utf-8');

          tableResults.push({ label: tracker.label, filename: tracker.filename, rowCount: rows.length });
        } catch (tableErr) {
          console.error(`[nightly-export] Failed to export ${tracker.label} for tenant ${tenant.id}:`, tableErr);
          tableResults.push({ label: tracker.label, filename: tracker.filename, rowCount: -1 });
        }
      }

      // Write a manifest file for the Admin Panel download UI
      const manifest = {
        tenantId: tenant.id,
        tenantName: tenant.name,
        exportDate: dateLabel,
        generatedAt: now.toISOString(),
        tables: tableResults,
        totalRows: tableResults.reduce((sum, t) => sum + (t.rowCount > 0 ? t.rowCount : 0), 0),
      };
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      await fs.writeFile(path.join(exportDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');

      // ── Build .xlsx workbook (one sheet per table) — reuse fetched rows ─────
      const workbook = new ExcelJS.Workbook();
      for (const tracker of trackers) {
        const rows = fetchedRows.get(tracker.label);
        const ws = workbook.addWorksheet(tracker.label.slice(0, 31));
        if (rows && rows.length > 0) {
          // Build columns from first row keys
          const keys = Object.keys(rows[0]);
          ws.columns = keys.map(k => ({ header: k, key: k }));
          for (const row of rows) ws.addRow(row);
        } else if (!rows) {
          // Table failed to fetch — add a placeholder row
          ws.addRow({ error: 'Export failed for this table' });
        }
        // else rows is empty — sheet stays blank with no columns (intentional)
      }
      const xlsxBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
      const xlsxFilename = `ShopTrack-Compliance-${tenant.name.replace(/\s+/g, '-')}-${dateLabel}.xlsx`;

      // Also write the .xlsx to the on-platform archive folder
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      await fs.writeFile(path.join(exportDir, xlsxFilename), xlsxBuffer);

      // ── Email delivery ───────────────────────────────────────────────────────
      // Slot 1: dedicated compliance inbox (COMPLIANCE_RECIPIENTS_1)
      // Slot 2: global secondary (PLANNING_REPORT_EMAIL)
      // Slot 3: per-tenant QA email (tenant.qa_email) — in addition to slot 2
      const slot1 = getSecret('COMPLIANCE_RECIPIENTS_1');
      const slot2 = getSecret('PLANNING_REPORT_EMAIL');
      const slot3 = typeof tenant.qa_email === 'string' ? tenant.qa_email : '';
      // Validate each address: strip control chars, trim, check basic mailbox format,
      // deduplicate. The gateway returns "request invalid" (HTTP 400) when any
      // recipient in the array fails its mailbox check.
      function sanitizeEmailAddr(raw: string | undefined): string {
        if (typeof raw !== 'string') return '';
        let s = '';
        for (let i = 0; i < raw.length; i++) {
          const c = raw.charCodeAt(i);
          // eslint-disable-next-line security/detect-object-injection
          if (c !== 13 && c !== 10 && c !== 9) s += raw[i];
        }
        return s.trim();
      }
      function isValidEmailAddr(addr: string): boolean {
        const at = addr.indexOf('@');
        if (at < 1) return false;
        const dot = addr.lastIndexOf('.');
        return dot > at + 1 && dot < addr.length - 1;
      }
      const recipients: string[] = [...new Set(
        [slot1, slot2, slot3]
          .map(sanitizeEmailAddr)
          .filter((r) => r.length > 0 && isValidEmailAddr(r))
      )];

      const emailedTo: string[] = [];
      let skippedEmail = false;

      if (recipients.length === 0) {
        console.warn(`[nightly-export] No recipients configured (COMPLIANCE_RECIPIENTS_1 / PLANNING_REPORT_EMAIL) for tenant ${tenant.id} — files saved to disk only`);
        skippedEmail = true;
      } else {
        const totalRows = manifest.totalRows;
        const tableList = tableResults
          .map(t => `  • ${t.label}: ${t.rowCount >= 0 ? t.rowCount + ' records' : 'export failed'}`)
          .join('\n');

        await sendEmail({
          fromName: 'ShopTrack 360 — Compliance Archive',
          to: recipients,
          subject: `ShopTrack Nightly Compliance Export — ${tenant.name} — ${dateLabel}`,
          text: [
            `ShopTrack 360 Nightly Compliance Export`,
            `Tenant: ${tenant.name}`,
            `Date: ${dateLabel}`,
            `Generated: ${now.toISOString()}`,
            `Total records exported: ${totalRows}`,
            ``,
            `Tables included:`,
            tableList,
            ``,
            `All 13 tracker tables are attached as a single Excel workbook (.xlsx).`,
            `Each table appears on its own sheet. A 90-day rolling CSV archive is`,
            `also stored on-platform.`,
            ``,
            `This export satisfies AS9100 Rev D Clause 7.5 documented information`,
            `protection requirements and FAA Part 145 records retention obligations.`,
            ``,
            `Note: The client is responsible for retaining records for a minimum of`,
            `2 years per FAA Part 145 requirements.`,
          ].join('\n'),
          html: `
            <div style="font-family:sans-serif;font-size:14px;max-width:600px;">
              <h2 style="color:#0ea5e9;margin-bottom:4px;">ShopTrack 360</h2>
              <p style="color:#666;margin-top:0;">Nightly Compliance Export</p>
              <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
                <tr><td style="padding:4px 8px;font-weight:600;">Tenant</td><td style="padding:4px 8px;">${tenant.name}</td></tr>
                <tr style="background:#f8f8f8;"><td style="padding:4px 8px;font-weight:600;">Date</td><td style="padding:4px 8px;">${dateLabel}</td></tr>
                <tr><td style="padding:4px 8px;font-weight:600;">Generated</td><td style="padding:4px 8px;">${now.toISOString()}</td></tr>
                <tr style="background:#f8f8f8;"><td style="padding:4px 8px;font-weight:600;">Total Records</td><td style="padding:4px 8px;">${totalRows}</td></tr>
              </table>
              <h3 style="font-size:13px;margin-bottom:8px;">Tables Included</h3>
              <ul style="font-size:13px;line-height:1.8;margin:0;padding-left:20px;">
                ${tableResults.map(t => `<li><strong>${t.label}</strong> — ${t.rowCount >= 0 ? t.rowCount + ' records' : '<span style="color:red;">export failed</span>'}</li>`).join('')}
              </ul>
              <p style="font-size:13px;color:#444;margin-top:16px;">
                All 13 tables are attached as a single Excel workbook — one sheet per table.
              </p>
              <p style="font-size:12px;color:#888;margin-top:24px;border-top:1px solid #eee;padding-top:12px;">
                This export satisfies AS9100 Rev D Clause 7.5 documented information protection requirements
                and FAA Part 145 records retention obligations. A 90-day rolling archive is also stored on-platform.<br/><br/>
                <strong>Note:</strong> The client is responsible for retaining records for a minimum of 2 years
                per FAA Part 145 requirements.
              </p>
            </div>
          `,
          attachments: [
            {
              filename: xlsxFilename,
              content: xlsxBuffer,
              contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            },
          ],
        });

        emailedTo.push(...recipients);
        console.log(`[nightly-export] accepted | tenant: ${tenant.id} (${tenant.name}) | date: ${dateLabel} | recipients: ${recipients.length} | attachments: 1 | rows: ${totalRows} | file: ${xlsxFilename}`);
      }

      results.push({
        tenantId: tenant.id,
        tenantName: tenant.name,
        dateLabel,
        exportDir,
        tables: tableResults,
        totalRows: manifest.totalRows,
        emailedTo,
        skippedEmail,
        skipReason: skippedEmail ? (recipients.length === 0 ? 'no_recipients_configured' : undefined) : undefined,
        recipientCount: recipients.length,
        attachmentCount: skippedEmail ? 0 : 1,
        emailAccepted: !skippedEmail,
      });

    } catch (tenantErr) {
      console.error(`[nightly-export] Failed for tenant ${tenant.id} (${tenant.name}):`, tenantErr);
    }
  }

  return results;
}

// ── Status reader (for Admin Panel API) ───────────────────────────────────────

export interface ExportStatus {
  tenantId: number;
  lastExportDate: string | null;
  lastExportManifest: {
    exportDate: string;
    generatedAt: string;
    totalRows: number;
    tables: { label: string; filename: string; rowCount: number }[];
  } | null;
  availableDates: string[];
}

export async function getExportStatus(tenantId: number): Promise<ExportStatus> {
  const tenantDir = path.join(EXPORT_BASE, String(tenantId));

  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const entries = await fs.readdir(tenantDir);
    const dateFolders = entries
      .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e))
      .sort()
      .reverse(); // most recent first

    if (dateFolders.length === 0) {
      return { tenantId, lastExportDate: null, lastExportManifest: null, availableDates: [] };
    }

    const latestDate = dateFolders[0];
    const manifestPath = path.join(tenantDir, latestDate, 'manifest.json');

    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const raw = await fs.readFile(manifestPath, 'utf-8');
      const manifest = JSON.parse(raw) as ExportStatus['lastExportManifest'];
      return {
        tenantId,
        lastExportDate: latestDate,
        lastExportManifest: manifest,
        availableDates: dateFolders,
      };
    } catch {
      return { tenantId, lastExportDate: latestDate, lastExportManifest: null, availableDates: dateFolders };
    }
  } catch {
    return { tenantId, lastExportDate: null, lastExportManifest: null, availableDates: [] };
  }
}
