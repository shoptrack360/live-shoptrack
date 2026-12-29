
import React, { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import { Zap, ClipboardList, ShieldCheck, FileWarning, Package, Truck, Clock, CheckSquare, X, Plus, FilePen, ChevronDown, Timer, ExternalLink, Wrench, GraduationCap, Mail, Printer, Warehouse, Users, BookOpen, BarChart2, GitBranch, Grid3X3, RefreshCw } from 'lucide-react';

import { EVT_REPORT_SELECT } from '@/layouts/parts/Header';
import { openWoTrackerPrint } from '@/lib/woTrackerPrint';
import type { WoTrackerPivotData } from '@/lib/woTrackerPrint';

// ─── Auto-refresh hook ────────────────────────────────────────────────────────
// Polls a URL every 30 s. Only updates state when the response JSON actually
// changes — no flicker or re-render when data is identical to the last fetch.
// Returns a `refresh` callback to force an immediate re-fetch on demand.
//
// Module-level cache: survives component unmount/remount (e.g. switching reports
// and coming back). On remount the hook pre-populates from cache so the table
// never goes blank — the background fetch still runs and updates if data changed.
const REPORT_POLL_MS = 30_000;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const reportDataCache = new Map<string, any>();

function useReportData<T>(
url: string | null,
deps: unknown[] = [])
: {data: T | null;loading: boolean;refresh: () => void;} {
  const cached = url ? (reportDataCache.get(url) as T | undefined) : undefined;
  const [data, setData] = useState<T | null>(cached ?? null);
  // loading is only true on the very first fetch (no data yet) — never flashes
  // when switching periods/filters because we keep showing the previous data.
  // Pre-seeding from cache means remounting never triggers a loading flash.
  const [loading, setLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const prevRef = React.useRef<string>(cached ? JSON.stringify(cached) : '');
  const hasDataRef = React.useRef(cached !== undefined);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  // Track the URL we last fetched so we can detect URL changes and reset state
  const activeUrlRef = React.useRef<string>(url ?? '');

  const urlKey = url ?? '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const doFetch = useCallback(async () => {
    if (!url) return;
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const json: T = await res.json();
      const serialized = JSON.stringify(json);
      // Skip re-render when data is identical to last fetch (dedup)
      if (serialized === prevRef.current) return;
      prevRef.current = serialized;
      hasDataRef.current = true;
      reportDataCache.set(url, json); // persist for remount
      setData(json);
    } catch {
      // Keep last known data on network error
    } finally {setLoading(false);} // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey, refreshTick, ...deps]);

  useEffect(() => {
    if (!url) return;
    prevRef.current = ''; // bust dedup so next fetch always compares fresh

    // When the URL changes, immediately seed from cache (or null) so the table
    // shows the correct data for the new URL rather than stale data from the old one.
    if (activeUrlRef.current !== url) {
      activeUrlRef.current = url;
      const newCached = reportDataCache.get(url) as T | undefined;
      setData(newCached ?? null);
      hasDataRef.current = newCached !== undefined;
    }

    // Only show spinner when we have no data at all (not in cache, not yet fetched)
    if (!hasDataRef.current) setLoading(true);
    doFetch();
    timerRef.current = setInterval(doFetch, REPORT_POLL_MS);
    return () => {if (timerRef.current) clearInterval(timerRef.current);};
  }, [url, doFetch]);

  const refresh = useCallback(() => {
    prevRef.current = ''; // bust dedup so next fetch always updates
    setRefreshTick((t) => t + 1);
  }, []);

  return { data, loading, refresh };
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface PivotRow {
  aircraftNumber: string;
  taskNumber: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

interface PivotData {
  rows: PivotRow[];
  totals: {hoursNo: number;hoursYes: number;grandTotal: number;};
  recordCount: number;
}

interface TechLogRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  workOrder: string | null;
  taskRevLevel: string | null;
  rework: boolean;
  ncrNumber: string | null;
  poNumber: string | null;
  kitNumber: string | null;
  partNumber: string | null;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
  qaStatus: string | null;
}

interface QaTaskApprovalRow {
  workOrderNumber?: string | null;
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  ncrNumber: string | null;
  status: string;
  dateTime: string;
}

interface QaWoRow {
  id: number;
  inspectionId: string;
  inspectorName: string;
  inspectorStamp: string;
  workOrderNumber: string | null;
  stepNumber: string | null;
  aircraftSN: string | null;
  taskNumber: string | null;
  result: string;
  ncrRequired: boolean;
  ncrType: string | null;
  notes: string | null;
  createdAt: string;
}

interface QaNcrRow {
  id: number;
  aircraftNumber: string;
  ncrNumber: string;
  taskNumber: string;
  workOrder: string | null;
  initiatedBy: string | null;
  ncType: string | null;
  severity: string | null;
  disposition: string | null;
  stepStatus: string | null;
  ncrStatus: string | null;
  mrbEngineer: string | null;
  techStamp: string | null;
  approvalDate: string | null;
  qaApprovalStamp: string | null;
  supersedes: string | null;
  supersededBy: string | null;
  createdAt: string | null;
}

interface NcrLogRow {
  id: number;
  aircraftNumber: string;
  ncrNumber: string | null;
  taskNumber: string;
  workOrder: string | null;
  initiatedBy: string | null;
  ncType: string | null;
  severity: string | null;
  disposition: string | null;
  stepStatus: string | null;
  ncrStatus: string | null;
  supersedes: string | null;
  supersededBy: string | null;
  createdAt: string | null;
}

interface StockroomInventoryRow {
  id: number;
  partNumber: string | null;
  kitNumber: string | null;
  partDescription: string | null;
  quantityOnHand: number;
  reorderThreshold: number;
  location: string | null;
  updatedAt: string | null;
}

interface RecNcrRow {
  id: number;
  recNcrNumber: string;
  poNumber: string;
  recPath: string | null;
  kitNumber: string | null;
  partNumber: string | null;
  partDescription: string | null;
  lotNumber: string | null;
  serialNumber: string | null;
  quantity: number | null;
  initiatedBy: string;
  ncType: string | null;
  severity: string | null;
  ncDescription: string | null;
  disposition: string | null;
  ncrStatus: string;
  stepStatus: string | null;
  supersedes: string | null;
  supersededBy: string | null;
  createdAt: string | null;
}

interface RecInspectionRow {
  id: number;
  logId: string;
  riNumber: string | null;
  inspectorName: string;
  inspectorStamp: string;
  poNumber: string;
  kitNumber: string | null;
  partNumber: string;
  partDescription: string | null;
  quantity: number;
  result: string;
  rncrNumber: string | null;
  stockedAt: string | null;
  createdAt: string | null;
}

interface QaActivitiesRow {
  id: number;
  source: string; // 'qa-task' | 'rec-inspection'
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string | null;
  taskNumber: string | null;
  workOrder: string | null;
  poNumber: string | null;
  ncrNumber: string | null;
  status: string;
  dateTime: string;
  photoUrl: string | null;
}

interface FilterState {
  sn: string[];
  task: string[];
  wo: string[];
  po: string[];
  date: string; // YYYY-MM-DD, empty = no filter
  line: string; // product line, empty = all
}

type PeriodId = 'all-time' | 'daily' | 'last7' | 'weekly' | 'cum-monthly' | 'cum-yearly';

// ─── Report definitions ───────────────────────────────────────────────────────

type FilterKey = keyof FilterState;

// ─── PIR E-Book link card ────────────────────────────────────────────────────

export function PirBookLinkCard() {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-center justify-center h-full py-16 px-8 text-center">
      <div className="rounded-xl p-8 max-w-md w-full"
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.4)' }}>
        <div className="flex items-center justify-center w-14 h-14 rounded-xl mx-auto mb-5"
          style={{ background: 'hsl(var(--primary) / 0.15)' }}>
          <BookOpen size={28} style={{ color: 'hsl(var(--primary))' }} />
        </div>
        <h2 className="text-lg font-bold font-mono mb-2" style={{ color: 'hsl(var(--foreground))' }}>
          PIR E-Book
        </h2>
        <p className="text-xs font-mono mb-1 font-semibold tracking-wide" style={{ color: 'hsl(var(--primary))' }}>
          Permanent Inspection Records
        </p>
        <p className="text-xs font-mono mb-6 opacity-60 leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Generate a complete per-S/N record package — labor, WO log, closed NCRs, QA approvals,
          and compliance summary — with signature blocks. AS9100 / FAA ready. Print or download as PDF.
        </p>
        <button
          onClick={() => navigate('/pir-book')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-sm font-mono font-bold transition-all"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          <BookOpen size={15} />
          Open PIR E-Book
        </button>
        <p className="text-[9px] font-mono mt-4 opacity-40" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Opens in the same tab · Session required
        </p>
      </div>
    </div>
  );
}

export const REPORTS: ReadonlyArray<{
  id: string;
  label: string;
  Icon: React.ElementType;
  filters: FilterKey[];
}> = [
{ id: 'task-timesheet', label: 'Task Timesheet', Icon: Zap, filters: ['sn', 'task', 'wo'] },
{ id: 'wo-timesheet', label: 'Indirect Hours', Icon: Timer, filters: [] },
{ id: 'qa-task', label: 'QA Task Report by S/N', Icon: ShieldCheck, filters: ['sn', 'task', 'wo'] },
{ id: 'qa-ncr', label: 'QA NCR Report by S/N', Icon: ClipboardList, filters: ['sn', 'task', 'wo'] },
{ id: 'qa-wo', label: 'QA WO Report', Icon: ShieldCheck, filters: ['wo'] },
{ id: 'ncr-log', label: 'NCR Log by S/N', Icon: FileWarning, filters: ['sn', 'task', 'wo'] },
{ id: 'inventory', label: 'Inventory Report', Icon: Package, filters: [] },
{ id: 'rec-ncr', label: 'Rec NCR Log by PO', Icon: Truck, filters: ['po'] },
{ id: 'actual-hours', label: 'Actual Hours', Icon: Clock, filters: ['sn', 'task', 'wo'] },
{ id: 'wo-tracker-hours', label: 'WO Timesheet', Icon: Timer, filters: ['wo'] },
{ id: 'qa-approvals', label: 'QA Approvals', Icon: CheckSquare, filters: ['sn', 'task', 'wo'] },
{ id: 'qa-activities', label: 'QA Live Data', Icon: CheckSquare, filters: ['sn', 'task', 'wo'] },
{ id: 'rec-inspection', label: 'Rec Inspection', Icon: Truck, filters: ['sn', 'po'] },
{ id: 'stockroom-movement', label: 'Stockroom Movement', Icon: Warehouse, filters: [] },
{ id: 'ncr-form', label: 'NCR Form Sample', Icon: FilePen, filters: [] },
{ id: 'wo-form', label: 'WO Form Sample', Icon: ClipboardList, filters: [] },
{ id: 'tooling-cert-status', label: 'Tooling Cert Status', Icon: Wrench, filters: [] },
{ id: 'employee-training-log', label: 'Employee Training Log', Icon: GraduationCap, filters: [] },
{ id: 'team-hours-rollup', label: 'Team Hours Rollup', Icon: Users, filters: ['sn'] },
{ id: 'pir-book', label: 'PIR E-Book', Icon: BookOpen, filters: [] }];


type ReportId = string;

// ─── Status helpers ───────────────────────────────────────────────────────────

function statusColor(v: string | null | undefined): string {
  const u = (v ?? '').toUpperCase();
  if (u === 'COMPLETE' || u === 'CLOSED' || u.startsWith('APPROVED') || u === 'COMPLETED') return 'hsl(var(--portal-status-green))';
  if (u === 'IN PROGRESS') return 'hsl(var(--primary))';
  if (u === 'SCRAP' || u === 'CRITICAL' || u.startsWith('REJECTED')) return 'hsl(var(--portal-status-red))';
  if (u === 'REVIEW' || u === 'OPEN' || u === 'MAJOR' || u === 'IN PROGRESS') return 'hsl(var(--portal-status-amber))';
  return 'hsl(var(--foreground))';
}

function fmtDt(v: string | null): string {
  if (!v) return '—';
  return new Date(v).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true });
}

function fmtDate(v: string | null): string {
  if (!v) return '—';
  return new Date(v).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
}

// ─── Shared row helpers ───────────────────────────────────────────────────────

function RowNum({ n }: {n: number;}) {
  return (
    <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>
      {n + 1}
    </td>);

}

// ─── Chip input ───────────────────────────────────────────────────────────────

const MAX_CHIPS = 5;

function ChipInput({
  label,
  chips,
  onAdd,
  onRemove,
  onClear,
  placeholder,
  suggestions,
}: {label: string;chips: string[];onAdd: (v: string) => void;onRemove: (v: string) => void;onClear: () => void;placeholder: string;suggestions?: string[];}) {
  const [draft, setDraft] = useState('');

  function commit() {
    const v = draft.trim().toUpperCase();
    if (v && !chips.includes(v) && chips.length < MAX_CHIPS) onAdd(v);
    setDraft('');
  }

  const atMax = chips.length >= MAX_CHIPS;
  // When suggestions provided, show clickable buttons scoped to the selected product line
  const availableSuggestions = suggestions
    ? suggestions.filter((s) => !chips.includes(s.toUpperCase()))
    : null;

  return (
    <div className="flex flex-col gap-1" style={{ minWidth: 0 }}>
      {/* Label row */}
      <div className="flex items-center justify-between gap-1">
        <span
          className="text-[9px] tracking-[0.22em] uppercase font-mono font-semibold"
          style={{ color: 'hsl(var(--primary))' }}>
          
          {label}
        </span>
        {chips.length > 0 &&
        <button
          type="button"
          onClick={onClear}
          className="text-[8px] font-mono px-1.5 py-0.5 rounded-sm transition-colors"
          style={{ color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.35)' }}>
          
            Clear
          </button>
        }
      </div>

      {/* Suggestion buttons — shown when product line is selected */}
      {availableSuggestions !== null && (
        <div className="flex flex-wrap gap-1">
          {availableSuggestions.length > 0
            ? availableSuggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => { if (chips.length < MAX_CHIPS) onAdd(s.toUpperCase()); }}
                  className="px-1.5 py-0.5 rounded-sm text-[10px] font-mono font-semibold transition-colors"
                  style={{ background: 'hsl(var(--primary) / 0.10)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.30)' }}>
                  {s}
                </button>
              ))
            : chips.length === 0
              ? <span className="text-[9px] font-mono italic" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>No S/Ns in registry for this line</span>
              : <span className="text-[9px] font-mono italic" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>All S/Ns added</span>
          }
        </div>
      )}

      {/* Chip display + free-text input (free-text hidden when suggestions are provided) */}
      {(chips.length > 0 || availableSuggestions === null) && (
      <div
        className="flex flex-wrap items-center gap-1 min-h-[32px] rounded-sm px-2 py-1"
        style={{
          background: 'hsl(var(--background))',
          border: '1px solid hsl(var(--primary) / 0.35)'
        }}>
        
        {chips.map((c) =>
        <span
          key={c}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[10px] font-mono font-semibold"
          style={{
            background: 'hsl(var(--primary) / 0.22)',
            color: 'hsl(var(--primary))',
            border: '1px solid hsl(var(--primary) / 0.55)'
          }}>
          
            {c}
            <button
            type="button"
            onClick={() => onRemove(c)}
            className="opacity-60 hover:opacity-100 transition-opacity"
            aria-label={`Remove ${c}`}>
            
              <X size={9} />
            </button>
          </span>
        )}
        {!atMax && availableSuggestions === null &&
        <div className="flex items-center gap-1 flex-1 min-w-[60px]">
            <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {e.preventDefault();commit();}
            }}
            onBlur={commit}
            placeholder={chips.length === 0 ? placeholder : '+ add'}
            disabled={false}
            className="flex-1 bg-transparent text-[10px] font-mono outline-none min-w-0"
            style={{ color: 'hsl(var(--foreground))' }} />
          
            {draft.trim() &&
          <button
            type="button"
            onClick={commit}
            className="shrink-0 opacity-60 hover:opacity-100 transition-opacity"
            aria-label="Add filter">
            
                <Plus size={11} style={{ color: 'hsl(var(--primary))' }} />
              </button>
          }
          </div>
        }
        {atMax &&
        <span className="text-[9px] font-mono italic" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
            max {MAX_CHIPS}
          </span>
        }
      </div>
      )}
    </div>);

}

// ─── Table shell ──────────────────────────────────────────────────────────────

function ReportTable({ columns, children, empty



}: {columns: string[];children: React.ReactNode;empty?: boolean;}) {
  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 w-full" style={{ userSelect: 'none' }}>
      <table className="w-full text-[11px] font-mono border-collapse">
        <thead>
          <tr>
            <th
              className="sticky left-0 z-10 w-8 px-2 py-2 border-r border-b select-none"
              style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--muted-foreground) / 0.5)' }} />
            
            {columns.map((col, ci) =>
            <th
              key={ci}
              className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none"
              style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
              
                {col}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {empty ?
          <tr>
              <td
              colSpan={columns.length + 1}
              className="px-4 py-10 text-center text-[11px] font-mono"
              style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
              
                No records match the active filters.
              </td>
            </tr> :
          children}
        </tbody>
      </table>
    </div>);

}

function TCell({ children, color, bold }: {children: React.ReactNode;color?: string;bold?: boolean;}) {
  return (
    <td
      className="px-3 py-1.5 border-r border-b whitespace-nowrap"
      style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: color ?? 'hsl(var(--foreground))', fontWeight: bold ? 600 : 400 }}>
      
      {children}
    </td>);

}

// ─── Individual report panels ─────────────────────────────────────────────────

export interface TaskTotals { std: number; rwk: number; all: number; count: number; }

export function TaskTimesheetReport({ filters, period, onTotals }: {filters: FilterState;period: PeriodId;onTotals?: (t: TaskTotals | null) => void;}) {
  const params = new URLSearchParams({ period });
  if (filters.line) params.set('line', filters.line);
  const { data, loading } = useReportData<TechLogRow[]>(`/api/timesheet/tech-log?${params}`, [period, filters.line]);
  const rows = data ?? [];

  // The server already scopes rows to the selected product line via the
  // productLine column written at clock-in — no client-side S/N allowlist needed.

  const normSn = (raw: string) => {
    const upper = raw.toUpperCase().trim();
    return upper.startsWith('S/N ') ? upper.slice(4).trim() : upper;
  };

  const filtered = rows.filter((r) => {
    const sn = normSn(r.aircraftNumber ?? '');
    if (!sn || sn === '—') return false;
    if (filters.sn.length && !filters.sn.some((f: string) => sn.includes(f.toUpperCase()))) return false;
    if (filters.task.length && !filters.task.some((f: string) => (r.taskNumber ?? '').toUpperCase().includes(f.toUpperCase()))) return false;
    return true;
  });

  // Totals — reported up to header row via onTotals callback
  const totalStd  = filtered.reduce((s, r) => s + (!r.rework && r.totalHours ? parseFloat(r.totalHours) : 0), 0);
  const totalRwk  = filtered.reduce((s, r) => s + (r.rework  && r.totalHours ? parseFloat(r.totalHours) : 0), 0);
  const totalAll  = totalStd + totalRwk;

  React.useEffect(() => {
    if (loading) return;
    if (onTotals) onTotals(filtered.length > 0 && totalAll > 0 ? { std: totalStd, rwk: totalRwk, all: totalAll, count: filtered.length } : null);
  }, [loading, filtered.length, totalStd, totalRwk, totalAll, onTotals]);

  if (loading) return <LoadingRow />;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <ReportTable
        columns={['Log ID', 'Name', 'Stamp #', 'Aircraft S/N', 'Task #', 'WO #', 'Rev', 'NCR #', 'Rework', 'Date/Time In', 'Date/Time Out', 'Total Hrs', 'Status', 'QA Status']}
        empty={filtered.length === 0}>
        {filtered.map((row, ri) => {
          const dtIn = row.dateTimeIn ?
          (/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeIn) ? new Date(row.dateTimeIn) : new Date(row.dateTimeIn.replace(' ', 'T') + 'Z')).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }) :
          '—';
          const dtOut = row.dateTimeOut ?
          (/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeOut) ? new Date(row.dateTimeOut) : new Date(row.dateTimeOut.replace(' ', 'T') + 'Z')).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }) :
          '—';
          return (
            <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
              <RowNum n={ri} />
              <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.logId}</TCell>
              <TCell>{row.name}</TCell>
              <TCell color="hsl(var(--muted-foreground))">{row.stampNumber}</TCell>
              <TCell>{row.aircraftNumber}</TCell>
              <TCell color="hsl(var(--muted-foreground))">{row.taskNumber}</TCell>
              <TCell color="hsl(var(--muted-foreground))">{row.workOrder ?? '—'}</TCell>
              <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.taskRevLevel ?? '—'}</TCell>
              <TCell color="hsl(var(--muted-foreground))">{row.ncrNumber ?? '—'}</TCell>
              <TCell color={row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.4)'} bold>{row.rework ? 'Yes' : '—'}</TCell>
              <TCell>{dtIn}</TCell>
              <TCell>{dtOut}</TCell>
              <TCell>{row.totalHours ? `${row.totalHours}h` : '—'}</TCell>
              <TCell color={statusColor(row.status)} bold>{row.status}</TCell>
              <TCell color={row.qaStatus === 'APPROVED' ? 'hsl(var(--portal-status-green))' : row.qaStatus === 'PENDING_QA' ? 'hsl(var(--portal-status-amber))' : undefined}>{row.qaStatus ?? '—'}</TCell>
            </tr>);
        })}
      </ReportTable>

    </div>);

}


interface IndirectHoursRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  category: string;
  dateTimeIn: string | null;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
}

