/**
 * PIR E-Book PDF Generator
 * Builds a downloadable PDF from PirData using jsPDF.
 * Pure client-side — no server round-trip needed (data already in state).
 */
import { jsPDF } from 'jspdf';

// ── Shared types (mirrored from pir-book.tsx) ─────────────────────────────────

interface AircraftInfo {
  serialNumber: string;
  model: string;
  productLine: string;
  promiseDeliveryDate: string;
  deliveryDate: string;
  active: boolean;
  createdAt: string;
}

interface ProductionSummary {
  totalLaborEntries: number;
  completedEntries: number;
  uniqueTasks: number;
  uniqueTechs: number;
  totalHours: string;
  reworkHours: string;
  reworkCount: number;
  woEntries: number;
  ncrCount: number;
  openNcrs: number;
  recNcrCount: number;
  openRecNcrs: number;
  qaApprovals: number;
  qaApproved: number;
  qaRework: number;
  firstPassYield: number | null;
  receivingInspections: number;
  partsIssued: number;
  toolingCerts: number;
  trainingRecords: number;
}

interface LaborRecord {
  name: string;
  stampNumber: string;
  taskNumber: string;
  workOrder: string;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string;
  totalHours: string;
  status: string;
  qaStatus: string;
  ncrNumber: string | null;
}

interface WoEntry {
  name: string;
  stampNumber: string;
  workOrderNumber: string;
  stepNumber: string;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string;
  totalHours: string;
  status: string;
  qaStatus: string;
}

interface NcrEntry {
  ncrNumber: string;
  ncrOrigin: string;
  taskNumber: string;
  workOrder: string;
  ncDescription: string;
  ncType: string;
  severity: string;
  initiatedBy: string;
  step1SignedBy: string; step1SignedAt: string;
  step2SignedBy: string; step2SignedAt: string;
  disposition: string; dispositionNotes: string;
  rootCauseCategory: string; rootCauseDescription: string;
  step3SignedBy: string; step3SignedAt: string;
  correctiveAction: string; responsibleParty: string; dueDate: string;
  step4SignedBy: string; step4SignedAt: string;
  techStamp: string;
  step5SignedBy: string; step5SignedAt: string;
  qaApprovalStamp: string;
  step6SignedBy: string; step6SignedAt: string;
  ncrStatus: string;
  createdAt: string;
}

interface QaEntry {
  name: string;
  stampNumber: string;
  taskNumber: string;
  ncrNumber: string | null;
  status: string;
  dateTime: string;
}

interface ComplianceSummary {
  totalHours: string;
  reworkHours: string;
  reworkPct: string;
  openNcrs: number;
  closedNcrs: number;
  openRecNcrs: number;
  closedRecNcrs: number;
  firstPassYield: string;
  qaApproved: number;
  qaRework: number;
  partsIssued: number;
  toolingCerts: number;
  trainingRecords: number;
}

interface RecInspEntry {
  poNumber: string;
  kitNumber: string;
  partNumber: string;
  partDescription: string;
  quantity: string;
  vendor: string;
  receivedBy: string;
  receivedAt: string;
  inspectionResult: string;
  inspectorName: string;
  inspectorStamp: string;
  notes: string;
  createdAt: string;
}

interface RecNcrEntry {
  recNcrNumber: string;
  poNumber: string;
  kitNumber: string;
  partNumber: string;
  partDescription: string;
  ncType: string;
  severity: string;
  disposition: string;
  rootCauseCategory: string;
  initiatedBy: string;
  step1SignedBy: string; step1SignedAt: string;
  step6SignedBy: string; step6SignedAt: string;
  ncrStatus: string;
  createdAt: string;
}

interface QaInspEntry {
  inspectionId: string;
  inspectorName: string;
  inspectorStamp: string;
  inspectionType: string;
  taskNumber: string;
  workOrderNumber: string;
  stepNumber: string;
  result: string;
  notes: string;
  createdAt: string;
}

interface TaskPlanEntry {
  taskNumber: string;
  aircraftNumber: string;
  team: string;
  plannedHours: string;
  revLevel: string;
  target: string;
  estimatedHours: string;
}

interface StockroomEntry {
  movementType: string;
  partNumber: string;
  kitNumber: string;
  itemDescription: string;
  quantity: string;
  performedBy: string;
  referenceWo: string;
  referenceTask: string;
  notes: string;
  createdAt: string;
}

