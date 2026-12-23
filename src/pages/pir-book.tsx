/**
 * PIR E-Book — Permanent Inspection Records
 * Per-S/N consolidated record package. AS9100 / FAA-ready.
 * Live on-screen viewer + print-ready PDF download.
 */
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  BookOpen, ChevronDown, Printer, ArrowLeft,
  AlertTriangle, FileText,
  Users, Wrench, ClipboardList, ShieldCheck, BarChart3,
  Download, Clock, CheckCircle, Package,
} from 'lucide-react';
import { downloadPirPdf } from '@/lib/pirPdfGenerator';
import type { PirData as PirPdfData } from '@/lib/pirPdfGenerator';

// ── Types ─────────────────────────────────────────────────────────────────────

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
  poNumber: string; kitNumber: string; partNumber: string; partDescription: string;
  quantity: string; vendor: string; receivedBy: string; receivedAt: string;
  inspectionResult: string; inspectorName: string; inspectorStamp: string;
  notes: string; createdAt: string;
}
interface RecNcrEntry {
  recNcrNumber: string; poNumber: string; kitNumber: string; partNumber: string;
  partDescription: string; ncType: string; severity: string; disposition: string;
  rootCauseCategory: string; initiatedBy: string;
  step1SignedBy: string; step1SignedAt: string;
  step6SignedBy: string; step6SignedAt: string;
  ncrStatus: string; createdAt: string;
}
interface QaInspEntry {
  inspectionId: string; inspectorName: string; inspectorStamp: string;
  inspectionType: string; taskNumber: string; workOrderNumber: string; stepNumber: string;
  result: string; notes: string; createdAt: string;
}
interface TaskPlanEntry {
  taskNumber: string; aircraftNumber: string; team: string;
  plannedHours: string; revLevel: string; target: string; estimatedHours: string;
}
interface StockroomEntry {
  movementType: string; partNumber: string; kitNumber: string; itemDescription: string;
  quantity: string; performedBy: string; referenceWo: string; referenceTask: string;
  notes: string; createdAt: string;
}
interface ToolingEntry {
  toolId: string; toolName: string; certificationDate: string;
  expiryDate: string; certifiedBy: string;
}
interface TrainingEntry {
  trainingId: string; employeeName: string; badgeNumber: string; trainingType: string;
  taskNumber: string; courseName: string; completionDate: string; expiryDate: string;
  instructor: string; department: string;
}