export function WoTimesheetReport({ period }: {filters: FilterState;period: PeriodId;}) {
  const params = new URLSearchParams({ period });
  const { data, loading } = useReportData<IndirectHoursRow[]>(`/api/indirect-hours?${params}`, [period]);
  const rows = data ?? [];

  // Build category summary — only completed rows with actual hours
  const completedRows = rows.filter(r => r.totalHours && parseFloat(r.totalHours) > 0);
  const categoryMap = new Map<string, { hours: number; sessions: number }>();
  for (const r of completedRows) {
    const h = parseFloat(r.totalHours!);
    const existing = categoryMap.get(r.category) ?? { hours: 0, sessions: 0 };
    categoryMap.set(r.category, { hours: existing.hours + h, sessions: existing.sessions + 1 });
  }
  const categoryTotals = Array.from(categoryMap.entries())
    .map(([cat, v]) => ({ cat, ...v }))
    .sort((a, b) => b.hours - a.hours);
  const grandTotal = categoryTotals.reduce((s, c) => s + c.hours, 0);

  if (loading) return <LoadingRow />;

  return (
    <div className="flex flex-col">
      {/* ── Category breakdown summary ── */}
      {categoryTotals.length > 0 && (
        <div className="px-4 pt-4 pb-3 flex flex-col gap-2 border-b" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.15)' }}>
          <span className="text-[9px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-amber))' }}>
            Hours by Activity — {grandTotal.toFixed(2)}h total
          </span>
          <div className="flex flex-col gap-1.5">
            {categoryTotals.map(({ cat, hours, sessions }) => {
              const pct = grandTotal > 0 ? (hours / grandTotal) * 100 : 0;
              return (
                <div key={cat} className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{cat}</span>
                    <span className="text-[10px] font-mono tabular-nums" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                      {hours.toFixed(2)}h &nbsp;
                      <span style={{ color: 'hsl(var(--muted-foreground))' }}>({sessions} session{sessions !== 1 ? 's' : ''})</span>
                    </span>
                  </div>
                  {/* Progress bar */}
                  <div className="h-1 rounded-full overflow-hidden" style={{ background: 'hsl(var(--portal-status-amber) / 0.12)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct.toFixed(1)}%`, background: 'hsl(var(--portal-status-amber))' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Detail log table ── */}
      <ReportTable
        columns={['Name', 'Stamp #', 'Category', 'Date/Time In', 'Date/Time Out', 'Total Hrs', 'Status']}
        empty={rows.length === 0}>
        {rows.map((row, ri) => {
          const dtIn = row.dateTimeIn
            ? (/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeIn) ? new Date(row.dateTimeIn) : new Date(row.dateTimeIn.replace(' ', 'T') + 'Z')).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true })
            : '—';
          const dtOut = row.dateTimeOut
            ? (/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeOut) ? new Date(row.dateTimeOut) : new Date(row.dateTimeOut.replace(' ', 'T') + 'Z')).toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true })
            : '—';
          const hoursVal = row.totalHours ? parseFloat(row.totalHours) : 0;
          const hoursDisplay = hoursVal > 0 ? `${hoursVal.toFixed(2)}h` : '—';
          return (
            <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
              <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
              <TCell>{row.name}</TCell>
              <TCell>{row.stampNumber}</TCell>
              <TCell color="hsl(var(--portal-status-amber))" bold>{row.category}</TCell>
              <TCell>{dtIn}</TCell>
              <TCell>{dtOut}</TCell>
              <TCell>{hoursDisplay}</TCell>
              <TCell color={statusColor(row.status)} bold>{row.status}</TCell>
            </tr>
          );
        })}
      </ReportTable>
    </div>
  );
}

interface WoPivotRow {
  aircraftNumber: string;
  workOrder: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

export function ActualHoursReport({ filters, period }: {filters: FilterState;period: PeriodId;}) {
  const [tab, setTab] = useState<'task' | 'wo'>('task');
  const params = new URLSearchParams({ period });
  if (filters.line) params.set('line', filters.line);
  const { data: taskData, loading: loadingTask } = useReportData<PivotData>(`/api/timesheet/pivot?${params}`, [period, filters.line]);
  const { data: woData, loading: loadingWo } = useReportData<{rows: WoPivotRow[];totals: {hoursNo: number;hoursYes: number;grandTotal: number;};}>(`/api/timesheet/pivot-wo?${params}`, [period, filters.line]);
  // Server scopes rows to the selected product line via the aircraft registry
  // subquery — no client-side S/N allowlist needed.
  const loading = (loadingTask && !taskData) || (loadingWo && !woData);

  if (loading) return <LoadingRow />;

  const normSn = (raw: string) => {
    const upper = raw.toUpperCase().trim();
    return upper.startsWith('S/N ') ? upper.slice(4).trim() : upper;
  };

  // ── Task Actuals ─────────────────────────────────────────────────────────────
  const filteredTask = (taskData?.rows ?? []).filter((r) => {
    const sn = normSn(r.aircraftNumber ?? '');
    if (!sn || sn === '—') return false;
    if (filters.sn.length && !filters.sn.includes(sn)) return false;
    if (filters.task.length && !filters.task.includes((r.taskNumber ?? '').toUpperCase())) return false;
    return true;
  });
  const taskTotals = filteredTask.reduce(
    (acc, r) => ({ hoursNo: acc.hoursNo + r.hoursNo, hoursYes: acc.hoursYes + r.hoursYes, grandTotal: acc.grandTotal + r.grandTotal }),
    { hoursNo: 0, hoursYes: 0, grandTotal: 0 }
  );

  // ── WO Actuals ───────────────────────────────────────────────────────────────
  const filteredWo = (woData?.rows ?? []).filter((r) => {
    const sn = normSn(r.aircraftNumber ?? '');
    if (!sn || sn === '—') return false;
    if (filters.sn.length && !filters.sn.includes(sn)) return false;
    if (filters.wo.length && !filters.wo.includes((r.workOrder ?? '').toUpperCase())) return false;
    return true;
  });
  const woTotals = filteredWo.reduce(
    (acc, r) => ({ hoursNo: acc.hoursNo + r.hoursNo, hoursYes: acc.hoursYes + r.hoursYes, grandTotal: acc.grandTotal + r.grandTotal }),
    { hoursNo: 0, hoursYes: 0, grandTotal: 0 }
  );

  const thStyle = { background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' };
  const thSubStyle = { background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)' };
  const btnBase = 'px-4 py-1.5 text-[10px] font-mono font-semibold tracking-widest uppercase rounded transition-colors';

  return (
    <div className="w-full space-y-3">
      {/* Tab toggle */}
      <div className="flex gap-2">
        <button
          type="button"
          className={btnBase}
          style={tab === 'task' ?
          { background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' } :
          { background: 'hsl(var(--card))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
          onClick={() => setTab('task')}>
          
          Task Actuals
        </button>
        <button
          type="button"
          className={btnBase}
          style={tab === 'wo' ?
          { background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' } :
          { background: 'hsl(var(--card))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
          onClick={() => setTab('wo')}>
          
          WO Actuals
        </button>
      </div>

      {/* Task Actuals table */}
      {tab === 'task' &&
      <div className="w-full" style={{ userSelect: 'none' }}>
          <div className="overflow-y-auto" style={{ maxHeight: '420px' }}>
          <table className="w-full text-[11px] font-mono border-collapse">
            <thead>
              <tr>
                <th className="sticky top-0 left-0 z-20 w-8 px-2 py-2 border-r border-b select-none" style={thStyle} />
                <th className="sticky top-0 z-10 px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>S/N</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>Task #</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle, color: 'hsl(var(--portal-status-green))' }}>Standard</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle, color: 'hsl(var(--portal-status-amber))' }}>Rework</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>Grand Total</th>
              </tr>
              <tr>
                <th className="sticky top-[37px] left-0 z-20 w-8 px-2 py-1 border-r border-b select-none" style={thSubStyle} />
                <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
                <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
                <th className="sticky top-[37px] z-10 px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thSubStyle, color: 'hsl(var(--portal-status-green))' }}>hrs</th>
                <th className="sticky top-[37px] z-10 px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thSubStyle, color: 'hsl(var(--portal-status-amber))' }}>hrs</th>
                <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
              </tr>
              <tr>
                <th className="sticky top-[61px] left-0 z-20 w-8 px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)' }} />
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b select-none text-left font-bold tracking-[0.08em] uppercase text-[10px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }} colSpan={2}>Total</th>
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-green))' }}>{taskTotals.hoursNo > 0 ? taskTotals.hoursNo.toFixed(2) : '—'}</th>
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>{taskTotals.hoursYes > 0 ? taskTotals.hoursYes.toFixed(2) : '—'}</th>
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--foreground))' }}>{taskTotals.grandTotal.toFixed(2)}</th>
              </tr>
            </thead>
            <tbody>
              {filteredTask.length === 0 ?
            <tr><td colSpan={6} className="px-4 py-10 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
                  {taskData === null ? 'No completed timesheet records yet.' : 'No records match the active filters.'}
                </td></tr> :

            <>
                  {filteredTask.map((row, ri) =>
              <tr key={`${row.aircraftNumber}-${row.taskNumber}`} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                      <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-medium" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.taskNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.hoursNo > 0 ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground) / 0.35)' }}>{row.hoursNo > 0 ? row.hoursNo.toFixed(2) : '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.hoursYes > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.35)' }}>{row.hoursYes > 0 ? row.hoursYes.toFixed(2) : '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.grandTotal.toFixed(2)}</td>
                    </tr>
              )}
                </>
            }
            </tbody>
          </table>
          </div>
        </div>
      }

      {/* WO Actuals table */}
      {tab === 'wo' &&
      <div className="w-full" style={{ userSelect: 'none' }}>
          <div className="overflow-y-auto" style={{ maxHeight: '420px' }}>
          <table className="w-full text-[11px] font-mono border-collapse">
            <thead>
              <tr>
                <th className="sticky top-0 left-0 z-20 w-8 px-2 py-2 border-r border-b select-none" style={thStyle} />
                <th className="sticky top-0 z-10 px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>S/N</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>Work Order #</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle, color: 'hsl(var(--portal-status-green))' }}>Standard</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle, color: 'hsl(var(--portal-status-amber))' }}>Rework</th>
                <th className="sticky top-0 z-10 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>Grand Total</th>
              </tr>
              <tr>
                <th className="sticky top-[37px] left-0 z-20 w-8 px-2 py-1 border-r border-b select-none" style={thSubStyle} />
                <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
                <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
                <th className="sticky top-[37px] z-10 px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thSubStyle, color: 'hsl(var(--portal-status-green))' }}>hrs</th>
                <th className="sticky top-[37px] z-10 px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thSubStyle, color: 'hsl(var(--portal-status-amber))' }}>hrs</th>
                <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
              </tr>
              <tr>
                <th className="sticky top-[61px] left-0 z-20 w-8 px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)' }} />
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b select-none text-left font-bold tracking-[0.08em] uppercase text-[10px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }} colSpan={2}>Total</th>
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-green))' }}>{woTotals.hoursNo > 0 ? woTotals.hoursNo.toFixed(2) : '—'}</th>
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>{woTotals.hoursYes > 0 ? woTotals.hoursYes.toFixed(2) : '—'}</th>
                <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--foreground))' }}>{woTotals.grandTotal.toFixed(2)}</th>
              </tr>
            </thead>
            <tbody>
              {filteredWo.length === 0 ?
            <tr><td colSpan={6} className="px-4 py-10 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
                  {woData === null ? 'No completed WO timesheet records yet.' : 'No records match the active filters.'}
                </td></tr> :

            <>
                  {filteredWo.map((row, ri) =>
              <tr key={`${row.aircraftNumber}-${row.workOrder}`} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                      <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-medium" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.workOrder}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.hoursNo > 0 ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground) / 0.35)' }}>{row.hoursNo > 0 ? row.hoursNo.toFixed(2) : '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.hoursYes > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.35)' }}>{row.hoursYes > 0 ? row.hoursYes.toFixed(2) : '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.grandTotal.toFixed(2)}</td>
                    </tr>
              )}
                </>
            }
            </tbody>
          </table>
          </div>
        </div>
      }
    </div>);

}

// ─── WO Tracker Hours Report ─────────────────────────────────────────────────

// Module-level ref so the Print button in the panel header can read the latest data
// without prop-drilling through the report switch.
const woTrackerPrintRef = { data: null as WoTrackerPivotData | null, period: 'all-time' };

type WoTrackerPivotResponse = WoTrackerPivotData;

/** Format decimal hours as H:MM:SS */
function fmtHms(h: number): string {
  const totalSec = Math.round(h * 3600);
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor(totalSec % 3600 / 60);
  const ss = totalSec % 60;
  return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function WoTrackerHoursReport({ filters, period, refreshKey = 0 }: {filters: FilterState;period: PeriodId;refreshKey?: number;}) {
  // Derive woType from the product line filter:
  //   'MRO'        → woType=mro  (show only MRO work orders)
  //   any PL name  → woType=task (show only MFG/task work orders)
  //   empty        → woType=all  (show everything)
  const woType = filters.line === 'MRO' ? 'mro' : filters.line ? 'task' : 'all';
  const params = new URLSearchParams({ period, woType });
  const { data, loading } = useReportData<WoTrackerPivotResponse>(`/api/wo-tracker/pivot?${params}`, [period, refreshKey, filters.line]);

  // Keep the module-level ref up to date so the Print button can access it
  useEffect(() => {
    if (data) {
      woTrackerPrintRef.data = data;
      woTrackerPrintRef.period = period;
    }
  }, [data, period]);

  if (loading) return <LoadingRow />;

  const filteredWos = (data?.wos ?? []).filter((w) => {
    if (filters.wo.length && !filters.wo.some(f => f.toUpperCase() === (w.workOrderNumber ?? '').toUpperCase())) return false;
    return true;
  });

  const grandNo = filteredWos.reduce((s, w) => s + w.subtotalNo, 0);
  const grandYes = filteredWos.reduce((s, w) => s + w.subtotalYes, 0);
  const grand = grandNo + grandYes;

  const thStyle = { background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' };
  const thSubStyle = { background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)' };

  return (
    <div className="w-full" style={{ userSelect: 'none' }}>
      <table className="w-full text-[11px] font-mono border-collapse table-fixed">
        <thead>
          <tr>
            <th className="sticky top-0 left-0 z-20 w-8 px-2 py-2 border-r border-b select-none" style={thStyle} />
            <th className="sticky top-0 z-10 w-32 px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>Work Order #</th>
            <th className="sticky top-0 z-10 w-20 px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>Step #</th>
            <th className="sticky top-0 z-10 w-28 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle, color: 'hsl(var(--portal-status-green))' }}>Standard</th>
            <th className="sticky top-0 z-10 w-28 px-3 py-2 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle, color: 'hsl(var(--portal-status-amber))' }}>Rework</th>
            <th className="sticky top-0 z-10 w-28 px-3 py-2 pr-5 text-right font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thStyle }}>Grand Total</th>
          </tr>
          <tr>
            <th className="sticky top-[37px] left-0 z-20 w-8 px-2 py-1 border-r border-b select-none" style={thSubStyle} />
            <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
            <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
            <th className="sticky top-[37px] z-10 px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thSubStyle, color: 'hsl(var(--portal-status-green))' }}>hrs</th>
            <th className="sticky top-[37px] z-10 px-3 py-1 text-center font-medium tracking-[0.06em] uppercase whitespace-nowrap border-r border-b select-none" style={{ ...thSubStyle, color: 'hsl(var(--portal-status-amber))' }}>hrs</th>
            <th className="sticky top-[37px] z-10 px-3 py-1 border-r border-b select-none" style={thSubStyle} />
          </tr>
          <tr>
            <th className="sticky top-[61px] left-0 z-20 w-8 px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)' }} />
            <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b select-none text-left font-bold tracking-[0.08em] uppercase text-[10px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }} colSpan={2}>Total</th>
            <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-green))' }}>{fmtHms(grandNo)}</th>
            <th className="sticky top-[61px] z-10 px-3 py-1.5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>{grandYes > 0 ? fmtHms(grandYes) : '—'}</th>
            <th className="sticky top-[61px] z-10 px-3 py-1.5 pr-5 border-r border-b text-right tabular-nums font-bold text-[11px]" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--foreground))' }}>{fmtHms(grand)}</th>
          </tr>
        </thead>
        <tbody>
          {filteredWos.length === 0 ?
          <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.45)' }}>
                {data === null ? 'No WO tracker records yet.' : 'No records match the active filters.'}
              </td>
            </tr> :

          <>
              {filteredWos.map((wo) =>
            <React.Fragment key={wo.workOrderNumber}>
                  {/* Step rows */}
                  {wo.steps.map((step, si) =>
              <tr key={`${wo.workOrderNumber}-${step.stepNumber}`} style={{ background: si % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                      <td className="sticky left-0 z-10 text-center px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }} />
                      <td className="w-32 px-3 py-1.5 border-r border-b whitespace-nowrap font-medium" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{step.workOrderNumber}</td>
                      <td className="w-20 px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{step.stepNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: step.hoursNo > 0 ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground) / 0.35)' }}>{step.hoursNo > 0 ? fmtHms(step.hoursNo) : '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right tabular-nums" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: step.hoursYes > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.35)' }}>{step.hoursYes > 0 ? fmtHms(step.hoursYes) : '—'}</td>
                      <td className="px-3 py-1.5 pr-5 border-r border-b whitespace-nowrap text-right tabular-nums font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{fmtHms(step.grandTotal)}</td>
                    </tr>
              )}
                  {/* WO subtotal row */}
                  <tr style={{ background: 'hsl(var(--primary) / 0.04)' }}>
                    <td className="sticky left-0 z-10 px-2 py-1.5 border-r border-b select-none" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.15)' }} />
                    <td colSpan={2} className="w-52 px-3 py-1.5 border-r border-b font-bold tracking-[0.07em] uppercase" style={{ borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>{wo.workOrderNumber} Total</td>
                    <td className="px-3 py-1.5 border-r border-b text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-green))' }}>{wo.subtotalNo > 0 ? fmtHms(wo.subtotalNo) : '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>{wo.subtotalYes > 0 ? fmtHms(wo.subtotalYes) : '—'}</td>
                    <td className="px-3 py-1.5 pr-5 border-r border-b text-right tabular-nums font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--foreground))' }}>{fmtHms(wo.subtotal)}</td>
                  </tr>
                </React.Fragment>
            )}

            </>
          }
        </tbody>
      </table>
    </div>);

}

export function QaTaskApprovalsReport({ filters, period }: {filters: FilterState;period: PeriodId;}) {
  const params = new URLSearchParams({ period });
  if (filters.sn.length)   params.set('sn',   filters.sn.join(','));
  if (filters.task.length) params.set('task',  filters.task.join(','));
  if (filters.wo.length)   params.set('wo',    filters.wo.join(','));
  if (filters.line)        params.set('line',  filters.line);
  const { data, loading } = useReportData<QaTaskApprovalRow[]>(`/api/reports/qa-task-approvals?${params}`, [period, filters.sn.join(','), filters.task.join(','), filters.wo.join(','), filters.line]);
  const rows = data ?? [];

  if (loading) return <LoadingRow />;

  return (
    <ReportTable
      columns={['Name', 'Stamp #', 'S/N', 'Task #', 'WO #', 'NCR #', 'Status', 'Date/Time']}
      empty={rows.length === 0}>
      
      {rows.map((row, ri) =>
      <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
          <RowNum n={ri} />
          <TCell>{row.name}</TCell>
          <TCell>{row.stampNumber}</TCell>
          <TCell>{row.aircraftNumber ?? '—'}</TCell>
          <TCell>{row.taskNumber ?? '—'}</TCell>
          <TCell color="hsl(var(--primary))">{row.workOrderNumber ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.5)">{row.ncrNumber ?? '—'}</TCell>
          <TCell color={statusColor(row.status)} bold>{row.status}</TCell>
          <TCell>{fmtDt(row.dateTime)}</TCell>
        </tr>
      )}
    </ReportTable>);

}

export function QaNcrReport({ filters, period }: {filters: FilterState;period: PeriodId;}) {
  const params = new URLSearchParams({ period });
  if (filters.sn.length)   params.set('sn',   filters.sn.join(','));
  if (filters.task.length) params.set('task',  filters.task.join(','));
  if (filters.wo.length)   params.set('wo',    filters.wo.join(','));
  if (filters.line)        params.set('line',  filters.line);
  const { data, loading } = useReportData<QaNcrRow[]>(`/api/reports/qa-ncr?${params}`, [period, filters.sn.join(','), filters.task.join(','), filters.wo.join(','), filters.line]);
  const rows = data ?? [];

  if (loading) return <LoadingRow />;

  return (
    <ReportTable
      columns={['NCR #', 'Aircraft S/N', 'Task #', 'WO #', 'Initiated By', 'NC Type', 'Severity', 'Disposition', 'Step / Status', 'Supersedes', 'Superseded By', 'Created']}
      empty={rows.length === 0}>
      
      {rows.map((row, ri) => {
        const isOpen = (row.ncrStatus ?? '').toUpperCase() !== 'CLOSED';
        return (
        <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
          <RowNum n={ri} />
          <TCell color="hsl(var(--primary))">{row.ncrNumber}</TCell>
          <TCell>{row.aircraftNumber}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.taskNumber}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.workOrder ?? '—'}</TCell>
          <TCell>{row.initiatedBy ?? '—'}</TCell>
          <TCell>{row.ncType ?? '—'}</TCell>
          <TCell color={row.severity === 'Critical' ? 'hsl(var(--destructive))' : row.severity === 'Major' ? 'hsl(var(--warning))' : undefined}>{row.severity ?? '—'}</TCell>
          <TCell>{row.disposition ?? '—'}</TCell>
          <TCell color={isOpen ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--portal-status-green))'}>{row.stepStatus ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.supersedes ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.supersededBy ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.createdAt ? fmtDt(row.createdAt) : '—'}</TCell>
        </tr>
        );
      })}
    </ReportTable>);

}