interface ToolingEntry {
  toolId: string;
  toolName: string;
  certificationDate: string;
  expiryDate: string;
  certifiedBy: string;
}

interface TrainingEntry {
  trainingId: string;
  employeeName: string;
  badgeNumber: string;
  trainingType: string;
  taskNumber: string;
  courseName: string;
  completionDate: string;
  expiryDate: string;
  instructor: string;
  department: string;
}

export interface PirData {
  generatedAt: string;
  aircraft: AircraftInfo;
  productionSummary: ProductionSummary;
  laborRecords: LaborRecord[];
  woLog: WoEntry[];
  ncrLog: NcrEntry[];
  qaApprovals: QaEntry[];
  receivingInspections: RecInspEntry[];
  receivingNcrs: RecNcrEntry[];
  qaInspections: QaInspEntry[];
  taskPlanning: TaskPlanEntry[];
  stockroomMovements: StockroomEntry[];
  toolingCerts: ToolingEntry[];
  employeeTraining: TrainingEntry[];
  complianceSummary: ComplianceSummary;
}

// ── Layout constants ───────────────────────────────────────────────────────────

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;

// Colors (RGB) — white document theme
const C_BG:       [number,number,number] = [255, 255, 255];
const C_CARD:     [number,number,number] = [241, 243, 247];
const C_PRIMARY:  [number,number,number] = [14, 165, 233];
const C_TEXT:     [number,number,number] = [20, 22, 30];
const C_MUTED:    [number,number,number] = [100, 110, 130];
const C_BORDER:   [number,number,number] = [200, 210, 220];
const C_REWORK:   [number,number,number] = [200, 60, 10];
const C_GREEN:    [number,number,number] = [22, 160, 70];
// Brand banner colors
const C_NAVY:     [number,number,number] = [15, 30, 60];
const C_CYAN:     [number,number,number] = [14, 165, 233];
const C_WHITE:    [number,number,number] = [255, 255, 255];

// ── Helpers ────────────────────────────────────────────────────────────────────

function safe(v: string | null | undefined): string {
  return v ?? '—';
}