interface PirData {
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

// ── Helpers ───────────────────────────────────────────────────────────────────

const SESSION_TOKEN_KEY = 'lst_portal_token';

function fmtNow(): string {
  return new Date().toLocaleString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionHeader({ icon, title, count }: { icon: React.ReactNode; title: string; count?: number }) {
  return (
    <div className="pir-section-heading flex items-center gap-3 mb-4 pb-3 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.3)' }}>
      <div className="flex items-center justify-center w-8 h-8 rounded-md" style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
        {icon}
      </div>
      <h2 className="text-base font-bold tracking-wide uppercase" style={{ color: 'hsl(var(--foreground))' }}>{title}</h2>
      {count !== undefined && (
        <span className="ml-auto text-xs font-mono px-2 py-0.5 rounded-full" style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
          {count} record{count !== 1 ? 's' : ''}
        </span>
      )}
    </div>
  );
}

function DataTable({ headers, rows }: { headers: string[]; rows: (string | React.ReactNode)[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border" style={{ borderColor: 'hsl(var(--border) / 0.3)' }}>
      <table className="w-full text-xs font-mono border-collapse">
        <thead>
          <tr style={{ background: 'hsl(var(--primary) / 0.1)' }}>
            {headers.map((h, i) => (
              <th key={i} className="text-left px-3 py-2 font-semibold uppercase tracking-wider text-[10px]"
                style={{ color: 'hsl(var(--primary))', borderBottom: '1px solid hsl(var(--border) / 0.3)' }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-3 py-4 text-center text-xs opacity-50" style={{ color: 'hsl(var(--muted-foreground))' }}>
                No records
              </td>
            </tr>
          ) : rows.map((row, ri) => (
            <tr key={ri} style={{ borderBottom: '1px solid hsl(var(--border) / 0.15)', background: ri % 2 === 0 ? 'transparent' : 'hsl(var(--muted) / 0.3)' }}>
              {row.map((cell, ci) => (
                <td key={ci} className="px-3 py-2" style={{ color: 'hsl(var(--foreground) / 0.85)' }}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="pir-stat-card rounded-lg p-4 flex flex-col gap-1" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.3)' }}>
      <span className="pir-stat-label text-[10px] font-mono uppercase tracking-widest opacity-60" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
      <span className="pir-stat-value text-2xl font-bold font-mono" style={{ color: 'hsl(var(--primary))' }}>{value}</span>
      {sub && <span className="pir-stat-sub text-[10px] opacity-50" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>}
    </div>
  );
}

function NcrCard({ ncr, index }: { ncr: NcrEntry; index: number }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="pir-ncr-card rounded-lg border mb-4" style={{ borderColor: 'hsl(var(--border) / 0.4)', background: 'hsl(var(--card))' }}>
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        className="pir-ncr-header w-full flex items-center gap-3 px-4 py-3 text-left"
      >
        <span className="text-[10px] font-mono opacity-50" style={{ color: 'hsl(var(--muted-foreground))' }}>#{index + 1}</span>
        <span className="font-bold font-mono text-sm" style={{ color: 'hsl(var(--primary))' }}>{ncr.ncrNumber}</span>
        <span className="text-xs font-mono opacity-70 flex-1 truncate" style={{ color: 'hsl(var(--foreground))' }}>{ncr.ncDescription}</span>
        <span className="text-[10px] px-2 py-0.5 rounded-full font-mono" style={{ background: 'hsl(var(--success) / 0.15)', color: 'hsl(var(--success))' }}>CLOSED</span>
        <ChevronDown size={14} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} style={{ color: 'hsl(var(--muted-foreground))' }} />
      </button>

      {expanded && (
        <div className="px-4 pb-4 border-t" style={{ borderColor: 'hsl(var(--border) / 0.3)' }}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            <div>
              <p className="text-[9px] font-mono uppercase tracking-widest mb-2 opacity-60" style={{ color: 'hsl(var(--primary))' }}>Identity</p>
              <div className="space-y-1 text-xs font-mono">
                {[
                  ['Task #', ncr.taskNumber],
                  ['Work Order', ncr.workOrder],
                  ['Type', ncr.ncType],
                  ['Severity', ncr.severity],
                  ['Initiated By', ncr.initiatedBy],
                  ['Created', ncr.createdAt],
                ].map(([l, v]) => (
                  <div key={l} className="flex gap-2">
                    <span className="opacity-50 w-28 shrink-0">{l}</span>
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[9px] font-mono uppercase tracking-widest mb-2 opacity-60" style={{ color: 'hsl(var(--primary))' }}>Resolution</p>
              <div className="space-y-1 text-xs font-mono">
                {[
                  ['Disposition', ncr.disposition],
                  ['Root Cause', ncr.rootCauseCategory],
                  ['Resp. Party', ncr.responsibleParty],
                  ['Due Date', ncr.dueDate],
                  ['Tech Stamp', ncr.techStamp],
                  ['QA Stamp', ncr.qaApprovalStamp],
                ].map(([l, v]) => (
                  <div key={l} className="flex gap-2">
                    <span className="opacity-50 w-28 shrink-0">{l}</span>
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <p className="text-[9px] font-mono uppercase tracking-widest mb-2 opacity-60" style={{ color: 'hsl(var(--primary))' }}>6-Step Sign-Off Chain</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {[
                { step: 1, by: ncr.step1SignedBy, at: ncr.step1SignedAt, label: 'Initiation' },
                { step: 2, by: ncr.step2SignedBy, at: ncr.step2SignedAt, label: 'Review' },
                { step: 3, by: ncr.step3SignedBy, at: ncr.step3SignedAt, label: 'Disposition' },
                { step: 4, by: ncr.step4SignedBy, at: ncr.step4SignedAt, label: 'Corrective Action' },
                { step: 5, by: ncr.step5SignedBy, at: ncr.step5SignedAt, label: 'Tech Verify' },
                { step: 6, by: ncr.step6SignedBy, at: ncr.step6SignedAt, label: 'QA Closure' },
              ].map(s => (
                <div key={s.step} className="rounded p-2" style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border) / 0.3)' }}>
                  <div className="flex items-center gap-1 mb-1">
                    <span className="text-[9px] font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>Step {s.step}</span>
                    <span className="text-[9px] opacity-50 font-mono">{s.label}</span>
                  </div>
                  <p className="text-[10px] font-mono truncate" style={{ color: 'hsl(var(--foreground))' }}>{s.by}</p>
                  <p className="text-[9px] opacity-50 font-mono">{s.at}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function PirBookPage() {
  const navigate = useNavigate();
  const [hydrated, setHydrated] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [roleAuthed, setRoleAuthed] = useState(false);
  const [snList, setSnList] = useState<string[]>([]);
  const [selectedSn, setSelectedSn] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<PirData | null>(null);
  const [error, setError] = useState('');
  const _printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHydrated(true);
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    const role = sessionStorage.getItem("lst_portal_role") ?? localStorage.getItem("lst_portal_role");
    const allowedRoles = ["leadership", "p_planning", "admin", "system", "owner"];
    if (token) {
      setAuthed(true);
      if (role && allowedRoles.includes(role)) {
        setRoleAuthed(true);
        fetch("/api/reports/sn-list")
          .then(r => r.json())
          .then((d: { sns: string[] }) => setSnList(d.sns ?? []))
          .catch(() => {});
      }
    }
  }, []);

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "white" }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}>
          <p className="text-sm font-mono mb-4">Please log in to access the PIR Book.</p>
          <button onClick={() => navigate("/")} className="w-full py-2 rounded-md text-sm font-mono" style={{ background: "hsl(var(--primary))", color: "white" }}>
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (authed && !roleAuthed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "white" }}>
        <div className="rounded-xl p-8 text-center max-w-md w-full mx-4"
          style={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}>
          <h2 className="text-lg font-bold text-red-600 mb-2">Access Denied</h2>
          <p className="text-xs font-mono mb-6" style={{ color: "hsl(var(--muted-foreground))" }}>
            This resource is restricted to authorized compliance, planning, and management roles only under AS9100 & FAA security controls.
          </p>
          <button
            onClick={() => navigate("/")}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: "hsl(var(--primary))", color: "white" }}>
            Return to Workspace
          </button>
        </div>
      </div>
    );
  }

  const handleGenerate = async () => {
    if (!selectedSn) return;
    setLoading(true);
    setError('');
    setData(null);
    try {
      const res = await fetch('/api/reports/pir-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sn: selectedSn }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({ error: 'Unknown error' })) as { error?: string };
        setError(e.error ?? 'Failed to generate PIR.');
        return;
      }
      const d = await res.json() as PirData;
      setData(d);
    } catch {
      setError('Network error — could not reach server.');
    } finally {
      setLoading(false);
    }
  };

  if (!hydrated) return <div style={{ minHeight: '100vh', background: 'hsl(var(--background))' }} />;

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
          <BookOpen size={32} className="mx-auto mb-4" style={{ color: 'hsl(var(--primary))' }} />
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>
            Session required to access PIR E-Book.
          </p>
          <button
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            Return to Gateway
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>PIR E-Book — Permanent Inspection Records — ShopTrack 360</title>
        <meta name="description" content="ShopTrack 360 PIR E-Book: per-S/N Permanent Inspection Records for AS9100 and FAA compliance." />
        <meta name="robots" content="noindex, nofollow" />
        <style>{'body { background: hsl(240 10% 4%); }'}</style>
      </Helmet>

      <style>{`
        @media print {
          /* ── Page setup ─────────────────────────────────────── */
          @page {
            size: letter portrait;
            margin: 2cm 1.8cm 2.2cm 1.8cm;
          }
          @page :first {
            margin-top: 1.5cm;
          }

          /* ── Color-adjust hint (must be on * to propagate) ─── */
          * {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          /* ── Hide non-document UI ───────────────────────────── */
          .no-print { display: none !important; }

          /* ── Body & root ────────────────────────────────────── */
          html, body {
            background: white !important;
            color: black !important;
            font-size: 10pt;
            line-height: 1.4;
          }

          /* ── Targeted surface reset — only layout containers ── */
          div, section, article, aside, header, footer, main,
          span, p, h1, h2, h3, h4, h5, h6, li, ul, ol, label {
            background: transparent !important;
            background-color: transparent !important;
            color: black !important;
            border-color: #ccc !important;
            box-shadow: none !important;
            text-shadow: none !important;
          }

          /* ── Print wrapper must be visible ─────────────────── */
          .pir-print-root {
            display: block !important;
            visibility: visible !important;
            opacity: 1 !important;
            background: white !important;
            color: black !important;
          }

          /* ── Page breaks ────────────────────────────────────── */
          .page-break { page-break-before: always; break-before: page; }
          .page-break-avoid { page-break-inside: avoid; break-inside: avoid; }

          /* ── Tables ─────────────────────────────────────────── */
          table {
            width: 100%;
            border-collapse: collapse;
            page-break-inside: auto;
            font-size: 8pt;
          }
          thead { display: table-header-group; }
          tr { page-break-inside: avoid; break-inside: avoid; }
          th {
            background: #1a1a2e !important;
            color: white !important;
            border: 1px solid #333 !important;
            padding: 4pt 5pt;
            font-size: 7.5pt;
            font-weight: bold;
            text-align: left;
          }
          td {
            border: 1px solid #ccc !important;
            padding: 3pt 5pt;
            vertical-align: top;
          }
          tr:nth-child(even) td {
            background: #f5f5f5 !important;
          }

          /* ── Section cards ──────────────────────────────────── */
          .pir-section {
            border: 1.5pt solid #333 !important;
            border-radius: 0 !important;
            padding: 14pt 16pt !important;
            margin-bottom: 12pt !important;
            background: white !important;
            background-color: white !important;
            display: block !important;
          }

          /* ── Section headings ───────────────────────────────── */
          .pir-section-heading {
            font-size: 11pt;
            font-weight: bold;
            color: black !important;
            border-bottom: 1.5pt solid #333 !important;
            padding-bottom: 5pt;
            margin-bottom: 10pt;
            text-transform: uppercase;
            letter-spacing: 0.04em;
          }

          /* ── Stat grid cards ────────────────────────────────── */
          .pir-stat-card {
            border: 1pt solid #999 !important;
            padding: 6pt 8pt !important;
            background: white !important;
            background-color: white !important;
            border-radius: 0 !important;
            display: block !important;
          }
          .pir-stat-label {
            font-size: 7pt;
            color: #555 !important;
            text-transform: uppercase;
            letter-spacing: 0.06em;
          }
          .pir-stat-value {
            font-size: 14pt;
            font-weight: bold;
            color: black !important;
          }
          .pir-stat-sub {
            font-size: 7pt;
            color: #666 !important;
          }

          /* ── Cover page ─────────────────────────────────────── */
          .pir-cover {
            border: 2pt solid #333 !important;
            padding: 32pt 24pt !important;
            text-align: center;
            background: white !important;
            background-color: white !important;
            page-break-after: always;
            break-after: page;
            display: block !important;
          }
          .pir-cover h1 {
            font-size: 28pt;
            font-weight: 900;
            color: black !important;
            margin: 8pt 0 4pt;
          }
          .pir-cover-sub {
            font-size: 11pt;
            color: #444 !important;
            margin-bottom: 20pt;
          }
          .pir-cover-badge {
            display: inline-block;
            border: 1pt solid #333 !important;
            padding: 3pt 10pt;
            font-size: 8pt;
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            margin-bottom: 12pt;
            background: white !important;
            color: black !important;
          }
          .pir-cover-meta {
            font-size: 7.5pt;
            color: #666 !important;
            margin-top: 20pt;
            border-top: 0.5pt solid #ccc !important;
            padding-top: 10pt;
          }

          /* ── KV pairs (Aircraft Identity) ───────────────────── */
          .pir-kv-label {
            font-size: 7.5pt;
            color: #555 !important;
            text-transform: uppercase;
            letter-spacing: 0.05em;
          }
          .pir-kv-value {
            font-size: 10pt;
            font-weight: 600;
            color: black !important;
          }

          /* ── NCR cards ──────────────────────────────────────── */
          .pir-ncr-card {
            border: 1pt solid #999 !important;
            padding: 8pt 10pt !important;
            margin-bottom: 8pt !important;
            background: white !important;
            background-color: white !important;
            page-break-inside: avoid;
            break-inside: avoid;
            display: block !important;
          }
          .pir-ncr-header {
            font-size: 9pt;
            font-weight: bold;
            color: black !important;
            border-bottom: 0.5pt solid #ccc !important;
            padding-bottom: 4pt;
            margin-bottom: 6pt;
          }

          /* ── Status badges ──────────────────────────────────── */
          .pir-badge-complete {
            border: 0.5pt solid #333 !important;
            padding: 1pt 4pt;
            font-size: 7pt;
            font-weight: bold;
            background: white !important;
            color: black !important;
          }

          /* ── Running page header/footer via content ─────────── */
          .pir-print-header {
            display: block;
            font-size: 7.5pt;
            color: #555 !important;
            border-bottom: 0.5pt solid #ccc !important;
            padding-bottom: 4pt;
            margin-bottom: 12pt;
          }

          /* ── Logo in print ──────────────────────────────────── */
          img {
            max-height: 36pt;
            width: auto;
          }

          /* ── Suppress decorative elements ───────────────────── */
          .pir-watermark { display: none !important; }

          /* ── Links ──────────────────────────────────────────── */
          a { color: black !important; text-decoration: none !important; }
        }
      `}</style>

      <div className="min-h-screen" style={{ background: 'hsl(var(--background))' }}>

        {/* Top bar */}
        <div className="no-print sticky top-0 z-30 flex items-center gap-3 px-4 py-3 border-b"
          style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--border) / 0.4)' }}>
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md transition-colors"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
            <ArrowLeft size={13} />
            Workspace
          </button>
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md transition-colors"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
            <ArrowLeft size={13} />
            All Reports
          </button>

          <div className="flex items-center gap-2">
            <img
              src="/logo.png"
              alt="ShopTrack 360"
              className="h-6 w-auto object-contain"
            />
            <span className="text-xs font-mono opacity-40 hidden sm:inline" style={{ color: 'hsl(var(--muted-foreground))' }}>|</span>
            <div className="flex items-center gap-1.5">
              <BookOpen size={14} style={{ color: 'hsl(var(--primary))' }} />
              <span className="text-xs font-bold font-mono tracking-wide" style={{ color: 'hsl(var(--foreground))' }}>PIR E-BOOK</span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded hidden sm:inline" style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
                PERMANENT INSPECTION RECORDS
              </span>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2">
            {data && (
              <>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md transition-colors"
                  style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
                  <Printer size={13} />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => { if (data) downloadPirPdf(data as PirPdfData); }}
                  className="flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md transition-colors"
                  style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                  <Download size={13} />
                  Download PDF
                </button>
              </>
            )}
          </div>
        </div>

        {/* S/N Selector */}
        <div className="no-print max-w-3xl mx-auto px-4 pt-8 pb-4">
          <div className="rounded-xl p-6" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
            <div className="flex items-center gap-2 mb-4">
              <BookOpen size={18} style={{ color: 'hsl(var(--primary))' }} />
              <h1 className="text-sm font-bold font-mono tracking-wide uppercase" style={{ color: 'hsl(var(--foreground))' }}>
                Generate PIR E-Book
              </h1>
            </div>
            <p className="text-xs font-mono mb-5 opacity-60" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Select an aircraft serial number to generate a complete Permanent Inspection Record package.
              All labor, WO, NCR, and QA data is pulled live from the database.
            </p>
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <label className="block text-[9px] font-mono uppercase tracking-widest mb-1.5" style={{ color: 'hsl(var(--primary))' }}>
                  Aircraft Serial Number
                </label>
                <select
                  value={selectedSn}
                  onChange={e => setSelectedSn(e.target.value)}
                  className="w-full rounded-md px-3 py-2 text-sm font-mono"
                  style={{
                    background: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--primary) / 0.4)',
                    color: 'hsl(var(--foreground))',
                  }}>
                  <option value="">— Select S/N —</option>
                  {snList.map(sn => (
                    <option key={sn} value={sn}>{sn}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={!selectedSn || loading}
                className="px-5 py-2 rounded-md text-sm font-mono font-bold transition-all disabled:opacity-40"
                style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                {loading ? 'Generating…' : 'Generate PIR'}
              </button>
            </div>
            {error && (
              <div className="mt-3 flex items-center gap-2 text-xs font-mono px-3 py-2 rounded-md"
                style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}>
                <AlertTriangle size={13} />
                {error}
              </div>
            )}
          </div>
        </div>

        {/* PIR Document */}
        {data && (
          <div ref={_printRef} className="pir-print-root max-w-5xl mx-auto px-4 pb-16">

            {/* Cover Page */}
            <div className="pir-cover rounded-xl p-8 mb-6 text-center relative overflow-hidden"
              style={{ background: 'hsl(var(--card))', border: '2px solid hsl(var(--primary) / 0.5)' }}>
              <div className="pir-watermark absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none select-none">
                <span className="text-[120px] font-black font-mono" style={{ color: 'hsl(var(--primary))' }}>PIR</span>
              </div>
              <div className="relative">
                <img src="/logo.png" alt="ShopTrack 360" className="h-10 w-auto object-contain mx-auto mb-6" />
                <div className="pir-cover-badge inline-flex items-center gap-2 px-4 py-1.5 rounded-full mb-4"
                  style={{ background: 'hsl(var(--primary) / 0.15)', border: '1px solid hsl(var(--primary) / 0.3)' }}>
                  <BookOpen size={14} style={{ color: 'hsl(var(--primary))' }} />
                  <span className="text-xs font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                    Permanent Inspection Records
                  </span>
                </div>
                <h1 className="text-4xl font-black font-mono mb-2" style={{ color: 'hsl(var(--foreground))' }}>
                  {data.aircraft.serialNumber}
                </h1>
                <p className="text-sm font-mono opacity-60 mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {data.aircraft.model} · {data.aircraft.productLine}
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                  {[
                    { label: 'Product Line', value: data.aircraft.productLine },
                    { label: 'Model', value: data.aircraft.model },
                    { label: 'Promise Delivery', value: data.aircraft.promiseDeliveryDate },
                    { label: 'Status', value: data.aircraft.active ? 'Active' : 'Delivered' },
                  ].map(item => (
                    <div key={item.label} className="rounded-lg p-3" style={{ background: 'hsl(var(--muted) / 0.4)' }}>
                      <p className="text-[9px] font-mono uppercase tracking-widest opacity-50 mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>{item.label}</p>
                      <p className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{item.value}</p>
                    </div>
                  ))}
                </div>
                <div className="pir-cover-meta text-[10px] font-mono opacity-40 space-y-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  <p>Generated: {fmtNow()}</p>
                  <p><span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}<span style={{ color: 'hsl(var(--accent))' }}>360</span> · AS9100 / FAA Compliance Record</p>
                  <p>This document is a live export — data reflects current database state at time of generation.</p>
                </div>
              </div>
            </div>

            {/* Section 1 — Production Summary */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<BarChart3 size={16} />} title="Section 1 — Production Summary" />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                <StatCard label="Total Labor Hours" value={data.productionSummary.totalHours} sub="all entries" />
                <StatCard label="Rework Hours" value={data.productionSummary.reworkHours} sub={`${data.productionSummary.reworkCount} entries`} />
                <StatCard label="Unique Tasks" value={data.productionSummary.uniqueTasks} sub={`${data.productionSummary.uniqueTechs} techs`} />
                <StatCard label="1st Pass Yield" value={data.productionSummary.firstPassYield !== null ? `${data.productionSummary.firstPassYield}%` : 'N/A'} sub="QA approvals" />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard label="Labor Entries" value={data.productionSummary.totalLaborEntries} sub={`${data.productionSummary.completedEntries} complete`} />
                <StatCard label="WO Entries" value={data.productionSummary.woEntries} />
                <StatCard label="Shop NCRs" value={data.productionSummary.ncrCount} sub={`${data.productionSummary.openNcrs} open`} />
                <StatCard label="Rec NCRs" value={data.productionSummary.recNcrCount ?? 0} sub={`${data.productionSummary.openRecNcrs ?? 0} open`} />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                <StatCard label="QA Approvals" value={data.productionSummary.qaApproved} sub={`${data.productionSummary.qaRework} rework`} />
                <StatCard label="Rec Inspections" value={data.productionSummary.receivingInspections ?? 0} />
                <StatCard label="Parts Issued" value={data.productionSummary.partsIssued ?? 0} />
                <StatCard label="Training Records" value={data.productionSummary.trainingRecords ?? 0} />
              </div>
            </div>

            {/* Section 2 — Aircraft Identity */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<FileText size={16} />} title="Section 2 — Aircraft Identity" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  ['Serial Number', data.aircraft.serialNumber],
                  ['Model', data.aircraft.model],
                  ['Product Line', data.aircraft.productLine],
                  ['Promise Delivery Date', data.aircraft.promiseDeliveryDate],
                  ['Delivery Date', data.aircraft.deliveryDate],
                  ['Registry Status', data.aircraft.active ? 'Active — In Production' : 'Delivered'],
                  ['Registry Created', data.aircraft.createdAt],
                ].map(([label, value]) => (
                  <div key={label} className="flex gap-3 items-start">
                    <span className="text-[10px] font-mono uppercase tracking-wider opacity-50 w-40 shrink-0 pt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
                    <span className="text-sm font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Section 3 — Team Labor Records */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<Users size={16} />} title="Section 3 — Team Labor Records" count={data.laborRecords.length} />
              <DataTable
                headers={['Technician', 'Stamp', 'Task #', 'Work Order', 'Clock In', 'Clock Out', 'Hours', 'Status', 'RW']}
                rows={data.laborRecords.map(r => [
                  r.name, r.stampNumber, r.taskNumber, r.workOrder,
                  r.dateTimeIn, r.dateTimeOut, r.totalHours,
                  <span key="s" className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                    style={{ background: r.status === 'COMPLETE' ? 'hsl(var(--success) / 0.15)' : 'hsl(var(--warning) / 0.15)', color: r.status === 'COMPLETE' ? 'hsl(var(--success))' : 'hsl(var(--warning))' }}>
                    {r.status}
                  </span>,
                  r.rework ? <span key="rw" style={{ color: 'hsl(var(--destructive))' }}>✓</span> : '—',
                ])}
              />
            </div>

            {/* Section 4 — Work Order Log */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<Wrench size={16} />} title="Section 4 — Work Order Log" count={data.woLog.length} />
              <DataTable
                headers={['Technician', 'Stamp', 'Work Order', 'Step', 'Clock In', 'Clock Out', 'Hours', 'Status', 'RW']}
                rows={data.woLog.map(r => [
                  r.name, r.stampNumber, r.workOrderNumber, r.stepNumber,
                  r.dateTimeIn, r.dateTimeOut, r.totalHours,
                  <span key="s" className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                    style={{ background: r.status === 'COMPLETE' ? 'hsl(var(--success) / 0.15)' : 'hsl(var(--warning) / 0.15)', color: r.status === 'COMPLETE' ? 'hsl(var(--success))' : 'hsl(var(--warning))' }}>
                    {r.status}
                  </span>,
                  r.rework ? <span key="rw" style={{ color: 'hsl(var(--destructive))' }}>✓</span> : '—',
                ])}
              />
            </div>

            {/* Section 5 — NCR Log */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<AlertTriangle size={16} />} title="Section 5 — NCR Log & Closed Forms" count={data.ncrLog.length} />
              {data.ncrLog.length === 0 ? (
                <div className="flex items-center gap-2 text-xs font-mono py-4 opacity-50" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  <CheckCircle size={14} style={{ color: 'hsl(var(--success))' }} />
                  No closed NCRs on record for this S/N.
                </div>
              ) : (
                <>
                  <div className="mb-6">
                    <DataTable
                      headers={['NCR #', 'Task #', 'Type', 'Severity', 'Initiated By', 'Created', 'Status']}
                      rows={data.ncrLog.map(r => [
                        <span key="n" className="font-bold" style={{ color: 'hsl(var(--primary))' }}>{r.ncrNumber}</span>,
                        r.taskNumber, r.ncType, r.severity, r.initiatedBy, r.createdAt,
                        <span key="s" className="text-[10px] px-1.5 py-0.5 rounded font-mono" style={{ background: 'hsl(var(--success) / 0.15)', color: 'hsl(var(--success))' }}>CLOSED</span>,
                      ])}
                    />
                  </div>
                  <p className="text-[9px] font-mono uppercase tracking-widest mb-3 opacity-60" style={{ color: 'hsl(var(--primary))' }}>Full NCR Records</p>
                  {data.ncrLog.map((ncr, i) => (
                    <NcrCard key={ncr.ncrNumber} ncr={ncr} index={i} />
                  ))}
                </>
              )}
            </div>

            {/* Section 6 — QA Approvals */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<ShieldCheck size={16} />} title="Section 6 — QA Approvals" count={data.qaApprovals.length} />
              <DataTable
                headers={['QA Inspector', 'Stamp', 'Task #', 'NCR #', 'Status', 'Date / Time']}
                rows={data.qaApprovals.map(r => [
                  r.name, r.stampNumber, r.taskNumber, r.ncrNumber ?? '—',
                  <span key="s" className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                    style={{ background: r.status === 'Approved' ? 'hsl(var(--success) / 0.15)' : 'hsl(var(--destructive) / 0.15)', color: r.status === 'Approved' ? 'hsl(var(--success))' : 'hsl(var(--destructive))' }}>
                    {r.status}
                  </span>,
                  r.dateTime,
                ])}
              />
            </div>

            {/* Section 7 — Compliance Summary */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<ClipboardList size={16} />} title="Section 7 — Compliance Summary" />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                <StatCard label="Total Hours" value={data.complianceSummary.totalHours} />
                <StatCard label="Rework Hours" value={data.complianceSummary.reworkHours} sub={`${data.complianceSummary.reworkPct}% of total`} />
                <StatCard label="1st Pass Yield" value={data.complianceSummary.firstPassYield} />
                <StatCard label="Open Shop NCRs" value={data.complianceSummary.openNcrs} sub={`${data.complianceSummary.closedNcrs} closed`} />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                <StatCard label="Open Rec NCRs" value={data.complianceSummary.openRecNcrs ?? 0} sub={`${data.complianceSummary.closedRecNcrs ?? 0} closed`} />
                <StatCard label="Parts Issued" value={data.complianceSummary.partsIssued ?? 0} />
                <StatCard label="Tooling Certs" value={data.complianceSummary.toolingCerts ?? 0} />
                <StatCard label="Training Records" value={data.complianceSummary.trainingRecords ?? 0} />
              </div>
              <div className="rounded-lg p-4 mb-6" style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border) / 0.3)' }}>
                <p className="text-[10px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  This Permanent Inspection Record (PIR) for aircraft serial number <strong style={{ color: 'hsl(var(--foreground))' }}>{data.aircraft.serialNumber}</strong> was
                  generated from ShopTrack 360 on <strong style={{ color: 'hsl(var(--foreground))' }}>{fmtNow()}</strong>. All labor entries, work order records,
                  non-conformance reports, and QA approvals contained herein are drawn directly from the production database
                  and reflect the complete production history for this unit. This document is intended to satisfy AS9100 Rev D
                  traceability requirements and FAA production record-keeping obligations.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
                {[
                  { role: 'QA Manager', title: 'Quality Assurance Manager' },
                  { role: 'Production Manager', title: 'Production / Operations Manager' },
                  { role: 'Authorized Signatory', title: 'Authorized Release Signatory' },
                ].map(s => (
                  <div key={s.role} className="rounded-lg p-4" style={{ background: 'hsl(var(--muted) / 0.3)', border: '1px solid hsl(var(--border) / 0.3)' }}>
                    <p className="text-[9px] font-mono uppercase tracking-widest mb-1 opacity-60" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.role}</p>
                    <p className="text-[10px] font-mono opacity-40 mb-8" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.title}</p>
                    <div style={{ borderBottom: '1px solid hsl(var(--foreground) / 0.3)' }} className="mb-1" />
                    <p className="text-[9px] font-mono opacity-40" style={{ color: 'hsl(var(--muted-foreground))' }}>Signature</p>
                    <div style={{ borderBottom: '1px solid hsl(var(--foreground) / 0.3)' }} className="mt-4 mb-1" />
                    <p className="text-[9px] font-mono opacity-40" style={{ color: 'hsl(var(--muted-foreground))' }}>Date</p>
                  </div>
                ))}
              </div>
            </div>


            {/* Section 8 — Receiving Inspections */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<Package size={16} />} title="Section 8 — Receiving Inspections" count={data.receivingInspections?.length ?? 0} />
              {!data.receivingInspections?.length ? (
                <p className="text-xs font-mono opacity-50 py-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No receiving inspection records linked to this S/N.</p>
              ) : (
                <DataTable
                  headers={['PO #', 'Kit #', 'Part #', 'Description', 'Qty', 'Vendor', 'Result', 'Inspector', 'Date']}
                  rows={data.receivingInspections.map(r => [
                    r.poNumber, r.kitNumber, r.partNumber, r.partDescription,
                    r.quantity, r.vendor,
                    <span key="res" className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                      style={{ background: r.inspectionResult === 'PASS' ? 'hsl(var(--success) / 0.15)' : 'hsl(var(--destructive) / 0.15)', color: r.inspectionResult === 'PASS' ? 'hsl(var(--success))' : 'hsl(var(--destructive))' }}>
                      {r.inspectionResult}
                    </span>,
                    r.inspectorName, r.createdAt,
                  ])}
                />
              )}
            </div>

            {/* Section 9 — Receiving NCRs */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<AlertTriangle size={16} />} title="Section 9 — Receiving NCRs" count={data.receivingNcrs?.length ?? 0} />
              {!data.receivingNcrs?.length ? (
                <div className="flex items-center gap-2 text-xs font-mono py-4 opacity-50" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  <CheckCircle size={14} style={{ color: 'hsl(var(--success))' }} />
                  No receiving NCRs on record for this S/N.
                </div>
              ) : (
                <DataTable
                  headers={['RNCR #', 'PO #', 'Kit #', 'Part #', 'Type', 'Severity', 'Disposition', 'Status', 'Created']}
                  rows={data.receivingNcrs.map(r => [
                    <span key="n" className="font-bold" style={{ color: 'hsl(var(--primary))' }}>{r.recNcrNumber}</span>,
                    r.poNumber, r.kitNumber, r.partNumber, r.ncType, r.severity, r.disposition,
                    <span key="s" className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                      style={{ background: r.ncrStatus === 'CLOSED' ? 'hsl(var(--success) / 0.15)' : 'hsl(var(--destructive) / 0.15)', color: r.ncrStatus === 'CLOSED' ? 'hsl(var(--success))' : 'hsl(var(--destructive))' }}>
                      {r.ncrStatus}
                    </span>,
                    r.createdAt,
                  ])}
                />
              )}
            </div>

            {/* Section 10 — QA Formal Inspections */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<CheckCircle size={16} />} title="Section 10 — QA Formal Inspections" count={data.qaInspections?.length ?? 0} />
              {!data.qaInspections?.length ? (
                <p className="text-xs font-mono opacity-50 py-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No formal QA inspection records found.</p>
              ) : (
                <DataTable
                  headers={['Inspection ID', 'Inspector', 'Stamp', 'Type', 'Result', 'Notes', 'Date']}
                  rows={data.qaInspections.map(r => [
                    r.inspectionId, r.inspectorName, r.inspectorStamp, r.inspectionType,
                    <span key="res" className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                      style={{ background: r.result === 'APPROVED' ? 'hsl(var(--success) / 0.15)' : 'hsl(var(--destructive) / 0.15)', color: r.result === 'APPROVED' ? 'hsl(var(--success))' : 'hsl(var(--destructive))' }}>
                      {r.result}
                    </span>,
                    r.notes, r.createdAt,
                  ])}
                />
              )}
            </div>

            {/* Section 11 — Task Planning */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<ClipboardList size={16} />} title="Section 11 — Task Planning" count={data.taskPlanning?.length ?? 0} />
              {!data.taskPlanning?.length ? (
                <p className="text-xs font-mono opacity-50 py-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No task planning records found for this S/N.</p>
              ) : (
                <DataTable
                  headers={['Task #', 'Team', 'Rev', 'Planned Hrs', 'Est. Hrs', 'Target']}
                  rows={data.taskPlanning.map(r => [
                    r.taskNumber, r.team, r.revLevel,
                    String(r.plannedHours), String(r.estimatedHours), r.target,
                  ])}
                />
              )}
            </div>

            {/* Section 12 — Stockroom Movements */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<Package size={16} />} title="Section 12 — Stockroom Movements" count={data.stockroomMovements?.length ?? 0} />
              {!data.stockroomMovements?.length ? (
                <p className="text-xs font-mono opacity-50 py-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No stockroom movement records linked to this S/N.</p>
              ) : (
                <DataTable
                  headers={['Type', 'Part #', 'Kit #', 'Description', 'Qty', 'Performed By', 'Ref W/O', 'Date']}
                  rows={data.stockroomMovements.map(r => [
                    <span key="t" className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                      style={{ background: r.movementType === 'ISSUE' ? 'hsl(var(--warning) / 0.15)' : 'hsl(var(--success) / 0.15)', color: r.movementType === 'ISSUE' ? 'hsl(var(--warning))' : 'hsl(var(--success))' }}>
                      {r.movementType}
                    </span>,
                    r.partNumber, r.kitNumber, r.itemDescription,
                    String(r.quantity), r.performedBy, r.referenceWo, r.createdAt,
                  ])}
                />
              )}
            </div>

            {/* Section 13 — Tooling Certifications */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<Wrench size={16} />} title="Section 13 — Tooling Certifications" count={data.toolingCerts?.length ?? 0} />
              {!data.toolingCerts?.length ? (
                <p className="text-xs font-mono opacity-50 py-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No tooling certification records found.</p>
              ) : (
                <DataTable
                  headers={['Tool ID', 'Tool Name', 'Certified By', 'Cert Date', 'Expiry Date']}
                  rows={data.toolingCerts.map(r => [
                    r.toolId, r.toolName, r.certifiedBy, r.certificationDate, r.expiryDate,
                  ])}
                />
              )}
            </div>

            {/* Section 14 — Employee Training */}
            <div className="pir-section rounded-xl p-6 mb-6 page-break" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border) / 0.4)' }}>
              <SectionHeader icon={<Users size={16} />} title="Section 14 — Employee Training" count={data.employeeTraining?.length ?? 0} />
              {!data.employeeTraining?.length ? (
                <p className="text-xs font-mono opacity-50 py-3" style={{ color: 'hsl(var(--muted-foreground))' }}>No employee training records found for techs on this S/N.</p>
              ) : (
                <DataTable
                  headers={['Employee', 'Badge', 'Training Type', 'Course', 'Completed', 'Expires', 'Instructor']}
                  rows={data.employeeTraining.map(r => [
                    r.employeeName, r.badgeNumber, r.trainingType,
                    r.courseName, r.completionDate, r.expiryDate, r.instructor,
                  ])}
                />
              )}
            </div>

            {/* Footer */}
            <div className="text-center py-4 border-t" style={{ borderColor: 'hsl(var(--border) / 0.3)' }}>
              <div className="flex items-center justify-center gap-2 mb-1">
                <Clock size={11} style={{ color: 'hsl(var(--muted-foreground))' }} />
                <span className="text-[10px] font-mono opacity-40" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Generated {fmtNow()} · ShopTrack 360 · PIR E-Book · {data.aircraft.serialNumber}
                </span>
              </div>
              <p className="text-[9px] font-mono opacity-30" style={{ color: 'hsl(var(--muted-foreground))' }}>
                AS9100 Rev D · FAA Production Records · Confidential — For Authorized Use Only
              </p>
            </div>

          </div>
        )}
      </div>
    </>
  );
}