export function QaWoReport({ filters, period }: { filters: FilterState; period: PeriodId }) {
  const params = new URLSearchParams({ period });
  if (filters.wo.length) params.set('wo', filters.wo.join(','));
  const { data, loading } = useReportData<QaWoRow[]>(`/api/reports/qa-wo?${params}`, [period, filters.wo.join(',')]);
  const rows = data ?? [];

  if (loading) return <LoadingRow />;

  // Group rows by WO number for the grouped header display
  const groups: { wo: string; rows: QaWoRow[] }[] = [];
  for (const row of rows) {
    const wo = row.workOrderNumber ?? '—';
    const last = groups[groups.length - 1];
    if (last && last.wo === wo) {
      last.rows.push(row);
    } else {
      groups.push({ wo, rows: [row] });
    }
  }

  let globalIdx = 0;

  return (
    <ReportTable
      columns={['Insp ID', 'Inspector', 'Stamp #', 'Work Order #', 'Step #', 'S/N', 'Task #', 'Result', 'NCR?', 'Date/Time']}
      empty={rows.length === 0}>
      {groups.map((group) => (
        <>
          {/* WO group header row */}
          <tr key={`hdr-${group.wo}`} style={{ background: 'hsl(var(--primary) / 0.08)' }}>
            <td
              colSpan={11}
              style={{
                padding: '4px 10px',
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.05em',
                color: 'hsl(var(--primary))',
                borderBottom: '1px solid hsl(var(--border))',
              }}>
              {group.wo} — {group.rows.length} inspection{group.rows.length !== 1 ? 's' : ''}
            </td>
          </tr>
          {group.rows.map((row) => {
            const ri = globalIdx++;
            return (
              <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                <RowNum n={ri} />
                <TCell color="hsl(var(--muted-foreground))">{row.inspectionId}</TCell>
                <TCell>{row.inspectorName}</TCell>
                <TCell>{row.inspectorStamp}</TCell>
                <TCell>{row.workOrderNumber ?? '—'}</TCell>
                <TCell>{row.stepNumber ?? '—'}</TCell>
                <TCell>{row.aircraftSN ?? '—'}</TCell>
                <TCell>{row.taskNumber ?? '—'}</TCell>
                <TCell color={statusColor(row.result)} bold>{row.result}</TCell>
                <TCell color={row.ncrRequired ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.4)'}>
                  {row.ncrRequired ? (row.ncrType ?? 'YES') : '—'}
                </TCell>
                <TCell>{fmtDt(row.createdAt)}</TCell>
              </tr>
            );
          })}
        </>
      ))}
    </ReportTable>
  );
}

export function NcrLogReport({ filters, period }: {filters: FilterState;period: PeriodId;}) {
  const params = new URLSearchParams({ period });
  if (filters.sn.length)   params.set('sn',   filters.sn.join(','));
  if (filters.task.length) params.set('task',  filters.task.join(','));
  if (filters.wo.length)   params.set('wo',    filters.wo.join(','));
  if (filters.line)        params.set('line',  filters.line);
  const { data, loading } = useReportData<NcrLogRow[]>(`/api/reports/ncr-log?${params}`, [period, filters.sn.join(','), filters.task.join(','), filters.wo.join(','), filters.line]);
  const rows = data ?? [];

  if (loading) return <LoadingRow />;

  return (
    <ReportTable
      columns={['NCR #', 'Aircraft S/N', 'Task #', 'WO #', 'Initiated By', 'NC Type', 'Severity', 'Disposition', 'Step / Status', 'Supersedes', 'Superseded By', 'Created']}
      empty={rows.length === 0}>
      
      {rows.map((row, ri) => {
        const isOpen = (row.ncrStatus ?? '').toUpperCase() !== 'CLOSED';
        return (
        <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
          <RowNum n={ri} />
          <TCell color="hsl(var(--primary))">{row.ncrNumber ?? '—'}</TCell>
          <TCell>{row.aircraftNumber}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.taskNumber}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.workOrder ?? '—'}</TCell>
          <TCell>{row.initiatedBy ?? '—'}</TCell>
          <TCell>{row.ncType ?? '—'}</TCell>
          <TCell color={row.severity === 'Critical' ? 'hsl(var(--destructive))' : row.severity === 'Major' ? 'hsl(var(--warning))' : undefined}>{row.severity ?? '—'}</TCell>
          <TCell>{row.disposition ?? '—'}</TCell>
          <TCell color={isOpen ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--portal-status-green))'}>{row.stepStatus ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.supersedes ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.supersededBy ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.createdAt ? fmtDt(row.createdAt) : '—'}</TCell>
        </tr>
        );
      })}
    </ReportTable>);

}


// ─── NCR Process Dashboard ────────────────────────────────────────────────────

interface NcrDashboardRow {
  id: number;
  ncrNumber: string | null;
  aircraftSN: string | null;
  taskNumber: string;
  workOrder: string | null;
  initiatedBy: string | null;
  ncType: string | null;
  severity: string | null;
  disposition: string | null;
  dispositionNotes: string | null;
  ncDescription: string | null;
  correctiveAction: string | null;
  stepStatus: string;
  ncrStatus: string | null;
  currentStep: number;
  stepsSigned: number;
  supersedes: string | null;
  supersededBy: string | null;
  createdAt: string | null;
}

interface NcrDashboardData {
  kpis: { total: number; open: number; closed: number; critical: number; avgDaysOpen: number };
  stepDistribution: { step: string; count: number }[];
  severityCounts: Record<string, number>;
  rows: NcrDashboardRow[];
  uniqueSns: string[];
  uniqueStatuses: string[];
}

const STEP_COLORS = [
  'hsl(var(--destructive))',
  'hsl(var(--warning))',
  'hsl(var(--role-mrb))',
  'hsl(var(--primary))',
  'hsl(var(--portal-status-green))',
  'hsl(var(--secondary))',
];

const STEP_SUBLABELS: Record<number, string> = {
  1: 'Non-Conformance Logged',
  2: 'Mfg Engineer Investigation',
  3: 'MRB Review & Action',
  4: 'Corrective Action & Plan',
  5: 'Rework & Physical Repair',
  6: 'QA Final Approval',
};

const SEVERITY_BADGE: Record<string, { bg: string; text: string }> = {
  Critical: { bg: 'hsl(var(--destructive) / 0.15)', text: 'hsl(var(--destructive))' },
  Major:    { bg: 'hsl(var(--warning) / 0.15)',     text: 'hsl(var(--warning))' },
  Minor:    { bg: 'hsl(var(--portal-status-green) / 0.15)', text: 'hsl(var(--portal-status-green))' },
};

function QaDonut({ pct }: { pct: number }) {
  const r = 32, cx = 40, cy = 40;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <svg width="80" height="80" viewBox="0 0 80 80">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="hsl(var(--background))" strokeWidth="10" />
      <circle cx={cx} cy={cy} r={r} fill="none"
        stroke="hsl(var(--portal-status-green))"
        strokeWidth="10"
        strokeDasharray={`${dash} ${circ - dash}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`} />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fontWeight="bold"
        fill="hsl(var(--portal-status-green))" fontFamily="monospace">{pct}%</text>
      <text x={cx} y={cy + 9} textAnchor="middle" fontSize="6"
        fill="hsl(var(--muted-foreground))" fontFamily="monospace">APPROVED</text>
    </svg>
  );
}

const NCR_PERIODS = [
  { id: 'daily',       label: 'Today' },
  { id: 'last7',       label: 'Last 7d' },
  { id: 'weekly',      label: 'This Week' },
  { id: 'cum-monthly', label: 'Cum Monthly' },
  { id: 'cum-yearly',  label: 'Cum Yearly' },
  { id: '',            label: 'All Time' },
] as const;