function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  try {
    return new Date(s).toLocaleDateString('en-US', { timeZone: 'America/Phoenix', year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return s; }
}

// ── PDF builder class ──────────────────────────────────────────────────────────

class PirPdf {
  private doc: jsPDF;
  private y: number = MARGIN;
  private page: number = 1;

  constructor() {
    this.doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    this.doc.setFillColor(...C_BG);
    this.doc.rect(0, 0, PAGE_W, PAGE_H, 'F');
  }

  private newPage() {
    this.doc.addPage();
    this.page++;
    this.doc.setFillColor(...C_BG);
    this.doc.rect(0, 0, PAGE_W, PAGE_H, 'F');
    this.y = MARGIN;
    this.addPageFooter();
  }

  private checkY(needed: number) {
    if (this.y + needed > PAGE_H - 16) this.newPage();
  }

  private addPageFooter() {
    const footerY = PAGE_H - 8;
    // Cyan footer rule
    this.doc.setDrawColor(...C_CYAN);
    this.doc.setLineWidth(0.4);
    this.doc.line(MARGIN, footerY - 3, PAGE_W - MARGIN, footerY - 3);
    this.doc.setFontSize(7);
    this.doc.setTextColor(...C_MUTED);
    this.doc.text('ShopTrack 360 · PIR E-Book · AS9100 / FAA Compliance Record', MARGIN, footerY);
    this.doc.setTextColor(...C_NAVY);
    this.doc.setFont('helvetica', 'bold');
    this.doc.text(`Page ${this.page}`, PAGE_W - MARGIN, footerY, { align: 'right' });
    this.doc.setFont('helvetica', 'normal');
  }

  private heading(text: string, size = 10) {
    this.checkY(12);
    const barH = size + 4;
    // Navy filled bar full content width
    this.doc.setFillColor(...C_NAVY);
    this.doc.rect(MARGIN, this.y, CONTENT_W, barH, 'F');
    // Cyan left accent stripe
    this.doc.setFillColor(...C_CYAN);
    this.doc.rect(MARGIN, this.y, 2.5, barH, 'F');
    // White text
    this.doc.setFontSize(size);
    this.doc.setTextColor(...C_WHITE);
    this.doc.setFont('helvetica', 'bold');
    this.doc.text(text.toUpperCase(), MARGIN + 6, this.y + barH - 3.5);
    this.y += barH + 4;
  }

  private label(text: string, x: number, y: number, w = 40) {
    this.doc.setFontSize(7);
    this.doc.setTextColor(...C_MUTED);
    this.doc.setFont('helvetica', 'normal');
    this.doc.text(text.toUpperCase(), x, y, { maxWidth: w });
  }

  private gap(mm = 4) { this.y += mm; }

  private para(text: string, indent = 0) {
    const lines = this.doc.splitTextToSize(safe(text), CONTENT_W - indent) as string[];
    this.checkY(lines.length * 4 + 2);
    this.doc.setFontSize(8);
    this.doc.setTextColor(...C_TEXT);
    this.doc.setFont('helvetica', 'normal');
    this.doc.text(lines, MARGIN + indent, this.y);
    this.y += lines.length * 4 + 2;
  }

  private statGrid(stats: { label: string; value: string | number }[], cols = 4) {
    const cellW = CONTENT_W / cols;
    const cellH = 14;
    const rows = Math.ceil(stats.length / cols);
    this.checkY(rows * (cellH + 2) + 2);
    stats.forEach((s, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = MARGIN + col * cellW;
      const y = this.y + row * (cellH + 2);
      this.doc.setFillColor(...C_CARD);
      this.doc.roundedRect(x, y, cellW - 1, cellH, 1, 1, 'F');
      this.doc.setFontSize(6.5);
      this.doc.setTextColor(...C_MUTED);
      this.doc.setFont('helvetica', 'normal');
      this.doc.text(s.label.toUpperCase(), x + 2, y + 4, { maxWidth: cellW - 4 });
      this.doc.setFontSize(10);
      this.doc.setTextColor(...C_TEXT);
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(String(s.value), x + 2, y + 11, { maxWidth: cellW - 4 });
    });
    this.y += rows * (cellH + 2) + 2;
  }

  private table(headers: string[], rows: string[][], colWidths?: number[]) {
    const widths = colWidths ?? headers.map(() => CONTENT_W / headers.length);
    const rowH = 6;
    const headerH = 7;

    this.checkY(headerH + rowH);
    this.doc.setFillColor(...C_PRIMARY);
    this.doc.rect(MARGIN, this.y, CONTENT_W, headerH, 'F');
    let cx = MARGIN + 1;
    headers.forEach((h, i) => {
      this.doc.setFontSize(6.5);
      this.doc.setTextColor(255, 255, 255);
      this.doc.setFont('helvetica', 'bold');
      // eslint-disable-next-line security/detect-object-injection
      this.doc.text(h.toUpperCase(), cx, this.y + 4.5, { maxWidth: widths[i] - 2 });
      // eslint-disable-next-line security/detect-object-injection
      cx += widths[i];
    });
    this.y += headerH;

    rows.forEach((row, ri) => {
      this.checkY(rowH + 1);
      if (ri % 2 === 0) {
        this.doc.setFillColor(...C_CARD);
        this.doc.rect(MARGIN, this.y, CONTENT_W, rowH, 'F');
      }
      cx = MARGIN + 1;
      row.forEach((cell, ci) => {
        const isRework = cell === 'Yes';
        this.doc.setFontSize(6.5);
        this.doc.setTextColor(...(isRework ? C_REWORK : C_TEXT));
        this.doc.setFont('helvetica', 'normal');
        // eslint-disable-next-line security/detect-object-injection
        this.doc.text(safe(cell), cx, this.y + 4, { maxWidth: widths[ci] - 2 });
        // eslint-disable-next-line security/detect-object-injection
        cx += widths[ci];
      });
      this.y += rowH;
    });

    this.doc.setDrawColor(...C_BORDER);
    this.doc.setLineWidth(0.2);
    this.doc.line(MARGIN, this.y, MARGIN + CONTENT_W, this.y);
    this.y += 4;
  }

  private cover(d: PirData) {
    const cx = PAGE_W / 2;

    // ── Navy cover banner ──────────────────────────────────────────────────
    const bannerH = 48;
    this.doc.setFillColor(...C_NAVY);
    this.doc.rect(0, 0, PAGE_W, bannerH, 'F');
    // Cyan accent stripe at bottom of banner
    this.doc.setFillColor(...C_CYAN);
    this.doc.rect(0, bannerH - 2, PAGE_W, 2, 'F');
    // "SHOPTRACK 360" wordmark
    this.doc.setFontSize(18);
    this.doc.setTextColor(...C_WHITE);
    this.doc.setFont('helvetica', 'bold');
    this.doc.text('SHOPTRACK 360', cx, 18, { align: 'center' });
    // Tagline
    this.doc.setFontSize(8);
    this.doc.setTextColor(...C_CYAN);
    this.doc.setFont('helvetica', 'normal');
    this.doc.text('MRO QUALITY & OPERATIONS MANAGEMENT', cx, 26, { align: 'center' });
    // Badge pill
    const badgeW = 60; const badgeH = 8; const badgeX = cx - badgeW / 2; const badgeY = 32;
    this.doc.setFillColor(...C_CYAN);
    this.doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2, 2, 'F');
    this.doc.setFontSize(7);
    this.doc.setTextColor(...C_NAVY);
    this.doc.setFont('helvetica', 'bold');
    this.doc.text('PERMANENT INSPECTION RECORD', cx, badgeY + 5.5, { align: 'center' });

    // ── S/N and aircraft info ──────────────────────────────────────────────
    this.doc.setFontSize(9);
    this.doc.setTextColor(...C_PRIMARY);
    this.doc.setFont('helvetica', 'bold');
    this.doc.text('SERIAL NUMBER', cx, 65, { align: 'center' });

    this.doc.setFontSize(28);
    this.doc.setTextColor(...C_TEXT);
    this.doc.text(d.aircraft.serialNumber, cx, 78, { align: 'center' });

    this.doc.setFontSize(10);
    this.doc.setTextColor(...C_MUTED);
    this.doc.setFont('helvetica', 'normal');
    this.doc.text(`${d.aircraft.model}  ·  ${d.aircraft.productLine}`, cx, 86, { align: 'center' });

    const infoY = 100;
    const cols = [
      { label: 'Product Line', value: d.aircraft.productLine },
      { label: 'Model', value: d.aircraft.model },
      { label: 'Promise Delivery', value: fmtDate(d.aircraft.promiseDeliveryDate) },
      { label: 'Status', value: d.aircraft.active ? 'Active' : 'Delivered' },
    ];
    const cw = CONTENT_W / 4;
    cols.forEach((c, i) => {
      const x = MARGIN + i * cw;
      this.doc.setFillColor(...C_CARD);
      this.doc.roundedRect(x, infoY, cw - 2, 16, 1, 1, 'F');
      // Cyan top border on each card
      this.doc.setFillColor(...C_CYAN);
      this.doc.rect(x, infoY, cw - 2, 1.5, 'F');
      this.doc.setFontSize(6.5);
      this.doc.setTextColor(...C_MUTED);
      this.doc.setFont('helvetica', 'normal');
      this.doc.text(c.label.toUpperCase(), x + 2, infoY + 6, { maxWidth: cw - 4 });
      this.doc.setFontSize(9);
      this.doc.setTextColor(...C_TEXT);
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(c.value, x + 2, infoY + 13, { maxWidth: cw - 4 });
    });

    const noteY = 260;
    this.doc.setFontSize(7.5);
    this.doc.setTextColor(...C_MUTED);
    this.doc.setFont('helvetica', 'normal');
    this.doc.text(`Generated: ${new Date(d.generatedAt).toLocaleString('en-US', { timeZone: 'America/Phoenix' })}`, cx, noteY, { align: 'center' });
    this.doc.text('ShopTrack 360  ·  AS9100 / FAA Compliance Record', cx, noteY + 5, { align: 'center' });
    this.doc.text('This document is a live export — data reflects current database state at time of generation.', cx, noteY + 10, { align: 'center' });

    this.addPageFooter();
  }

  private section1(ps: ProductionSummary) {
    this.newPage();
    this.heading('Section 1 — Production Summary');
    this.statGrid([
      { label: 'Total Labor Hours', value: ps.totalHours },
      { label: 'Rework Hours', value: ps.reworkHours },
      { label: 'Unique Tasks', value: ps.uniqueTasks },
      { label: 'Unique Techs', value: ps.uniqueTechs },
      { label: 'Labor Entries', value: ps.totalLaborEntries },
      { label: 'Completed', value: ps.completedEntries },
      { label: 'WO Entries', value: ps.woEntries },
      { label: 'Shop NCRs', value: ps.ncrCount },
      { label: 'Open Shop NCRs', value: ps.openNcrs },
      { label: 'Rec NCRs', value: ps.recNcrCount },
      { label: 'Open Rec NCRs', value: ps.openRecNcrs },
      { label: 'QA Approvals', value: ps.qaApprovals },
      { label: 'QA Approved', value: ps.qaApproved },
      { label: 'First-Pass Yield', value: ps.firstPassYield !== null ? `${ps.firstPassYield}%` : '—' },
      { label: 'Rec Inspections', value: ps.receivingInspections },
      { label: 'Parts Issued', value: ps.partsIssued },
      { label: 'Tooling Certs', value: ps.toolingCerts },
      { label: 'Training Records', value: ps.trainingRecords },
    ]);
  }

  private section2(a: AircraftInfo) {
    this.newPage();
    this.heading('Section 2 — Aircraft Identity');
    const half = CONTENT_W / 2;
    const pairs: [string, string][] = [
      ['Serial Number', a.serialNumber],
      ['Model', a.model],
      ['Product Line', a.productLine],
      ['Status', a.active ? 'Active' : 'Delivered'],
      ['Promise Delivery', fmtDate(a.promiseDeliveryDate)],
      ['Actual Delivery', fmtDate(a.deliveryDate)],
      ['Record Created', fmtDate(a.createdAt)],
    ];
    pairs.forEach((p, i) => {
      const x = i % 2 === 0 ? MARGIN : MARGIN + half;
      if (i % 2 === 0) this.checkY(12);
      this.label(p[0], x, this.y);
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(...C_TEXT);
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(safe(p[1]), x, this.y + 4.5, { maxWidth: half - 4 });
      if (i % 2 === 1) this.y += 10;
    });
    if (pairs.length % 2 !== 0) this.y += 10;
  }

  private section3(records: LaborRecord[]) {
    this.newPage();
    this.heading(`Section 3 — Team Labor Records  (${records.length})`);
    if (records.length === 0) { this.para('No labor records found.'); return; }
    this.table(
      ['Name', 'Stamp', 'Task', 'W/O', 'In', 'Out', 'Hrs', 'Status', 'QA', 'Rework'],
      records.map(r => [
        r.name, r.stampNumber, r.taskNumber, r.workOrder,
        fmtDate(r.dateTimeIn), fmtDate(r.dateTimeOut),
        r.totalHours, r.status, r.qaStatus,
        r.rework ? 'Yes' : 'No',
      ]),
      [28, 14, 16, 16, 20, 20, 10, 16, 12, 10],
    );
  }

  private section4(entries: WoEntry[]) {
    this.newPage();
    this.heading(`Section 4 — Work Order Log  (${entries.length})`);
    if (entries.length === 0) { this.para('No work order entries found.'); return; }
    this.table(
      ['Name', 'Stamp', 'W/O', 'Step', 'In', 'Out', 'Hrs', 'Status', 'QA', 'Rework'],
      entries.map(e => [
        e.name, e.stampNumber, e.workOrderNumber, e.stepNumber,
        fmtDate(e.dateTimeIn), fmtDate(e.dateTimeOut),
        e.totalHours, e.status, e.qaStatus,
        e.rework ? 'Yes' : 'No',
      ]),
      [28, 14, 20, 12, 20, 20, 10, 16, 12, 10],
    );
  }

  private section5(ncrs: NcrEntry[]) {
    this.newPage();
    this.heading(`Section 5 — NCR Log & Closed Forms  (${ncrs.length})`);
    if (ncrs.length === 0) { this.para('No NCR records found.'); return; }

    ncrs.forEach((n, idx) => {
      this.checkY(60);
      this.doc.setFillColor(...C_CARD);
      this.doc.roundedRect(MARGIN, this.y, CONTENT_W, 8, 1, 1, 'F');
      this.doc.setFontSize(8);
      this.doc.setTextColor(...C_PRIMARY);
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(`NCR ${idx + 1}  —  ${n.ncrNumber}`, MARGIN + 2, this.y + 5.5);
      const statusColor: [number,number,number] = n.ncrStatus === 'CLOSED' ? C_GREEN : C_REWORK;
      this.doc.setTextColor(...statusColor);
      this.doc.text(n.ncrStatus, MARGIN + CONTENT_W - 2, this.y + 5.5, { align: 'right' });
      this.y += 10;

      const half = CONTENT_W / 2;
      const fields: [string, string][] = [
        ['NCR Number', n.ncrNumber],
        ['Origin', n.ncrOrigin],
        ['Task', n.taskNumber],
        ['Work Order', n.workOrder],
        ['Type', n.ncType],
        ['Severity', n.severity],
        ['Initiated By', n.initiatedBy],
        ['Created', fmtDate(n.createdAt)],
      ];
      fields.forEach((f, i) => {
        const x = i % 2 === 0 ? MARGIN : MARGIN + half;
        if (i % 2 === 0) this.checkY(10);
        this.label(f[0], x, this.y);
        this.doc.setFontSize(8);
        this.doc.setTextColor(...C_TEXT);
        this.doc.setFont('helvetica', 'bold');
        this.doc.text(safe(f[1]), x, this.y + 4.5, { maxWidth: half - 4 });
        if (i % 2 === 1) this.y += 10;
      });
      if (fields.length % 2 !== 0) this.y += 10;

      this.checkY(14);
      this.doc.setFontSize(7);
      this.doc.setTextColor(...C_MUTED);
      this.doc.text('DESCRIPTION', MARGIN, this.y);
      this.y += 4;
      this.para(n.ncDescription, 0);

      const sigs: [string, string, string][] = [
        ['Step 1 — Initiation', n.step1SignedBy, n.step1SignedAt],
        ['Step 2 — Disposition', n.step2SignedBy, n.step2SignedAt],
        ['Step 3 — Root Cause', n.step3SignedBy, n.step3SignedAt],
        ['Step 4 — Corrective Action', n.step4SignedBy, n.step4SignedAt],
        ['Step 6 — QA Close', n.step6SignedBy, n.step6SignedAt],
      ];
      this.checkY(8 + sigs.length * 6);
      this.doc.setFontSize(7);
      this.doc.setTextColor(...C_MUTED);
      this.doc.text('SIGNATURES', MARGIN, this.y);
      this.y += 4;
      sigs.forEach(([step, by, at]) => {
        this.checkY(6);
        this.doc.setFontSize(7);
        this.doc.setTextColor(...C_MUTED);
        this.doc.text(step, MARGIN, this.y);
        const sigColor: [number,number,number] = by ? C_GREEN : C_MUTED;
        this.doc.setTextColor(...sigColor);
        this.doc.text(by ? `${by}  ${fmtDate(at)}` : 'Not signed', MARGIN + 60, this.y);
        this.y += 5.5;
      });

      this.gap(6);
      if (idx < ncrs.length - 1) {
        this.doc.setDrawColor(...C_BORDER);
        this.doc.setLineWidth(0.2);
        this.doc.line(MARGIN, this.y, MARGIN + CONTENT_W, this.y);
        this.y += 4;
      }
    });
  }

  private section6(entries: QaEntry[]) {
    this.newPage();
    this.heading(`Section 6 — QA Approvals  (${entries.length})`);
    if (entries.length === 0) { this.para('No QA approval records found.'); return; }
    this.table(
      ['Inspector', 'Stamp', 'Task', 'NCR', 'Status', 'Date'],
      entries.map(e => [
        e.name, e.stampNumber, e.taskNumber,
        e.ncrNumber ?? '—', e.status, fmtDate(e.dateTime),
      ]),
      [40, 18, 22, 22, 22, 28],
    );
  }

  private section7(cs: ComplianceSummary) {
    this.newPage();
    this.heading('Section 7 — Compliance Summary');
    this.statGrid([
      { label: 'Total Hours', value: cs.totalHours },
      { label: 'Rework Hours', value: cs.reworkHours },
      { label: 'Rework %', value: `${cs.reworkPct}%` },
      { label: 'First-Pass Yield', value: cs.firstPassYield },
      { label: 'Open Shop NCRs', value: cs.openNcrs },
      { label: 'Closed Shop NCRs', value: cs.closedNcrs },
      { label: 'Open Rec NCRs', value: cs.openRecNcrs },
      { label: 'Closed Rec NCRs', value: cs.closedRecNcrs },
      { label: 'QA Approved', value: cs.qaApproved },
      { label: 'QA Rework', value: cs.qaRework },
      { label: 'Parts Issued', value: cs.partsIssued },
      { label: 'Tooling Certs', value: cs.toolingCerts },
    ]);

    this.gap(4);
    this.heading('Compliance Statement', 9);
    this.para(
      'This Permanent Inspection Record (PIR) E-Book was generated by ShopTrack 360 and ' +
      'represents a complete, unaltered export of all production, quality, and compliance data ' +
      'recorded for the above aircraft serial number. All labor entries, work order logs, ' +
      'non-conformance records, QA approvals, receiving inspections, stockroom movements, ' +
      'tooling certifications, and employee training records are sourced directly from the live ' +
      'production database at the time of generation. This document is intended for AS9100 Rev D ' +
      'and FAA Part 145 regulatory compliance purposes.'
    );
  }

  private section8(entries: RecInspEntry[]) {
    this.newPage();
    this.heading(`Section 8 — Receiving Inspections  (${entries.length})`);
    if (entries.length === 0) { this.para('No receiving inspection records linked to this S/N.'); return; }
    this.table(
      ['PO #', 'Kit #', 'Part #', 'Description', 'Qty', 'Vendor', 'Result', 'Inspector', 'Date'],
      entries.map(e => [
        e.poNumber, e.kitNumber, e.partNumber, e.partDescription,
        String(e.quantity), e.vendor, e.inspectionResult, e.inspectorName, e.createdAt,
      ]),
      [22, 18, 18, 30, 8, 22, 16, 22, 26],
    );
  }

  private section9(ncrs: RecNcrEntry[]) {
    this.newPage();
    this.heading(`Section 9 — Receiving NCRs  (${ncrs.length})`);
    if (ncrs.length === 0) { this.para('No receiving NCR records found for this S/N.'); return; }
    ncrs.forEach((n, idx) => {
      this.checkY(50);
      this.doc.setFillColor(...C_CARD);
      this.doc.roundedRect(MARGIN, this.y, CONTENT_W, 8, 1, 1, 'F');
      this.doc.setFontSize(8);
      this.doc.setTextColor(...C_PRIMARY);
      this.doc.setFont('helvetica', 'bold');
      this.doc.text(`RNCR ${idx + 1}  —  ${n.recNcrNumber}`, MARGIN + 2, this.y + 5.5);
      const statusColor: [number,number,number] = n.ncrStatus === 'CLOSED' ? C_GREEN : C_REWORK;
      this.doc.setTextColor(...statusColor);
      this.doc.text(n.ncrStatus, MARGIN + CONTENT_W - 2, this.y + 5.5, { align: 'right' });
      this.y += 10;
      const half = CONTENT_W / 2;
      const fields: [string, string][] = [
        ['RNCR Number', n.recNcrNumber],
        ['PO Number', n.poNumber],
        ['Kit Number', n.kitNumber],
        ['Part Number', n.partNumber],
        ['NC Type', n.ncType],
        ['Severity', n.severity],
        ['Disposition', n.disposition],
        ['Root Cause', n.rootCauseCategory],
      ];
      fields.forEach((f, i) => {
        const x = i % 2 === 0 ? MARGIN : MARGIN + half;
        if (i % 2 === 0) this.checkY(10);
        this.label(f[0], x, this.y);
        this.doc.setFontSize(8);
        this.doc.setTextColor(...C_TEXT);
        this.doc.setFont('helvetica', 'bold');
        this.doc.text(safe(f[1]), x, this.y + 4.5, { maxWidth: half - 4 });
        if (i % 2 === 1) this.y += 10;
      });
      if (fields.length % 2 !== 0) this.y += 10;
      this.checkY(12);
      this.doc.setFontSize(7);
      this.doc.setTextColor(...C_MUTED);
      this.doc.text(`Initiated By: ${n.initiatedBy}   Step 1: ${n.step1SignedBy} ${n.step1SignedAt}   QA Close: ${n.step6SignedBy} ${n.step6SignedAt}`, MARGIN, this.y);
      this.y += 6;
      this.gap(4);
      if (idx < ncrs.length - 1) {
        this.doc.setDrawColor(...C_BORDER);
        this.doc.setLineWidth(0.2);
        this.doc.line(MARGIN, this.y, MARGIN + CONTENT_W, this.y);
        this.y += 4;
      }
    });
  }

  private section10(entries: QaInspEntry[]) {
    this.newPage();
    this.heading(`Section 10 — QA Formal Inspections  (${entries.length})`);
    if (entries.length === 0) { this.para('No formal QA inspection records found.'); return; }
    this.table(
      ['Inspection ID', 'Inspector', 'Stamp', 'Type', 'Result', 'Notes', 'Date'],
      entries.map(e => [
        e.inspectionId, e.inspectorName, e.inspectorStamp,
        e.inspectionType, e.result, e.notes, e.createdAt,
      ]),
      [30, 28, 16, 20, 16, 36, 36],
    );
  }

  private section11(entries: TaskPlanEntry[]) {
    this.newPage();
    this.heading(`Section 11 — Task Planning  (${entries.length})`);
    if (entries.length === 0) { this.para('No task planning records found for this S/N.'); return; }
    this.table(
      ['Task #', 'Team', 'Rev', 'Planned Hrs', 'Est. Hrs', 'Target'],
      entries.map(e => [
        e.taskNumber, e.team, e.revLevel,
        String(e.plannedHours), String(e.estimatedHours), e.target,
      ]),
      [28, 24, 16, 24, 24, 66],
    );
  }

  private section12(entries: StockroomEntry[]) {
    this.newPage();
    this.heading(`Section 12 — Stockroom Movements  (${entries.length})`);
    if (entries.length === 0) { this.para('No stockroom movement records linked to this S/N.'); return; }
    this.table(
      ['Type', 'Part #', 'Kit #', 'Description', 'Qty', 'Performed By', 'Ref W/O', 'Date'],
      entries.map(e => [
        e.movementType, e.partNumber, e.kitNumber, e.itemDescription,
        String(e.quantity), e.performedBy, e.referenceWo, e.createdAt,
      ]),
      [18, 18, 18, 36, 8, 24, 20, 40],
    );
  }

  private section13(entries: ToolingEntry[]) {
    this.newPage();
    this.heading(`Section 13 — Tooling Certifications  (${entries.length})`);
    if (entries.length === 0) { this.para('No tooling certification records found.'); return; }
    this.table(
      ['Tool ID', 'Tool Name', 'Certified By', 'Cert Date', 'Expiry Date'],
      entries.map(e => [
        e.toolId, e.toolName, e.certifiedBy, e.certificationDate, e.expiryDate,
      ]),
      [28, 50, 36, 28, 28],
    );
  }

  private section14(entries: TrainingEntry[]) {
    this.newPage();
    this.heading(`Section 14 — Employee Training  (${entries.length})`);
    if (entries.length === 0) { this.para('No employee training records found for techs on this S/N.'); return; }
    this.table(
      ['Employee', 'Badge', 'Training Type', 'Course', 'Completed', 'Expires', 'Instructor'],
      entries.map(e => [
        e.employeeName, e.badgeNumber, e.trainingType,
        e.courseName, e.completionDate, e.expiryDate, e.instructor,
      ]),
      [30, 14, 24, 36, 22, 22, 34],
    );
  }

  build(d: PirData): jsPDF {
    this.cover(d);
    this.section1(d.productionSummary);
    this.section2(d.aircraft);
    this.section3(d.laborRecords);
    this.section4(d.woLog);
    this.section5(d.ncrLog);
    this.section6(d.qaApprovals);
    this.section7(d.complianceSummary);
    this.section8(d.receivingInspections);
    this.section9(d.receivingNcrs);
    this.section10(d.qaInspections);
    this.section11(d.taskPlanning);
    this.section12(d.stockroomMovements);
    this.section13(d.toolingCerts);
    this.section14(d.employeeTraining);
    return this.doc;
  }
}

export function downloadPirPdf(data: PirData): void {
  const pdf = new PirPdf().build(data);
  const sn = data.aircraft.serialNumber.replace(/[^a-zA-Z0-9-]/g, '_');
  const date = new Date().toISOString().slice(0, 10);
  pdf.save(`PIR-${sn}-${date}.pdf`);
}
