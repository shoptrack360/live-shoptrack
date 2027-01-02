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
  receivingLog,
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
      label: 'Receiving Log',
      filename: 'receiving-log.csv',
      fetch: (tid) => db.select().from(receivingLog).where(eq(receivingLog.tenantId, tid)).orderBy(desc(receivingLog.id)) as Promise<Record<string, unknown>[]>,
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
      // Header style: dark navy fill, white bold text, thin border
      const HDR_FILL: ExcelJS.FillPattern = {
        type: 'pattern', pattern: 'solid',
        fgColor: { argb: 'FF0D1520' },
      };
      const HDR_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10, name: 'Calibri' };
      const HDR_ALIGN: Partial<ExcelJS.Alignment> = { vertical: 'middle', horizontal: 'center', wrapText: false };
      const THIN_BORDER: Partial<ExcelJS.Borders> = {
        top:    { style: 'thin', color: { argb: 'FF0EA5E9' } },
        left:   { style: 'thin', color: { argb: 'FF0EA5E9' } },
        bottom: { style: 'thin', color: { argb: 'FF0EA5E9' } },
        right:  { style: 'thin', color: { argb: 'FF0EA5E9' } },
      };
      const ROW_BORDER: Partial<ExcelJS.Borders> = {
        top:    { style: 'hair', color: { argb: 'FFD0D0D0' } },
        bottom: { style: 'hair', color: { argb: 'FFD0D0D0' } },
      };
      const EVEN_FILL: ExcelJS.FillPattern = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F8FF' } };
      const ODD_FILL:  ExcelJS.FillPattern = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
      const DATA_FONT: Partial<ExcelJS.Font> = { size: 10, name: 'Calibri' };

      // Helper: convert camelCase / snake_case key to Title Case label
      function toLabel(key: string): string {
        return key
          .replace(/_/g, ' ')
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .replace(/\b\w/g, c => c.toUpperCase());
      }

      // Helper: estimate column width from header + sample values
      function estimateWidth(header: string, rows: Record<string, unknown>[], key: string): number {
        let max = header.length;
        const sample = rows.slice(0, 50);
        for (const r of sample) {
          const v = r[key];
          const len = v == null ? 0 : String(v).length;
          if (len > max) max = len;
        }
        return Math.min(Math.max(max + 2, 10), 50);
      }

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'ShopTrack 360';
      workbook.lastModifiedBy = 'ShopTrack 360 Compliance Engine';
      workbook.created = now;
      workbook.modified = now;

      for (const tracker of trackers) {
        const rows = fetchedRows.get(tracker.label);
        const ws = workbook.addWorksheet(tracker.label.slice(0, 31), {
          pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
          headerFooter: {
            oddHeader: '&C&B ShopTrack 360 — ' + tracker.label + ' &R&D',
            oddFooter: '&LConfidential — AS9100 Rev D / FAA Part 145&RPage &P of &N',
          },
        });

        if (!rows || rows.length === 0) {
          // Sheet title row for empty / failed tables
          ws.mergeCells('A1:D1');
          const titleCell = ws.getCell('A1');
          titleCell.value = rows ? tracker.label + ' — No records for this period' : tracker.label + ' — Export failed';
          titleCell.font = { bold: true, size: 11, color: { argb: rows ? 'FF555555' : 'FFCC0000' }, name: 'Calibri' };
          titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
          ws.getRow(1).height = 22;
          continue;
        }

        const keys = Object.keys(rows[0]);
        const labels = keys.map(toLabel);

        // Row 1: report title banner
        ws.mergeCells(1, 1, 1, keys.length);
        const bannerCell = ws.getCell(1, 1);
        bannerCell.value = 'ShopTrack 360 — ' + tracker.label + '   |   Tenant: ' + tenant.name + '   |   Export Date: ' + dateLabel;
        bannerCell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
        bannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D1520' } };
        bannerCell.alignment = { horizontal: 'left', vertical: 'middle' };
        ws.getRow(1).height = 24;

        // Row 2: record count summary
        ws.mergeCells(2, 1, 2, keys.length);
        const summaryCell = ws.getCell(2, 1);
        summaryCell.value = 'Total Records: ' + rows.length + '   |   Generated: ' + now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
        summaryCell.font = { size: 9, italic: true, color: { argb: 'FF666666' }, name: 'Calibri' };
        summaryCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F4FD' } };
        summaryCell.alignment = { horizontal: 'left', vertical: 'middle' };
        ws.getRow(2).height = 18;

        // Row 3: column headers
        const headerRow = ws.getRow(3);
        headerRow.height = 22;
        keys.forEach((key, i) => {
          const cell = headerRow.getCell(i + 1);
          cell.value = labels[i];
          cell.font = HDR_FONT;
          cell.fill = HDR_FILL;
          cell.alignment = HDR_ALIGN;
          cell.border = THIN_BORDER;
        });

        // Freeze rows 1-3 so headers stay visible while scrolling
        ws.views = [{ state: 'frozen', xSplit: 0, ySplit: 3, topLeftCell: 'A4', activeCell: 'A4' }];

        // Set column widths
        ws.columns = keys.map((key, i) => ({
          key,
          width: estimateWidth(labels[i], rows, key),
        }));

        // Data rows starting at row 4
        rows.forEach((row, rowIdx) => {
          const excelRow = ws.getRow(rowIdx + 4);
          excelRow.height = 16;
          const isEven = rowIdx % 2 === 0;
          keys.forEach((key, colIdx) => {
            const cell = excelRow.getCell(colIdx + 1);
            const raw = row[key];
            // Format dates nicely
            if (raw instanceof Date) {
              cell.value = raw.toISOString().replace('T', ' ').slice(0, 19);
            } else if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(raw)) {
              cell.value = raw.replace('T', ' ').slice(0, 19);
            } else {
              cell.value = raw == null ? '' : raw as ExcelJS.CellValue;
            }
            cell.font = DATA_FONT;
            cell.fill = isEven ? EVEN_FILL : ODD_FILL;
            cell.border = ROW_BORDER;
            cell.alignment = { vertical: 'middle', wrapText: false };
          });
        });

        // Auto-filter on header row
        ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: keys.length } };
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
            `All 14 tracker tables are attached as a single Excel workbook (.xlsx).`,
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
                All 14 tables are attached as a single Excel workbook — one sheet per table.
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