export function NcrProcessDashboard({ onBack }: { onBack?: () => void } = {}) {
  const [activeTab, setActiveTab]   = React.useState<'analytics' | 'canvas' | 'grid'>('analytics');
  const [period, setPeriod]         = React.useState<string>('cum-monthly');
  const [snFilter, setSnFilter]     = React.useState('');
  const [stepFilter, setStepFilter]       = React.useState('');
  const [sevFilter, setSevFilter]         = React.useState('');
  const [statusFilter, setStatusFilter]   = React.useState('');
  const [searchText, setSearchText] = React.useState('');
  const [lastUpdated, setLastUpdated] = React.useState<Date | null>(null);

  const params = new URLSearchParams();
  if (period)   params.set('period', period);
  if (snFilter) params.set('sn', snFilter);

  const { data, loading, refresh: _refresh } = useReportData<NcrDashboardData>(
    `/api/reports/ncr-dashboard?${params}`,
    [period, snFilter],
  );
  const refresh = React.useCallback(() => { _refresh(); setLastUpdated(new Date()); }, [_refresh]);
  // Set lastUpdated when data first arrives
  React.useEffect(() => { if (data) setLastUpdated(new Date()); }, [data]);

  const kpis      = data?.kpis ?? { total: 0, open: 0, closed: 0, critical: 0, avgDaysOpen: 0 };
  const uniqueSns      = data?.uniqueSns ?? [];
  const uniqueStatuses = data?.uniqueStatuses ?? [];
  const allRows        = data?.rows ?? [];

  const rows = allRows.filter((r) => {
    if (stepFilter   && r.stepStatus !== stepFilter) return false;
    if (sevFilter    && (r.severity ?? 'Unknown') !== sevFilter) return false;
    if (statusFilter && (r.ncrStatus ?? 'OPEN').toUpperCase() !== statusFilter.toUpperCase()) return false;

    if (searchText) {
      const q = searchText.toLowerCase();
      const hay = [r.ncrNumber, r.taskNumber, r.workOrder, r.ncDescription, r.ncType, r.aircraftSN]
        .map((v) => (v ?? '').toLowerCase()).join(' ');
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const uniqueSteps = [...new Set(allRows.map((r) => r.stepStatus))].sort();
  const uniqueSevs  = [...new Set(allRows.map((r) => r.severity ?? 'Unknown'))].sort();
  const snByCount   = uniqueSns.map((sn) => ({
    sn,
    count: allRows.filter((r) => (r.aircraftSN ?? '').replace('S/N ', '').trim() === sn).length,
  })).sort((a, b) => b.count - a.count);
  const maxSnCount  = snByCount.reduce((m, s) => Math.max(m, s.count), 0);

  const qaApproved   = allRows.filter((r) => (r.ncrStatus ?? '').toUpperCase() === 'CLOSED').length;
  const qaInProgress = allRows.length - qaApproved;
  const qaPct        = allRows.length > 0 ? Math.round((qaApproved / allRows.length) * 100) : 0;
  const totalRows    = allRows.length;

  const clearAll  = () => { setSnFilter(''); setStepFilter(''); setSevFilter(''); setStatusFilter(''); setSearchText(''); setPeriod('cum-monthly'); };
  const hasFilter = !!(snFilter || stepFilter || sevFilter || statusFilter || searchText || period !== 'cum-monthly');

  if (loading) return <LoadingRow />;




  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* ── Header — matches Timesheet Dashboard layout ── */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <div className="flex items-center gap-2">
          {onBack && (
            <>
              <button type="button" onClick={onBack}
                className="text-[9px] font-mono transition-colors hover:opacity-70"
                style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', cursor: 'pointer' }}>
                ← Workspace
              </button>
              <span style={{ color: 'hsl(var(--border))', opacity: 0.4 }}>|</span>
            </>
          )}
          <span className="text-[13px] font-bold" style={{ color: 'hsl(var(--foreground))' }}>NCR Process Dashboard</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded"
            style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
            {allRows.length} Reports
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>
            ● Live Sync{lastUpdated ? ` · ${lastUpdated.toLocaleTimeString()}` : ''}
          </span>
          <button type="button" onClick={refresh}
            className="flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded transition-colors"
            style={{ background: 'hsl(var(--card))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
            <RefreshCw size={11} />
            Refresh
          </button>
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div className="flex items-center px-4 pt-2 pb-2 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
        <div className="flex items-center rounded-md overflow-hidden"
          style={{ border: '1px solid hsl(var(--primary) / 0.25)', background: 'hsl(var(--card))' }}>
          {([
            { id: 'analytics', label: 'Analytics & Canvas', Icon: BarChart2 },
            { id: 'canvas',    label: 'Workflow Pipeline',  Icon: GitBranch },
            { id: 'grid',      label: 'Data Grid',          Icon: Grid3X3 },
          ] as const).map(({ id, label, Icon }, idx) => (
            <button key={id} type="button" onClick={() => setActiveTab(id)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold transition-colors"
              style={{
                background: activeTab === id ? 'hsl(var(--primary))' : 'transparent',
                color: activeTab === id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                borderRight: idx < 2 ? '1px solid hsl(var(--primary) / 0.2)' : 'none',
                letterSpacing: '0.01em',
              }}>
              <Icon size={12} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Filter bar ── */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--primary) / 0.08)', background: 'hsl(var(--card) / 0.4)' }}>
        {/* Period pills */}
        <div className="flex items-center gap-1 flex-wrap">
          {NCR_PERIODS.map((p) => (
            <button key={p.id} type="button" onClick={() => setPeriod(p.id)}
              className="text-[9px] font-mono px-2 py-1 rounded-sm transition-colors"
              style={{
                background: period === p.id ? 'hsl(var(--primary))' : 'hsl(var(--card))',
                color: period === p.id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                border: `1px solid ${period === p.id ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.2)'}`,
              }}>
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ width: 1, height: 16, background: 'hsl(var(--primary) / 0.2)' }} />
        <div className="relative flex items-center">
          <svg className="absolute left-2 w-3 h-3 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
          </svg>
          <input type="text" value={searchText} onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search NCR#, Task, Part, Description..."
            className="text-[9px] font-mono pl-6 pr-2 py-1 rounded-sm outline-none"
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))', width: '220px' }} />
        </div>

        <select value={snFilter} onChange={(e) => setSnFilter(e.target.value)}
          className="text-[9px] font-mono px-2 py-1 rounded-sm outline-none"
          style={{ background: snFilter ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--card))', color: snFilter ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          <option value="">All Aircraft ({uniqueSns.length})</option>
          {uniqueSns.map((sn) => <option key={sn} value={sn}>{sn}</option>)}
        </select>

        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="text-[9px] font-mono px-2 py-1 rounded-sm outline-none"
          style={{ background: statusFilter ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--card))', color: statusFilter ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          <option value="">NCR Status: All</option>
          {uniqueStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        <select value={sevFilter} onChange={(e) => setSevFilter(e.target.value)}
          className="text-[9px] font-mono px-2 py-1 rounded-sm outline-none"
          style={{ background: sevFilter ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--card))', color: sevFilter ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          <option value="">Severity: All</option>
          {uniqueSevs.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        <select value={stepFilter} onChange={(e) => setStepFilter(e.target.value)}
          className="text-[9px] font-mono px-2 py-1 rounded-sm outline-none"
          style={{ background: stepFilter ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--card))', color: stepFilter ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          <option value="">All Workflow Steps</option>
          {uniqueSteps.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>



        {hasFilter && (
          <button type="button" onClick={clearAll}
            className="text-[9px] font-mono px-2 py-1 rounded-sm"
            style={{ color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.4)' }}>
            Clear
          </button>
        )}
      </div>

      {/* ── KPI strip ── */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 px-4 py-2 shrink-0">
        {([
          { label: 'Total NCRs',         value: kpis.total,       sub: undefined,                                                                                       color: 'hsl(var(--primary))',            Icon: FileWarning },
          { label: 'QA Approved',        value: qaApproved,       sub: kpis.total > 0 ? `${Math.round((qaApproved / kpis.total) * 100)}% rate` : undefined,         color: 'hsl(var(--portal-status-green))', Icon: ShieldCheck },
          { label: 'In Progress',        value: kpis.open,        sub: kpis.total > 0 ? `${Math.round((kpis.open / kpis.total) * 100)}% of total` : undefined,      color: 'hsl(var(--warning))',            Icon: Timer },
          { label: 'Corrective Actions', value: kpis.critical,    sub: undefined,                                                                                       color: 'hsl(var(--role-mrb))',           Icon: ClipboardList },
          { label: 'Avg Days Open',      value: kpis.avgDaysOpen, sub: 'days',                                                                                          color: 'hsl(var(--muted-foreground))',   Icon: Clock },
        ] as { label: string; value: number; sub: string | undefined; color: string; Icon: React.ElementType }[]).map(({ label, value, sub, color, Icon }) => (
          <div key={label} className="flex flex-col gap-1 p-3 rounded-md"
            style={{ background: 'hsl(var(--card))', border: `1px solid ${color}22` }}>
            <div className="flex items-center gap-1.5">
              <Icon size={10} style={{ color }} />
              <span className="text-[8px] font-mono uppercase tracking-[0.15em] font-semibold"
                style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
            </div>
            <span className="text-[22px] font-bold leading-none" style={{ color }}>{value}</span>
            {sub && <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>}
          </div>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">

        {/* ANALYTICS */}
        {activeTab === 'analytics' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

              {/* Pipeline Bottleneck Chart — NCRs currently staged at each step */}
              <div className="md:col-span-2 p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold" style={{ color: 'hsl(var(--primary))' }}>Pipeline Bottleneck — NCRs Staged at Each Step</p>
                  <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Click any bar to filter</span>
                </div>
                <p className="text-[8px] font-mono mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>Open NCRs currently waiting at each stage. The longest bar is your bottleneck.</p>
                {totalRows === 0
                  ? <p className="text-[10px] font-mono py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No NCR data</p>
                  : (() => {
                      // Count open NCRs currently sitting at each step (not closed)
                      const openNcrs = allRows.filter((r) => (r.ncrStatus ?? '').toUpperCase() !== 'CLOSED');
                      const stepCounts = ([1,2,3,4,5,6] as const).map((stepNum) => ({
                        stepNum,
                        count: openNcrs.filter((r) => (r.currentStep ?? 1) === stepNum).length,
                      }));
                      const maxCount = Math.max(...stepCounts.map((s) => s.count), 1);
                      return (
                        <div className="flex flex-col gap-2.5">
                          {stepCounts.map(({ stepNum, count }) => {
                            const stepLabel = `Step ${stepNum}: ${['Initiate','Investigation','Disposition','Corrective Plan','Correction','QA Sign-Off'][stepNum - 1]}`;
                            // eslint-disable-next-line security/detect-object-injection
                            const sub = STEP_SUBLABELS[stepNum] ?? '';
                            const pct = Math.round((count / maxCount) * 100);
                            const isActive = stepFilter === stepLabel;
                            const isBottleneck = count === maxCount && count > 0;
                            const barColor = isBottleneck
                              ? 'hsl(var(--warning))'
                              : STEP_COLORS[(stepNum - 1) % STEP_COLORS.length];
                            return (
                              <button key={stepNum} type="button"
                                onClick={() => setStepFilter(isActive ? '' : stepLabel)}
                                className="flex items-center gap-2 w-full text-left"
                                style={{ opacity: stepFilter && !isActive ? 0.35 : 1 }}>
                                <div className="shrink-0 w-44">
                                  <span className="text-[8px] font-mono font-semibold block" style={{ color: 'hsl(var(--foreground))' }}>{stepLabel}</span>
                                  <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{sub}</span>
                                </div>
                                <div className="flex-1 h-5 rounded-sm overflow-hidden" style={{ background: 'hsl(var(--background))' }}>
                                  <div className="h-full rounded-sm transition-all duration-500"
                                    style={{ width: count === 0 ? '2px' : `${pct}%`, background: barColor }} />
                                </div>
                                <div className="flex items-center gap-1 shrink-0 w-24 justify-end">
                                  {isBottleneck && <span className="text-[7px] font-mono font-bold" style={{ color: 'hsl(var(--warning))' }}>▲ PEAK</span>}
                                  <span className="text-[8px] font-mono" style={{ color: barColor }}>
                                    {count} NCR{count !== 1 ? 's' : ''}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()
                }
              </div>

              {/* Right column */}
              <div className="flex flex-col gap-3">

                {/* By Aircraft S/N */}
                <div className="p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold" style={{ color: 'hsl(var(--primary))' }}>By Aircraft S/N</p>
                    <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Volume</span>
                  </div>
                  {snByCount.length === 0
                    ? <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>No data</p>
                    : (
                      <div className="flex flex-col gap-3">
                        {snByCount.map(({ sn, count }) => (
                          <button key={sn} type="button"
                            onClick={() => setSnFilter(snFilter === sn ? '' : sn)}
                            className="flex flex-col gap-1 w-full text-left"
                            style={{ opacity: snFilter && snFilter !== sn ? 0.35 : 1 }}>
                            <div className="flex items-center justify-between">
                              <span className="text-[9px] font-mono font-semibold" style={{ color: snFilter === sn ? 'hsl(var(--primary))' : 'hsl(var(--foreground))' }}>S/N {sn}</span>
                              <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                {count} NCR{count !== 1 ? 's' : ''} ({allRows.length > 0 ? Math.round((count / allRows.length) * 100) : 0}%)
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full overflow-hidden w-full" style={{ background: 'hsl(var(--background))' }}>
                              <div className="h-full rounded-full transition-all duration-500"
                                style={{ width: maxSnCount > 0 ? `${(count / maxSnCount) * 100}%` : '0%', background: 'hsl(var(--primary))' }} />
                            </div>
                          </button>
                        ))}
                      </div>
                    )
                  }
                </div>

                {/* QA Sign-Off donut */}
                <div className="p-3 rounded-md" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                  <p className="text-[9px] font-mono uppercase tracking-[0.2em] font-semibold mb-3" style={{ color: 'hsl(var(--portal-status-green))' }}>QA Sign-Off Status</p>
                  <div className="flex items-center gap-4">
                    <QaDonut pct={qaPct} />
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ background: 'hsl(var(--portal-status-green))' }} />
                        <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          Approved: <span style={{ color: 'hsl(var(--portal-status-green))' }}>{qaApproved}</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ background: 'hsl(var(--warning))' }} />
                        <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                          In Progress: <span style={{ color: 'hsl(var(--warning))' }}>{qaInProgress}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* NCR CANVAS */}
        {activeTab === 'canvas' && (
          <div>
            <p className="text-[9px] font-mono uppercase tracking-[0.2em] mb-3 pt-1" style={{ color: 'hsl(var(--primary))' }}>
              Active Non-Conformance Canvas ({rows.length})
            </p>
            {rows.length === 0
              ? <p className="text-[10px] font-mono py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No NCRs match the current filters.</p>
              : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {rows.map((row) => {
                    const isClosed = (row.ncrStatus ?? '').toUpperCase() === 'CLOSED';
                    const badge = SEVERITY_BADGE[row.severity ?? ''] ?? { bg: 'hsl(var(--muted) / 0.2)', text: 'hsl(var(--muted-foreground))' };
                    const stepPct = Math.round((row.stepsSigned / 6) * 100);
                    const sn = (row.aircraftSN ?? '').replace('S/N ', '').trim();
                    const shortId = row.ncrNumber?.replace(/^NCR-d{2}-/, '') ?? '—';
                    return (
                      <div key={row.id} className="flex flex-col gap-2 p-3 rounded-md"
                        style={{ background: 'hsl(var(--card))', border: `1px solid ${isClosed ? 'hsl(var(--portal-status-green) / 0.3)' : 'hsl(var(--primary) / 0.2)'}` }}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-sm"
                              style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
                              {shortId}
                            </span>
                            <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>S/N {sn}</span>
                          </div>
                          <span className="text-[8px] font-mono px-1.5 py-0.5 rounded-sm shrink-0"
                            style={{ background: isClosed ? 'hsl(var(--portal-status-green) / 0.15)' : badge.bg, color: isClosed ? 'hsl(var(--portal-status-green))' : badge.text }}>
                            {isClosed ? '✓ QA Approved' : row.stepStatus}
                          </span>
                        </div>
                        <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>Log ID: {row.id}</span>
                        <p className="text-[10px] font-mono font-semibold leading-snug min-h-[1.5rem]" style={{ color: 'hsl(var(--foreground))' }}>
                          {row.ncDescription ?? row.ncType ?? 'No description logged'}
                        </p>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                          <div>
                            <span className="text-[7px] font-mono uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Part #</span>
                            <p className="text-[8px] font-mono" style={{ color: 'hsl(var(--foreground))' }}>{row.taskNumber}</p>
                          </div>
                          <div>
                            <span className="text-[7px] font-mono uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>Task #</span>
                            <p className="text-[8px] font-mono" style={{ color: 'hsl(var(--foreground))' }}>{row.workOrder ?? '—'}</p>
                          </div>
                        </div>
                        {row.disposition && (
                          <div>
                            <span className="text-[7px] font-mono uppercase font-semibold" style={{ color: 'hsl(var(--role-mrb))' }}>MRB Disposition:</span>
                            <p className="text-[8px] font-mono" style={{ color: 'hsl(var(--foreground))' }}>{row.disposition}</p>
                          </div>
                        )}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Step Progress ({row.stepsSigned}/6)</span>
                            <span className="text-[7px] font-mono font-bold" style={{ color: isClosed ? 'hsl(var(--portal-status-green))' : 'hsl(var(--primary))' }}>{stepPct}%</span>
                          </div>
                          <div className="flex gap-0.5">
                            {[0,1,2,3,4,5].map((i) => (
                              <div key={i} className="flex-1 h-1 rounded-full"
                                // eslint-disable-next-line security/detect-object-injection
                                style={{ background: i < row.stepsSigned ? STEP_COLORS[i] : 'hsl(var(--background))' }} />
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-1" style={{ borderTop: '1px solid hsl(var(--border) / 0.15)' }}>
                          <span className="text-[7px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                            {row.createdAt ? fmtDt(row.createdAt) : '—'}
                          </span>
                          <button type="button"
                            className="text-[7px] font-mono px-2 py-0.5 rounded-sm"
                            style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
                            View Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            }
          </div>
        )}

        {/* DATA GRID */}
        {activeTab === 'grid' && (
          <div className="pt-1">
            <p className="text-[9px] font-mono uppercase tracking-[0.2em] mb-2" style={{ color: 'hsl(var(--primary))' }}>
              NCR Log — {rows.length} record{rows.length !== 1 ? 's' : ''}
            </p>
            <ReportTable
              columns={['NCR #', 'Aircraft S/N', 'Task #', 'WO #', 'Initiated By', 'NC Type', 'Severity', 'Disposition', 'Step / Status', 'Created']}
              empty={rows.length === 0}>
              {rows.map((row, ri) => {
                const isOpen = (row.ncrStatus ?? '').toUpperCase() !== 'CLOSED';
                return (
                  <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                    <RowNum n={ri} />
                    <TCell color="hsl(var(--primary))">{row.ncrNumber ?? '—'}</TCell>
                    <TCell>{row.aircraftSN ?? '—'}</TCell>
                    <TCell color="hsl(var(--muted-foreground))">{row.taskNumber}</TCell>
                    <TCell color="hsl(var(--muted-foreground))">{row.workOrder ?? '—'}</TCell>
                    <TCell>{row.initiatedBy ?? '—'}</TCell>
                    <TCell>{row.ncType ?? '—'}</TCell>
                    <TCell color={row.severity === 'Critical' ? 'hsl(var(--destructive))' : row.severity === 'Major' ? 'hsl(var(--warning))' : undefined}>{row.severity ?? '—'}</TCell>
                    <TCell>{row.disposition ?? '—'}</TCell>
                    <TCell color={isOpen ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--portal-status-green))'}>{row.stepStatus}</TCell>
                    <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.createdAt ? fmtDt(row.createdAt) : '—'}</TCell>
                  </tr>
                );
              })}
            </ReportTable>
          </div>
        )}

      </div>
    </div>
  );
}

export function InventoryReport({ filters, period }: {filters: FilterState;period: PeriodId;}) {
  const params = new URLSearchParams({ period });
  const { data, loading } = useReportData<{ inventory: StockroomInventoryRow[] }>(`/api/reports/inventory?${params}`, [period]);
  const rows = (data?.inventory ?? []);

  if (loading) return <LoadingRow />;

  return (
    <ReportTable
      columns={['Type', 'Identifier', 'Description', 'Qty on Hand', 'Reorder At', 'Location', 'Updated']}
      empty={rows.length === 0}>
      {rows.map((row, ri) => {
        const isKit = !!row.kitNumber;
        const identifier = row.kitNumber ?? row.partNumber ?? '—';
        const isLow = row.quantityOnHand < row.reorderThreshold;
        return (
          <tr key={row.id} style={{ background: isLow ? 'hsl(var(--portal-status-amber) / 0.07)' : ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
            <RowNum n={ri} />
            <TCell color={isKit ? 'hsl(var(--primary))' : 'hsl(var(--portal-status-green))'}>{isKit ? 'Kit' : 'Part'}</TCell>
            <TCell bold>{identifier}</TCell>
            <TCell color="hsl(var(--muted-foreground))">{row.partDescription ?? '—'}</TCell>
            <TCell color={isLow ? 'hsl(var(--portal-status-amber))' : undefined} bold={isLow}>{row.quantityOnHand}{isLow ? ' ⚠' : ''}</TCell>
            <TCell color="hsl(var(--muted-foreground))">{row.reorderThreshold}</TCell>
            <TCell color="hsl(var(--muted-foreground))">{row.location ?? '—'}</TCell>
            <TCell color="hsl(var(--muted-foreground))">{row.updatedAt ? fmtDate(row.updatedAt) : '—'}</TCell>
          </tr>
        );
      })}
    </ReportTable>);
}

export function RecNcrReport({ filters, period }: {filters: FilterState;period: PeriodId;}) {
  const params = new URLSearchParams({ period });
  if (filters.po.length) params.set('po', filters.po.join(','));
  const { data, loading } = useReportData<RecNcrRow[]>(`/api/reports/rec-ncr?${params}`, [period, filters.po.join(',')]);
  const rows = data ?? [];

  if (loading) return <LoadingRow />;

  return (
    <ReportTable
      columns={['RNCR #', 'P.O #', 'Identifier', 'Lot #', 'S/N', 'Qty', 'Initiated By', 'NC Type', 'Severity', 'Disposition', 'Step / Status', 'Supersedes', 'Superseded By', 'Created']}
      empty={rows.length === 0}>
      {rows.map((row, ri) => {
        const isOpen = (row.ncrStatus ?? '').toUpperCase() !== 'CLOSED';
        const identifier = row.kitNumber ? `Kit ${row.kitNumber}` : (row.partNumber ?? '—');
        return (
          <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
            <RowNum n={ri} />
            <TCell color="hsl(var(--primary))">{row.recNcrNumber}</TCell>
            <TCell color="hsl(var(--muted-foreground))">{row.poNumber}</TCell>
            <TCell bold>{identifier}</TCell>
            <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.lotNumber ?? '—'}</TCell>
            <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.serialNumber ?? '—'}</TCell>
            <TCell>{row.quantity ?? '—'}</TCell>
            <TCell>{row.initiatedBy}</TCell>
            <TCell>{row.ncType ?? '—'}</TCell>
            <TCell color={row.severity === 'Critical' ? 'hsl(var(--destructive))' : row.severity === 'Major' ? 'hsl(var(--warning))' : undefined}>{row.severity ?? '—'}</TCell>
            <TCell>{row.disposition ?? '—'}</TCell>
            <TCell color={isOpen ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--portal-status-green))'}>{row.stepStatus ?? '—'}</TCell>
            <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.supersedes ?? '—'}</TCell>
            <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.supersededBy ?? '—'}</TCell>
            <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.createdAt ? fmtDt(row.createdAt) : '—'}</TCell>
          </tr>
        );
      })}
    </ReportTable>);
}

export function RecInspectionReport({ filters, period }: {filters: FilterState;period: PeriodId;}) {
  const params = new URLSearchParams({ period });
  if (filters.po.length) params.set('po', filters.po.join(','));
  const { data, loading } = useReportData<RecInspectionRow[]>(`/api/reports/rec-inspection?${params}`, [period, filters.po.join(',')]);
  const rows = data ?? [];

  if (loading) return <LoadingRow />;

  return (
    <ReportTable
      columns={['RI #', 'Inspector', 'Stamp', 'P.O #', 'Identifier', 'Qty', 'Result', 'RNCR #', 'Date']}
      empty={rows.length === 0}>
      {rows.map((row, ri) => {
        const resultColor = row.result === 'APPROVED' ? 'hsl(var(--portal-status-green))' : row.result === 'REJECTED' ? 'hsl(var(--portal-status-red))' : 'hsl(var(--portal-status-amber))';
        const identifier = row.kitNumber ? `Kit ${row.kitNumber}` : row.partNumber;
        return (
          <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
            <RowNum n={ri} />
            <TCell color="hsl(var(--muted-foreground))">{row.riNumber ?? row.logId}</TCell>
            <TCell>{row.inspectorName}</TCell>
            <TCell color="hsl(var(--muted-foreground))">{row.inspectorStamp}</TCell>
            <TCell>{row.poNumber}</TCell>
            <TCell bold>{identifier}</TCell>
            <TCell>{row.quantity}</TCell>
            <TCell color={resultColor} bold>{row.result}</TCell>
            <TCell color="hsl(var(--muted-foreground) / 0.7)">{row.rncrNumber ?? '—'}</TCell>
            <TCell>{fmtDate(row.createdAt)}</TCell>
          </tr>
        );
      })}
    </ReportTable>);
}

export function QaActivitiesReport({ filters }: {filters: FilterState;period: PeriodId;}) {
  // QA Live Data is always today-only — period prop is intentionally ignored
  const params = new URLSearchParams({ period: 'daily' });
  if (filters.date) params.set('date', filters.date);
  if (filters.sn.length) params.set('sn', filters.sn.join(','));
  if (filters.task.length) params.set('task', filters.task.join(','));
  if (filters.wo.length) params.set('wo', filters.wo.join(','));
  if (filters.line) params.set('line', filters.line);
  const { data, loading } = useReportData<QaActivitiesRow[]>(`/api/reports/qa-activities?${params}`, [filters.sn.join(','), filters.task.join(','), filters.wo.join(','), filters.line]);
  const rows = data ?? [];

  if (loading) return <LoadingRow />;

  const sourceLabel = (s: string) => s === 'rec-inspection' ? 'REC INSP' : s === 'qa-inspect' ? 'QA INSP' : 'QA TASK';
  const sourceColor = (s: string) => s === 'rec-inspection' ? 'hsl(var(--portal-status-blue))' : s === 'qa-inspect' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--primary))';

  return (
    <ReportTable
      columns={['Source', 'Name', 'Stamp #', 'Aircraft S/N', 'Task #', 'WO #', 'PO #', 'NCR #', 'Status', 'Photo', 'Date/Time']}
      empty={rows.length === 0}>
      
      {rows.map((row, ri) =>
      <tr key={`${row.source}-${row.id}`} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
          <RowNum n={ri} />
          <TCell color={sourceColor(row.source)} bold>{sourceLabel(row.source)}</TCell>
          <TCell>{row.name}</TCell>
          <TCell>{row.stampNumber}</TCell>
          <TCell>{row.aircraftNumber ?? '—'}</TCell>
          <TCell>{row.taskNumber ?? '—'}</TCell>
          <TCell>{row.workOrder ?? '—'}</TCell>
          <TCell>{row.poNumber ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground) / 0.6)">{row.ncrNumber ?? '—'}</TCell>
          <TCell color={statusColor(row.status)} bold>{row.status}</TCell>
          <TCell>
            {row.photoUrl ? (
              <a href={row.photoUrl} target="_blank" rel="noopener noreferrer">
                <img
                  src={row.photoUrl}
                  alt="Approval photo"
                  style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 3, border: '1px solid hsl(var(--portal-status-green) / 0.4)', display: 'block' }}
                />
              </a>
            ) : <span style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>—</span>}
          </TCell>
          <TCell>{fmtDt(row.dateTime)}</TCell>
        </tr>
      )}
    </ReportTable>);

}

// ─── Tooling Cert Status report ───────────────────────────────────────────────

interface ToolingCertRow {
  id: number;
  toolId: string;
  toolName: string;
  description: string | null;
  certificationDate: string | null;
  expiryDate: string | null;
  certifiedBy: string | null;
  active: boolean;
}

function toolingCertStatus(row: ToolingCertRow): {label: string;color: string;} {
  if (!row.active) return { label: 'Inactive', color: 'hsl(var(--muted-foreground))' };
  if (!row.expiryDate) return { label: 'Current', color: 'hsl(var(--portal-status-green))' };
  const diff = Math.floor((new Date(row.expiryDate).getTime() - Date.now()) / 86400000);
  if (diff < 0) return { label: 'Past Due', color: 'hsl(var(--portal-status-red))' };
  if (diff <= 30) return { label: 'Due in 30', color: 'hsl(var(--portal-status-amber))' };
  if (diff <= 60) return { label: 'Due in 60', color: 'hsl(var(--primary))' };
  return { label: 'Current', color: 'hsl(var(--portal-status-green))' };
}

export function ToolingCertStatusReport() {
  const { data, loading } = useReportData<ToolingCertRow[]>('/api/admin/tooling-certs');
  const rows = data ?? [];
  if (loading) return <LoadingRow />;
  return (
    <ReportTable
      columns={['Tool ID', 'Tool Name', 'Description', 'Cert Date', 'Expiry Date', 'Certified By', 'Status', 'Active']}
      empty={rows.length === 0}>
      {rows.map((row, ri) => {
        const { label, color } = toolingCertStatus(row);
        return (
          <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
            <RowNum n={ri} />
            <TCell color="hsl(var(--primary))" bold>{row.toolId}</TCell>
            <TCell bold>{row.toolName}</TCell>
            <TCell>{row.description ?? '—'}</TCell>
            <TCell>{row.certificationDate ? fmtDate(row.certificationDate) : '—'}</TCell>
            <TCell>{row.expiryDate ? fmtDate(row.expiryDate) : '—'}</TCell>
            <TCell>{row.certifiedBy ?? '—'}</TCell>
            <TCell color={color} bold>{label}</TCell>
            <TCell color={row.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))'}>{row.active ? 'Yes' : 'No'}</TCell>
          </tr>);

      })}
    </ReportTable>);

}

// ─── Employee Training Log report ─────────────────────────────────────────────

interface EmployeeTrainingRow {
  id: number;
  trainingId: string;
  employeeName: string;
  badgeNumber: string | null;
  trainingType: string | null;
  completionDate: string | null;
  expiryDate: string | null;
  instructor: string | null;
  active: boolean;
  department: string | null;
  taskNumber: string | null;
  courseName: string | null;
}

export function EmployeeTrainingLogReport() {
  const { data, loading } = useReportData<EmployeeTrainingRow[]>('/api/admin/employee-training');
  const rows = data ?? [];

  const [empFilter, setEmpFilter] = useState('');
  const [selected, setSelected]   = useState<string | null>(null);

  if (loading) return <LoadingRow />;

  // Build unique employee list from all records
  const empMap = new Map<string, { name: string; badge: string | null; count: number; expiredCount: number }>();
  for (const r of rows) {
    const key = r.employeeName;
    const existing = empMap.get(key);
    const expired = r.expiryDate ? new Date(r.expiryDate) < new Date() : false;
    if (existing) {
      existing.count++;
      if (expired) existing.expiredCount++;
    } else {
      empMap.set(key, { name: r.employeeName, badge: r.badgeNumber, count: 1, expiredCount: expired ? 1 : 0 });
    }
  }
  const employees = Array.from(empMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  const q = empFilter.trim().toLowerCase();
  const filteredEmps = q
    ? employees.filter(e => e.name.toLowerCase().includes(q) || (e.badge ?? '').toLowerCase().includes(q))
    : employees;

  // Detail view — records for selected employee
  if (selected !== null) {
    const empRows = rows.filter(r => r.employeeName === selected);
    const expired = empRows.filter(r => r.expiryDate && new Date(r.expiryDate) < new Date());
    const emp = empMap.get(selected);
    return (
      <div>
        {/* Back + header */}
        <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.12)' }}>
          <button
            onClick={() => setSelected(null)}
            className="text-[10px] font-mono px-2.5 py-1 rounded-sm transition-colors duration-100"
            style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
            ← All Employees
          </button>
          <div className="flex-1">
            <p className="text-xs font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{selected}</p>
            {emp?.badge && <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp #{emp.badge}</p>}
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-sm" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
            {empRows.length} record{empRows.length !== 1 ? 's' : ''}
          </span>
          {expired.length > 0 && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-sm font-semibold"
              style={{ background: 'hsl(var(--destructive) / 0.12)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
              {expired.length} expired
            </span>
          )}
        </div>
        <ReportTable
          columns={['Training ID', 'Task #', 'Course', 'Type', 'Department', 'Completed', 'Expires', 'Active']}
          empty={empRows.length === 0}>
          {empRows.map((row, ri) => {
            const isExpired = row.expiryDate && new Date(row.expiryDate) < new Date();
            return (
              <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                <RowNum n={ri} />
                <TCell color="hsl(var(--muted-foreground))">{row.trainingId}</TCell>
                <TCell color="hsl(var(--primary))">{row.taskNumber ?? '—'}</TCell>
                <TCell>{row.courseName ?? '—'}</TCell>
                <TCell>{row.trainingType ?? '—'}</TCell>
                <TCell>{row.department ?? '—'}</TCell>
                <TCell>{row.completionDate ? fmtDate(row.completionDate) : '—'}</TCell>
                <TCell color={isExpired ? 'hsl(var(--portal-status-red))' : row.expiryDate ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))'}>{row.expiryDate ? fmtDate(row.expiryDate) : '—'}</TCell>
                <TCell color={row.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))'}>{row.active ? 'Yes' : 'No'}</TCell>
              </tr>
            );
          })}
        </ReportTable>
      </div>
    );
  }

  // Employee picker view
  return (
    <div>
      {/* Search bar */}
      <div className="px-4 py-3" style={{ borderBottom: '1px solid hsl(var(--primary) / 0.1)' }}>
        <div className="flex items-center gap-2 px-3 py-2 rounded-sm"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
            style={{ color: 'hsl(var(--primary))' }}>
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="text"
            value={empFilter}
            onChange={e => setEmpFilter(e.target.value)}
            placeholder={`Search ${employees.length} employee${employees.length !== 1 ? 's' : ''} by name or stamp #…`}
            className="flex-1 bg-transparent text-xs font-mono outline-none"
            style={{ color: 'hsl(var(--foreground))' }}
          />
          {empFilter && (
            <button onClick={() => setEmpFilter('')}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm"
              style={{ color: 'hsl(var(--muted-foreground))', background: 'hsl(var(--muted))' }}>
              ✕
            </button>
          )}
        </div>
        {q && (
          <p className="text-[10px] font-mono mt-1.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {filteredEmps.length} result{filteredEmps.length !== 1 ? 's' : ''} for "{empFilter}"
          </p>
        )}
      </div>

      {/* Employee list */}
      {filteredEmps.length === 0 ? (
        <p className="text-xs font-mono text-center py-10" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {q ? `No employees matching "${empFilter}"` : 'No training records found'}
        </p>
      ) : (
        <div>
          {filteredEmps.map((emp, i) => (
            <button
              key={emp.name}
              onClick={() => setSelected(emp.name)}
              className="w-full flex items-center gap-4 px-4 py-3 text-left transition-colors duration-100"
              style={{
                background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)',
                borderBottom: '1px solid hsl(var(--primary) / 0.06)',
                cursor: 'pointer',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.06)')}
              onMouseLeave={e => (e.currentTarget.style.background = i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)')}>
              <span className="text-[10px] font-mono w-6 text-right shrink-0" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                {i + 1}
              </span>
              <span className="flex-1 text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                {emp.name}
              </span>
              {emp.badge && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-sm shrink-0"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                  #{emp.badge}
                </span>
              )}
              {emp.expiredCount > 0 && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-sm shrink-0 font-semibold"
                  style={{ background: 'hsl(var(--destructive) / 0.12)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.25)' }}>
                  {emp.expiredCount} expired
                </span>
              )}
              <span className="text-[10px] font-mono shrink-0" style={{ color: 'hsl(var(--primary))' }}>
                {emp.count} record{emp.count !== 1 ? 's' : ''} →
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlaceholderReport({ label }: {label: string;}) {return (
    <div className="flex flex-col items-center justify-center py-16 gap-3">
      <span className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>
        {label}
      </span>
      <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.3)' }}>
        Data source not yet connected
      </span>
    </div>);

}

function LoadingRow() {
  return (
    <div className="px-4 py-10 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
      Loading…
    </div>);

}

// ─── NCR Form Sample ──────────────────────────────────────────────────────────



function NcrSection({ title, open, onToggle, children

}: {title: string;open: boolean;onToggle: () => void;children: React.ReactNode;}) {
  return (
    <div className="border rounded-sm overflow-hidden" style={{ borderColor: 'hsl(var(--primary) / 0.2)' }}>
      <button type="button" onClick={onToggle}
      className="w-full flex items-center justify-between px-4 py-2.5 text-left"
      style={{ background: 'hsl(var(--card))' }}>
        
        <span className="text-[10px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>
          {title}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown size={13} style={{ color: 'hsl(var(--primary) / 0.6)' }} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open &&
        <motion.div
          initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease: 'easeInOut' as const }}
          style={{ overflow: 'hidden' }}>
          
            <div className="pl-5 pr-8 py-4 grid grid-cols-1 md:grid-cols-2 gap-4"
          style={{ borderTop: '1px solid hsl(var(--primary) / 0.12)', background: 'hsl(var(--background))' }}>
              {children}
            </div>
          </motion.div>
        }
      </AnimatePresence>
    </div>);

}

function NcrField({ label, children, full }: {label: string;children: React.ReactNode;full?: boolean;}) {
  return (
    <div className={full ? 'md:col-span-2' : ''}>
      <label className="block text-[9px] tracking-[0.2em] uppercase font-mono font-semibold mb-1"
      style={{ color: 'hsl(var(--primary) / 0.8)' }}>
        {label}
      </label>
      {children}
    </div>);

}

// ─── Tile 1: Interactive Electronic Form (sample — no save) ───────────────────

interface NcrFormState {
  ncrNumber: string; date: string; aircraftSN: string; taskNumber: string;
  workOrder: string; initiatedBy: string;
  ncDescription: string; ncType: string; severity: string;
  disposition: string; mrbEngineer: string; dispositionNotes: string;
  rootCauseCategory: string; rootCauseDescription: string;
  correctiveAction: string; responsibleParty: string; dueDate: string; completionDate: string;
  techStamp: string; qaApprovalStamp: string; approvalDate: string; ncrStatus: string;
}

const EMPTY_NCR: NcrFormState = {
  ncrNumber: '', date: '', aircraftSN: '', taskNumber: '', workOrder: '', initiatedBy: '',
  ncDescription: '', ncType: '', severity: '',
  disposition: '', mrbEngineer: '', dispositionNotes: '',
  rootCauseCategory: '', rootCauseDescription: '',
  correctiveAction: '', responsibleParty: '', dueDate: '', completionDate: '',
  techStamp: '', qaApprovalStamp: '', approvalDate: '', ncrStatus: '',
};

const liveInputStyle: React.CSSProperties = {
  width: '100%', background: 'hsl(var(--card))',
  border: '1px solid hsl(var(--primary) / 0.3)', borderRadius: '2px',
  padding: '6px 10px', fontSize: '11px', fontFamily: 'monospace',
  color: 'hsl(var(--foreground))', outline: 'none',
};
const liveSelectStyle: React.CSSProperties = { ...liveInputStyle, cursor: 'pointer' };
const liveTextareaStyle: React.CSSProperties = { ...liveInputStyle, resize: 'vertical' as const, minHeight: '72px' };

function ElectronicNcrForm({ onBack }: { onBack: () => void }) {
  const [form, setForm] = useState<NcrFormState>(EMPTY_NCR);
  const [sections, setSections] = useState({ s1: true, s2: false, s3: false, s4: false, s5: false });

  function setField(key: keyof NcrFormState, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }
  function toggleSection(key: keyof typeof sections) {
    // eslint-disable-next-line security/detect-object-injection
    setSections((s) => ({ ...s, [key]: !s[key] }));
  }

  return (
    <div className="pl-5 pr-8 py-4 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button type="button" onClick={onBack}
          className="flex items-center gap-1 text-[9px] font-mono tracking-[0.15em] uppercase px-2 py-1 rounded-sm"
          style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)', background: 'transparent', cursor: 'pointer' }}>
          <ChevronDown size={10} style={{ transform: 'rotate(90deg)' }} /> Back
        </button>
        <div className="flex-1">
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>
            Electronic NCR Form
          </p>
        </div>
        <span className="text-[8px] font-mono px-2 py-1 rounded-sm tracking-[0.15em] uppercase"
          style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.4)' }}>
          Sample — Data not saved
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <div className="border rounded-sm p-4 grid grid-cols-2 md:grid-cols-3 gap-4"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--background))' }}>
          <NcrField label="NCR #"><input style={liveInputStyle} value={form.ncrNumber} onChange={(e) => setField('ncrNumber', e.target.value)} placeholder="NCR-0001" /></NcrField>
          <NcrField label="Date"><input type="date" style={liveInputStyle} value={form.date} onChange={(e) => setField('date', e.target.value)} /></NcrField>
          <NcrField label="Aircraft S/N"><input style={liveInputStyle} value={form.aircraftSN} onChange={(e) => setField('aircraftSN', e.target.value)} placeholder="e.g. SN-1042" /></NcrField>
          <NcrField label="Task #"><input style={liveInputStyle} value={form.taskNumber} onChange={(e) => setField('taskNumber', e.target.value)} placeholder="e.g. T-5003" /></NcrField>
          <NcrField label="Work Order #"><input style={liveInputStyle} value={form.workOrder} onChange={(e) => setField('workOrder', e.target.value)} placeholder="e.g. WO-2201" /></NcrField>
          <NcrField label="Initiated By"><input style={liveInputStyle} value={form.initiatedBy} onChange={(e) => setField('initiatedBy', e.target.value)} placeholder="Name / Stamp #" /></NcrField>
        </div>

        <NcrSection title="Section 1 — Non-Conformance Description" open={sections.s1} onToggle={() => toggleSection('s1')}>
          <NcrField label="NC Type">
            <select style={liveSelectStyle} value={form.ncType} onChange={(e) => setField('ncType', e.target.value)}>
              <option value="">— Select —</option>
              <option>Dimensional</option><option>Material</option><option>Process</option>
              <option>Documentation</option><option>Workmanship</option><option>Other</option>
            </select>
          </NcrField>
          <NcrField label="Severity">
            <select style={liveSelectStyle} value={form.severity} onChange={(e) => setField('severity', e.target.value)}>
              <option value="">— Select —</option><option>Critical</option><option>Major</option><option>Minor</option>
            </select>
          </NcrField>
          <NcrField label="Description of Non-Conformance" full>
            <textarea style={liveTextareaStyle} value={form.ncDescription} onChange={(e) => setField('ncDescription', e.target.value)} placeholder="Describe the non-conformance in detail…" />
          </NcrField>
        </NcrSection>

        <NcrSection title="Section 2 — Disposition" open={sections.s2} onToggle={() => toggleSection('s2')}>
          <NcrField label="Disposition">
            <select style={liveSelectStyle} value={form.disposition} onChange={(e) => setField('disposition', e.target.value)}>
              <option value="">— Select —</option>
              <option>Use As Is</option><option>Rework</option><option>Repair</option>
              <option>Scrap</option><option>Return to Vendor</option><option>MRB Review</option>
            </select>
          </NcrField>
          <NcrField label="MRB Engineer"><input style={liveInputStyle} value={form.mrbEngineer} onChange={(e) => setField('mrbEngineer', e.target.value)} placeholder="Name (if MRB required)" /></NcrField>
          <NcrField label="Disposition Notes" full><textarea style={liveTextareaStyle} value={form.dispositionNotes} onChange={(e) => setField('dispositionNotes', e.target.value)} placeholder="Additional disposition details…" /></NcrField>
        </NcrSection>

        <NcrSection title="Section 3 — Root Cause Analysis" open={sections.s3} onToggle={() => toggleSection('s3')}>
          <NcrField label="Root Cause Category">
            <select style={liveSelectStyle} value={form.rootCauseCategory} onChange={(e) => setField('rootCauseCategory', e.target.value)}>
              <option value="">— Select —</option>
              <option>Human Error</option><option>Process Failure</option><option>Equipment / Tooling</option>
              <option>Material / Supplier</option><option>Design / Engineering</option>
              <option>Training</option><option>Unknown</option>
            </select>
          </NcrField>
          <div />
          <NcrField label="Root Cause Description" full><textarea style={liveTextareaStyle} value={form.rootCauseDescription} onChange={(e) => setField('rootCauseDescription', e.target.value)} placeholder="Describe the identified root cause…" /></NcrField>
        </NcrSection>

        <NcrSection title="Section 4 — Corrective Action" open={sections.s4} onToggle={() => toggleSection('s4')}>
          <NcrField label="Responsible Party"><input style={liveInputStyle} value={form.responsibleParty} onChange={(e) => setField('responsibleParty', e.target.value)} placeholder="Name / Department" /></NcrField>
          <NcrField label="Due Date"><input type="date" style={liveInputStyle} value={form.dueDate} onChange={(e) => setField('dueDate', e.target.value)} /></NcrField>
          <NcrField label="Completion Date"><input type="date" style={liveInputStyle} value={form.completionDate} onChange={(e) => setField('completionDate', e.target.value)} /></NcrField>
          <div />
          <NcrField label="Corrective Action Taken" full><textarea style={liveTextareaStyle} value={form.correctiveAction} onChange={(e) => setField('correctiveAction', e.target.value)} placeholder="Describe the corrective action taken or planned…" /></NcrField>
        </NcrSection>

        <NcrSection title="Section 5 — Approvals &amp; Status" open={sections.s5} onToggle={() => toggleSection('s5')}>
          <NcrField label="Tech Stamp"><input style={liveInputStyle} value={form.techStamp} onChange={(e) => setField('techStamp', e.target.value)} placeholder="Technician stamp #" /></NcrField>
          <NcrField label="QA Approval Stamp"><input style={liveInputStyle} value={form.qaApprovalStamp} onChange={(e) => setField('qaApprovalStamp', e.target.value)} placeholder="QA stamp #" /></NcrField>
          <NcrField label="Approval Date"><input type="date" style={liveInputStyle} value={form.approvalDate} onChange={(e) => setField('approvalDate', e.target.value)} /></NcrField>
          <NcrField label="NCR Status">
            <select style={liveSelectStyle} value={form.ncrStatus} onChange={(e) => setField('ncrStatus', e.target.value)}>
              <option value="">— Select —</option>
              <option>Open</option><option>In Review</option><option>Closed</option><option>Rejected</option>
            </select>
          </NcrField>
        </NcrSection>

        <div className="flex items-center gap-3 pt-1 pb-4">
          <button type="button" onClick={() => { setForm(EMPTY_NCR); setSections({ s1: true, s2: false, s3: false, s4: false, s5: false }); }}
            className="px-4 py-2 rounded-sm text-[10px] font-mono tracking-[0.12em] uppercase"
            style={{ background: 'transparent', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)', cursor: 'pointer' }}>
            Clear Form
          </button>
          <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
            No data is saved in sample mode
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Tile 2: Hard Copy / Print Sample ─────────────────────────────────────────

function openBlankNcrForm(): void {
  const ORIGIN = typeof window !== 'undefined' ? window.location.origin : '';
  const LST_LOGO = `${ORIGIN}/airo-assets/images/logo/horizontal`;
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>NCR Form — Blank Sample</title>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Arial, sans-serif; font-size: 10.5px; color: #111; background: #fff; padding: 28px 32px; }
.page { max-width: 800px; margin: 0 auto; }
.action-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.btn { padding: 7px 20px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; }
.btn-close { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
.btn-print { background: #0ea5e9; color: #fff; border: none; }
.itar-bar { background: #111; color: #fff; text-align: center; padding: 4px 8px; font-size: 8px; font-family: monospace; letter-spacing: 0.2em; text-transform: uppercase; margin-bottom: 14px; border-radius: 2px; }
.doc-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 2px solid #0ea5e9; }
.ncr-number { font-size: 20px; font-family: monospace; font-weight: 700; letter-spacing: 0.05em; color: #0ea5e9; }
.meta-line { font-size: 9px; font-family: monospace; color: #888; margin-top: 4px; }
.status-badge { display: inline-block; background: #f59e0b; color: #fff; padding: 3px 10px; border-radius: 2px; font-size: 10px; font-family: monospace; font-weight: 700; letter-spacing: 0.1em; }
.step { border: 1px solid #ddd; border-radius: 3px; overflow: hidden; margin-bottom: 10px; }
.step-hdr { padding: 6px 12px; display: flex; justify-content: space-between; align-items: center; }
.step-hdr .step-title { font-size: 10px; font-family: monospace; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; }
.step-hdr .step-role { font-size: 9px; font-family: monospace; opacity: 0.85; }
.step-body { padding: 10px 14px; background: #fafafa; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; }
.field { margin-bottom: 8px; }
.field.wide { grid-column: 1 / -1; }
.field-label { font-size: 8px; font-family: monospace; text-transform: uppercase; letter-spacing: 0.15em; color: #888; margin-bottom: 2px; }
.field-line { border-bottom: 1px solid #ccc; min-height: 20px; width: 100%; }
.sig-field { grid-column: 1 / -1; margin-top: 4px; }
.doc-footer { margin-top: 12px; padding-top: 8px; border-top: 1px solid #ddd; display: flex; justify-content: space-between; font-size: 8px; font-family: monospace; color: #bbb; }
.s1 .step-hdr { background: #ef4444; color: #fff; }
.s2 .step-hdr { background: #f59e0b; color: #fff; }
.s3 .step-hdr { background: #8b5cf6; color: #fff; }
.s4 .step-hdr { background: #0ea5e9; color: #fff; }
.s5 .step-hdr { background: #10b981; color: #fff; }
.s6 .step-hdr { background: #22c55e; color: #111; }
@media print { .action-bar { display: none !important; } body { padding: 10px 14px; } }
</style>
</head>
<body>
<div class="page">
  <div class="action-bar">
    <span style="font-size:11px;font-weight:700;color:#0ea5e9;letter-spacing:0.05em;">NCR FORM — BLANK SAMPLE</span>
    <span style="display:flex;gap:8px;">
      <button id="pv-close" class="btn btn-close">Close</button>
      <button id="pv-print" class="btn btn-print">Print / Save PDF</button>
    </span>
  </div>
  <div class="itar-bar">ITAR Controlled — Authorized Personnel Only — Export Controlled Document</div>
  <div class="doc-header">
    <div>
      <div class="ncr-number">NCR-SAMPLE-001</div>
      <div class="meta-line">Aircraft S/N: _____________ &nbsp;·&nbsp; Task: _____________ &nbsp;·&nbsp; WO: _____________</div>
      <div class="meta-line">Initiated By: _________________________ &nbsp;·&nbsp; Type: _____________</div>
    </div>
    <div style="text-align:right;">
      <div class="status-badge">OPEN</div>
      <div style="font-size:8px;font-family:monospace;color:#bbb;margin-top:4px;">Step 1 of 6</div>
      <div style="font-size:8px;font-family:monospace;color:#bbb;margin-top:2px;">SHOP NCR</div>
    </div>
  </div>
  <div class="step s1">
    <div class="step-hdr"><span class="step-title">Step 1 — NC Identification</span><span class="step-role">Inspector / QA</span></div>
    <div class="step-body">
      <div class="field"><div class="field-label">NCR Number</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">NC Type</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Severity</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Aircraft S/N</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Task Number</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Work Order</div><div class="field-line"></div></div>
      <div class="field wide"><div class="field-label">Non-Conformance Description</div><div class="field-line"></div></div>
      <div class="sig-field"><div class="field-label">Signature / Stamp</div><div class="field-line"></div></div>
    </div>
  </div>
  <div class="step s2">
    <div class="step-hdr"><span class="step-title">Step 2 — Detailed Investigation</span><span class="step-role">Inspector / QA</span></div>
    <div class="step-body">
      <div class="field wide"><div class="field-label">Detailed Description</div><div class="field-line"></div></div>
      <div class="sig-field"><div class="field-label">Signature / Stamp</div><div class="field-line"></div></div>
    </div>
  </div>
  <div class="step s3">
    <div class="step-hdr"><span class="step-title">Step 3 — Root Cause &amp; Disposition</span><span class="step-role">Engineering / QA</span></div>
    <div class="step-body">
      <div class="field"><div class="field-label">Root Cause Category</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Disposition</div><div class="field-line"></div></div>
      <div class="field wide"><div class="field-label">Root Cause Description</div><div class="field-line"></div></div>
      <div class="field wide"><div class="field-label">Disposition Notes</div><div class="field-line"></div></div>
      <div class="sig-field"><div class="field-label">Signature / Stamp</div><div class="field-line"></div></div>
    </div>
  </div>
  <div class="step s4">
    <div class="step-hdr"><span class="step-title">Step 4 — Corrective Action / Mfg Plan</span><span class="step-role">Manufacturing Engineer</span></div>
    <div class="step-body">
      <div class="field"><div class="field-label">Responsible Party</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Due Date</div><div class="field-line"></div></div>
      <div class="field wide"><div class="field-label">Corrective Action</div><div class="field-line"></div></div>
      <div class="sig-field"><div class="field-label">Signature / Stamp</div><div class="field-line"></div></div>
    </div>
  </div>
  <div class="step s5">
    <div class="step-hdr"><span class="step-title">Step 5 — Tech Execution</span><span class="step-role">Technician</span></div>
    <div class="step-body">
      <div class="field"><div class="field-label">Tech Stamp</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Completion Date</div><div class="field-line"></div></div>
      <div class="field wide"><div class="field-label">Execution Notes</div><div class="field-line"></div></div>
      <div class="sig-field"><div class="field-label">Signature / Stamp</div><div class="field-line"></div></div>
    </div>
  </div>
  <div class="step s6">
    <div class="step-hdr"><span class="step-title">Step 6 — QA Final Approval</span><span class="step-role">QA Manager</span></div>
    <div class="step-body">
      <div class="field"><div class="field-label">QA Approval Stamp</div><div class="field-line"></div></div>
      <div class="field"><div class="field-label">Approval Date</div><div class="field-line"></div></div>
      <div class="field wide"><div class="field-label">Final Disposition</div><div class="field-line"></div></div>
      <div class="sig-field"><div class="field-label">Signature / Stamp</div><div class="field-line"></div></div>
    </div>
  </div>
  <div class="doc-footer">
    <span>ShopTrack 360 — NCR Form Rev. A</span>
    <span>SAMPLE ONLY — NOT A CONTROLLED DOCUMENT</span>
    <span>Printed: ${today}</span>
  </div>
</div>
<script>
  document.getElementById("pv-close").addEventListener("click", function() { window.close(); });
  document.getElementById("pv-print").addEventListener("click", function() { window.print(); });
</script>
</body>
</html>`;
  // Use Blob URL — works in sandboxed iframes (builder preview) and normal tabs alike.
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) { alert('Pop-up blocked. Please allow pop-ups for this site.'); }
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const STEP_COLORS_PRINT: Record<number, { bg: string; text: string }> = {
  1: { bg: 'hsl(var(--portal-status-red))', text: 'hsl(var(--ncr-print-bg))' },
  2: { bg: 'hsl(var(--ncr-print-step2))', text: 'hsl(var(--ncr-print-bg))' },
  3: { bg: 'hsl(var(--portal-status-purple))', text: 'hsl(var(--ncr-print-bg))' },
  4: { bg: 'hsl(var(--primary))', text: 'hsl(var(--primary-foreground))' },
  5: { bg: 'hsl(var(--portal-status-green))', text: 'hsl(var(--ncr-print-bg))' },
  6: { bg: 'hsl(var(--portal-status-neon-green))', text: 'hsl(var(--ncr-print-dark-bar))' },
};

function PrintField({ label, wide }: { label: string; wide?: boolean }) {
  return (
    <div style={{ gridColumn: wide ? '1 / -1' : undefined, marginBottom: '8px' }}>
      <div style={{ fontSize: '8px', fontFamily: 'monospace', textTransform: 'uppercase' as const, letterSpacing: '0.15em', color: 'hsl(var(--ncr-print-label))', marginBottom: '2px' }}>{label}</div>
      <div style={{ borderBottom: '1px solid hsl(var(--ncr-print-border))', minHeight: '20px', width: '100%' }} />
    </div>
  );
}

function PrintStep({ num, title, role, fields }: { num: number; title: string; role: string; fields: { label: string; wide?: boolean }[] }) {
  // eslint-disable-next-line security/detect-object-injection
  const color = STEP_COLORS_PRINT[num] ?? { bg: 'hsl(var(--muted))', text: 'hsl(var(--foreground))' };
  return (
    <div style={{ border: '1px solid hsl(var(--ncr-print-border))', borderRadius: '3px', overflow: 'hidden', marginBottom: '10px' }}>
      <div style={{ background: color.bg, color: color.text, padding: '6px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '10px', fontFamily: 'monospace', fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.1em' }}>Step {num} — {title}</span>
        <span style={{ fontSize: '9px', fontFamily: 'monospace', opacity: 0.85 }}>{role}</span>
      </div>
      <div style={{ padding: '10px 14px', background: 'hsl(var(--ncr-print-surface))', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 16px' }}>
        {fields.map((f) => <PrintField key={f.label} label={f.label} wide={f.wide} />)}
        <div style={{ gridColumn: '1 / -1', marginTop: '4px' }}>
          <div style={{ fontSize: '8px', fontFamily: 'monospace', textTransform: 'uppercase' as const, letterSpacing: '0.15em', color: 'hsl(var(--ncr-print-label))', marginBottom: '2px' }}>Signature / Stamp</div>
          <div style={{ borderBottom: '1px solid hsl(var(--ncr-print-border))', minHeight: '20px', width: '100%' }} />
        </div>
      </div>
    </div>
  );
}

function HardCopyNcrForm({ onBack }: { onBack: () => void }) {
  return (
    <div className="pl-5 pr-8 py-4 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button type="button" onClick={onBack}
          className="flex items-center gap-1 text-[9px] font-mono tracking-[0.15em] uppercase px-2 py-1 rounded-sm"
          style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)', background: 'transparent', cursor: 'pointer' }}>
          <ChevronDown size={10} style={{ transform: 'rotate(90deg)' }} /> Back
        </button>
        <div className="flex-1">
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>
            Hard Copy NCR Form — Print Sample
          </p>
        </div>
        <button type="button" onClick={openBlankNcrForm}
          className="flex items-center gap-1.5 text-[9px] font-mono tracking-[0.15em] uppercase px-3 py-1.5 rounded-sm"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', cursor: 'pointer' }}>
          <Printer size={11} /> Print
        </button>
      </div>

      <div style={{ background: 'hsl(var(--ncr-print-bg))', border: '1px solid hsl(var(--ncr-print-border))', borderRadius: '4px', padding: '20px 24px', color: 'hsl(var(--ncr-print-ink))' }}>
        <div style={{ background: 'hsl(var(--ncr-print-dark-bar))', color: 'hsl(var(--ncr-print-bg))', textAlign: 'center' as const, padding: '4px 8px', fontSize: '8px', fontFamily: 'monospace', letterSpacing: '0.2em', textTransform: 'uppercase' as const, marginBottom: '14px', borderRadius: '2px' }}>
          ITAR Controlled — Authorized Personnel Only — Export Controlled Document
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px', paddingBottom: '10px', borderBottom: '2px solid hsl(var(--primary))' }}>
          <div>
            <div style={{ fontSize: '20px', fontFamily: 'monospace', fontWeight: 700, letterSpacing: '0.05em', color: 'hsl(var(--primary))' }}>NCR-SAMPLE-001</div>
            <div style={{ fontSize: '9px', fontFamily: 'monospace', color: 'hsl(var(--ncr-print-muted))', marginTop: '4px' }}>
              Aircraft S/N: _____________ &nbsp;·&nbsp; Task: _____________ &nbsp;·&nbsp; WO: _____________
            </div>
            <div style={{ fontSize: '9px', fontFamily: 'monospace', color: 'hsl(var(--ncr-print-muted))', marginTop: '2px' }}>
              Initiated By: _________________________ &nbsp;·&nbsp; Type: _____________
            </div>
          </div>
          <div style={{ textAlign: 'right' as const }}>
            <div style={{ display: 'inline-block', background: 'hsl(var(--ncr-print-step2))', color: 'hsl(var(--ncr-print-bg))', padding: '3px 10px', borderRadius: '2px', fontSize: '10px', fontFamily: 'monospace', fontWeight: 700, letterSpacing: '0.1em' }}>OPEN</div>
            <div style={{ fontSize: '8px', fontFamily: 'monospace', color: 'hsl(var(--ncr-print-faint))', marginTop: '4px' }}>Step 1 of 6</div>
            <div style={{ fontSize: '8px', fontFamily: 'monospace', color: 'hsl(var(--ncr-print-faint))', marginTop: '2px' }}>SHOP NCR</div>
          </div>
        </div>

        <PrintStep num={1} title="NC Identification" role="Inspector / QA" fields={[
          { label: 'NCR Number' }, { label: 'NC Type' },
          { label: 'Severity' }, { label: 'Aircraft S/N' },
          { label: 'Task Number' }, { label: 'Work Order' },
          { label: 'Non-Conformance Description', wide: true },
        ]} />
        <PrintStep num={2} title="Detailed Investigation" role="Inspector / QA" fields={[
          { label: 'Detailed Description', wide: true },
        ]} />
        <PrintStep num={3} title="Root Cause & Disposition" role="Engineering / QA" fields={[
          { label: 'Root Cause Category' }, { label: 'Disposition' },
          { label: 'Root Cause Description', wide: true },
          { label: 'Disposition Notes', wide: true },
        ]} />
        <PrintStep num={4} title="Corrective Action / Mfg Plan" role="Manufacturing Engineer" fields={[
          { label: 'Responsible Party' }, { label: 'Due Date' },
          { label: 'Corrective Action', wide: true },
        ]} />
        <PrintStep num={5} title="Tech Execution" role="Technician" fields={[
          { label: 'Tech Stamp' }, { label: 'Completion Date' },
          { label: 'Execution Notes', wide: true },
        ]} />
        <PrintStep num={6} title="QA Final Approval" role="QA Manager" fields={[
          { label: 'QA Approval Stamp' }, { label: 'Approval Date' },
          { label: 'Final Disposition', wide: true },
        ]} />

        <div style={{ marginTop: '12px', paddingTop: '8px', borderTop: '1px solid hsl(var(--ncr-print-border))', display: 'flex', justifyContent: 'space-between', fontSize: '8px', fontFamily: 'monospace', color: 'hsl(var(--ncr-print-faint))' }}>
          <span>ShopTrack 360 — NCR Form Rev. A</span>
          <span>SAMPLE ONLY — NOT A CONTROLLED DOCUMENT</span>
          <span>Printed: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Main NcrFormReport: tile selector ────────────────────────────────────────

export function NcrFormReport() {
  const [view, setView] = useState<'tiles' | 'electronic' | 'hardcopy'>('tiles');

  if (view === 'electronic') return <ElectronicNcrForm onBack={() => setView('tiles')} />;
  if (view === 'hardcopy') return <HardCopyNcrForm onBack={() => setView('tiles')} />;

  return (
    <div className="pl-5 pr-8 py-4 max-w-4xl mx-auto">
      <div className="mb-6">
        <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold mb-1" style={{ color: 'hsl(var(--primary))' }}>
          NCR Form Sample
        </p>
        <p className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
          Select a form type to preview. No data is saved in either view.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button type="button" onClick={() => setView('electronic')}
          className="text-left rounded-sm border p-5 flex flex-col gap-3"
          style={{ borderColor: 'hsl(var(--primary) / 0.25)', background: 'hsl(var(--card))', cursor: 'pointer' }}>
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-8 h-8 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.12)' }}>
              <FilePen size={16} style={{ color: 'hsl(var(--primary))' }} />
            </div>
            <span className="text-[10px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>
              Electronic Form
            </span>
          </div>
          <p className="text-[10px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Interactive on-screen NCR form. All fields are live and editable — explore the full digital workflow. Data is not saved.
          </p>
          <div className="flex items-center gap-1 text-[9px] font-mono" style={{ color: 'hsl(var(--primary) / 0.7)' }}>
            Open Electronic Form <ChevronDown size={10} style={{ transform: 'rotate(-90deg)' }} />
          </div>
        </button>

        <button type="button" onClick={() => setView('hardcopy')}
          className="text-left rounded-sm border p-5 flex flex-col gap-3"
          style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.35)', background: 'hsl(var(--card))', cursor: 'pointer' }}>
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-8 h-8 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.12)' }}>
              <Printer size={16} style={{ color: 'hsl(var(--portal-status-amber))' }} />
            </div>
            <span className="text-[10px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-amber))' }}>
              Hard Copy / Print
            </span>
          </div>
          <p className="text-[10px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Blank print-ready NCR form showing all 6 steps. Mirrors the physical paper form used on the shop floor. Printable.
          </p>
          <div className="flex items-center gap-1 text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-amber) / 0.8)' }}>
            Open Print Sample <ChevronDown size={10} style={{ transform: 'rotate(-90deg)' }} />
          </div>
        </button>
      </div>
    </div>
  );
}

// ─── WO Form Sample ──────────────────────────────────────────────────────────

function openBlankWoForm(): void {
  const ORIGIN = typeof window !== 'undefined' ? window.location.origin : '';
  const LST_LOGO = `${ORIGIN}/airo-assets/images/logo/horizontal`;
  const CLIENT_LOGO = `${ORIGIN}/airo-assets/images/ncr-template/client-logo`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Work Order Planning — Blank Sample</title>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Arial, sans-serif; font-size: 10.5px; color: #111; background: #fff; padding: 28px 32px; }
.page { max-width: 800px; margin: 0 auto; }
.action-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.btn { padding: 7px 20px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; }
.btn-close { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
.btn-print { background: #0ea5e9; color: #fff; border: none; }
.doc-header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; border: 2px solid #111; margin-bottom: 0; }
.logo-cell { padding: 8px 12px; border-right: 1px solid #555; }
.logo-cell img { height: 44px; object-fit: contain; display: block; }
.title-cell { text-align: center; padding: 8px 16px; }
.title-cell .doc-title { font-size: 15px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.title-cell .doc-subtitle { font-size: 10px; color: #555; margin-top: 2px; }
.client-cell { padding: 8px 12px; border-left: 1px solid #555; text-align: right; display: flex; flex-direction: column; align-items: flex-end; justify-content: center; gap: 4px; }
.client-logo-img { height: 44px; object-fit: contain; max-width: 140px; }
.client-logo-placeholder { width: 120px; height: 44px; border: 1px dashed #bbb; display: flex; align-items: center; justify-content: center; font-size: 9px; color: #bbb; letter-spacing: 0.05em; }
.meta-row { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; border: 2px solid #111; border-top: none; margin-bottom: 0; }
.meta-cell { padding: 4px 10px; font-size: 10px; border-right: 1px solid #555; }
.meta-cell:last-child { border-right: none; }
.meta-label { font-weight: 700; text-transform: uppercase; font-size: 9px; color: #555; }
.meta-value { font-size: 12px; font-weight: 700; color: #0ea5e9; }
table { width: 100%; border-collapse: collapse; border: 2px solid #111; border-top: none; margin-bottom: 0; font-size: 10.5px; }
table + table { border-top: none; }
.sec-hdr td { font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; padding: 5px 10px; color: #fff; border: none; }
.band-blue .sec-hdr td { background: #0ea5e9; }
.band-indigo .sec-hdr td { background: #4f46e5; }
.band-yellow .sec-hdr td { background: #d97706; }
.band-teal .sec-hdr td { background: #0d9488; }
.band-cyan .sec-hdr td { background: #0891b2; }
.band-green .sec-hdr td { background: #059669; }
.band-slate .sec-hdr td { background: #475569; }
td { border: 1px solid #bbb; padding: 4px 8px; vertical-align: top; }
td.lbl { font-weight: 700; font-size: 9.5px; text-transform: uppercase; color: #444; white-space: nowrap; width: 130px; background: #f7f7f7; }
td.val { background: #fff; }
td.val-wide { background: #fff; }
.text-area { min-height: 48px; padding: 6px 8px; background: #fff; white-space: pre-wrap; word-break: break-word; font-size: 10.5px; }
.sig-hdr td { background: #e5e7eb; font-weight: 700; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.04em; color: #333; padding: 3px 8px; border: 1px solid #bbb; }
.sig-data td { padding: 5px 8px; font-size: 10px; border: 1px solid #bbb; background: #fff; }
.sig-data .sig-name-line { border-bottom: 1px solid #555; min-height: 22px; margin-bottom: 2px; }
.sig-data .sig-sub { font-size: 9px; color: #666; }
.wet-sig-section { border: 2px solid #111; border-top: none; padding: 12px 16px 16px; }
.wet-sig-title { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #555; letter-spacing: 0.05em; margin-bottom: 10px; }
.wet-sig-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; }
.wet-sig-col .line { border-bottom: 1px solid #333; height: 26px; margin-bottom: 3px; }
.wet-sig-col .label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #555; }
.wet-sig-col .sub { font-size: 9px; color: #888; }
.doc-footer { border: 2px solid #111; border-top: 1px solid #bbb; display: flex; justify-content: space-between; align-items: center; padding: 4px 10px; font-size: 9px; color: #888; }
@media print { .action-bar { display: none !important; } body { padding: 10px 14px; } }
</style>
</head>
<body>
<div class="page">
  <div class="action-bar">
    <span style="font-size:11px;font-weight:700;color:#0ea5e9;letter-spacing:0.05em;">WORK ORDER PLANNING — BLANK SAMPLE</span>
    <span style="display:flex;gap:8px;">
      <button id="pv-close" class="btn btn-close">Close</button>
      <button id="pv-print" class="btn btn-print">Print / Save PDF</button>
    </span>
  </div>
  <div class="doc-header">
    <div class="logo-cell"><img src="${LST_LOGO}" alt="ShopTrack 360" /></div>
    <div class="title-cell">
      <div class="doc-title">Work Order Planning</div>
      <div class="doc-subtitle">MRO / Manufacturing</div>
    </div>
    <div class="client-cell">
      <img class="client-logo-img" src="${CLIENT_LOGO}" alt="Client Logo" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
      <div class="client-logo-placeholder" style="display:none;">CLIENT LOGO</div>
    </div>
  </div>
  <div class="meta-row">
    <div class="meta-cell"><div class="meta-label">WO Planning #</div><div class="meta-value" style="color:#bbb;">___________</div></div>
    <div class="meta-cell"><div class="meta-label">Aircraft S/N</div><div class="meta-value" style="color:#bbb;">___________</div></div>
    <div class="meta-cell"><div class="meta-label">Task #</div><div class="meta-value" style="color:#bbb;">___________</div></div>
    <div class="meta-cell"><div class="meta-label">Initiated By</div><div class="meta-value" style="color:#bbb;">___________</div></div>
  </div>
  <table class="band-blue">
    <tr class="sec-hdr"><td colspan="4">Section 1 — Work Order Description</td></tr>
    <tr><td class="lbl">WO Type</td><td class="val">MRO / Manufacturing</td><td class="lbl">Planned Date</td><td class="val"></td></tr>
    <tr><td colspan="4" class="text-area" style="min-height:56px;"><em style="color:#bbb;">Work order description / scope summary...</em></td></tr>
    <tr class="sig-hdr"><td colspan="4">Section 1 Sign-Off — Engineering / Planner</td></tr>
    <tr class="sig-data">
      <td style="width:33%;"><div class="sig-name-line"></div><div class="sig-sub">Name / Signature</div></td>
      <td style="width:22%;"><div class="sig-name-line"></div><div class="sig-sub">Stamp #</div></td>
      <td style="width:22%;"><div class="sig-name-line"></div><div class="sig-sub">Date</div></td>
      <td style="width:23%;"><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>
  </table>
  <table class="band-indigo">
    <tr class="sec-hdr"><td colspan="4">Section 2 — Scope, References &amp; Tooling</td></tr>
    <tr><td class="lbl">Estimated Hours</td><td class="val"></td><td class="lbl">Maintenance Manual</td><td class="val"></td></tr>
    <tr><td colspan="4" class="text-area" style="min-height:40px;"><em style="color:#bbb;">Planned steps / scope notes...</em></td></tr>
    <tr><td class="lbl">Chapters</td><td class="val-wide" colspan="3"></td></tr>
    <tr><td class="lbl">Drawings</td><td class="val-wide" colspan="3"></td></tr>
    <tr><td class="lbl">Special Tooling</td><td class="val-wide" colspan="3"></td></tr>
    <tr class="sig-hdr"><td colspan="4">Section 2 Sign-Off — Engineering / Planner</td></tr>
    <tr class="sig-data">
      <td><div class="sig-name-line"></div><div class="sig-sub">Name / Signature</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Stamp #</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Date</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>
  </table>
  <table class="band-yellow">
    <tr class="sec-hdr"><td colspan="4">Section 3 — Parts &amp; Materials</td></tr>
    <tr><td class="lbl">Material Certs Required</td><td class="val-wide" colspan="3"></td></tr>
    <tr><td colspan="4" class="text-area" style="min-height:56px;"><em style="color:#bbb;">Parts list: part number, description, quantity...</em></td></tr>
    <tr class="sig-hdr"><td colspan="4">Section 3 Sign-Off — Parts / Stores</td></tr>
    <tr class="sig-data">
      <td><div class="sig-name-line"></div><div class="sig-sub">Name / Signature</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Stamp #</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Date</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>
  </table>
  <table class="band-teal">
    <tr class="sec-hdr"><td colspan="4">Section 4 — Work Execution &amp; Completion</td></tr>
    <tr><td class="lbl">Actual Hours</td><td class="val"></td><td class="lbl">Tech Stamp</td><td class="val"></td></tr>
    <tr><td colspan="4" class="text-area" style="min-height:56px;"><em style="color:#bbb;">Step-by-step execution notes, tech stamps per step...</em></td></tr>
    <tr><td colspan="4" class="text-area" style="min-height:40px;"><em style="color:#bbb;">Completion notes...</em></td></tr>
    <tr class="sig-hdr"><td colspan="4">Section 4 Sign-Off — Technician</td></tr>
    <tr class="sig-data">
      <td><div class="sig-name-line"></div><div class="sig-sub">Name / Signature</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Stamp #</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Date</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>
  </table>
  <table class="band-cyan">
    <tr class="sec-hdr"><td colspan="4">Section 5 — QA Inspection #1</td></tr>
    <tr><td class="lbl">QA Result</td><td class="val"></td><td class="lbl">QA Stamp</td><td class="val"></td></tr>
    <tr><td colspan="4" class="text-area" style="min-height:40px;"><em style="color:#bbb;">QA inspection notes...</em></td></tr>
    <tr class="sig-hdr"><td colspan="4">Section 5 Sign-Off — QA Inspector</td></tr>
    <tr class="sig-data">
      <td><div class="sig-name-line"></div><div class="sig-sub">Name / Signature</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Stamp #</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Date</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>
  </table>
  <table class="band-green">
    <tr class="sec-hdr"><td colspan="4">Section 6 — QA Final Sign-Off</td></tr>
    <tr><td class="lbl">Final QA Result</td><td class="val"></td><td class="lbl">QA Stamp</td><td class="val"></td></tr>
    <tr><td colspan="4" class="text-area" style="min-height:40px;"><em style="color:#bbb;">Final QA notes...</em></td></tr>
    <tr class="sig-hdr"><td colspan="4">Section 6 Sign-Off — QA Final</td></tr>
    <tr class="sig-data">
      <td><div class="sig-name-line"></div><div class="sig-sub">Name / Signature</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Stamp #</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Date</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>
  </table>
  <table class="band-slate">
    <tr class="sec-hdr"><td colspan="4">Section 7 — Supervisor Close-Out</td></tr>
    <tr><td class="lbl">Close-Out Notes</td><td class="val-wide" colspan="3"></td></tr>
    <tr class="sig-hdr"><td colspan="4">Section 7 Sign-Off — Supervisor</td></tr>
    <tr class="sig-data">
      <td><div class="sig-name-line"></div><div class="sig-sub">Name / Signature</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Stamp #</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Date</div></td>
      <td><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>
  </table>
  <div class="doc-footer">
    <span>ShopTrack 360 — Work Order Planning Form</span>
    <span>BLANK SAMPLE — No data saved</span>
    <span>Printed: ${new Date().toLocaleDateString('en-US')}</span>
  </div>
</div>
<script>
  document.getElementById("pv-close").addEventListener("click", function() { window.close(); });
  document.getElementById("pv-print").addEventListener("click", function() { window.print(); });
</script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    // Revoke the object URL after the window has loaded to free memory
    win.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
  } else {
    URL.revokeObjectURL(url);
    window.alert(
      'Popup blocked by your browser.\n\n' +
      'To open the WO Form Sample:\n' +
      '1. Look for a blocked popup icon in your browser address bar\n' +
      '2. Click it and select "Always allow popups from shoptrack360.com"\n' +
      '3. Then click the button again.'
    );
  }
}

// ─── WO Electronic Form (sample — no save) ───────────────────────────────────

interface WoFormState {
  woNumber: string; woType: string; aircraftSN: string; taskNumber: string;
  revLevel: string; plannedDate: string; initiatedBy: string;
  // S1
  woDescription: string; s1SignedBy: string; s1Date: string;
  // S2
  estimatedHours: string; maintenanceManual: string; scopeNotes: string;
  chapters: string; drawings: string; specialTooling: string; s2SignedBy: string; s2Date: string;
  // S3
  parts: string; partsNotes: string; materialCertsRequired: string; s3SignedBy: string; s3Date: string;
  // S4
  actualHours: string; techStamp: string; completionNotes: string; s4SignedBy: string; s4Date: string;
  // S5
  qa1Result: string; qa1Notes: string; qa1Stamp: string; s5SignedBy: string; s5Date: string;
  // S6
  qaFinalResult: string; qaFinalNotes: string; qaFinalStamp: string; s6SignedBy: string; s6Date: string;
  // S7
  closeOutNotes: string; s7SignedBy: string; s7Date: string;
}

const EMPTY_WO: WoFormState = {
  woNumber: '', woType: 'mro', aircraftSN: '', taskNumber: '', revLevel: '', plannedDate: '', initiatedBy: '',
  woDescription: '', s1SignedBy: '', s1Date: '',
  estimatedHours: '', maintenanceManual: '', scopeNotes: '', chapters: '', drawings: '', specialTooling: '', s2SignedBy: '', s2Date: '',
  parts: '', partsNotes: '', materialCertsRequired: '', s3SignedBy: '', s3Date: '',
  actualHours: '', techStamp: '', completionNotes: '', s4SignedBy: '', s4Date: '',
  qa1Result: '', qa1Notes: '', qa1Stamp: '', s5SignedBy: '', s5Date: '',
  qaFinalResult: '', qaFinalNotes: '', qaFinalStamp: '', s6SignedBy: '', s6Date: '',
  closeOutNotes: '', s7SignedBy: '', s7Date: '',
};

// Reuse NcrSection/NcrField/liveInputStyle/liveTextareaStyle/liveSelectStyle from above

function ElectronicWoForm({ onBack }: { onBack: () => void }) {
  const [form, setForm] = useState<WoFormState>(EMPTY_WO);
  const [sections, setSections] = useState({ s1: true, s2: false, s3: false, s4: false, s5: false, s6: false, s7: false });

  function setField(key: keyof WoFormState, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }
  function toggleSection(key: keyof typeof sections) {
    // eslint-disable-next-line security/detect-object-injection
    setSections((s) => ({ ...s, [key]: !s[key] }));
  }

  return (
    <div className="pl-5 pr-8 py-4 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button type="button" onClick={onBack}
          className="flex items-center gap-1 text-[9px] font-mono tracking-[0.15em] uppercase px-2 py-1 rounded-sm"
          style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)', background: 'transparent', cursor: 'pointer' }}>
          <ChevronDown size={10} style={{ transform: 'rotate(90deg)' }} /> Back
        </button>
        <div className="flex-1">
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>
            Electronic WO Planning Form
          </p>
        </div>
        <span className="text-[8px] font-mono px-2 py-1 rounded-sm tracking-[0.15em] uppercase"
          style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.4)' }}>
          Sample — Data not saved
        </span>
      </div>

      <div className="flex flex-col gap-3">
        {/* Header fields */}
        <div className="border rounded-sm p-4 grid grid-cols-2 md:grid-cols-3 gap-4"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--background))' }}>
          <NcrField label="WO Planning #">
            <input style={liveInputStyle} value={form.woNumber} onChange={(e) => setField('woNumber', e.target.value)} placeholder="WOP-0001" />
          </NcrField>
          <NcrField label="WO Type">
            <select style={liveSelectStyle} value={form.woType} onChange={(e) => setField('woType', e.target.value)}>
              <option value="mro">MRO / Maintenance</option>
              <option value="mfg">Manufacturing / Production</option>
            </select>
          </NcrField>
          <NcrField label="Aircraft S/N">
            <input style={liveInputStyle} value={form.aircraftSN} onChange={(e) => setField('aircraftSN', e.target.value)} placeholder="e.g. SN-1042" />
          </NcrField>
          <NcrField label="Task #">
            <input style={liveInputStyle} value={form.taskNumber} onChange={(e) => setField('taskNumber', e.target.value)} placeholder="e.g. T-5003" />
          </NcrField>
          <NcrField label="Rev Level">
            <input style={liveInputStyle} value={form.revLevel} onChange={(e) => setField('revLevel', e.target.value)} placeholder="e.g. Rev A" />
          </NcrField>
          <NcrField label="Planned Date">
            <input type="date" style={liveInputStyle} value={form.plannedDate} onChange={(e) => setField('plannedDate', e.target.value)} />
          </NcrField>
          <NcrField label="Initiated By" full>
            <input style={liveInputStyle} value={form.initiatedBy} onChange={(e) => setField('initiatedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
        </div>

        {/* Section 1 */}
        <NcrSection title="Section 1 — Work Order Description" open={sections.s1} onToggle={() => toggleSection('s1')}>
          <NcrField label="WO Description" full>
            <textarea style={liveTextareaStyle} value={form.woDescription} onChange={(e) => setField('woDescription', e.target.value)} placeholder="Describe the work order scope and objectives…" />
          </NcrField>
          <NcrField label="Signed By (Engineering / Planner)">
            <input style={liveInputStyle} value={form.s1SignedBy} onChange={(e) => setField('s1SignedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
          <NcrField label="Sign-Off Date">
            <input type="date" style={liveInputStyle} value={form.s1Date} onChange={(e) => setField('s1Date', e.target.value)} />
          </NcrField>
        </NcrSection>

        {/* Section 2 */}
        <NcrSection title="Section 2 — Scope, References &amp; Tooling" open={sections.s2} onToggle={() => toggleSection('s2')}>
          <NcrField label="Estimated Hours">
            <input style={liveInputStyle} value={form.estimatedHours} onChange={(e) => setField('estimatedHours', e.target.value)} placeholder="e.g. 4.5" />
          </NcrField>
          <NcrField label="Maintenance Manual">
            <input style={liveInputStyle} value={form.maintenanceManual} onChange={(e) => setField('maintenanceManual', e.target.value)} placeholder="Manual ref #" />
          </NcrField>
          <NcrField label="Scope / Planned Steps" full>
            <textarea style={liveTextareaStyle} value={form.scopeNotes} onChange={(e) => setField('scopeNotes', e.target.value)} placeholder="List planned steps or scope notes…" />
          </NcrField>
          <NcrField label="Chapters">
            <input style={liveInputStyle} value={form.chapters} onChange={(e) => setField('chapters', e.target.value)} placeholder="e.g. Ch. 5, Ch. 12" />
          </NcrField>
          <NcrField label="Drawings">
            <input style={liveInputStyle} value={form.drawings} onChange={(e) => setField('drawings', e.target.value)} placeholder="Drawing numbers" />
          </NcrField>
          <NcrField label="Special Tooling">
            <input style={liveInputStyle} value={form.specialTooling} onChange={(e) => setField('specialTooling', e.target.value)} placeholder="Tool IDs / descriptions" />
          </NcrField>
          <NcrField label="Signed By (Engineering / Planner)">
            <input style={liveInputStyle} value={form.s2SignedBy} onChange={(e) => setField('s2SignedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
          <NcrField label="Sign-Off Date">
            <input type="date" style={liveInputStyle} value={form.s2Date} onChange={(e) => setField('s2Date', e.target.value)} />
          </NcrField>
        </NcrSection>

        {/* Section 3 */}
        <NcrSection title="Section 3 — Parts &amp; Materials" open={sections.s3} onToggle={() => toggleSection('s3')}>
          <NcrField label="Material Certs Required">
            <select style={liveSelectStyle} value={form.materialCertsRequired} onChange={(e) => setField('materialCertsRequired', e.target.value)}>
              <option value="">— Select —</option>
              <option>Yes</option><option>No</option><option>N/A</option>
            </select>
          </NcrField>
          <div />
          <NcrField label="Parts List" full>
            <textarea style={liveTextareaStyle} value={form.parts} onChange={(e) => setField('parts', e.target.value)} placeholder="Part #, description, quantity (one per line)…" />
          </NcrField>
          <NcrField label="Parts Notes" full>
            <textarea style={{ ...liveTextareaStyle, minHeight: '48px' }} value={form.partsNotes} onChange={(e) => setField('partsNotes', e.target.value)} placeholder="Additional parts / materials notes…" />
          </NcrField>
          <NcrField label="Signed By (Parts / Stores)">
            <input style={liveInputStyle} value={form.s3SignedBy} onChange={(e) => setField('s3SignedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
          <NcrField label="Sign-Off Date">
            <input type="date" style={liveInputStyle} value={form.s3Date} onChange={(e) => setField('s3Date', e.target.value)} />
          </NcrField>
        </NcrSection>

        {/* Section 4 */}
        <NcrSection title="Section 4 — Work Execution &amp; Completion" open={sections.s4} onToggle={() => toggleSection('s4')}>
          <NcrField label="Actual Hours">
            <input style={liveInputStyle} value={form.actualHours} onChange={(e) => setField('actualHours', e.target.value)} placeholder="e.g. 3.75" />
          </NcrField>
          <NcrField label="Tech Stamp">
            <input style={liveInputStyle} value={form.techStamp} onChange={(e) => setField('techStamp', e.target.value)} placeholder="Technician stamp #" />
          </NcrField>
          <NcrField label="Completion Notes" full>
            <textarea style={liveTextareaStyle} value={form.completionNotes} onChange={(e) => setField('completionNotes', e.target.value)} placeholder="Step-by-step execution notes, completion summary…" />
          </NcrField>
          <NcrField label="Signed By (Technician)">
            <input style={liveInputStyle} value={form.s4SignedBy} onChange={(e) => setField('s4SignedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
          <NcrField label="Sign-Off Date">
            <input type="date" style={liveInputStyle} value={form.s4Date} onChange={(e) => setField('s4Date', e.target.value)} />
          </NcrField>
        </NcrSection>

        {/* Section 5 */}
        <NcrSection title="Section 5 — QA Inspection #1" open={sections.s5} onToggle={() => toggleSection('s5')}>
          <NcrField label="QA Result">
            <select style={liveSelectStyle} value={form.qa1Result} onChange={(e) => setField('qa1Result', e.target.value)}>
              <option value="">— Select —</option>
              <option>Approved</option><option>Approved with Comments</option><option>Rejected</option>
            </select>
          </NcrField>
          <NcrField label="QA Stamp">
            <input style={liveInputStyle} value={form.qa1Stamp} onChange={(e) => setField('qa1Stamp', e.target.value)} placeholder="QA stamp #" />
          </NcrField>
          <NcrField label="QA Notes" full>
            <textarea style={liveTextareaStyle} value={form.qa1Notes} onChange={(e) => setField('qa1Notes', e.target.value)} placeholder="QA inspection findings and notes…" />
          </NcrField>
          <NcrField label="Signed By (QA Inspector)">
            <input style={liveInputStyle} value={form.s5SignedBy} onChange={(e) => setField('s5SignedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
          <NcrField label="Sign-Off Date">
            <input type="date" style={liveInputStyle} value={form.s5Date} onChange={(e) => setField('s5Date', e.target.value)} />
          </NcrField>
        </NcrSection>

        {/* Section 6 */}
        <NcrSection title="Section 6 — QA Final Sign-Off" open={sections.s6} onToggle={() => toggleSection('s6')}>
          <NcrField label="Final QA Result">
            <select style={liveSelectStyle} value={form.qaFinalResult} onChange={(e) => setField('qaFinalResult', e.target.value)}>
              <option value="">— Select —</option>
              <option>Approved</option><option>Approved with Comments</option><option>Rejected</option>
            </select>
          </NcrField>
          <NcrField label="QA Final Stamp">
            <input style={liveInputStyle} value={form.qaFinalStamp} onChange={(e) => setField('qaFinalStamp', e.target.value)} placeholder="QA stamp #" />
          </NcrField>
          <NcrField label="Final QA Notes" full>
            <textarea style={liveTextareaStyle} value={form.qaFinalNotes} onChange={(e) => setField('qaFinalNotes', e.target.value)} placeholder="Final QA sign-off notes…" />
          </NcrField>
          <NcrField label="Signed By (QA Final)">
            <input style={liveInputStyle} value={form.s6SignedBy} onChange={(e) => setField('s6SignedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
          <NcrField label="Sign-Off Date">
            <input type="date" style={liveInputStyle} value={form.s6Date} onChange={(e) => setField('s6Date', e.target.value)} />
          </NcrField>
        </NcrSection>

        {/* Section 7 */}
        <NcrSection title="Section 7 — Supervisor Close-Out" open={sections.s7} onToggle={() => toggleSection('s7')}>
          <NcrField label="Close-Out Notes" full>
            <textarea style={liveTextareaStyle} value={form.closeOutNotes} onChange={(e) => setField('closeOutNotes', e.target.value)} placeholder="Supervisor close-out notes and final remarks…" />
          </NcrField>
          <NcrField label="Signed By (Supervisor)">
            <input style={liveInputStyle} value={form.s7SignedBy} onChange={(e) => setField('s7SignedBy', e.target.value)} placeholder="Name / Stamp #" />
          </NcrField>
          <NcrField label="Sign-Off Date">
            <input type="date" style={liveInputStyle} value={form.s7Date} onChange={(e) => setField('s7Date', e.target.value)} />
          </NcrField>
        </NcrSection>

        {/* Reset */}
        <div className="flex justify-end pt-1">
          <button type="button"
            onClick={() => { setForm(EMPTY_WO); setSections({ s1: true, s2: false, s3: false, s4: false, s5: false, s6: false, s7: false }); }}
            className="text-[9px] font-mono tracking-[0.15em] uppercase px-3 py-1.5 rounded-sm transition-colors"
            style={{ color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.3)', background: 'transparent', cursor: 'pointer' }}>
            Reset Form
          </button>
        </div>
      </div>
    </div>
  );
}

export function WoFormReport() {
  const [view, setView] = useState<'tiles' | 'electronic' | 'hardcopy'>('tiles');

  if (view === 'electronic') return <ElectronicWoForm onBack={() => setView('tiles')} />;

  return (
    <div className="pl-5 pr-8 py-4 max-w-4xl mx-auto">
      <div className="mb-6">
        <p className="text-[10px] tracking-[0.25em] uppercase font-mono font-semibold mb-1" style={{ color: 'hsl(var(--primary))' }}>
          WO Form Sample
        </p>
        <p className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
          Select a form type to preview. No data is saved in either view.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Electronic tile */}
        <button type="button" onClick={() => setView('electronic')}
          className="text-left rounded-sm border p-5 flex flex-col gap-3"
          style={{ borderColor: 'hsl(var(--primary) / 0.25)', background: 'hsl(var(--card))', cursor: 'pointer' }}>
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-8 h-8 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.12)' }}>
              <FilePen size={16} style={{ color: 'hsl(var(--primary))' }} />
            </div>
            <span className="text-[10px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>
              Electronic Form
            </span>
          </div>
          <p className="text-[10px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Interactive on-screen WO Planning form. All 7 sections are live and editable — explore the full digital workflow. Data is not saved.
          </p>
          <div className="flex items-center gap-1 text-[9px] font-mono" style={{ color: 'hsl(var(--primary) / 0.7)' }}>
            Open Electronic Form <ChevronDown size={10} style={{ transform: 'rotate(-90deg)' }} />
          </div>
        </button>

        {/* Hard copy tile */}
        <button type="button" onClick={openBlankWoForm}
          className="text-left rounded-sm border p-5 flex flex-col gap-3"
          style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.35)', background: 'hsl(var(--card))', cursor: 'pointer' }}>
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-8 h-8 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.12)' }}>
              <Printer size={16} style={{ color: 'hsl(var(--portal-status-amber))' }} />
            </div>
            <span className="text-[10px] tracking-[0.2em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--portal-status-amber))' }}>
              Hard Copy / Print
            </span>
          </div>
          <p className="text-[10px] font-mono leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Blank print-ready WO Planning form showing all 7 sections — Description, Scope, Parts, Execution, QA #1, QA Final, and Supervisor Close-Out. Mirrors the physical paper form. Printable.
          </p>
          <div className="flex items-center gap-1 text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-amber) / 0.8)' }}>
            Open Print Sample <ChevronDown size={10} style={{ transform: 'rotate(-90deg)' }} />
          </div>
        </button>
      </div>
    </div>
  );
}

// ─── Stockroom Movement Report ────────────────────────────────────────────────

interface StockroomMovementRow {
  id: number;
  identifier: string;
  partNumber: string | null;
  kitNumber: string | null;
  description: string;
  movementType: string;
  quantity: number;
  quantityAfter: number;
  referencePo: string | null;
  referenceWo: string | null;
  referenceTask: string | null;
  referenceAcSn: string | null;
  performedBy: string;
  notes: string | null;
  createdAt: string | null;
}

function movementTypeColor(t: string): string {
  switch ((t ?? '').toUpperCase()) {
    case 'RECEIVE':    return 'hsl(var(--portal-status-green))';
    case 'ISSUE':      return 'hsl(var(--portal-status-blue))';
    case 'ADJUSTMENT': return 'hsl(var(--portal-status-amber))';
    case 'COUNT':      return 'hsl(var(--primary))';
    case 'RETURN':     return 'hsl(var(--portal-status-red))';
    default:           return 'hsl(var(--muted-foreground))';
  }
}

export function StockroomMovementReport({ filters, period }: { filters: FilterState; period: PeriodId }) {
  const params = new URLSearchParams({ period });
  if (filters.sn.length) params.set('sn', filters.sn.join(','));
  const { data, loading } = useReportData<{ rows: StockroomMovementRow[] }>(
    `/api/reports/stockroom-movement?${params}`,
    [period, filters.sn.join(',')]
  );
  const rows = data?.rows ?? [];

  if (loading) return <LoadingRow />;

  return (
    <ReportTable
      columns={['Type', 'Identifier', 'Description', 'Qty', 'Qty After', 'Ref PO', 'Ref WO', 'Performed By', 'Date']}
      empty={rows.length === 0}>
      {rows.map((row, ri) => (
        <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
          <RowNum n={ri} />
          <TCell color={movementTypeColor(row.movementType)} bold>{row.movementType}</TCell>
          <TCell bold>{row.identifier}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.description}</TCell>
          <TCell>{row.quantity}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.quantityAfter}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.referencePo ?? '—'}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{row.referenceWo ?? '—'}</TCell>
          <TCell>{row.performedBy}</TCell>
          <TCell color="hsl(var(--muted-foreground))">{fmtDate(row.createdAt)}</TCell>
        </tr>
      ))}
    </ReportTable>
  );
}

// ─── Team Hours Rollup Report ─────────────────────────────────────────────────

interface TeamHoursRow {
  team:        string;
  totalHours:  number;
  reworkHours: number;
  taskCount:   number;
  techCount:   number;
}

interface TeamHoursRollupData {
  teams:      TeamHoursRow[];
  grandTotal: number;
  asOf:       string;
}

export function TeamHoursRollupReport({ filters }: { filters: FilterState; period: PeriodId }) {
  const snParam = filters.sn.length > 0 ? filters.sn.join(',') : '';
  const url = snParam
    ? `/api/reports/team-hours-rollup?sn=${encodeURIComponent(snParam)}`
    : '/api/reports/team-hours-rollup';
  const { data, loading } = useReportData<TeamHoursRollupData>(
    url,
    [snParam],
  );

  const rows   = data?.teams ?? [];
  const grand  = data?.grandTotal ?? 0;
  const asOf   = data?.asOf ? new Date(data.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  const maxHrs = rows.length > 0 ? Math.max(...rows.map(r => r.totalHours)) : 1;

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <p className="text-[13px] font-semibold" style={{ color: 'hsl(var(--foreground))' }}>Team Hours Rollup</p>
          <p className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Total hours clocked per team — COMPLETE timesheets only
            {asOf && <span className="ml-2 opacity-60">as of {asOf}</span>}
          </p>
        </div>
      </div>

      {loading && !data && (
        <p className="text-[12px] font-mono py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
      )}

      {!loading && rows.length === 0 && (
        <p className="text-[12px] font-mono py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>No completed timesheet data found.</p>
      )}

      {rows.length > 0 && (
        <>
          {/* Bar chart */}
          <div className="flex flex-col gap-2">
            {rows.map((row) => {
              const pct        = maxHrs > 0 ? (row.totalHours / maxHrs) * 100 : 0;
              const reworkPct  = row.totalHours > 0 ? (row.reworkHours / row.totalHours) * 100 : 0;
              return (
                <div key={row.team} className="flex items-center gap-3 min-w-0">
                  <span className="text-[11px] font-mono w-28 shrink-0 truncate text-right" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.team}</span>
                  <div className="flex-1 relative h-5 rounded" style={{ background: 'hsl(var(--muted) / 0.4)' }}>
                    {/* Total bar */}
                    <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${pct}%`, background: 'hsl(var(--primary) / 0.7)' }} />
                    {/* Rework sub-bar */}
                    {reworkPct > 0 && (
                      <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${pct * (reworkPct / 100)}%`, background: 'hsl(var(--portal-status-amber) / 0.85)' }} />
                    )}
                  </div>
                  <span className="text-[11px] font-mono tabular-nums w-16 shrink-0" style={{ color: 'hsl(var(--foreground))' }}>
                    {row.totalHours.toFixed(1)} hrs
                  </span>
                </div>
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex items-center gap-4 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-2 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.7)' }} />
              Total hours
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-2 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.85)' }} />
              Rework hours
            </span>
          </div>

          {/* Detail table */}
          <div className="overflow-x-auto">
            <table style={{ minWidth: 'max-content' }} className="text-[12px] font-mono border-collapse w-full">
              <thead>
                <tr style={{ borderBottom: '1px solid hsl(var(--border))' }}>
                  {['TEAM', 'TOTAL HRS', 'REWORK HRS', 'REWORK %', 'TASKS', 'TECHS'].map((col) => (
                    <th key={col} className="text-left pb-2 pr-6 font-normal tracking-[0.12em] text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const reworkPct = row.totalHours > 0 ? ((row.reworkHours / row.totalHours) * 100).toFixed(1) : '0.0';
                  return (
                    <tr key={row.team} style={{ borderBottom: '1px solid hsl(var(--border) / 0.4)' }}>
                      <td className="py-1.5 pr-6 font-medium" style={{ color: 'hsl(var(--foreground))' }}>{row.team}</td>
                      <td className="py-1.5 pr-6 tabular-nums" style={{ color: 'hsl(var(--foreground))' }}>{row.totalHours.toFixed(1)}</td>
                      <td className="py-1.5 pr-6 tabular-nums" style={{ color: row.reworkHours > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>{row.reworkHours.toFixed(1)}</td>
                      <td className="py-1.5 pr-6 tabular-nums" style={{ color: row.reworkHours > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>{reworkPct}%</td>
                      <td className="py-1.5 pr-6 tabular-nums" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.taskCount}</td>
                      <td className="py-1.5 pr-6 tabular-nums" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.techCount}</td>
                    </tr>
                  );
                })}
                {/* Grand total row */}
                <tr style={{ borderTop: '1px solid hsl(var(--border))' }}>
                  <td className="pt-2 pr-6 font-bold tracking-wide text-[11px]" style={{ color: 'hsl(var(--foreground))' }}>TOTAL</td>
                  <td className="pt-2 pr-6 tabular-nums font-bold" style={{ color: 'hsl(var(--primary))' }}>{grand.toFixed(1)}</td>
                  <td className="pt-2 pr-6 tabular-nums font-bold" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                    {rows.reduce((s, r) => s + r.reworkHours, 0).toFixed(1)}
                  </td>
                  <td className="pt-2 pr-6 tabular-nums font-bold" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                    {grand > 0 ? ((rows.reduce((s, r) => s + r.reworkHours, 0) / grand) * 100).toFixed(1) : '0.0'}%
                  </td>
                  <td className="pt-2 pr-6 tabular-nums font-bold" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {rows.reduce((s, r) => s + r.taskCount, 0)}
                  </td>
                  <td className="pt-2 pr-6" style={{ color: 'hsl(var(--muted-foreground))' }}>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export const EVT_REPORTS_OPEN = 'lst:reports-open';
/** Fired whenever the panel opens or closes. detail: { open: boolean, filters: FilterState, activeReport: ReportId, activePeriod: PeriodId } */
export const EVT_REPORTS_STATE = 'lst:reports-state';

export type { FilterState, ReportId, PeriodId };

export default function ReportsSection({ woTemplateEnabled = true }: {woTemplateEnabled?: boolean;}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [activeReport, setActiveReport] = useState<ReportId>('task-timesheet');
  const [activePeriod, setActivePeriod] = useState<PeriodId>('last7');
  const [filters, setFilters] = useState<FilterState>({ sn: [], task: [], wo: [], po: [], date: '', line: '' });
  const [productLines, setProductLines] = useState<string[]>([]);
  const [snSuggestions, setSnSuggestions] = useState<string[] | null>(null);
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  // true when opened via a shortcut button — hides pill nav, shows direct report view
  const [shortcutMode, setShortcutMode] = useState(false);

  const activeReportDef = REPORTS.find((r) => r.id === activeReport)!;
  const filterCount = filters.sn.length + filters.task.length + filters.wo.length + filters.po.length + (filters.date ? 1 : 0) + (filters.line ? 1 : 0);
  const hasAnyFilter = filterCount > 0;

  // Broadcast state to workspace (KPI crossfade + shortcut mode)
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(EVT_REPORTS_STATE, {
      detail: { open, filters, activeReport, activePeriod, shortcutMode }
    }));
  }, [open, filters, activeReport, activePeriod, shortcutMode]);

  // Allow workspace to clear shortcut mode remotely
  useEffect(() => {
    function onClearShortcut() {setShortcutMode(false);}
    window.addEventListener('lst:reports-clear-shortcut', onClearShortcut);
    return () => window.removeEventListener('lst:reports-clear-shortcut', onClearShortcut);
  }, []);

  function addChip(key: keyof Omit<FilterState, 'date'>, value: string) {
    // eslint-disable-next-line security/detect-object-injection
    setFilters((f) => ({ ...f, [key]: [...(f[key] as string[]), value] }));
  }
  function removeChip(key: keyof Omit<FilterState, 'date'>, value: string) {
    // eslint-disable-next-line security/detect-object-injection
    setFilters((f) => ({ ...f, [key]: (f[key] as string[]).filter((v) => v !== value) }));
  }
  function clearField(key: keyof Omit<FilterState, 'date'>) {
    setFilters((f) => ({ ...f, [key]: [] }));
  }
  function clearAll() {
    setFilters({ sn: [], task: [], wo: [], po: [], date: '', line: '' });
  }

  // Load aircraft models once for the Model / MRO dropdown
  useEffect(() => {
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    fetch('/api/portal/aircraft-models', {
      headers: token ? { 'X-Portal-Token': token } : {},
    })
      .then((r) => r.ok ? r.json() : [])
      .then((rows: { model: string; productLine: string }[] | string[]) => {
        // API returns { model, productLine }[] — extract model strings.
        // Guard against a legacy string[] shape just in case.
        const models = rows.map((r) => (typeof r === 'string' ? r : r.model));
        setProductLines(models);
        // Clear any stale filter value that no longer exists in the new option list
        setFilters((f) => f.line && !models.includes(f.line) ? { ...f, line: '' } : f);
      })
      .catch(() => { /* best-effort */ });
  }, []);

  // Fetch S/N suggestions scoped to the selected model
  useEffect(() => {
    if (!filters.line) { setSnSuggestions(null); return; }
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    fetch(`/api/reports/sn-list?model=${encodeURIComponent(filters.line)}`, {
      headers: token ? { 'X-Portal-Token': token } : {},
    })
      .then((r) => r.ok ? r.json() : { sns: [] })
      .then((data: { sns: string[] }) => setSnSuggestions(data.sns ?? []))
      .catch(() => setSnSuggestions([]));
  }, [filters.line]);

  async function sendComplianceReport() {
    const reportKey = activeReport === 'tooling-cert-status' ? 'tooling-certs' : 'employee-training';
    setEmailSending(true);
    setEmailStatus('idle');
    try {
      const res = await fetch('/api/admin/compliance-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ report: reportKey })
      });
      if (!res.ok) throw new Error(await res.text());
      setEmailStatus('sent');
    } catch {
      setEmailStatus('error');
    } finally {
      setEmailSending(false);
      setTimeout(() => setEmailStatus('idle'), 4000);
    }
  }

  const isComplianceReport = activeReport === 'tooling-cert-status' || activeReport === 'employee-training-log';

  const handleSelectReport = useCallback((id: ReportId) => {
    setActiveReport(id);
    setShortcutMode(true);
    setOpen(true);
  }, []);

  // Listen for right-column quick-jump events — opens panel and selects report
  useEffect(() => {
    function onReportSelect(e: Event) {
      const id = (e as CustomEvent<{id: string;}>).detail?.id;
      if (id) handleSelectReport(id);
    }
    window.addEventListener(EVT_REPORT_SELECT, onReportSelect);
    return () => window.removeEventListener(EVT_REPORT_SELECT, onReportSelect);
  }, [handleSelectReport]);

  // Listen for generic open event
  useEffect(() => {
    function onOpen() {setShortcutMode(false);setOpen(true);}
    window.addEventListener(EVT_REPORTS_OPEN, onOpen);
    return () => window.removeEventListener(EVT_REPORTS_OPEN, onOpen);
  }, []);

  // Listen for external clear-filters event (from KPI bar Clear All button)
  useEffect(() => {
    function onClear() {clearAll();}
    window.addEventListener('lst:reports-clear-filters', onClear);
    return () => window.removeEventListener('lst:reports-clear-filters', onClear);
  }, []);

  // Lock body scroll when panel is open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {document.body.style.overflow = '';};
  }, [open]);

  function renderReport() {
    switch (activeReport) {
      case 'task-timesheet':return <TaskTimesheetReport filters={filters} period={activePeriod} />;
      case 'wo-timesheet':return <WoTimesheetReport filters={filters} period={activePeriod} />;
      case 'qa-task':return <QaTaskApprovalsReport filters={filters} period={activePeriod} />;
      case 'qa-wo':return <QaWoReport filters={filters} period={activePeriod} />;
      case 'ncr-log':return <NcrLogReport filters={filters} period={activePeriod} />;
      case 'inventory':return <InventoryReport filters={filters} period={activePeriod} />;
      case 'rec-ncr':return <RecNcrReport filters={filters} period={activePeriod} />;
      case 'actual-hours':return <ActualHoursReport filters={filters} period={activePeriod} />;
      case 'wo-tracker-hours':return <WoTrackerHoursReport filters={filters} period={activePeriod} />;
      case 'qa-approvals':return <QaTaskApprovalsReport filters={filters} period={activePeriod} />;
      case 'rec-inspection':return <RecInspectionReport filters={filters} period={activePeriod} />;
      case 'stockroom-movement':return <StockroomMovementReport filters={filters} period={activePeriod} />;
      case 'qa-activities':return <QaActivitiesReport filters={filters} period="daily" />;
      case 'tooling-cert-status':return <ToolingCertStatusReport />;
      case 'employee-training-log':return <EmployeeTrainingLogReport />;
      case 'pir-book':return <PirBookLinkCard />;
      case 'ncr-form':return <NcrFormReport />;
      default:return <PlaceholderReport label={activeReportDef.label} />;
    }
  }

  const PERIODS: {id: PeriodId;label: string;}[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'last7', label: 'Last 7 Days' },
  { id: 'weekly', label: 'This Week' },
  { id: 'cum-monthly', label: 'Cum Monthly' },
  { id: 'cum-yearly', label: 'Cum Yearly' }];


  return (
    <AnimatePresence>
      {open &&
      <>
          {/* ── Backdrop ── */}
          <motion.div
          className="fixed inset-0 z-40"
          style={{ background: 'hsl(var(--background) / 0.75)', backdropFilter: 'blur(6px)' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: 'easeInOut' as const }}
          onClick={() => {setOpen(false);setShortcutMode(false);}} />
        

          {/* ── Right-side slide-over panel ── */}
          <motion.div
          className="fixed top-0 right-0 bottom-0 z-50 flex flex-col"
          style={{
            width: 'min(92vw, 920px)',
            background: 'hsl(var(--background))',
            borderLeft: '3px solid hsl(var(--panel-edge))',
            boxShadow: '-20px 0 60px hsl(var(--background) / 0.98)'
          }}
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'tween', duration: 0.38, ease: [0.25, 0.1, 0.1, 1.0] }}>

            {/* ── Panel header bar ── */}
            <div
            className="flex items-center justify-between pl-4 pr-3 shrink-0"
            style={{
              height: '46px',
              background: 'hsl(var(--card))',
              borderBottom: '1px solid hsl(var(--primary) / 0.25)'
            }}>
              {/* Left: logo + label */}
              <span className="flex items-center gap-3 shrink-0">
                <img src="/airo-assets/images/logo/horizontal" alt="ShopTrack 360" className="h-5 w-auto object-contain" />
                <span className="text-[9px] tracking-[0.3em] uppercase font-mono" style={{ color: 'hsl(var(--primary) / 0.5)' }}>|</span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'hsl(var(--portal-status-green))' }} />
                  <span className="text-[10px] tracking-[0.28em] uppercase font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>Reports</span>
                </span>
              </span>
              {/* Right: ✕ close */}
              <button
              type="button"
              onClick={() => {setOpen(false);setShortcutMode(false);}}
              className="flex items-center justify-center w-7 h-7 rounded-sm transition-colors"
              style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)', background: 'transparent' }}
              onMouseEnter={(e) => {e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)';e.currentTarget.style.color = 'hsl(var(--foreground))';}}
              onMouseLeave={(e) => {e.currentTarget.style.background = 'transparent';e.currentTarget.style.color = 'hsl(var(--muted-foreground))';}}
              aria-label="Close reports panel">
                <X size={12} />
              </button>
            </div>

            {/* ── Dashboard links sub-bar ── */}
            <div
            className="flex items-center gap-4 px-5 shrink-0 flex-wrap"
            style={{
              height: '36px',
              background: 'hsl(var(--card) / 0.6)',
              borderBottom: '1px solid hsl(var(--primary) / 0.12)'
            }}>
              {([
                { label: 'Looker G-Dash', href: 'https://datastudio.google.com/embed/reporting/bac9b50d-7638-4113-abdc-05bec4d9d9a9/page/dQAuF?rm=minimal', color: 'hsl(var(--primary))', external: true },
                { label: 'Pulse Dash', href: '/metrics', color: 'hsl(var(--portal-status-amber))', external: false },
                { label: 'G-Dash Monitor', href: '/gdash', color: 'hsl(var(--portal-status-green))', external: false },
                { label: 'KPIs-Dash', href: '/kpis-dash', color: 'hsl(var(--portal-status-blue))', external: false },
                { label: 'TS Dashboard', href: '/timesheet-dashboard', color: 'hsl(var(--primary))', external: false },
                { label: 'Looker Metrics', href: 'https://datastudio.google.com/reporting/4a5924f7-1294-4c35-8e24-64409b17a977', color: 'hsl(var(--portal-status-amber))', external: true },
              ] as { label: string; href: string; color: string; external: boolean }[]).map(({ label, href, color, external }) => (
                external ? (
                  <a key={label} href={href} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1 text-[9px] font-mono font-semibold tracking-[0.1em] uppercase whitespace-nowrap transition-opacity hover:opacity-100 opacity-70"
                  style={{ color }}>
                    <ExternalLink size={9} />{label}
                  </a>
                ) : (
                  <button key={label} type="button" onClick={() => { setOpen(false); navigate(href); }}
                  className="flex items-center gap-1 text-[9px] font-mono font-semibold tracking-[0.1em] uppercase whitespace-nowrap transition-opacity hover:opacity-100 opacity-70"
                  style={{ color }}>
                    <ExternalLink size={9} />{label}
                  </button>
                )
              ))}
            </div>


            {/* ── Body: left nav sidebar + right content ── */}
            {/* overflow-visible so filter chip boxes in the right column can expand
                without being clipped; the scrollable data area handles its own overflow */}
            <div className="flex flex-1 min-h-0 overflow-visible">

              {/* ── Left nav sidebar ── */}
              <div className="flex flex-col shrink-0 overflow-y-auto"
                style={{ width: '196px', background: 'hsl(var(--card))', borderRight: '1px solid hsl(var(--primary) / 0.15)' }}>
                {shortcutMode &&
                <button type="button" onClick={() => setShortcutMode(false)}
                  className="flex items-center gap-1.5 mx-3 mt-3 mb-1 px-2 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-colors"
                  style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
                  onMouseEnter={(e) => {e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)';e.currentTarget.style.color = 'hsl(var(--foreground))';}}
                  onMouseLeave={(e) => {e.currentTarget.style.background = 'transparent';e.currentTarget.style.color = 'hsl(var(--muted-foreground))';}}>
                  ← All Reports
                </button>}
                {([
                  { group: 'Timesheet', ids: ['task-timesheet', 'wo-timesheet', 'actual-hours', 'team-hours-rollup', ...(woTemplateEnabled ? ['wo-tracker-hours'] : [])] },
                  { group: 'QA', ids: ['qa-task', 'ncr-log', 'ncr-dashboard', 'qa-approvals', 'qa-activities'] },
                  { group: 'Receiving', ids: ['rec-ncr', 'rec-inspection', 'inventory', 'stockroom-movement'] },
                  { group: 'Compliance', ids: ['tooling-cert-status', 'employee-training-log'] },
                  { group: 'Forms', ids: ['ncr-form', 'wo-form'] },
                  { group: 'Build Records', ids: ['pir-book'] },
                ] as { group: string; ids: string[] }[]).map(({ group, ids }) => (
                  <div key={group} className="px-3 pt-4 pb-1">
                    <p className="text-[8px] tracking-[0.25em] uppercase font-mono mb-1.5 px-1" style={{ color: 'hsl(var(--portal-status-amber))' }}>{group}</p>
                    {ids.map((id) => {
                      const def = REPORTS.find((r) => r.id === id);
                      if (!def) return null;
                      const { label, Icon } = def;
                      const isActive = activeReport === id;
                      return (
                        <button key={id} type="button"
                          onClick={() => { setActiveReport(id); setShortcutMode(false); }}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm text-left mb-0.5 transition-colors"
                          style={{
                            background: isActive ? 'hsl(var(--primary) / 0.15)' : 'transparent',
                            border: isActive ? '1px solid hsl(var(--primary) / 0.5)' : '1px solid transparent',
                            color: isActive ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))'
                          }}
                          onMouseEnter={(e) => { if (!isActive) { e.currentTarget.style.background = 'hsl(var(--primary) / 0.07)'; e.currentTarget.style.color = 'hsl(var(--foreground))'; } }}
                          onMouseLeave={(e) => { if (!isActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; } }}>
                          <Icon size={10} strokeWidth={2} className="shrink-0" />
                          <span className="text-[9px] font-mono font-semibold tracking-[0.04em] uppercase leading-tight">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* ── Right content column ── */}
              {/* overflow-visible here so the filter chip boxes can expand without being clipped;
                  the scrollable data area below handles its own overflow independently */}
              <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-visible">

                {/* Filters */}
                <div className="pl-4 pr-5 py-3 border-b shrink-0"
                  style={{ background: 'hsl(var(--card) / 0.5)', borderColor: 'hsl(var(--primary) / 0.15)' }}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[9px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--foreground))' }}>Filters</span>
                    {hasAnyFilter &&
                    <button type="button" onClick={clearAll}
                      className="text-[9px] font-mono px-2 py-0.5 rounded-sm"
                      style={{ color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.4)' }}>
                      Clear All
                    </button>}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {activeReportDef.filters.includes('date') &&
                    <div className="col-span-3 flex items-center gap-3">
                      <label className="text-[9px] font-mono uppercase tracking-[0.22em] font-semibold shrink-0" style={{ color: 'hsl(var(--primary))' }}>Date</label>
                      <div className="flex items-center gap-2 rounded-sm px-2 py-1"
                        style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.35)', minHeight: '32px' }}>
                        <input type="date" value={filters.date}
                          onChange={(e) => setFilters((f) => ({ ...f, date: e.target.value }))}
                          className="bg-transparent text-[10px] font-mono outline-none"
                          style={{ color: 'hsl(var(--foreground))' }} />
                        {filters.date &&
                        <button type="button" onClick={() => setFilters((f) => ({ ...f, date: '' }))}
                          className="opacity-60 hover:opacity-100 transition-opacity" aria-label="Clear date">
                          <X size={9} style={{ color: 'hsl(var(--portal-status-red))' }} />
                        </button>}
                      </div>
                    </div>}
                    {activeReportDef.filters.includes('sn') &&
                    <ChipInput label="Aircraft S/N" chips={filters.sn} onAdd={(v) => addChip('sn', v)} onRemove={(v) => removeChip('sn', v)} onClear={() => clearField('sn')} placeholder="e.g. SN-1042" suggestions={snSuggestions ?? undefined} />}
                    {activeReportDef.filters.includes('task') &&
                    <ChipInput label="Task #" chips={filters.task} onAdd={(v) => addChip('task', v)} onRemove={(v) => removeChip('task', v)} onClear={() => clearField('task')} placeholder="e.g. T-5003" />}
                    {activeReportDef.filters.includes('wo') &&
                    <ChipInput label="Work Order #" chips={filters.wo} onAdd={(v) => addChip('wo', v)} onRemove={(v) => removeChip('wo', v)} onClear={() => clearField('wo')} placeholder="e.g. WO-2201" />}
                    {activeReportDef.filters.includes('po') &&
                    <ChipInput label="PO / Kits" chips={filters.po} onAdd={(v) => addChip('po', v)} onRemove={(v) => removeChip('po', v)} onClear={() => clearField('po')} placeholder="e.g. PO-8801" />}
                    {(productLines.length > 0 || activeReport === 'wo-tracker-hours') && (activeReportDef.filters.includes('sn') || activeReportDef.filters.includes('wo')) && (
                      <div className="flex flex-col gap-1">
                        <label className="text-[9px] font-mono uppercase tracking-[0.22em] font-semibold" style={{ color: 'hsl(var(--primary))' }}>
                          {activeReport === 'wo-tracker-hours' ? 'Model / MRO' : 'Model'}
                        </label>
                        <div className="relative rounded-sm" style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.35)', minHeight: '32px' }}>
                          <select
                            value={filters.line}
                            onChange={(e) => setFilters((f) => ({ ...f, line: e.target.value }))}
                            className="w-full h-full bg-transparent text-[10px] font-mono outline-none px-2 py-1 pr-6 appearance-none"
                            style={{ color: filters.line ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))', cursor: 'pointer' }}
                          >
                            <option value="" disabled style={{ background: 'hsl(var(--background))', color: 'hsl(var(--muted-foreground))' }}>e.g. QF-400</option>
                            {activeReport === 'wo-tracker-hours' && (
                              <option value="MRO" style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>MRO</option>
                            )}
                            {productLines.map(pl => (
                              <option key={pl} value={pl} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>{pl}</option>
                            ))}
                          </select>
                          {filters.line && (
                            <button type="button"
                              onClick={() => setFilters((f) => ({ ...f, line: '' }))}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 transition-opacity"
                              aria-label="Clear product line filter">
                              <X size={9} style={{ color: 'hsl(var(--portal-status-red))' }} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  {hasAnyFilter &&
                  <span className="text-[9px] font-mono mt-1 block" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>Filtered</span>}
                </div>

                {/* Data panel header */}
                <div className="flex items-center justify-between pl-4 pr-5 py-2 border-b gap-3 shrink-0"
                  style={{ background: 'hsl(var(--card))', borderColor: activeReport === 'wo-timesheet' ? 'hsl(var(--portal-status-amber) / 0.2)' : 'hsl(var(--primary) / 0.12)' }}>
                  <span className="text-[10px] font-mono font-semibold tracking-[0.08em] uppercase shrink-0"
                    style={{ color: activeReport === 'wo-timesheet' ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--foreground))' }}>
                    {activeReportDef.label}
                  </span>
                  {isComplianceReport &&
                  <button type="button" onClick={sendComplianceReport} disabled={emailSending}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.08em] uppercase transition-all duration-150 shrink-0"
                    style={{
                      background: emailStatus === 'sent' ? 'hsl(var(--portal-status-green) / 0.15)' : emailStatus === 'error' ? 'hsl(var(--destructive) / 0.12)' : 'hsl(var(--primary) / 0.08)',
                      border: emailStatus === 'sent' ? '1px solid hsl(var(--portal-status-green) / 0.5)' : emailStatus === 'error' ? '1px solid hsl(var(--destructive) / 0.5)' : '1px solid hsl(var(--primary) / 0.25)',
                      color: emailStatus === 'sent' ? 'hsl(var(--portal-status-green))' : emailStatus === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--primary) / 0.7)',
                      opacity: emailSending ? 0.6 : 1, cursor: emailSending ? 'not-allowed' : 'pointer'
                    }}>
                    <Mail size={10} strokeWidth={2} className="shrink-0" />
                    {emailSending ? 'Sending…' : emailStatus === 'sent' ? 'Sent ✓' : emailStatus === 'error' ? 'Failed ✗' : 'Email Report'}
                  </button>}
                  {activeReport === 'wo-tracker-hours' &&
                  <button type="button"
                    onClick={() => { if (woTrackerPrintRef.data) { openWoTrackerPrint(woTrackerPrintRef.data, woTrackerPrintRef.period); } }}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.08em] uppercase transition-all duration-150 shrink-0"
                    style={{ background: 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--primary) / 0.7)', cursor: 'pointer' }}>
                    <Printer size={10} strokeWidth={2} className="shrink-0" />
                    Print
                  </button>}
                  <div className="flex items-center gap-1 ml-auto">
                    {activeReport !== 'qa-activities' && PERIODS.map(({ id, label }) => {
                      const isActive = activePeriod === id;
                      return (
                        <button key={id} type="button" onClick={() => setActivePeriod(id)}
                          className="px-2.5 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.08em] uppercase transition-all duration-150"
                          style={{
                            background: isActive ? 'hsl(var(--primary) / 0.18)' : 'transparent',
                            border: isActive ? '1px solid hsl(var(--primary) / 0.6)' : '1px solid hsl(var(--primary) / 0.18)',
                            color: isActive ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.45)'
                          }}>
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {hasAnyFilter &&
                  <span className="text-[9px] font-mono shrink-0" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>Filtered</span>}
                </div>

                {/* Data area — reports that have a totals bar manage their own internal scroll */}
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                  <AnimatePresence mode="wait">
                    <motion.div className="flex-1 flex flex-col min-h-0 overflow-hidden" key={`${activeReport}-${activePeriod}-${filters.line}`}
                      initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                      transition={{ duration: 0.15, ease: 'easeOut' as const }}>
                      {renderReport()}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between pl-4 pr-5 py-2 border-t shrink-0"
                  style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--card))' }}>
                  <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>
                    12 reports · auto-refresh 30s
                  </span>
                  <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>
                    Editing disabled
                  </span>
                </div>

              </div>{/* end right content column */}
            </div>{/* end body row */}

          </motion.div>
        </>
      }
    </AnimatePresence>);

}