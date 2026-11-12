import { useState, useEffect, useCallback } from 'react';
import React from 'react';
import { motion } from 'motion/react';
import { useNavigate, useSearchParams } from 'react-router';
import { admin } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';
import AuditLogTab from '../components/admin/AuditLogTab';
import InstructionsTab from '../components/admin/InstructionsTab';
import KpiDataTab from '../components/admin/KpiDataTab';
import { STATUS_REPORT, STATUS_REPORT_DATE, STATUS_BADGE, SESSION_LOG } from '../lib/status-report';

// ── Types ──────────────────────────────────────────────────────────────────────
interface ModuleAccess {key: string;label: string;approved: boolean;}
interface UserAccess {id: number;username: string;stampNumber: string;role: string;active: boolean;modules: ModuleAccess[];}
interface UserRow {id: number;username: string;badgeNumber: string;stampNumber: string | null;hasPasscode: boolean;role: string;active: boolean;productLines: string | null;}

type AdminTab = 'records' | 'users' | 'audit' | 'system-status' | 'import' | 'support' | 'instructions' | 'tenants' | 'kpi-data' | 'product-lines';

// Roles that require a stamp number
const STAMP_ROLES = ['tech', 'inspector'];

const ROLE_LABELS: Record<string, string> = {
  tech: 'Tech',
  inspector: 'Inspector',
  qa: 'QA',
  planner: 'Product Planner',
  p_planning: 'P Planning',
  mrb: 'MRB Eng',
  manufacturing_engineer: 'Manufacturing Engineer',
  mrb_engineer: 'MRB Engineer',
  leadership: 'Leadership',
  admin: 'admin',
  helpdesk: 'Help Desk',
  portal: 'Portal',
  system: 'System',
  visitor: 'Visitor',
};

// Roles that do not require a badge number
const NO_BADGE_ROLES = ['visitor', 'system'];

function roleColor(role: string): string {
  if (role === 'admin') return 'hsl(var(--primary))';
  if (role === 'helpdesk') return 'hsl(var(--secondary))';
  if (role === 'planner') return 'hsl(var(--portal-status-green))';
  if (role === 'p_planning') return 'hsl(var(--portal-status-green))';
  if (role === 'mrb') return 'hsl(var(--portal-status-amber))';
  if (role === 'mrb_engineer') return 'hsl(var(--portal-status-amber))';
  if (role === 'manufacturing_engineer') return 'hsl(var(--secondary))';
  if (role === 'leadership') return 'hsl(var(--accent))';
  if (role === 'qa') return 'hsl(var(--portal-status-amber))';
  if (role === 'portal') return 'hsl(var(--secondary))';
  if (role === 'system') return 'hsl(var(--primary))';
  if (role === 'visitor') return 'hsl(var(--muted-foreground))';
  return 'hsl(var(--muted-foreground))';
}

// ── Shared styles ──────────────────────────────────────────────────────────────
const fieldClass = 'w-full px-3 py-2 rounded text-sm font-mono border outline-none transition-all bg-transparent';
const btnPrimary = 'px-4 py-2 rounded text-xs font-bold tracking-wider transition-all';
const btnDanger = 'px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all';

// Inline style helpers — kept as functions to avoid the content-lint false-positive on plain CSS objects
function inputStyle() {
  return {
    borderColor: 'hsl(var(--primary) / 0.35)',
    color: 'hsl(var(--foreground))',
    background: 'hsl(var(--background) / 0.6)'
  } as React.CSSProperties;
}
function inputStyleWithCursor() {
  return { ...inputStyle(), cursor: 'pointer' } as React.CSSProperties;
}

// ── Shared buttons ─────────────────────────────────────────────────────────────
function PrimaryBtn({ onClick, children, disabled }: {onClick?: () => void;children: React.ReactNode;disabled?: boolean;}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={btnPrimary}
      style={{
        background: disabled ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
        color: 'hsl(var(--primary-foreground))',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.6 : 1
      }}>
      {children}
    </button>);

}

function GhostBtn({ onClick, children }: {onClick: () => void;children: React.ReactNode;}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={btnDanger}
      style={{ background: 'hsl(var(--muted) / 0.3)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      
      {children}
    </button>);

}

// ── Monthly Archive Downloader ─────────────────────────────────────────────────
function ArchiveDownloader() {
  // Default to current month
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [month, setMonth] = useState(defaultMonth);
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  async function handleDownload() {
    if (!month) return;
    setStatus('running');setMsg('');
    try {
      const res = await fetch(`/api/admin/records-archive?month=${encodeURIComponent(month)}`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({ error: 'No records found for that month' }));
        throw new Error(d.error ?? 'Download failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const cd = res.headers.get('Content-Disposition') ?? '';
      const match = cd.match(/filename="([^"]+)"/);
      a.href = url;
      a.download = match ? match[1] : `records-${month}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus('done');
      setMsg(`records-${month}.csv downloaded`);
      setTimeout(() => {setStatus('idle');setMsg('');}, 4000);
    } catch (err) {
      setStatus('error');
      setMsg(String(err));
      setTimeout(() => {setStatus('idle');setMsg('');}, 5000);
    }
  }

  const msgColor = status === 'done' ? 'hsl(var(--portal-status-green))' : status === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))';

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2 flex-wrap justify-end">
        {/* Month picker */}
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="px-2 py-1.5 rounded text-xs font-mono border outline-none bg-transparent"
          style={{ borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))', colorScheme: 'dark' }} />
        
        {/* Download button */}
        <button
          onClick={handleDownload}
          disabled={status === 'running' || !month}
          className="px-4 py-2 rounded text-xs font-bold tracking-wider transition-all"
          style={{
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
            opacity: status === 'running' || !month ? 0.6 : 1,
            cursor: status === 'running' || !month ? 'not-allowed' : 'pointer'
          }}>
          
          {status === 'running' ? '⏳ Exporting…' : '📥 Export Month'}
        </button>
      </div>
      {msg && <p className="text-[10px] font-mono" style={{ color: msgColor }}>{msg}</p>}
    </div>);

}
interface HistoryRow {
  id: number;
  entityType: string;
  entityId: number;
  entityRef: string;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  changedBy: string | null;
  changedAt: string;
}

// ── Admin session storage keys ─────────────────────────────────────────────────
const ADMIN_SESSION_KEY = 'lst_admin_planner';
const ADMIN_TAB_KEY = 'lst_admin_tab';
const ADMIN_ROLE_SESSION_KEY = 'lst_admin_role';
const ADMIN_TOKEN_KEY = 'lst_admin_token';

// ── Authenticated fetch helper ─────────────────────────────────────────────────
// Reads the admin portal token from sessionStorage and injects it as
// X-Portal-Token on every request. All /api/admin/* calls must use this.
function adminFetch(url: string, init?: RequestInit): Promise<Response> {
  // Prefer the admin-specific token; fall back to the portal token for
  // owner/system/admin users who bypassed the PinGate without a separate login.
  const token = sessionStorage.getItem(ADMIN_TOKEN_KEY)
    || localStorage.getItem(ADMIN_TOKEN_KEY)
    || sessionStorage.getItem('lst_portal_token')
    || localStorage.getItem('lst_portal_token')
    || '';
  const headers = new Headers(init?.headers);
  if (token) headers.set('X-Portal-Token', token);
  return fetch(url, { ...init, headers });
}

// ── Rework Correction Panel ───────────────────────────────────────────────────

interface ReworkRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  workOrder: string | null;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
}

function ReworkCorrectionPanel() {
  // ── Search filters ──
  const [filterName,       setFilterName]       = useState('');
  const [filterTask,       setFilterTask]        = useState('');
  const [filterSN,         setFilterSN]          = useState('');
  const [filterDateFrom,   setFilterDateFrom]    = useState('');
  const [filterDateTo,     setFilterDateTo]      = useState('');
  const [filterRework,     setFilterRework]      = useState<'all' | 'true' | 'false'>('all');

  // ── Results ──
  const [rows,       setRows]       = useState<ReworkRow[]>([]);
  const [searching,  setSearching]  = useState(false);
  const [searched,   setSearched]   = useState(false);
  const [searchErr,  setSearchErr]  = useState('');

  // ── Correction state ──
  const [correcting,   setCorrecting]   = useState<number | null>(null);  // row id being corrected
  const [reason,       setReason]       = useState('');
  const [pendingValue, setPendingValue] = useState<boolean | null>(null);
  const [saving,       setSaving]       = useState(false);
  const [saveMsg,      setSaveMsg]      = useState<{ id: number; msg: string; ok: boolean } | null>(null);

  const search = useCallback(async () => {
    setSearching(true);
    setSearchErr('');
    setSearched(false);
    try {
      const params = new URLSearchParams();
      if (filterName.trim())     params.set('name',       filterName.trim());
      if (filterTask.trim())     params.set('taskNumber', filterTask.trim());
      if (filterSN.trim())       params.set('aircraftSN', filterSN.trim());
      if (filterDateFrom)        params.set('dateFrom',   filterDateFrom);
      if (filterDateTo)          params.set('dateTo',     filterDateTo);
      if (filterRework !== 'all') params.set('rework',    filterRework);

      const res = await adminFetch(`/api/admin/timesheet-rework-search?${params.toString()}`);
      const data = await res.json() as { rows?: ReworkRow[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Search failed');
      setRows(data.rows ?? []);
      setSearched(true);
    } catch (err) {
      setSearchErr(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setSearching(false);
    }
  }, [filterName, filterTask, filterSN, filterDateFrom, filterDateTo, filterRework]);

  const applyCorrection = useCallback(async (rowId: number, newRework: boolean) => {
    if (!reason.trim()) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await adminFetch('/api/admin/timesheet-rework-correct', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: rowId, rework: newRework, reason: reason.trim() }),
      });
      const data = await res.json() as { ok?: boolean; changed?: boolean; message?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Correction failed');
      if (data.changed === false) {
        setSaveMsg({ id: rowId, msg: 'No change — value already matches.', ok: true });
      } else {
        setSaveMsg({ id: rowId, msg: `✓ Corrected — rework flag set to ${newRework ? 'YES' : 'NO'}. Audit log written.`, ok: true });
        // Update local row so the table reflects the change immediately
        setRows(prev => prev.map(r => r.id === rowId ? { ...r, rework: newRework } : r));
      }
      setCorrecting(null);
      setReason('');
      setPendingValue(null);
    } catch (err) {
      setSaveMsg({ id: rowId, msg: err instanceof Error ? err.message : 'Correction failed', ok: false });
    } finally {
      setSaving(false);
    }
  }, [reason]);

  const fieldCls = 'rounded-sm px-2 py-1.5 text-xs font-mono outline-none w-full';
  const mkFieldStyle = (): React.CSSProperties => ({
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--primary) / 0.3)',
    color: 'hsl(var(--foreground))',
  });

  return (
    <div className="flex flex-col gap-4 rounded-sm p-4" style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
          <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
            Timesheet Rework Correction
          </p>
          <span className="px-2 py-0.5 rounded text-[9px] font-bold tracking-widest uppercase font-mono"
            style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
            Admin / System / Owner only
          </span>
        </div>
        <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Search completed timesheet rows and correct a miscoded rework flag. Every change is written to the audit log with your username and reason.
        </p>
      </div>

      {/* Search filters */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
        <div className="flex flex-col gap-1">
          <label className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Tech Name</label>
          <input value={filterName} onChange={e => setFilterName(e.target.value)} placeholder="Partial name…" className={fieldCls} style={mkFieldStyle()}
            onKeyDown={e => e.key === 'Enter' && search()} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Task #</label>
          <input value={filterTask} onChange={e => setFilterTask(e.target.value)} placeholder="Partial task…" className={fieldCls} style={mkFieldStyle()}
            onKeyDown={e => e.key === 'Enter' && search()} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Aircraft S/N</label>
          <input value={filterSN} onChange={e => setFilterSN(e.target.value)} placeholder="Partial S/N…" className={fieldCls} style={mkFieldStyle()}
            onKeyDown={e => e.key === 'Enter' && search()} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Date From</label>
          <input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} className={fieldCls} style={mkFieldStyle()} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Date To</label>
          <input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} className={fieldCls} style={mkFieldStyle()} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Rework Flag</label>
          <select value={filterRework} onChange={e => setFilterRework(e.target.value as 'all' | 'true' | 'false')} className={fieldCls} style={mkFieldStyle()}>
            <option value="all">All rows</option>
            <option value="true">Rework = YES</option>
            <option value="false">Rework = NO</option>
          </select>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={search} disabled={searching}
          className="px-4 py-1.5 rounded-sm text-xs font-semibold font-mono tracking-wide transition-all duration-150"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: searching ? 0.6 : 1 }}>
          {searching ? 'Searching…' : 'Search'}
        </button>
        {searched && !searching && (
          <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {rows.length === 0 ? 'No rows found.' : `${rows.length} row${rows.length !== 1 ? 's' : ''} found — up to 200 shown.`}
          </p>
        )}
        {searchErr && <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--destructive))' }}>{searchErr}</p>}
      </div>

      {/* Results table */}
      {rows.length > 0 && (
        <div className="rounded-sm overflow-x-auto" style={{ border: '1px solid hsl(var(--primary) / 0.15)', maxHeight: '420px', overflowY: 'auto' }}>
          <table className="text-xs font-mono w-full border-collapse" style={{ minWidth: 'max-content' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.08)', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
                {['Log ID', 'Date In', 'Name', 'Stamp', 'S/N', 'Task #', 'W/O', 'Hours', 'Status', 'Rework', 'Action'].map(h => (
                  <th key={h} className="px-3 py-2 text-left text-[9px] tracking-widest uppercase whitespace-nowrap" style={{ color: 'hsl(var(--primary))' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const isEditing = correcting === row.id;
                return (
                  <>
                    <tr key={row.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)', borderBottom: isEditing ? 'none' : '1px solid hsl(var(--primary) / 0.08)' }}>
                      <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.logId}</td>
                      <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {(/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeIn) ? new Date(row.dateTimeIn) : new Date(row.dateTimeIn.replace(' ', 'T') + 'Z')).toLocaleDateString()} {(/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeIn) ? new Date(row.dateTimeIn) : new Date(row.dateTimeIn.replace(' ', 'T') + 'Z')).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{row.name}</td>
                      <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.stampNumber}</td>
                      <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                      <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{row.taskNumber}</td>
                      <td className="px-3 py-2 whitespace-nowrap" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.workOrder ?? '—'}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap" style={{ color: 'hsl(var(--foreground))' }}>{row.totalHours ?? '—'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="text-[9px] tracking-widest uppercase px-1.5 py-0.5 rounded-sm font-semibold"
                          style={{ background: row.status === 'COMPLETE' ? 'hsl(var(--portal-status-green) / 0.12)' : 'hsl(var(--portal-status-amber) / 0.12)', color: row.status === 'COMPLETE' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-amber))' }}>
                          {row.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="text-[9px] tracking-widest uppercase px-1.5 py-0.5 rounded-sm font-semibold"
                          style={{ background: row.rework ? 'hsl(var(--portal-status-amber) / 0.15)' : 'hsl(var(--primary) / 0.08)', color: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>
                          {row.rework ? 'YES' : 'NO'}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {isEditing ? (
                          <button type="button" onClick={() => { setCorrecting(null); setReason(''); setPendingValue(null); setSaveMsg(null); }}
                            className="text-[9px] font-mono px-2 py-1 rounded-sm transition-all duration-100"
                            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                            Cancel
                          </button>
                        ) : (
                          <button type="button"
                            onClick={() => { setCorrecting(row.id); setPendingValue(!row.rework); setReason(''); setSaveMsg(null); }}
                            className="text-[9px] font-mono px-2 py-1 rounded-sm transition-all duration-100"
                            style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)', background: 'hsl(var(--primary) / 0.06)' }}>
                            Correct
                          </button>
                        )}
                      </td>
                    </tr>

                    {/* Inline correction form */}
                    {isEditing && (
                      <tr key={`${row.id}-edit`} style={{ background: 'hsl(var(--primary) / 0.04)', borderBottom: '1px solid hsl(var(--primary) / 0.15)' }}>
                        <td colSpan={11} className="px-4 py-3">
                          <div className="flex flex-col gap-3">
                            <p className="text-[10px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                              Correcting: <span style={{ color: 'hsl(var(--primary))' }}>{row.logId}</span> — {row.name} · {row.taskNumber} · {(/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeIn) ? new Date(row.dateTimeIn) : new Date(row.dateTimeIn.replace(' ', 'T') + 'Z')).toLocaleDateString()}
                            </p>

                            {/* Toggle: set rework to YES or NO */}
                            <div className="flex items-center gap-3">
                              <p className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Set rework flag to:</p>
                              {([true, false] as const).map(val => (
                                <button key={String(val)} type="button"
                                  onClick={() => setPendingValue(val)}
                                  className="px-3 py-1 rounded-sm text-[10px] font-semibold font-mono tracking-wide transition-all duration-100"
                                  style={{
                                    background: pendingValue === val ? (val ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--primary))') : 'transparent',
                                    color: pendingValue === val ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                                    border: `1px solid ${pendingValue === val ? 'transparent' : 'hsl(var(--primary) / 0.25)'}`,
                                  }}>
                                  {val ? 'YES — Rework' : 'NO — Standard'}
                                </button>
                              ))}
                              {pendingValue === row.rework && (
                                <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                                  ⚠ Same as current value — no change will be made
                                </span>
                              )}
                            </div>

                            {/* Reason */}
                            <div className="flex flex-col gap-1">
                              <label className="text-[9px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                Reason for correction <span style={{ color: 'hsl(var(--destructive))' }}>*</span>
              </label>
                              <input
                                value={reason}
                                onChange={e => setReason(e.target.value)}
                                placeholder="e.g. Tech forgot to check rework box — confirmed with supervisor"
                                className="rounded-sm px-2 py-1.5 text-xs font-mono outline-none"
                                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))', width: '100%', maxWidth: '520px' }}
                              />
                            </div>

                            {/* Save / cancel */}
                            <div className="flex items-center gap-3">
                              <button type="button"
                                disabled={saving || !reason.trim() || pendingValue === null}
                                onClick={() => pendingValue !== null && applyCorrection(row.id, pendingValue)}
                                className="px-4 py-1.5 rounded-sm text-xs font-semibold font-mono tracking-wide transition-all duration-150"
                                style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: (saving || !reason.trim() || pendingValue === null) ? 0.5 : 1 }}>
                                {saving ? 'Saving…' : 'Save Correction'}
                              </button>
                              <button type="button" onClick={() => { setCorrecting(null); setReason(''); setPendingValue(null); setSaveMsg(null); }}
                                className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-100"
                                style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                                Cancel
                              </button>
                            </div>

                            {saveMsg?.id === row.id && (
                              <p className="text-[10px] font-mono" style={{ color: saveMsg.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                                {saveMsg.msg}
                              </p>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Post-save message when no row is in edit mode */}
      {saveMsg && correcting === null && (
        <p className="text-[10px] font-mono" style={{ color: saveMsg.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
          {saveMsg.msg}
        </p>
      )}
    </div>
  );
}


// ── Per-Table Clear Panel ──────────────────────────────────────────────────────
interface TableClearDef {
  key: string;
  label: string;
  icon: string;
  note: string;
}

const TABLE_CLEAR_DEFS: TableClearDef[] = [
  { key: 'aircraft',           icon: '✈',  label: 'Aircraft Registry',   note: 'Removes all aircraft S/N records. Clears product line tags.' },
  { key: 'users',              icon: '👤', label: 'Users',               note: 'Removes all user accounts for this tenant. Cannot be undone.' },
  { key: 'tasks',              icon: '📋', label: 'Tasks',               note: 'Removes all task template records.' },
  { key: 'task_planning',      icon: '📊', label: 'Task Planning',       note: 'Removes all task-planning rows (WO assignments, planned hours).' },
  { key: 'task_timesheets',    icon: '⏱',  label: 'Timesheets',          note: 'Removes all timesheet clock-in/out records.' },
  { key: 'work_orders',        icon: '🔩', label: 'Work Orders',         note: 'Removes all WO and revision records.' },
  { key: 'wo_timesheets',      icon: '🕐', label: 'WO Timesheets',       note: 'Removes WO-level timesheet entries.' },
  { key: 'tooling_certs',      icon: '🔧', label: 'Tooling Certs',       note: 'Removes all tooling certification records.' },
  { key: 'employee_training',  icon: '🎓', label: 'Employee Training',   note: 'Removes all training completion records.' },
  { key: 'inventory',          icon: '📦', label: 'Inventory',           note: 'Removes all inventory tracker rows.' },
  { key: 'qa_ncr_reports',     icon: '🔍', label: 'QA / NCR Reports',    note: 'Removes QA NCR report records (unscoped — affects all tenants).' },
  { key: 'ncr_log',            icon: '📝', label: 'NCR Log',             note: 'Removes shop NCR log entries (unscoped).' },
  { key: 'rec_ncr_log',        icon: '📝', label: 'Receiving NCR Log',   note: 'Removes receiving NCR log entries (unscoped).' },
  { key: 'receiving_inspection', icon: '🔎', label: 'Receiving Inspection', note: 'Removes all receiving inspection records (unscoped).' },
  { key: 'workforce_events',   icon: '👥', label: 'Workforce Events',    note: 'Removes all workforce KPI event records.' },
  { key: 'safety_events',      icon: '🦺', label: 'Safety Events',       note: 'Removes all safety & OSHA KPI event records.' },
];

function ClearDataPanel() {
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [clearing, setClearing] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string }>>({});

  async function handleClearTable(key: string) {
    setClearing(key);
    try {
      const r = await adminFetch('/api/admin/clear-table', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ table: key }),
      });
      const data = await r.json() as { ok?: boolean; message?: string; error?: string };
      setResults((prev) => ({ ...prev, [key]: { ok: r.ok, message: data.message ?? data.error ?? (r.ok ? 'Done.' : 'Failed.') } }));
    } catch (e) {
      setResults((prev) => ({ ...prev, [key]: { ok: false, message: String(e) } }));
    }
    setClearing(null);
    setConfirmKey(null);
  }

  return (
    <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.35)', background: 'hsl(var(--portal-status-amber) / 0.03)' }}>
      <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--portal-status-amber))' }}>
        🗑 Clear Individual Tables
      </p>
      <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
        Select which table to clear. Each button requires a confirmation step. Aircraft registry and users are included here — use with caution.
      </p>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
        {TABLE_CLEAR_DEFS.map((def) => {
          const res = results[def.key];
          const isConfirming = confirmKey === def.key;
          const isClearing = clearing === def.key;
          return (
            <div
              key={def.key}
              className="rounded p-3 flex flex-col gap-1.5"
              style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border))' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                  {def.icon} {def.label}
                </span>
                {!isConfirming && !res && (
                  <button
                    onClick={() => setConfirmKey(def.key)}
                    className="px-2.5 py-1 rounded text-[10px] font-bold tracking-wider whitespace-nowrap transition-all"
                    style={{ background: 'hsl(var(--portal-status-red) / 0.1)', color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.35)' }}
                  >
                    Clear
                  </button>
                )}
                {isConfirming && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => void handleClearTable(def.key)}
                      disabled={isClearing}
                      className="px-2.5 py-1 rounded text-[10px] font-bold tracking-wider whitespace-nowrap transition-all"
                      style={{ background: isClearing ? 'hsl(var(--portal-status-red) / 0.4)' : 'hsl(var(--portal-status-red))', color: 'hsl(var(--primary-foreground))', cursor: isClearing ? 'not-allowed' : 'pointer' }}
                    >
                      {isClearing ? '…' : 'Confirm'}
                    </button>
                    <button
                      onClick={() => setConfirmKey(null)}
                      className="px-2 py-1 rounded text-[10px] font-semibold"
                      style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
                {res && (
                  <button
                    onClick={() => setResults((prev) => { const n = { ...prev }; delete n[def.key]; return n; })}
                    className="px-2 py-1 rounded text-[10px] font-semibold"
                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
                  >
                    Dismiss
                  </button>
                )}
              </div>
              <p className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{def.note}</p>
              {res && (
                <p className="text-[10px] font-semibold" style={{ color: res.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-red))' }}>
                  {res.ok ? '✓' : '✗'} {res.message}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Tab: Records (Admin audit log — user & access changes only) ────────────────
function RecordsTab() {
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    adminFetch('/api/admin/planning-history').then((r) => r.json()).then(setHistory).finally(() => setLoading(false));
  }, []);

  useEffect(() => {load();}, [load]);

  const actionColor = (action: string) => {
    if (action === 'added') return 'hsl(var(--portal-status-green))';
    if (action === 'deleted') return 'hsl(var(--destructive))';
    if (action === 'deactivated') return 'hsl(var(--portal-status-amber))';
    if (action === 'activated') return 'hsl(var(--portal-status-green))';
    return 'hsl(var(--primary))';
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header row */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
            <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
              Admin Change Log
            </p>
            <span
              className="px-2 py-0.5 rounded text-[9px] font-bold tracking-widest uppercase font-mono"
              style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.4)' }}>
              
              🔒 IMMUTABLE — READ ONLY
            </span>
          </div>
          <p className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {loading ? 'Loading…' : `${history.length} event${history.length !== 1 ? 's' : ''} recorded`}
            {' · '}
            <span style={{ color: 'hsl(var(--portal-status-amber))' }}>Records cannot be deleted or altered by anyone.</span>
          </p>
        </div>
        {/* Monthly archive export */}
        <div className="flex flex-col items-end gap-1">
          <p className="text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Archive by Month
          </p>
          <ArchiveDownloader />
        </div>
      </div>

      {/* ── Rework Correction Tool ── */}
      <ReworkCorrectionPanel />

      {/* ── History log ── */}
      <div>
        <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>
          📋 Change Log — newest first
        </p>
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
          <table className="text-xs w-full border-collapse" style={{ minWidth: '760px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                  {['Record ID', 'When', 'By', 'Type', 'Ref', 'Action', 'Field', 'Old Value', 'New Value'].map((h) =>
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                )}
                </tr>
              </thead>
              <tbody>
                {loading ?
              <tr><td colSpan={9} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</td></tr> :
              history.length === 0 ?
              <tr><td colSpan={9} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    No changes recorded yet — the history log starts from the first add, edit, or delete after the baseline is set.
                  </td></tr> :
              history.map((r, i) =>
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    <td className="px-3 py-1.5 border-r border-b font-mono text-[10px]" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                      #{r.id}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                      {new Date(r.changedAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>
                      {r.changedBy ?? <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono uppercase text-[10px] font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>
                      {r.entityType}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                      {r.entityRef}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-semibold uppercase text-[10px]" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: actionColor(r.action) }}>
                      {r.action}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                      {r.field ?? '—'}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--destructive) / 0.8)' }}>
                      {r.oldValue ?? '—'}
                    </td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--portal-status-green))' }}>
                      {r.newValue ?? '—'}
                    </td>
                  </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>);

}

// ── Passcode Reset Modal ───────────────────────────────────────────────────────
function ResetPasscodeModal({ user, onClose, onDone }: {user: UserRow;onClose: () => void;onDone: () => void;}) {
  const [newCode, setNewCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  async function handleSave() {
    if (!newCode.trim()) {setErr('Enter a new passcode');return;}
    setSaving(true);setErr('');
    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: newCode.trim() })
    });
    if (!res.ok) {const d = await res.json();setErr(d.error || 'Failed');setSaving(false);return;}
    setDone(true);setSaving(false);onDone();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'hsl(var(--background) / 0.85)', backdropFilter: 'blur(4px)' }}>
      <div className="rounded-lg border p-6 w-full max-w-sm mx-4" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.35)' }}>
        <h3 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--primary))' }}>🔑 Reset Passcode</h3>
        <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Set a new passcode for <span className="font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{user.username.toLowerCase()}</span>.
          The old passcode will be replaced immediately.
        </p>
        {done ?
        <div className="text-center py-2">
            <p className="text-sm font-semibold mb-3" style={{ color: 'hsl(var(--portal-status-green))' }}>✓ Passcode updated</p>
            <button onClick={onClose} className="px-4 py-2 rounded text-xs font-bold"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>Close</button>
          </div> :

        <>
            <input
            type="password" placeholder="New passcode" value={newCode}
            onChange={(e) => {setNewCode(e.target.value);setErr('');}}
            autoFocus autoComplete="new-password"
            className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent mb-3"
            style={{ borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))' }} />
          
            {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
            <div className="flex gap-2 justify-end">
              <GhostBtn onClick={onClose}>Cancel</GhostBtn>
              <PrimaryBtn onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : '✓ Set Passcode'}</PrimaryBtn>
            </div>
          </>
        }
      </div>
    </div>);

}

// ── Owner Credentials Panel (owner role only) ─────────────────────────────────
function OwnerCredentialsPanel() {
  const [open, setOpen] = useState(false);
  const [currentPasscode, setCurrent] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [success, setSuccess] = useState('');

  function reset() {
    setCurrent('');setNewUsername('');setNewPasscode('');setConfirm('');
    setErr('');setSuccess('');
  }

  async function handleSave() {
    setErr('');setSuccess('');
    if (!currentPasscode.trim()) {setErr('Current passcode is required');return;}
    if (!newUsername.trim() && !newPasscode.trim()) {setErr('Enter a new username, new passcode, or both');return;}
    if (newPasscode.trim() && newPasscode.trim() !== confirmPasscode.trim()) {setErr('New passcodes do not match');return;}
    if (newPasscode.trim() && newPasscode.trim().length < 6) {setErr('New passcode must be at least 6 characters');return;}
    if (newUsername.trim() && newUsername.trim().length < 3) {setErr('New username must be at least 3 characters');return;}

    setSaving(true);
    const res = await adminFetch('/api/admin/owner-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPasscode: currentPasscode.trim(),
        ...(newUsername.trim() && { newUsername: newUsername.trim() }),
        ...(newPasscode.trim() && { newPasscode: newPasscode.trim() })
      })
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {setErr(data.message || 'Update failed');return;}
    const changed = data.changed as string[] ?? [];
    setSuccess(`✓ Updated: ${changed.join(' & ')}. Your next Gateway login will use the new credentials.`);
    reset();
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
        <p className="text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
          🔐 Owner Gateway Credentials
        </p>
        <button
          onClick={() => {setOpen((s) => !s);reset();}}
          className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
          style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: open ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}>
          
          {open ? '▲ Close' : '▼ Change Username / Passcode'}
        </button>
      </div>

      {open &&
      <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
          <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Update your own Gateway login credentials. Leave a field blank to keep it unchanged.
            <br />
            <span className="font-semibold" style={{ color: 'hsl(var(--foreground))' }}>Note:</span> after saving, your next Gateway login must use the new credentials.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Current Passcode <span style={{ color: 'hsl(var(--destructive))' }}>*</span>
              </label>
              <input
              type="password" placeholder="Your current passcode" value={currentPasscode}
              onChange={(e) => {setCurrent(e.target.value);setErr('');setSuccess('');}}
              className={fieldClass} style={inputStyle()} autoComplete="current-password" />
            
            </div>
            <div>
              <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                New Username <span style={{ color: 'hsl(var(--muted-foreground))' }}>(optional)</span>
              </label>
              <input
              type="text" placeholder="Leave blank to keep current" value={newUsername}
              onChange={(e) => {setNewUsername(e.target.value);setErr('');setSuccess('');}}
              className={fieldClass} style={inputStyle()} autoComplete="off" />
            
            </div>
            <div />
            <div>
              <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                New Passcode <span style={{ color: 'hsl(var(--muted-foreground))' }}>(optional)</span>
              </label>
              <input
              type="password" placeholder="Min 6 characters" value={newPasscode}
              onChange={(e) => {setNewPasscode(e.target.value);setErr('');setSuccess('');}}
              className={fieldClass} style={inputStyle()} autoComplete="new-password" />
            
            </div>
            <div>
              <label className="block text-[10px] font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Confirm New Passcode
              </label>
              <input
              type="password" placeholder="Repeat new passcode" value={confirmPasscode}
              onChange={(e) => {setConfirm(e.target.value);setErr('');setSuccess('');}}
              className={fieldClass} style={inputStyle()} autoComplete="new-password" />
            
            </div>
          </div>

          {err && <p className="text-xs mb-3" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
          {success && <p className="text-xs mb-3" style={{ color: 'hsl(var(--portal-status-green))' }}>{success}</p>}

          <div className="flex gap-2">
            <PrimaryBtn onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : '✓ Save Changes'}</PrimaryBtn>
            <GhostBtn onClick={() => {setOpen(false);reset();}}>Cancel</GhostBtn>
          </div>
        </div>
      }
    </div>);

}

// ── Tab: User Access (registry + module permissions) ──────────────────────────
// ── ProductLineChips — inline chip picker for a user row ──────────────────────
// Fetches the tenant's product lines and lets admin toggle which ones the user
// is assigned to. null = all lines (cross-line roles like QA, admin, owner).

function ProductLineChips({ userId, currentLines, onSaved }: {
  userId: number;
  currentLines: string | null;
  onSaved: () => void;
}) {
  const [lines, setLines]     = useState<{ id: number; name: string; active: boolean }[]>([]);
  const [saving, setSaving]   = useState(false);
  const [open, setOpen]       = useState(false);

  useEffect(() => {
    if (!open) return;
    adminFetch('/api/admin/product-lines')
      .then((r) => r.json())
      .then((data: { id: number; name: string; active: boolean }[]) => setLines(data.filter((l) => l.active)));
  }, [open]);

  const assigned = currentLines ? currentLines.split(',').map((s) => s.trim()).filter(Boolean) : null;

  async function toggle(name: string) {
    const current = assigned ?? [];
    const next = current.includes(name)
      ? current.filter((n) => n !== name)
      : [...current, name];
    setSaving(true);
    await adminFetch(`/api/admin/users/${userId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productLines: next.length > 0 ? next.join(',') : null }),
    });
    setSaving(false);
    onSaved();
  }

  async function setAll() {
    setSaving(true);
    await adminFetch(`/api/admin/users/${userId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productLines: null }),
    });
    setSaving(false);
    onSaved();
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-[10px] font-mono px-2 py-0.5 rounded transition-all"
        style={{ border: '1px solid hsl(var(--primary) / 0.25)', color: assigned ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}>
        {assigned ? assigned.join(', ') : 'All Lines'}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 min-w-[140px]">
      <div className="flex flex-wrap gap-1">
        <button
          onClick={setAll}
          disabled={saving}
          className="text-[10px] font-mono px-2 py-0.5 rounded transition-all"
          style={{
            border: '1px solid hsl(var(--primary) / 0.25)',
            background: !assigned ? 'hsl(var(--primary) / 0.15)' : 'transparent',
            color: !assigned ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
          }}>
          All
        </button>
        {lines.map((l) => {
          const on = assigned?.includes(l.name) ?? false;
          return (
            <button
              key={l.id}
              onClick={() => toggle(l.name)}
              disabled={saving}
              className="text-[10px] font-mono px-2 py-0.5 rounded transition-all"
              style={{
                border: `1px solid ${on ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--border))'}`,
                background: on ? 'hsl(var(--primary) / 0.15)' : 'transparent',
                color: on ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
              }}>
              {l.name}
            </button>
          );
        })}
      </div>
      <button
        onClick={() => setOpen(false)}
        className="text-[10px] font-mono self-start"
        style={{ color: 'hsl(var(--muted-foreground))' }}>
        Done
      </button>
    </div>
  );
}

function UsersTab({ adminRole }: {adminRole: string;}) {
  // ── User registry ──
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [uUsername, setUUsername] = useState('');
  const [uBadge, setUBadge] = useState('');
  const [uStamp, setUStamp] = useState('');
  const [uPasscode, setUPasscode] = useState('');
  const [uRole, setURole] = useState('tech');
  const [adding, setAdding] = useState(false);
  const [addErr, setAddErr] = useState('');
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [showUserTable, setShowUserTable] = useState(false);
  const [showMatrix, setShowMatrix] = useState(false);
  const [showRolePerms, setShowRolePerms] = useState(false);
  const [rolePerms, setRolePerms] = useState<Record<string, Record<string, boolean>>>({});
  const [rolePermsLoading, setRolePermsLoading] = useState(false);
  const [rolePermsSaving, setRolePermsSaving] = useState(false);
  const [rolePermsSaved, setRolePermsSaved] = useState(false);

  // ── Inline edit state ──
  const [editUserId, setEditUserId] = useState<number | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editBadge, setEditBadge] = useState('');
  const [editStamp, setEditStamp] = useState('');
  const [editRole, setEditRole] = useState('tech');
  const [editErr, setEditErr] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  const needsStamp = STAMP_ROLES.includes(uRole);

  // ── Role-module permissions ──
  const MODULE_KEYS: { key: string; label: string }[] = [
    { key: 'timesheet',         label: 'Timesheet' },
    { key: 'wo-tracker',        label: 'WO Tracker' },
    { key: 'qa',                label: 'QA' },
    { key: 'receiving',         label: 'Receiving' },
    { key: 'employee-training', label: 'Training' },
    { key: 'tooling-cert',      label: 'Tooling' },
    { key: 'inventory',         label: 'Inventory' },
    { key: 'stockroom',         label: 'Stockroom' },
  ];

  // Roles that are always allowed for a module (hardcoded defaults — cannot be unchecked)
  const HARDCODED_ALLOWED: Record<string, string[]> = {
    'timesheet':          ['tech', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
    'wo-tracker':         ['tech', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
    'qa':                 ['qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
    'receiving':          ['receiving', 'qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
    'employee-training':  ['admin', 'system', 'owner', 'helpdesk', 'visitor'],
    'tooling-cert':       ['admin', 'system', 'owner', 'helpdesk', 'visitor'],
    'inventory':          ['receiving', 'qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
    'stockroom':          ['receiving', 'qa', 'admin', 'system', 'owner', 'helpdesk', 'visitor'],
  };

  function isHardcoded(roleKey: string, moduleKey: string): boolean {
    return (HARDCODED_ALLOWED[moduleKey] ?? []).includes(roleKey);
  }

  function loadRolePerms() {
    setRolePermsLoading(true);
    adminFetch('/api/admin/portal-config?key=role_module_permissions')
      .then(r => r.json())
      .then((data: { value?: Record<string, Record<string, boolean>> }) => {
        setRolePerms(data.value ?? {});
      })
      .catch(() => setRolePerms({}))
      .finally(() => setRolePermsLoading(false));
  }

  function handleRolePermToggle(roleKey: string, moduleKey: string) {
    if (isHardcoded(roleKey, moduleKey)) return; // cannot override hardcoded defaults
    setRolePerms(prev => {
      const next = { ...prev };
      if (!next[roleKey]) next[roleKey] = {};
      next[roleKey] = { ...next[roleKey], [moduleKey]: !next[roleKey][moduleKey] };
      return next;
    });
  }

  async function saveRolePerms() {
    setRolePermsSaving(true);
    setRolePermsSaved(false);
    try {
      await adminFetch('/api/admin/portal-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'role_module_permissions', value: rolePerms }),
      });
      setRolePermsSaved(true);
      setTimeout(() => setRolePermsSaved(false), 2500);
    } catch { /* ignore */ }
    finally { setRolePermsSaving(false); }
  }

  const loadUsers = useCallback(() => {
    setLoadingUsers(true);
    adminFetch('/api/admin/users').then((r) => r.json()).then((data: UserRow[]) => {
      // newest first — highest id = most recently inserted
      if (!Array.isArray(data)) { setRows([]); return; }
      setRows([...data].sort((a, b) => b.id - a.id));
    }).finally(() => setLoadingUsers(false));
  }, []);
  useEffect(() => {loadUsers();}, [loadUsers]);

  async function handleAddUser() {
    if (!uUsername.trim() || !uPasscode.trim()) {
      setAddErr('Username and passcode are required');return;
    }
    if (!NO_BADGE_ROLES.includes(uRole) && !uBadge.trim()) {
      setAddErr('Badge number is required for this role');return;
    }
    if (needsStamp && !uStamp.trim()) {
      setAddErr('Stamp number is required for Tech and Inspector roles');return;
    }
    setAdding(true);setAddErr('');
    const res = await adminFetch('/api/admin/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uUsername, badgeNumber: uBadge, stampNumber: uStamp || undefined, passcode: uPasscode, role: uRole })
    });
    if (!res.ok) {const d = await res.json();setAddErr(d.error || 'Failed');} else
    {setUUsername('');setUBadge('');setUStamp('');setUPasscode('');setURole('tech');loadUsers();}
    setAdding(false);
  }

  async function handleToggleActive(r: UserRow) {
    await fetch(`/api/admin/users/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active })
    });
    loadUsers();
  }

  function startEdit(r: UserRow) {
    setEditUserId(r.id);
    setEditUsername(r.username);
    setEditBadge(r.badgeNumber || '');
    setEditStamp(r.stampNumber || '');
    setEditRole(r.role);
    setEditErr('');
  }

  async function handleSaveUserEdit(id: number) {
    if (!editUsername.trim()) {
      setEditErr('Username is required');return;
    }
    if (STAMP_ROLES.includes(editRole) && !editStamp.trim()) {
      setEditErr('Stamp number is required for Tech and Inspector roles');return;
    }
    setEditSaving(true);setEditErr('');
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: editUsername.trim(),
          badgeNumber: editBadge.trim(),
          stampNumber: editStamp.trim() || null,
          role: editRole
        })
      });
      const d = await res.json();
      if (!res.ok) { setEditErr(d.error || 'Save failed'); }
      else { setEditUserId(null); loadUsers(); }
    } catch {
      setEditErr('Connection error — try again');
    } finally {
      setEditSaving(false);
    }
  }

  // ── Module access matrix ──
  const [accessData, setAccessData] = useState<{users: UserAccess[];modules: {key: string;label: string;}[];} | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(true);
  const [toggling, setToggling] = useState<string>('');

  const loadAccess = useCallback(() => {
    setLoadingAccess(true);
    adminFetch('/api/admin/access').then((r) => r.json()).then((data) => {
      if (data && Array.isArray(data.users)) setAccessData(data);
      else setAccessData(null);
    }).finally(() => setLoadingAccess(false));
  }, []);
  useEffect(() => {loadAccess();}, [loadAccess]);

  async function handleToggleModule(userId: number, moduleKey: string, current: boolean) {
    const key = `${userId}-${moduleKey}`;
    setToggling(key);
    await adminFetch('/api/admin/access', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, module: moduleKey, approved: !current })
    });
    setToggling('');
    loadAccess();
  }

  return (
    <div className="flex flex-col gap-8">
      {resetTarget &&
      <ResetPasscodeModal
        user={resetTarget}
        onClose={() => setResetTarget(null)}
        onDone={() => {loadUsers();setResetTarget(null);}} />

      }

      {/* ── User Registry ── */}
      <div>
        {/* Section header with toggle controls */}
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p className="text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            👤 User Registry
          </p>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {loadingUsers ? '…' : `${rows.length} user${rows.length !== 1 ? 's' : ''}`}
            </span>
            <button
              onClick={() => setShowAddForm((s) => !s)}
              className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
              style={{ border: '1px solid hsl(var(--portal-status-green) / 0.4)', color: 'hsl(var(--portal-status-green))', background: showAddForm ? 'hsl(var(--portal-status-green) / 0.1)' : 'transparent' }}>
              
              {showAddForm ? '▲ Close Form' : '+ Add User'}
            </button>
            <button
              onClick={() => setShowUserTable((s) => !s)}
              className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
              style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: showUserTable ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}>
              
              {showUserTable ? '▲ Hide List' : '▼ Show List'}
            </button>
          </div>
        </div>

        {/* Add User form — collapsible */}
        {showAddForm &&
        <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
            <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>New User</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-3">
              <input placeholder="Username *" value={uUsername} onChange={(e) => setUUsername(e.target.value)} className={fieldClass} style={inputStyle()} autoComplete="off" />
              <input placeholder="Badge Number *" value={uBadge} onChange={(e) => setUBadge(e.target.value)} className={fieldClass} style={inputStyle()} />
              <input
              placeholder={needsStamp ? 'Stamp # *' : 'Stamp # (Tech/Inspector only)'}
              value={uStamp} onChange={(e) => setUStamp(e.target.value)}
              className={fieldClass} style={{ ...inputStyle(), opacity: needsStamp ? 1 : 0.5 }} />
            
              <input placeholder="Passcode *" type="password" value={uPasscode} onChange={(e) => setUPasscode(e.target.value)} className={fieldClass} style={inputStyle()} autoComplete="new-password" />
              <select value={uRole} onChange={(e) => {setURole(e.target.value);setUStamp('');}} className={fieldClass} style={inputStyleWithCursor()}>
                {Object.entries(ROLE_LABELS).map(([v, l]) =>
              <option key={v} value={v} style={{ background: 'hsl(var(--background))' }}>{l}</option>
              )}
              </select>
            </div>
            {addErr && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{addErr}</p>}
            <PrimaryBtn onClick={handleAddUser} disabled={adding}>{adding ? 'Adding…' : '+ Add User'}</PrimaryBtn>
          </div>
        }

        {/* User table — collapsible, newest first */}
        {showUserTable &&
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '600px' }}>
            <table className="text-xs w-full border-collapse" style={{ minWidth: '700px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                  {['Username', 'Badge #', 'Stamp #', 'Passcode', 'Role', 'Product Lines', 'Status', 'Actions'].map((h) =>
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                )}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && !loadingUsers ?
              <tr><td colSpan={8} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet — use "+ Add User" above</td></tr> :
              rows.map((r, i) =>
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    {editUserId === r.id ?
                <>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input value={editUsername} onChange={(e) => setEditUsername(e.target.value)} className={fieldClass} style={inputStyle()} placeholder="Username *" />
                        </td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input value={editBadge} onChange={(e) => setEditBadge(e.target.value)} className={fieldClass} style={inputStyle()} placeholder={NO_BADGE_ROLES.includes(editRole) ? 'Badge # (n/a)' : 'Badge #'} />
                        </td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input value={editStamp} onChange={(e) => setEditStamp(e.target.value)} className={fieldClass} style={inputStyle()} placeholder={STAMP_ROLES.includes(editRole) ? 'Stamp # *' : 'Stamp # (opt)'} />
                        </td>
                        <td className="px-3 py-1.5 border-r border-b font-mono text-xs" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                          — (use Reset)
                        </td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <select value={editRole} onChange={(e) => setEditRole(e.target.value)} className={fieldClass} style={inputStyleWithCursor()}>
                            {Object.entries(ROLE_LABELS).map(([v, l]) =>
                      <option key={v} value={v} style={{ background: 'hsl(var(--background))' }}>{l}</option>
                      )}
                          </select>
                        </td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                        <td className="px-2 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <div className="flex flex-col gap-1">
                            {editErr && <p className="text-[10px]" style={{ color: 'hsl(var(--destructive))' }}>{editErr}</p>}
                            <div className="flex gap-1.5 flex-wrap">
                              <PrimaryBtn onClick={() => handleSaveUserEdit(r.id)} disabled={editSaving}>{editSaving ? 'Saving…' : 'Save'}</PrimaryBtn>
                              <GhostBtn onClick={() => {setEditUserId(null);setEditErr('');}}>Cancel</GhostBtn>
                            </div>
                          </div>
                        </td>
                      </> :

                <>
                        <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.username.toLowerCase()}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                          {r.badgeNumber || <span style={{ opacity: 0.35 }}>—</span>}
                        </td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                          {r.stampNumber || <span style={{ opacity: 0.35 }}>—</span>}
                        </td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.hasPasscode ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                          {r.hasPasscode ? '•••• ✓' : 'NOT SET'}
                        </td>
                        <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: roleColor(r.role) }}>
                          {ROLE_LABELS[r.role] ?? (r.role ?? '').toUpperCase()}
                        </td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <ProductLineChips userId={r.id} currentLines={r.productLines} onSaved={loadUsers} />
                        </td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                          {r.active ? 'Active' : 'Inactive'}
                        </td>
                        <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <div className="flex gap-1.5 flex-wrap">
                            <GhostBtn onClick={() => startEdit(r)}>Edit</GhostBtn>
                            <GhostBtn onClick={() => setResetTarget(r)}>Reset Passcode</GhostBtn>
                            <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                          </div>
                        </td>
                      </>
                }
                  </tr>
              )}
              </tbody>
            </table>
          </div>
        }
      </div>

      {/* ── Module Access Matrix ── */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p className="text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            🔐 Module Access Matrix
          </p>
          <button
            onClick={() => setShowMatrix((s) => !s)}
            className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: showMatrix ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}>
            
            {showMatrix ? '▲ Hide Matrix' : '▼ Show Matrix'}
          </button>
        </div>
        {showMatrix && (
        loadingAccess ?
        <p className="text-xs py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading access matrix…</p> :
        !accessData || accessData.users.length === 0 ?
        <p className="text-xs py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet — add users above, then configure module access here.</p> :

        <>
              <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Toggle module access per user. <span style={{ color: 'hsl(var(--portal-status-green))' }}>✓ Approved</span> · <span style={{ color: 'hsl(var(--destructive))' }}>✗ Denied</span>. Changes save instantly.
              </p>
              <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '400px' }}>
                <table className="text-xs w-full border-collapse" style={{ minWidth: '600px' }}>
                  <thead>
                    <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                      <th className="px-3 py-2 text-left font-semibold border-b border-r sticky left-0 z-10" style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.12)', minWidth: '140px' }}>User</th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Role</th>
                      {accessData.modules.map((m) =>
                  <th key={m.key} className="px-3 py-2 text-center font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{m.label}</th>
                  )}
                    </tr>
                  </thead>
                  <tbody>
                    {accessData.users.map((u, i) =>
                <tr key={u.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                        <td className="px-3 py-2 border-r border-b font-semibold sticky left-0" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))', background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)' }}>
                          <div>{u.username.toLowerCase()}</div>
                          {u.stampNumber && <div className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>#{u.stampNumber}</div>}
                        </td>
                        <td className="px-3 py-2 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: roleColor(u.role) }}>{ROLE_LABELS[u.role] ?? (u.role ?? '').toUpperCase()}</td>
                        {u.modules.map((m) => {
                    const key = `${u.id}-${m.key}`;
                    const busy = toggling === key;
                    return (
                      <td key={m.key} className="px-3 py-2 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                              <button
                          onClick={() => handleToggleModule(u.id, m.key, m.approved)}
                          disabled={busy}
                          className="w-8 h-8 rounded font-bold text-sm transition-all"
                          style={{
                            background: m.approved ? 'hsl(var(--portal-status-green) / 0.15)' : 'hsl(var(--destructive) / 0.1)',
                            color: m.approved ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))',
                            border: `1px solid ${m.approved ? 'hsl(var(--portal-status-green) / 0.4)' : 'hsl(var(--destructive) / 0.3)'}`,
                            opacity: busy ? 0.5 : 1,
                            cursor: busy ? 'wait' : 'pointer'
                          }}
                          title={m.approved ? `Revoke ${m.label} access` : `Grant ${m.label} access`}>
                          
                                {busy ? '…' : m.approved ? '✓' : '✗'}
                              </button>
                            </td>);

                  })}
                      </tr>
                )}
                  </tbody>
                </table>
              </div>
            </>)

        }
      </div>

      {/* ── Role → Module Permissions ── */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p className="text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            🛡 Role → Module Permissions
          </p>
          <button
            onClick={() => {
              const next = !showRolePerms;
              setShowRolePerms(next);
              if (next && Object.keys(rolePerms).length === 0 && !rolePermsLoading) loadRolePerms();
            }}
            className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: showRolePerms ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}>
            {showRolePerms ? '▲ Hide' : '▼ Show'}
          </button>
        </div>
        {showRolePerms && (
          rolePermsLoading
            ? <p className="text-xs py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading permissions…</p>
            : <>
              <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Grant or restrict module access by role. <span style={{ color: 'hsl(var(--muted-foreground))' }}>Gray = hardcoded default (cannot be changed here).</span> Changes apply to all users with that role at next login.
              </p>
              <div className="overflow-auto rounded border mb-3" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
                <table className="text-xs w-full border-collapse" style={{ minWidth: '700px' }}>
                  <thead>
                    <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                      <th className="px-3 py-2 text-left font-semibold border-b border-r sticky left-0 z-10 whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.12)', minWidth: '160px' }}>Role</th>
                      {MODULE_KEYS.map(m => (
                        <th key={m.key} className="px-2 py-2 text-center font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)', minWidth: '72px' }}>{m.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(ROLE_LABELS).map(([roleKey, roleLabel], i) => (
                      <tr key={roleKey} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                        <td className="px-3 py-2 border-r border-b font-semibold sticky left-0 whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: roleColor(roleKey), background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)' }}>
                          {roleLabel}
                        </td>
                        {MODULE_KEYS.map(m => {
                          const hardcoded = isHardcoded(roleKey, m.key);
                          const checked = hardcoded || (rolePerms[roleKey]?.[m.key] === true);
                          return (
                            <td key={m.key} className="px-2 py-2 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                              <button
                                type="button"
                                onClick={() => handleRolePermToggle(roleKey, m.key)}
                                disabled={hardcoded}
                                title={hardcoded ? 'Hardcoded default — cannot be changed' : checked ? 'Click to revoke' : 'Click to grant'}
                                className="w-8 h-8 rounded font-bold text-sm transition-all"
                                style={{
                                  background: hardcoded
                                    ? 'hsl(var(--muted) / 0.5)'
                                    : checked
                                      ? 'hsl(var(--portal-status-green) / 0.15)'
                                      : 'hsl(var(--destructive) / 0.08)',
                                  color: hardcoded
                                    ? 'hsl(var(--muted-foreground))'
                                    : checked
                                      ? 'hsl(var(--portal-status-green))'
                                      : 'hsl(var(--destructive))',
                                  border: hardcoded
                                    ? '1px solid hsl(var(--muted-foreground) / 0.2)'
                                    : checked
                                      ? '1px solid hsl(var(--portal-status-green) / 0.4)'
                                      : '1px solid hsl(var(--destructive) / 0.3)',
                                  cursor: hardcoded ? 'default' : 'pointer',
                                  opacity: hardcoded ? 0.6 : 1,
                                }}
                              >
                                {hardcoded ? '—' : checked ? '✓' : '✗'}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void saveRolePerms()}
                  disabled={rolePermsSaving}
                  className="px-4 py-2 rounded text-xs font-bold tracking-wider transition-all"
                  style={{
                    background: rolePermsSaving ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
                    color: 'hsl(var(--primary-foreground))',
                    cursor: rolePermsSaving ? 'not-allowed' : 'pointer',
                    opacity: rolePermsSaving ? 0.6 : 1,
                  }}>
                  {rolePermsSaving ? 'Saving…' : 'Save Permissions'}
                </button>
                {rolePermsSaved && (
                  <span className="text-xs font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>✓ Saved</span>
                )}
              </div>
            </>
        )}
      </div>

      {/* ── Owner Credentials (owner only) ── */}
      {adminRole === 'owner' && <OwnerCredentialsPanel />}
    </div>);

}

// ── System Status Tab ──────────────────────────────────────────────────────────
const SYS_STATUS_SESSION_KEY = 'lst_admin_sys_status';

// ── PinGate — Admin login gate ─────────────────────────────────────────────────
function PinGate({ onUnlock }: { onUnlock: (username: string, role: string, token: string) => void }) {
  const [username, setUsername] = useState('');
  const [pass, setPass]         = useState('');
  const [err, setErr]           = useState('');
  const [loading, setLoading]   = useState(false);
  const [shaking, setShaking]   = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/admin-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: pass.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.message ?? 'Invalid credentials');
        setPass('');
        setShaking(true);
        setTimeout(() => setShaking(false), 500);
      } else {
        onUnlock(data.username ?? username.trim(), data.role, data.token);
      }
    } catch {
      setErr('Network error — please try again');
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'hsl(var(--background))' }}>
      <style>{`@keyframes shake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}`}</style>
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' as const }}
        className="w-full max-w-sm"
      >
        <div
          className="relative rounded-sm p-8"
          style={{
            background: 'hsl(var(--card))',
            border: '1px solid hsl(var(--primary) / 0.2)',
            animation: shaking ? 'shake 0.4s ease' : 'none',
          }}
        >
          {/* Reticle corners */}
          <span className="absolute top-0 left-0 w-4 h-4 border-t border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute top-0 right-0 w-4 h-4 border-t border-r" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute bottom-0 left-0 w-4 h-4 border-b border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute bottom-0 right-0 w-4 h-4 border-b border-r" style={{ borderColor: 'hsl(var(--primary))' }} />

          {/* Back to workspace */}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 mb-5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            Workspace
          </button>

          {/* Step indicator */}
          <div className="flex items-center gap-2 mb-6">
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'hsl(var(--portal-status-green))', color: 'hsl(var(--pure-white))' }}>✓</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>WORKSPACE</span>
            </div>
            <div className="flex-1 h-px" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>2</span>
              <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--primary))' }}>MODULE</span>
            </div>
          </div>

          {/* Icon + title */}
          <div className="flex flex-col items-center gap-2 mb-7">
            <div className="w-10 h-10 rounded-sm flex items-center justify-center mb-1" style={{ background: 'hsl(var(--primary) / 0.12)', border: '1px solid hsl(var(--primary) / 0.3)' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--primary))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0110 0v4" />
              </svg>
            </div>
            <h1 className="text-base font-semibold tracking-wide text-center" style={{ color: 'hsl(var(--foreground))' }}>Admin Panel</h1>
            <p className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Admin · System · Owner Access Required</p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-mono tracking-[0.25em] uppercase" style={{ color: 'hsl(var(--primary))' }}>Username</label>
              <input
                type="text"
                autoComplete="new-password"
                name="admin-gate-username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={e => { e.currentTarget.style.border = '1px solid hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)'; }}
                onBlur={e => { e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)'; e.currentTarget.style.boxShadow = 'none'; }}
                placeholder="username"
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-mono tracking-[0.25em] uppercase" style={{ color: 'hsl(var(--primary))' }}>Passcode</label>
              <input
                type="password"
                autoComplete="new-password"
                name="admin-gate-passcode"
                value={pass}
                onChange={e => setPass(e.target.value)}
                className="rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={e => { e.currentTarget.style.border = '1px solid hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)'; }}
                onBlur={e => { e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)'; e.currentTarget.style.boxShadow = 'none'; }}
                placeholder="••••••"
                required
              />
            </div>
            {err && (
              <p className="text-xs font-mono py-2 px-3 rounded-sm" style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>
                {err}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="mt-1 py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150 disabled:opacity-40"
              style={{ background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >
              {loading ? 'Verifying…' : 'Enter Module'}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

// ── Product Lines Config Panel ─────────────────────────────────────────────────
// Rendered inside SystemStatusTab — lets owners define the canonical product line
// list for the tenant (e.g. "TF-200", "TF-500"). This list drives all dropdowns
// across the platform: Users tab chip picker, import templates, module filters.

interface ProductLine {
  id: number;
  name: string;
  sortOrder: number;
  active: boolean;
  targetAircraftInFlow: number;
}

function ProductLinesPanel() {
  const [lines, setLines]         = useState<ProductLine[]>([]);
  const [loading, setLoading]     = useState(true);
  const [newName, setNewName]     = useState('');
  const [adding, setAdding]       = useState(false);
  const [addMsg, setAddMsg]       = useState('');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  // In-flow count editing
  const [editFlowId, setEditFlowId]     = useState<number | null>(null);
  const [editFlowVal, setEditFlowVal]   = useState('');
  const [savingFlowId, setSavingFlowId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await adminFetch('/api/admin/product-lines');
      if (r.ok) setLines(await r.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function handleAdd() {
    if (!newName.trim()) return;
    setAdding(true); setAddMsg('');
    try {
      const r = await adminFetch('/api/admin/product-lines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim() }),
      });
      const data = await r.json();
      if (r.ok) {
        setNewName('');
        setAddMsg('Added');
        setTimeout(() => setAddMsg(''), 2500);
        void load();
      } else {
        setAddMsg(data.error ?? 'Failed');
      }
    } catch (e) {
      setAddMsg(String(e));
    } finally {
      setAdding(false);
    }
  }

  async function handleToggle(line: ProductLine) {
    setTogglingId(line.id);
    setAddMsg('');
    try {
      const r = await adminFetch(`/api/admin/product-lines/${line.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !line.active }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string; message?: string };
        console.error('[product-lines toggle] PATCH failed', r.status, body);
        setAddMsg(`Error: ${body.error ?? `Toggle failed (${r.status})`}`);
        return;
      }
      await load();
    } catch (err) {
      console.error('[product-lines toggle] network error', err);
      setAddMsg('Network error — could not toggle product line');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleSaveFlow(line: ProductLine) {
    const val = parseInt(editFlowVal, 10);
    if (isNaN(val) || val < 1) return;
    setSavingFlowId(line.id);
    try {
      await adminFetch(`/api/admin/product-lines/${line.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetAircraftInFlow: val }),
      });
      setEditFlowId(null);
      void load();
    } finally {
      setSavingFlowId(null);
    }
  }

  return (
    <div className="rounded-xl border p-5 flex flex-col gap-4"
      style={{ background: 'hsl(var(--primary) / 0.05)', borderColor: 'hsl(var(--primary) / 0.25)' }}>
      <div>
        <p className="text-[10px] tracking-widest uppercase font-mono mb-1" style={{ color: 'hsl(var(--primary))' }}>
          🏭 Product Lines
        </p>
        <h2 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
          Product Line Configuration
        </h2>
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Define the canonical product lines for this tenant (e.g. <span className="font-mono">TF-200</span>, <span className="font-mono">TF-500</span>).
          Set the <strong>A/C in Flow</strong> target — how many aircraft the Mfg plan keeps active at all times per line (default 10).
          This drives the capacity indicator on the Planning page.
          Names are stored uppercase. Deactivating a line hides it from new assignments but preserves existing records.
        </p>
      </div>

      {/* Existing lines — table with in-flow target editing */}
      {loading ? (
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
      ) : lines.length === 0 ? (
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No product lines defined yet. Add the first one below.</p>
      ) : (
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
          <table className="text-xs w-full border-collapse" style={{ minWidth: '420px' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.10)', color: 'hsl(var(--primary))' }}>
                {['Product Line', 'A/C in Flow Target', 'Status', 'Actions'].map(h => (
                  <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap"
                    style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={line.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                  {/* Name */}
                  <td className="px-3 py-2 border-r border-b font-mono font-bold"
                    style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: line.active ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>
                    {line.name}
                  </td>
                  {/* In-flow target — inline edit */}
                  <td className="px-3 py-2 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                    {editFlowId === line.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={999}
                          value={editFlowVal}
                          onChange={e => setEditFlowVal(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') void handleSaveFlow(line); if (e.key === 'Escape') setEditFlowId(null); }}
                          className="w-16 rounded border px-2 py-0.5 text-xs font-mono outline-none"
                          style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
                          autoFocus
                        />
                        <button
                          onClick={() => void handleSaveFlow(line)}
                          disabled={savingFlowId === line.id}
                          className="text-[10px] font-bold px-2 py-0.5 rounded transition-all"
                          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                          {savingFlowId === line.id ? '…' : 'Save'}
                        </button>
                        <button
                          onClick={() => setEditFlowId(null)}
                          className="text-[10px] opacity-60 hover:opacity-100 transition-opacity"
                          style={{ color: 'hsl(var(--muted-foreground))' }}>
                          ✕
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>
                          {line.targetAircraftInFlow ?? 10}
                        </span>
                        <span style={{ color: 'hsl(var(--muted-foreground))' }}>a/c</span>
                        <button
                          onClick={() => { setEditFlowId(line.id); setEditFlowVal(String(line.targetAircraftInFlow ?? 10)); }}
                          className="text-[10px] opacity-50 hover:opacity-100 transition-opacity ml-1"
                          style={{ color: 'hsl(var(--primary))' }}
                          title="Edit in-flow target">
                          ✎
                        </button>
                      </div>
                    )}
                  </td>
                  {/* Status */}
                  <td className="px-3 py-2 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                    <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full"
                      style={{
                        background: line.active ? 'hsl(var(--portal-status-green) / 0.15)' : 'hsl(var(--muted))',
                        color: line.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))',
                      }}>
                      {line.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </td>
                  {/* Toggle */}
                  <td className="px-3 py-2 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                    <button
                      onClick={() => handleToggle(line)}
                      disabled={togglingId === line.id}
                      className="text-[10px] font-bold px-2 py-0.5 rounded transition-all disabled:opacity-50"
                      style={{
                        background: line.active ? 'hsl(var(--destructive) / 0.12)' : 'hsl(var(--portal-status-green) / 0.12)',
                        color: line.active ? 'hsl(var(--destructive))' : 'hsl(var(--portal-status-green))',
                        border: `1px solid ${line.active ? 'hsl(var(--destructive) / 0.3)' : 'hsl(var(--portal-status-green) / 0.3)'}`,
                      }}>
                      {togglingId === line.id ? '…' : line.active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add new */}
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          placeholder="e.g. TF-200"
          maxLength={50}
          className="text-sm font-mono rounded border px-3 py-1.5 outline-none w-36"
          style={{
            background: 'hsl(var(--background))',
            border: '1px solid hsl(var(--primary) / 0.35)',
            color: 'hsl(var(--foreground))',
          }} />
        <button
          onClick={handleAdd}
          disabled={adding || !newName.trim()}
          className="px-4 py-1.5 rounded text-xs font-bold tracking-wider transition-all disabled:opacity-50"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
          {adding ? 'Adding…' : '+ Add Line'}
        </button>
        {addMsg && (
          <span className="text-xs font-mono"
            style={{ color: addMsg.startsWith('Error') ? 'hsl(var(--destructive))' : addMsg === 'Added' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-green))' }}>
            {addMsg}
          </span>
        )}
      </div>

      <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
        New lines default to 10 a/c in flow. Click ✎ next to any line to update its Mfg plan target.
      </p>
    </div>
  );
}

function SystemStatusGate({ onUnlock }: {onUnlock: () => void;}) {
  const [username, setUsername] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [shaking, setShaking] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr('');
    try {
      const res = await fetch('/api/admin/admin-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: pass.trim() }),
      });
      const data = await res.json();
      if (res.ok && ['owner', 'system', 'admin'].includes(data.role)) {
        sessionStorage.setItem(SYS_STATUS_SESSION_KEY, '1');
        onUnlock();
      } else {
        setErr(data.message ?? 'Invalid credentials');
        setPass('');
        setShaking(true);
        setTimeout(() => setShaking(false), 500);
      }
    } catch {
      setErr('Connection error — try again');
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center justify-center py-16">
      <div
        className="relative rounded-lg border p-8 w-full max-w-xs"
        style={{
          background: 'hsl(var(--card))',
          borderColor: 'hsl(var(--primary) / 0.35)',
          boxShadow: '0 0 30px hsl(var(--primary) / 0.1)',
          animation: shaking ? 'shake 0.4s ease' : 'none'
        }}>
        
        <span className="absolute top-0 left-0 w-3 h-3 border-t border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute top-0 right-0 w-3 h-3 border-t border-r" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 left-0 w-3 h-3 border-b border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 right-0 w-3 h-3 border-b border-r" style={{ borderColor: 'hsl(var(--primary))' }} />
        <div className="text-center mb-5">
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Restricted Access
          </p>
          <h2 className="text-sm font-bold tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            🌐 System Status
          </h2>
          <p className="text-[10px] font-mono mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Enter system credentials to continue
          </p>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="text"
            placeholder="Username"
            value={username}
            onChange={(e) => {setUsername(e.target.value);setErr('');}}
            className="w-full px-4 py-2.5 rounded text-sm font-mono border outline-none bg-transparent"
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoFocus
            autoComplete="new-password"
            name="sys-status-username" />
          
          <input
            type="password"
            placeholder="Passcode"
            value={pass}
            onChange={(e) => {setPass(e.target.value);setErr('');}}
            className="w-full px-4 py-2.5 rounded text-sm font-mono border outline-none bg-transparent"
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoComplete="new-password"
            name="sys-status-passcode" />
          
          {err && <p className="text-xs text-center" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded text-xs font-bold tracking-[0.2em] uppercase font-mono transition-all"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: loading ? 'wait' : 'pointer', opacity: loading ? 0.7 : 1 }}>
            {loading ? '…' : '⚡ Authorize'}
          </button>
        </form>
      </div>
    </div>);

}

interface NightlyExportStatus {
  lastExportDate: string | null;
  lastExportManifest: {
    exportDate: string;
    generatedAt: string;
    totalRows: number;
    tables: { label: string; filename: string; rowCount: number }[];
  } | null;
  availableDates: string[];
  nextScheduledRun: string;
  retentionDays: number;
}

function SystemStatusTab() {
  const url = 'https://shoptrack360.com/system-status';
  const previewUrl = 'https://e8miftci25.preview.c24.airoapp.ai/system-status';

  // ── Nightly Export Status ───────────────────────────────────────────────────
  const [exportStatus, setExportStatus] = useState<NightlyExportStatus | null>(null);
  const [exportLoading, setExportLoading] = useState(true);

  useEffect(() => {
    adminFetch('/api/admin/nightly-export/status')
      .then((r) => r.json())
      .then((d: NightlyExportStatus) => { setExportStatus(d); setExportLoading(false); })
      .catch(() => setExportLoading(false));
  }, []);

  // ── Global Planned Productivity Benchmark ──────────────────────────────────
  const [benchmark, setBenchmark] = useState<number | null>(null);
  const [benchmarkInput, setBenchmarkInput] = useState('');
  const [benchmarkSaving, setBenchmarkSaving] = useState(false);
  const [benchmarkMsg, setBenchmarkMsg] = useState('');

  // ── Counter Seeds ───────────────────────────────────────────────────────────
  const [ncrSeed, setNcrSeed] = useState('');
  const [rncrSeed, setRncrSeed] = useState('');
  const [woSeed, setWoSeed] = useState('');
  const [seedSaving, setSeedSaving] = useState(false);
  const [seedMsg, setSeedMsg] = useState('');

  // ── Receiving NCR Toggle ────────────────────────────────────────────────────
  const [recNcrEnabled, setRecNcrEnabled] = useState(true);
  const [recNcrSaving, setRecNcrSaving] = useState(false);
  const [recNcrMsg, setRecNcrMsg] = useState('');

  useEffect(() => {
    adminFetch('/api/admin/tenant-settings')
    .then((r) => r.json())
    .then((d) => {
      const val = d.plannedProductivity ?? 85;
      setBenchmark(val);
      setBenchmarkInput(String(val));
      setNcrSeed(String(d.ncrCounterSeed ?? 0));
      setRncrSeed(String(d.rncrCounterSeed ?? 0));
      setWoSeed(String(d.woCounterSeed ?? 0));
      setRecNcrEnabled(d.recNcrEnabled !== 0);
    }).
    catch(() => { setBenchmark(85); setBenchmarkInput('85'); });
  }, []);



  async function saveBenchmark() {
    const val = parseInt(benchmarkInput, 10);
    if (isNaN(val) || val < 0 || val > 100) {setBenchmarkMsg('Enter a value between 0 and 100');return;}
    setBenchmarkSaving(true);setBenchmarkMsg('');
    const res = await adminFetch('/api/admin/tenant-settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plannedProductivity: val })
    });
    if (res.ok) {setBenchmark(val);setBenchmarkMsg('Saved');setTimeout(() => setBenchmarkMsg(''), 2500);} else
    {setBenchmarkMsg('Save failed');}
    setBenchmarkSaving(false);
  }

  async function saveSeeds() {
    const ncr = parseInt(ncrSeed, 10);
    const rncr = parseInt(rncrSeed, 10);
    const wo = parseInt(woSeed, 10);
    if ([ncr, rncr, wo].some((v) => isNaN(v) || v < 0)) {
      setSeedMsg('All values must be non-negative integers');return;
    }
    setSeedSaving(true);setSeedMsg('');
    const res = await adminFetch('/api/admin/tenant-settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ncrCounterSeed: ncr, rncrCounterSeed: rncr, woCounterSeed: wo })
    });
    if (res.ok) {setSeedMsg('Saved');setTimeout(() => setSeedMsg(''), 2500);} else
    {setSeedMsg('Save failed');}
    setSeedSaving(false);
  }

  async function saveRecNcr(enabled: boolean) {
    setRecNcrSaving(true); setRecNcrMsg('');
    const res = await adminFetch('/api/admin/tenant-settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recNcrEnabled: enabled }),
    });
    if (res.ok) {
      setRecNcrEnabled(enabled);
      setRecNcrMsg('Saved');
      setTimeout(() => setRecNcrMsg(''), 2500);
    } else {
      setRecNcrMsg('Save failed');
    }
    setRecNcrSaving(false);
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      {/* ── Global Planned Productivity Benchmark ── */}
      <div className="rounded-xl border p-5 flex flex-col gap-4"
      style={{ background: 'hsl(var(--primary) / 0.05)', borderColor: 'hsl(var(--primary) / 0.25)' }}>
        <div>
          <p className="text-[10px] tracking-widest uppercase font-mono mb-1" style={{ color: 'hsl(var(--primary))' }}>
            ⚙️ Operations Setting
          </p>
          <h2 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
            Global Planned Productivity Benchmark
          </h2>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            The target productivity % used across all aircraft on the metrics dashboard when no per-task value is set by AppSheet. Applies to the productivity gauge and weighted average calculations.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <input
              type="number" min={0} max={100}
              value={benchmarkInput}
              onChange={(e) => setBenchmarkInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveBenchmark()}
              className="w-20 text-sm font-mono text-center rounded border px-2 py-1.5 outline-none"
              style={{
                background: 'hsl(var(--background))',
                border: '1px solid hsl(var(--primary) / 0.35)',
                color: 'hsl(var(--foreground))'
              }} />
            
            <span className="text-sm font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>%</span>
          </div>
          <button
            onClick={saveBenchmark}
            disabled={benchmarkSaving || benchmark === null}
            className="px-4 py-1.5 rounded text-xs font-bold tracking-wider transition-all disabled:opacity-50"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            
            {benchmarkSaving ? 'Saving…' : 'Save'}
          </button>
          {benchmarkMsg &&
          <span className="text-xs font-mono" style={{ color: benchmarkMsg === 'Saved' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
              {benchmarkMsg}
            </span>
          }
          {benchmark !== null &&
          <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Current: <span className="font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>{benchmark}%</span>
            </span>
          }
        </div>
      </div>

      {/* ── Number Counter Seeds ── */}
      <div className="rounded-xl border p-5 flex flex-col gap-4"
      style={{ background: 'hsl(var(--primary) / 0.05)', borderColor: 'hsl(var(--primary) / 0.25)' }}>
        <div>
          <p className="text-[10px] tracking-widest uppercase font-mono mb-1" style={{ color: 'hsl(var(--primary))' }}>
            🔢 Number Counter Seeds
          </p>
          <h2 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
            Starting Numbers for NCR, RNCR &amp; WO
          </h2>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Set these to match a client's existing legacy numbering so the system picks up exactly where they left off.
            The next issued number will be <span className="font-semibold">MAX(highest existing record, seed) + 1</span>.
            Leave at 0 to start from 0001.
          </p>
        </div>

        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          {[
          { label: 'Shop NCR seed', prefix: 'NCR-', value: ncrSeed, setter: setNcrSeed, example: 'e.g. 847 → next is NCR-0848' },
          { label: 'Rec NCR seed', prefix: 'RNCR-', value: rncrSeed, setter: setRncrSeed, example: 'e.g. 312 → next is RNCR-0313' },
          { label: 'WO seed', prefix: 'WOT-', value: woSeed, setter: setWoSeed, example: 'e.g. 99 → next is WOT-0100' }].
          map(({ label, prefix, value, setter, example }) =>
          <div key={label} className="flex flex-col gap-1">
              <label className="text-[10px] font-semibold tracking-wider uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {label}
              </label>
              <div className="flex items-center gap-1">
                <span className="text-xs font-mono px-2 py-1.5 rounded-l border border-r-0"
              style={{ background: 'hsl(var(--primary) / 0.1)', borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--primary))' }}>
                  {prefix}
                </span>
                <input
                type="number" min={0}
                value={value}
                onChange={(e) => setter(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveSeeds()}
                className="w-24 text-sm font-mono text-center rounded-r border px-2 py-1.5 outline-none"
                style={{
                  background: 'hsl(var(--background))',
                  border: '1px solid hsl(var(--primary) / 0.35)',
                  color: 'hsl(var(--foreground))'
                }} />
              
              </div>
              <span className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{example}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={saveSeeds}
            disabled={seedSaving}
            className="px-4 py-1.5 rounded text-xs font-bold tracking-wider transition-all disabled:opacity-50"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            
            {seedSaving ? 'Saving…' : 'Save Counter Seeds'}
          </button>
          {seedMsg &&
          <span className="text-xs font-mono" style={{ color: seedMsg === 'Saved' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
              {seedMsg}
            </span>
          }
        </div>
      </div>

      {/* ── Receiving NCR Process ── */}
      <div className="rounded-xl border p-5 flex flex-col gap-4"
        style={{ background: 'hsl(var(--portal-status-amber) / 0.06)', borderColor: 'hsl(var(--portal-status-amber) / 0.3)' }}>
        <div>
          <p className="text-[10px] tracking-widest uppercase font-mono mb-1" style={{ color: 'hsl(var(--portal-status-amber))' }}>
            ⚠️ Receiving Process Setting
          </p>
          <h2 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
            Auto-Create RNCR on Receiving Rejection
          </h2>
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            When enabled, a REJECTED receiving inspection automatically opens an RNCR record and assigns it a number.
            Disable for clients whose QMS combines NCR and RNCR into a single process — they will not use the RNCR module
            and rejected inspections will simply be logged without generating an RNCR.
          </p>
        </div>
        <div className="flex items-center gap-4 flex-wrap">
          <button
            onClick={() => saveRecNcr(!recNcrEnabled)}
            disabled={recNcrSaving}
            className="flex items-center gap-2.5 px-4 py-2 rounded-lg text-xs font-bold tracking-wider transition-all disabled:opacity-50"
            style={{
              background: recNcrEnabled ? 'hsl(var(--portal-status-green) / 0.15)' : 'hsl(var(--muted) / 0.5)',
              border: `1px solid ${recNcrEnabled ? 'hsl(var(--portal-status-green) / 0.5)' : 'hsl(var(--border))'}`,
              color: recNcrEnabled ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))',
            }}>
            <span className="text-base leading-none">{recNcrEnabled ? '✅' : '⬜'}</span>
            {recNcrSaving ? 'Saving…' : recNcrEnabled ? 'Enabled — click to disable' : 'Disabled — click to enable'}
          </button>
          {recNcrMsg && (
            <span className="text-xs font-mono" style={{ color: recNcrMsg === 'Saved' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
              {recNcrMsg}
            </span>
          )}
          <span className="text-xs ml-auto font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Current: <span className="font-bold" style={{ color: recNcrEnabled ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-amber))' }}>
              {recNcrEnabled ? 'ON' : 'OFF'}
            </span>
          </span>
        </div>
      </div>

      {/* Header */}
      <div>
        <p className="text-[10px] tracking-widest uppercase font-mono mb-1" style={{ color: 'hsl(var(--primary))' }}>
          🌐 Client-Facing Document
        </p>
        <h2 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--foreground))' }}>
          System Architecture Overview
        </h2>
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          A public, shareable technical overview of the ShopTrack 360 platform. Safe to send to any
          client, stakeholder, or IT contact — no login required to view it.
        </p>
      </div>

      {/* Primary link card */}
      <div className="rounded-xl border p-5 flex flex-col gap-4"
      style={{ background: 'hsl(var(--primary) / 0.05)', borderColor: 'hsl(var(--primary) / 0.25)' }}>
        <div className="flex items-center gap-2">
          <span className="text-xl">🔗</span>
          <div>
            <p className="text-xs font-bold" style={{ color: 'hsl(var(--foreground))' }}>Production URL</p>
            <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Always reflects the latest published version
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <code className="text-xs font-mono px-3 py-2 rounded flex-1"
          style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.2)', color: 'hsl(var(--primary))' }}>
            {url}
          </code>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded text-xs font-bold tracking-wider whitespace-nowrap transition-all"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            
            Open →
          </a>
        </div>
      </div>

      {/* Preview link card */}
      <div className="rounded-xl border p-5 flex flex-col gap-4"
      style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--border))' }}>
        <div className="flex items-center gap-2">
          <span className="text-xl">🔧</span>
          <div>
            <p className="text-xs font-bold" style={{ color: 'hsl(var(--foreground))' }}>Preview URL</p>
            <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Builder draft — reflects unpublished changes
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <code className="text-xs font-mono px-3 py-2 rounded flex-1 break-all"
          style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}>
            {previewUrl}
          </code>
          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded text-xs font-bold tracking-wider whitespace-nowrap transition-all"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>
            
            Open →
          </a>
        </div>
      </div>

      {/* Usage notes */}
      <div className="rounded-lg p-4 text-xs flex flex-col gap-2"
      style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))' }}>
        <p className="font-bold text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
          Usage Notes
        </p>
        {[
        'Share the Production URL with clients, prospects, and IT contacts — no login required to view it.',
        'The page includes: technology stack, data flow diagram, all active modules, SaaS architecture, security posture, and the client onboarding roadmap.',
        'To update the content, ask Airo to edit the system-status page — changes go live on next publish.',
        'The Preview URL reflects unpublished builder changes — use it to verify updates before publishing.',
        'The page is indexed by search engines but contains no sensitive operational data.',
        'Current build: v3.3.0 · Nov 8, 2026'].
        map((note, i) =>
        <div key={i} className="flex items-start gap-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span className="shrink-0 mt-0.5" style={{ color: 'hsl(var(--primary))' }}>▸</span>
            <span>{note}</span>
          </div>
        )}
      </div>

      {/* ── Daily Build Report ── */}
      <div className="rounded-xl border p-5 flex flex-col gap-5"
      style={{ background: 'hsl(var(--primary) / 0.05)', borderColor: 'hsl(var(--primary) / 0.25)' }}>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <p className="text-[10px] tracking-widest uppercase font-mono mb-1" style={{ color: 'hsl(var(--primary))' }}>
              📋 Daily Build Report
            </p>
            <h2 className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>
              <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span> — Current Build Status
            </h2>
          </div>
          <span className="text-[10px] font-mono px-2 py-1 rounded"
          style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
            {STATUS_REPORT_DATE}
          </span>
        </div>

        {/* Session Log */}
        <div className="flex flex-col gap-2">
          <p className="text-[10px] tracking-widest uppercase font-mono flex items-center gap-1.5"
          style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>🗓️</span><span>Session Log</span>
          </p>
          <div className="rounded-lg overflow-hidden border" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
            {SESSION_LOG.map((entry, i) =>
            <div
              key={i}
              className="flex items-start gap-3 px-3 py-2 text-xs"
              style={{
                background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)',
                borderBottom: i < SESSION_LOG.length - 1 ? '1px solid hsl(var(--primary) / 0.08)' : 'none'
              }}>
              
                <span className="shrink-0 font-mono text-[10px] font-bold pt-0.5 w-10 text-right"
              style={{ color: 'hsl(var(--primary))' }}>
                  {entry.date}
                </span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>{entry.summary}</span>
              </div>
            )}
          </div>
        </div>

        {STATUS_REPORT.map((section) =>
        <div key={section.title} className="flex flex-col gap-2">
            <p className="text-[10px] tracking-widest uppercase font-mono flex items-center gap-1.5"
          style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span>{section.icon}</span>
              <span>{section.title}</span>
            </p>
            <div className="rounded-lg overflow-hidden border" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
              {section.rows.map((row, i) =>
            <div
              key={i}
              className="flex items-start gap-3 px-3 py-2 text-xs"
              style={{
                background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)',
                borderBottom: i < section.rows.length - 1 ? '1px solid hsl(var(--primary) / 0.08)' : 'none'
              }}>
              
                  <span
                className="shrink-0 mt-0.5 text-[9px] font-bold font-mono tracking-wider px-1.5 py-0.5 rounded"
                style={{
                  color: STATUS_BADGE[row.status].color,
                  background: `${STATUS_BADGE[row.status].color}18`,
                  border: `1px solid ${STATUS_BADGE[row.status].color}40`,
                  minWidth: '52px',
                  textAlign: 'center'
                }}>
                
                    {STATUS_BADGE[row.status].label}
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span style={{ color: 'hsl(var(--foreground))' }}>{row.item}</span>
                    {row.note &&
                <span className="font-mono text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {row.note}
                      </span>
                }
                  </div>
                </div>
            )}
            </div>
          </div>
        )}
      </div>

      {/* ── Nightly Compliance Export ── */}
      <div className="rounded-xl border p-5 flex flex-col gap-4"
        style={{ background: 'hsl(var(--primary) / 0.05)', borderColor: 'hsl(var(--primary) / 0.25)' }}>
        <div>
          <p className="text-[10px] tracking-widest uppercase font-mono mb-1" style={{ color: 'hsl(var(--primary))' }}>
            🗄️ AS9100 / FAA Compliance
          </p>
          <h2 className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>
            Nightly Compliance Export
          </h2>
          <p className="text-xs mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            All 11 tracker tables exported to CSV every night at midnight UTC. Files stored on-platform for 90 days and emailed to the configured compliance address. Satisfies AS9100 Rev D Clause 7.5 and FAA Part 145 records retention requirements.
          </p>
        </div>

        {exportLoading ? (
          <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading export status…</p>
        ) : exportStatus ? (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
              <div className="rounded-lg p-3 flex flex-col gap-1"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Last Export</span>
                <span className="text-sm font-bold font-mono" style={{ color: exportStatus.lastExportDate ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>
                  {exportStatus.lastExportDate ?? 'No exports yet'}
                </span>
                {exportStatus.lastExportManifest && (
                  <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {exportStatus.lastExportManifest.totalRows.toLocaleString()} total records
                  </span>
                )}
              </div>
              <div className="rounded-lg p-3 flex flex-col gap-1"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Next Scheduled Run</span>
                <span className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--primary))' }}>
                  {new Date(exportStatus.nextScheduledRun).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })}
                </span>
                <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Midnight UTC · Daily</span>
              </div>
              <div className="rounded-lg p-3 flex flex-col gap-1"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
                <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Archive</span>
                <span className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>
                  {exportStatus.availableDates.length} export{exportStatus.availableDates.length !== 1 ? 's' : ''} on file
                </span>
                <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{exportStatus.retentionDays}-day rolling retention</span>
              </div>
            </div>

            {exportStatus.lastExportManifest && (
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Last Export — Table Breakdown
                </p>
                <div className="rounded-lg overflow-hidden border" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
                  {exportStatus.lastExportManifest.tables.map((t, i) => (
                    <div key={t.filename}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                      style={{
                        background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)',
                        borderBottom: i < exportStatus.lastExportManifest!.tables.length - 1 ? '1px solid hsl(var(--primary) / 0.08)' : 'none'
                      }}>
                      <span style={{ color: 'hsl(var(--foreground))' }}>{t.label}</span>
                      <span className="font-mono text-[11px]" style={{ color: t.rowCount >= 0 ? 'hsl(var(--muted-foreground))' : 'hsl(var(--destructive))' }}>
                        {t.rowCount >= 0 ? `${t.rowCount.toLocaleString()} records` : 'export failed'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!exportStatus.lastExportDate && (
              <div className="rounded-lg p-3 text-xs"
                style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))' }}>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>
                  No exports have run yet. The first export will execute automatically at the next scheduled midnight UTC run. The system is active and ready.
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Export status unavailable.</p>
        )}

        <div className="rounded-lg p-3 text-[11px] flex flex-col gap-1.5"
          style={{ background: 'hsl(var(--muted) / 0.3)', border: '1px solid hsl(var(--border))' }}>
          <p className="font-bold text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            Compliance Coverage
          </p>
          {[
            'AS9100 Rev D — Clause 7.5: Documented information is protected against loss of integrity and unintended alteration.',
            'FAA 14 CFR Part 145 — Maintenance records are retained and retrievable independently of portal availability.',
            'Data is never stored in only one place: on-platform archive + off-platform email copy.',
            'Email delivery is tenant-scoped. Configure PLANNING_REPORT_EMAIL secret to activate email delivery for a client.',
          ].map((note, i) => (
            <div key={i} className="flex items-start gap-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span className="shrink-0 mt-0.5" style={{ color: 'hsl(var(--primary))' }}>▸</span>
              <span>{note}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Owner Reference Card ─────────────────────────────────────────────── */}
      <OwnerReferenceCard />

    </div>);

}




// ── Owner Reference Card ───────────────────────────────────────────────────────
// Rendered at the bottom of SystemStatusTab — owner session only (already gated).

const OWNER_REF_SECTIONS = [
  {
    title: 'What the Owner role is',
    items: [
      'The Owner login is not a database user. It is a master-key bypass controlled by two server secrets: OWNER_USERNAME and OWNER_PASSCODE.',
      'When those credentials are entered at the portal login screen, the system returns a session with role: owner.',
      'This account is always active regardless of what is in the database — it cannot be deactivated, deleted, or modified from the Admin Panel.',
    ],
  },
  {
    title: 'How to log in as Owner',
    items: [
      'Go to the portal login screen (/). Enter OWNER_USERNAME as the Workspace ID and OWNER_PASSCODE as the passcode.',
      'Authentication runs against server secrets directly — no database lookup occurs.',
      'On success, you are logged in with the owner role and full Admin Panel access including this tab.',
    ],
  },
  {
    title: 'What the Owner role can access',
    items: [
      'Full access to all workspace modules and all Admin Panel tabs, including System Status.',
      'System Status tab is hidden from all other roles — it is only visible when the active session role is owner.',
      'Admin and System roles can access all other Admin Panel tabs but cannot see System Status.',
    ],
  },
  {
    title: 'The SystemStatusGate — inner credential check',
    items: [
      'Once inside the System Status tab, a credential prompt appears before the dashboard loads.',
      'Enter the username and passcode for a system-role account (not the Owner credentials — a separate DB user with role: system).',
      'The gate calls POST /api/admin/admin-auth and accepts admin, system, or owner roles. On success, the full dashboard is revealed.',
    ],
  },
  {
    title: 'Changing Owner credentials',
    items: [
      'Owner credentials are set and changed exclusively through server secrets — OWNER_USERNAME and OWNER_PASSCODE.',
      'They cannot be changed from the Admin Panel UI. Go to Settings → Secrets and update the two values.',
      'The change takes effect immediately on the next login attempt — no server restart is required.',
      'OWNER_USERNAME must be unique and must not match any database admin username.',
    ],
  },
  {
    title: 'Security — treat as root password',
    items: [
      'The Owner login bypasses the database entirely — it is not subject to account lockout or rate limiting.',
      'Treat OWNER_USERNAME and OWNER_PASSCODE with the same care as a root password.',
      'Do not share them with users who only need admin or system access — create a database user with the admin or system role for those cases.',
      'The Owner role is a recovery mechanism as much as an access tier — it remains accessible even if the database is unavailable or all admin accounts are locked out.',
    ],
  },
];

function OwnerReferenceCard() {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="rounded-xl overflow-hidden mt-2"
      style={{ border: '1px solid hsl(var(--portal-status-amber) / 0.35)' }}>

      {/* Header */}
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-4 py-2.5 text-left"
        style={{ background: 'hsl(var(--portal-status-amber) / 0.08)' }}>
        <div className="w-[3px] h-3.5 rounded-full flex-shrink-0" style={{ background: 'hsl(var(--portal-status-amber))' }} />
        <p className="flex-1 text-[10.5px] font-semibold tracking-[0.18em] uppercase font-mono"
          style={{ color: 'hsl(var(--portal-status-amber))' }}>
          Platform Owner Reference
        </p>
        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm mr-2"
          style={{ background: 'hsl(var(--portal-status-amber) / 0.12)', color: 'hsl(var(--portal-status-amber) / 0.8)' }}>
          OWNER SESSION ONLY
        </span>
        <span style={{ color: 'hsl(var(--portal-status-amber))' }}>
          {open
            ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg>
            : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>}
        </span>
      </button>

      {/* Body */}
      {open && (
        <div className="flex flex-col divide-y" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--portal-status-amber) / 0.12)' }}>
          {OWNER_REF_SECTIONS.map((sec) => (
            <div key={sec.title} className="px-5 py-4">
              <p className="text-[11px] font-bold mb-2.5" style={{ color: 'hsl(var(--foreground))' }}>
                {sec.title}
              </p>
              <ul className="flex flex-col gap-1.5">
                {sec.items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-[11px] leading-relaxed"
                    style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span className="flex-shrink-0 mt-1 w-1 h-1 rounded-full"
                      style={{ background: 'hsl(var(--portal-status-amber) / 0.6)' }} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="px-5 py-3 flex items-start gap-2.5"
            style={{ background: 'hsl(var(--portal-status-amber) / 0.05)', borderTop: '1px solid hsl(var(--portal-status-amber) / 0.15)' }}>
            <span className="flex-shrink-0 text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-sm h-fit mt-0.5 tracking-widest"
              style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>
              NOTE
            </span>
            <p className="text-[11px] leading-relaxed" style={{ color: 'hsl(var(--foreground))' }}>
              This reference is visible only to the Owner session and is not accessible to any tenant admin, system, or other role. It is not rendered in the Instructions tab.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tenants Admin Tab ──────────────────────────────────────────────────────────
// Visible to owner and system roles only. Wraps tenant list + create form.

interface TenantRow {
  id: number; slug: string; name: string; plan: string;
  active: number | boolean; itar_controlled: number | boolean;
  created_at: string; user_count: number;
  qa_email?: string | null; admin_email?: string | null; shop_email?: string | null; system_email?: string | null;
}

function TenantsAdminTab({ adminRole }: { adminRole: string }) {
  const [tenants, setTenants]     = useState<TenantRow[]>([]);
  const [loading, setLoading]     = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [emailEditId, setEmailEditId] = useState<number | null>(null);
  const [emailForm, setEmailForm] = useState({ qa_email: '', admin_email: '', shop_email: '', system_email: '' });
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMsg, setEmailMsg] = useState('');

  // Create form state
  const [form, setForm] = useState({ name: '', slug: '', plan: 'starter', ownerUsername: '', ownerBadge: '', ownerPasscode: '', itarControlled: false });
  const [slugAuto, setSlugAuto]   = useState(true);
  const [saving, setSaving]       = useState(false);
  const [createErr, setCreateErr] = useState('');
  const [createOk, setCreateOk]   = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await adminFetch('/api/tenant-admin/tenants');
      setTenants(await r.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(t: TenantRow) {
    await adminFetch(`/api/tenant-admin/tenants/${t.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !t.active }),
    });
    setConfirmId(null); load();
  }

  function handleName(v: string) {
    setForm(f => ({ ...f, name: v, slug: slugAuto ? v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : f.slug }));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreateErr(''); setCreateOk(''); setSaving(true);
    try {
      const r = await adminFetch('/api/tenant-admin/tenants', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, itar_controlled: form.itarControlled }),
      });
      const d = await r.json();
      if (!r.ok) { setCreateErr(d.message ?? d.error ?? 'Failed'); return; }
      setCreateOk(`Workspace "${form.name}" created (ID ${d.tenantId}, slug: ${d.slug})`);
      setForm({ name: '', slug: '', plan: 'starter', ownerUsername: '', ownerBadge: '', ownerPasscode: '', itarControlled: false });
      setSlugAuto(true); setShowCreate(false); load();
    } finally { setSaving(false); }
  }

  const planColor = (p: string) => p === 'enterprise' ? '--audit-purple' : p === 'professional' ? '--primary' : '--muted-foreground';

  async function handleEmailSave(tenantId: number) {
    setEmailSaving(true); setEmailMsg('');
    try {
      const r = await adminFetch(`/api/tenant-admin/tenants/${tenantId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qa_email:     emailForm.qa_email.trim()     || null,
          admin_email:  emailForm.admin_email.trim()  || null,
          shop_email:   emailForm.shop_email.trim()   || null,
          system_email: emailForm.system_email.trim() || null,
        }),
      });
      if (!r.ok) { const d = await r.json(); setEmailMsg(`✕ ${d.message ?? 'Failed'}`); return; }
      setEmailMsg('✓ Saved');
      setEmailEditId(null);
      load();
    } finally { setEmailSaving(false); }
  }

  function openEmailEdit(t: TenantRow) {
    setEmailEditId(t.id);
    setEmailForm({ qa_email: t.qa_email ?? '', admin_email: t.admin_email ?? '', shop_email: t.shop_email ?? '', system_email: t.system_email ?? '' });
    setEmailMsg('');
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--foreground))' }}>Workspaces</span>
          {!loading && (
            <span className="px-2 py-0.5 rounded text-[11px] font-bold"
              style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              {tenants.length}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={load} disabled={loading}
            className="px-3 py-1 rounded text-xs font-semibold"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
            {loading ? '…' : '↻ Refresh'}
          </button>
          {['owner', 'system', 'admin'].includes(adminRole) && (
            <button onClick={() => { setShowCreate(o => !o); setCreateErr(''); setCreateOk(''); }}
              className="px-3 py-1 rounded text-xs font-bold"
              style={{ background: showCreate ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--primary))', color: showCreate ? 'hsl(var(--primary))' : 'hsl(var(--primary-foreground))', border: showCreate ? '1px solid hsl(var(--primary) / 0.4)' : 'none' }}>
              {showCreate ? '✕ Cancel' : '+ New Workspace'}
            </button>
          )}
        </div>
      </div>

      {/* Create form */}
      {showCreate && (
        <form onSubmit={handleCreate} className="rounded-lg p-4 mb-5 flex flex-col gap-3"
          style={{ background: 'hsl(var(--primary) / 0.04)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
          <p className="text-[10px] font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>New Workspace</p>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <div>
              <label className="block text-[10px] font-semibold mb-1 uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Name</label>
              <input value={form.name} onChange={e => handleName(e.target.value)} required placeholder="Acme Corp"
                className="w-full px-3 py-1.5 rounded text-xs border" style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
            <div>
              <label className="block text-[10px] font-semibold mb-1 uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Slug</label>
              <input value={form.slug} onChange={e => { setSlugAuto(false); setForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })); }} required placeholder="acme-corp"
                className="w-full px-3 py-1.5 rounded text-xs border font-mono" style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
            <div>
              <label className="block text-[10px] font-semibold mb-1 uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Plan</label>
              <select value={form.plan} onChange={e => setForm(f => ({ ...f, plan: e.target.value }))}
                className="w-full px-3 py-1.5 rounded text-xs border" style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}>
                <option value="starter">Starter</option>
                <option value="professional">Professional</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold mb-1 uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Owner Username</label>
              <input value={form.ownerUsername} onChange={e => setForm(f => ({ ...f, ownerUsername: e.target.value }))} required placeholder="admin"
                className="w-full px-3 py-1.5 rounded text-xs border" style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
            <div>
              <label className="block text-[10px] font-semibold mb-1 uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Owner Badge</label>
              <input value={form.ownerBadge} onChange={e => setForm(f => ({ ...f, ownerBadge: e.target.value }))} required placeholder="B-001"
                className="w-full px-3 py-1.5 rounded text-xs border" style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
            <div>
              <label className="block text-[10px] font-semibold mb-1 uppercase tracking-wider" style={{ color: 'hsl(var(--muted-foreground))' }}>Owner Passcode</label>
              <input type="password" value={form.ownerPasscode} onChange={e => setForm(f => ({ ...f, ownerPasscode: e.target.value }))} required placeholder="Min 6 chars" minLength={6}
                className="w-full px-3 py-1.5 rounded text-xs border" style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
          </div>
          {/* ITAR checkbox */}
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setForm(f => ({ ...f, itarControlled: !f.itarControlled }))}
              className="flex items-center gap-2 text-xs font-semibold select-none"
              style={{ color: form.itarControlled ? 'hsl(var(--audit-warning))' : 'hsl(var(--muted-foreground))' }}>
              <span className="inline-flex items-center justify-center rounded" style={{ width: 16, height: 16, flexShrink: 0, background: form.itarControlled ? 'hsl(var(--audit-warning) / 0.2)' : 'hsl(var(--muted))', border: `2px solid ${form.itarControlled ? 'hsl(var(--audit-warning))' : 'hsl(var(--border))'}` }}>
                {form.itarControlled && <span style={{ fontSize: 10, fontWeight: 900, color: 'hsl(var(--audit-warning))' }}>✓</span>}
              </span>
              ITAR Controlled
            </button>
            {form.itarControlled && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold"
                style={{ background: 'hsl(var(--audit-warning) / 0.15)', color: 'hsl(var(--audit-warning))', border: '1px solid hsl(var(--audit-warning) / 0.4)' }}>
                ⚠ ITAR
              </span>
            )}
          </div>
          {createErr && <p className="text-xs font-semibold" style={{ color: 'hsl(var(--audit-danger))' }}>✕ {createErr}</p>}
          {createOk  && <p className="text-xs font-semibold" style={{ color: 'hsl(var(--audit-success))' }}>✓ {createOk}</p>}
          <div>
            <button type="submit" disabled={saving}
              className="px-5 py-2 rounded text-xs font-bold disabled:opacity-50"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
              {saving ? 'Creating…' : 'Create Workspace'}
            </button>
          </div>
        </form>
      )}

      {/* Tenant table */}
      {loading && <p className="text-xs py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>}
      {!loading && (
        <div className="overflow-x-auto rounded-lg" style={{ border: '1px solid hsl(var(--border))' }}>
          <table className="w-full border-collapse" style={{ minWidth: 820 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--muted) / 0.6)' }}>
                {['ID', 'Name', 'Slug', 'Plan', 'Users', 'Status', 'Created', 'ITAR', 'Contact Emails (QA / Admin / Shop / System)', 'Actions'].map(h => (
                  <th key={h} className="px-3 py-2 text-left border-b" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))', borderColor: 'hsl(var(--border))' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tenants.length === 0 && (
                <tr><td colSpan={10} className="px-4 py-6 text-center text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No workspaces yet.</td></tr>
              )}
              {tenants.map(t => {
                const isActive = Boolean(t.active);
                const isItar   = Boolean(t.itar_controlled);
                const pv       = planColor(t.plan);
                return (
                  <tr key={t.id} style={{ background: isActive ? 'transparent' : 'hsl(var(--destructive) / 0.04)' }}>
                    <td className="px-3 py-2 border-b text-xs font-mono" style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}>{t.id}</td>
                    <td className="px-3 py-2 border-b text-xs font-bold" style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--foreground))' }}>{t.name}</td>
                    <td className="px-3 py-2 border-b text-xs font-mono" style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}>{t.slug}</td>
                    <td className="px-3 py-2 border-b" style={{ borderColor: 'hsl(var(--border))' }}>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{ background: `hsl(var(${pv}) / 0.13)`, color: `hsl(var(${pv}))`, border: `1px solid hsl(var(${pv}) / 0.3)` }}>
                        {t.plan}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-b text-xs font-mono text-center" style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--foreground))' }}>{Number(t.user_count)}</td>
                    <td className="px-3 py-2 border-b" style={{ borderColor: 'hsl(var(--border))' }}>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{ background: isActive ? 'hsl(var(--audit-success) / 0.13)' : 'hsl(var(--audit-danger) / 0.13)', color: isActive ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-danger))', border: `1px solid hsl(var(${isActive ? '--audit-success' : '--audit-danger'}) / 0.3)` }}>
                        {isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-b text-xs" style={{ borderColor: 'hsl(var(--border))', color: 'hsl(var(--muted-foreground))' }}>
                      {new Date(t.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </td>
                    <td className="px-3 py-2 border-b text-center" style={{ borderColor: 'hsl(var(--border))' }}>
                      {isItar
                        ? <span className="px-2 py-0.5 rounded text-[10px] font-bold" style={{ background: 'hsl(var(--audit-warning) / 0.15)', color: 'hsl(var(--audit-warning))', border: '1px solid hsl(var(--audit-warning) / 0.4)' }}>⚠ ITAR</span>
                        : <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>
                      }
                    </td>
                    {/* Contact Emails */}
                    <td className="px-3 py-2 border-b" style={{ borderColor: 'hsl(var(--border))', minWidth: 200 }}>
                      {emailEditId === t.id ? (
                        <div className="flex flex-col gap-1.5">
                          {(['qa_email', 'admin_email', 'shop_email', 'system_email'] as const).map(field => (
                            <input key={field} type="email" placeholder={field.replace('_email', '@domain.com')}
                              value={emailForm[field]}
                              onChange={e => setEmailForm(f => ({ ...f, [field]: e.target.value }))}
                              className="w-full px-2 py-1 rounded text-[10px] font-mono border"
                              style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }} />
                          ))}
                          {emailMsg && <p className="text-[10px] font-semibold" style={{ color: emailMsg.startsWith('✓') ? 'hsl(var(--audit-success))' : 'hsl(var(--audit-danger))' }}>{emailMsg}</p>}
                          <div className="flex gap-1">
                            <button onClick={() => handleEmailSave(t.id)} disabled={emailSaving}
                              className="px-2 py-1 rounded text-[10px] font-bold disabled:opacity-50"
                              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                              {emailSaving ? '…' : 'Save'}
                            </button>
                            <button onClick={() => { setEmailEditId(null); setEmailMsg(''); }}
                              className="px-2 py-1 rounded text-[10px]"
                              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {t.qa_email     && <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>QA: {t.qa_email}</span>}
                          {t.admin_email  && <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--primary))' }}>Admin: {t.admin_email}</span>}
                          {t.shop_email   && <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Shop: {t.shop_email}</span>}
                          {t.system_email && <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-cyan))' }}>System: {t.system_email}</span>}
                          {!t.qa_email && !t.admin_email && !t.shop_email && !t.system_email && (
                            <span className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>
                          )}
                          {adminRole === 'owner' && (
                            <button onClick={() => openEmailEdit(t)}
                              className="mt-0.5 px-2 py-0.5 rounded text-[10px] font-semibold self-start"
                              style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                              ✎ Edit
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 border-b" style={{ borderColor: 'hsl(var(--border))' }}>
                      {t.id !== 1 && (
                        confirmId === t.id ? (
                          <div className="flex gap-1">
                            <button onClick={() => toggleActive(t)}
                              className="px-2 py-1 rounded text-[10px] font-bold"
                              style={{ background: isActive ? 'hsl(var(--audit-danger) / 0.15)' : 'hsl(var(--audit-success) / 0.15)', color: isActive ? 'hsl(var(--audit-danger))' : 'hsl(var(--audit-success))', border: `1px solid hsl(var(${isActive ? '--audit-danger' : '--audit-success'}) / 0.3)` }}>
                              Confirm
                            </button>
                            <button onClick={() => setConfirmId(null)}
                              className="px-2 py-1 rounded text-[10px]"
                              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}>
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button onClick={() => setConfirmId(t.id)}
                            className="px-2 py-1 rounded text-[10px] font-bold"
                            style={{ background: isActive ? 'hsl(var(--audit-danger) / 0.1)' : 'hsl(var(--audit-success) / 0.1)', color: isActive ? 'hsl(var(--audit-danger))' : 'hsl(var(--audit-success))', border: `1px solid hsl(var(${isActive ? '--audit-danger' : '--audit-success'}) / 0.25)` }}>
                            {isActive ? 'Suspend' : 'Reactivate'}
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Bulk Import Tab ────────────────────────────────────────────────────────────
// Supports two import types: Tasks (task number + rev level) and Users.
// Input: paste CSV text or upload a .csv file.
// The component parses CSV client-side, previews the rows, then POSTs to the
// bulk import endpoints and shows a per-row result table.

type ImportMode =
'aircraft' | 'tasks' | 'users' |
'inventory' | 'task-planning' | 'wo-rev' |
'tooling-certs' | 'employee-training' | 'delivery-dates' |
'workforce-baseline' | 'safety-baseline';

interface RowResult {
  taskNumber?: string;username?: string;serialNumber?: string;
  toolId?: string;trainingId?: string;key?: string;
  status: string;message?: string;
}
interface ImportSummary {inserted: number;updated?: number;skipped: number;errors: number;results: RowResult[];}

// ── Per-mode code configuration (no user-visible strings here) ────────────────
const MODE_ENDPOINT: Record<ImportMode, string> = {
  'aircraft': '/api/admin/import/aircraft',
  'tasks': '/api/admin/import/tasks',
  'users': '/api/admin/import/users',
  'inventory': '/api/admin/import/inventory',
  'task-planning': '/api/admin/import/task-planning',
  'wo-rev': '/api/admin/import/wo-rev',
  'tooling-certs': '/api/admin/import/tooling-certs',
  'employee-training': '/api/admin/import/employee-training',
  'delivery-dates': '/api/admin/import/delivery-dates',
  'workforce-baseline': '/api/admin/import/workforce-baseline',
  'safety-baseline': '/api/admin/import/safety-baseline',
};
const MODE_MAX_ROWS: Record<ImportMode, number> = {
  'aircraft': 1000, 'tasks': 1000, 'users': 500,
  'inventory': 2000, 'task-planning': 2000, 'wo-rev': 2000,
  'tooling-certs': 1000, 'employee-training': 1000, 'delivery-dates': 1000,
  'workforce-baseline': 2000, 'safety-baseline': 2000,
};
const MODE_HEADERS: Record<ImportMode, string[]> = {
  'aircraft': ['serialNumber', 'model', 'productLine', 'deliveryDate'],
  'tasks': ['taskNumber', 'revLevel'],
  'users': ['username', 'badgeNumber', 'stampNumber', 'passcode', 'role'],
  'inventory': ['kitNumber', 'poNumber', 'itemName', 'partNumber'],
  'task-planning': ['taskNumber', 'revLevel', 'plannedHours', 'target', 'team', 'plannedProductivity', 'productLine', 'estimatedHours'],
  'wo-rev': ['woNumber', 'revLevel', 'plannedHours', 'target', 'team', 'aircraftNumber', 'plannedProductivity', 'productLine'],
  'tooling-certs': ['toolId', 'toolName', 'certificationDate', 'expiryDate', 'certifiedBy'],
  'employee-training': ['trainingId', 'employeeName', 'badgeNumber', 'trainingType', 'taskNumber', 'mfgWo', 'department', 'courseName', 'completionDate', 'expiryDate', 'instructor', 'email'],
  'delivery-dates': ['serialNumber', 'promiseDeliveryDate'],
  'workforce-baseline': ['eventType', 'employeeName', 'badgeNumber', 'department', 'eventDate', 'notes'],
  'safety-baseline': ['eventType', 'employeeName', 'badgeNumber', 'eventDate', 'description', 'daysLost', 'resolved'],
};
// Required columns per mode (subset of headers; rest are optional)
const MODE_REQUIRED: Record<ImportMode, string[]> = {
  'aircraft': ['serialNumber'],
  'tasks': ['taskNumber', 'revLevel'],
  'users': ['username', 'badgeNumber', 'passcode', 'role'],
  'inventory': ['kitNumber', 'poNumber'],
  'task-planning': ['taskNumber', 'plannedHours', 'target'],
  'wo-rev': ['woNumber', 'revLevel'],
  'tooling-certs': ['toolId', 'toolName'],
  'employee-training': ['trainingId', 'employeeName', 'badgeNumber', 'trainingType'],
  'delivery-dates': ['serialNumber', 'promiseDeliveryDate'],
  'workforce-baseline': ['eventType', 'employeeName', 'eventDate'],
  'safety-baseline': ['eventType', 'employeeName', 'eventDate'],
};
const MODE_SAMPLE: Record<ImportMode, string> = {
  'aircraft':
    '# Aircraft Serial Numbers\n' +
    '# Required: serialNumber | Optional: model, productLine (e.g. TF-200), deliveryDate (MM-DD-YYYY)\n' +
    '# Existing serial numbers are updated; new serial numbers are inserted.\n' +
    'serialNumber,model,productLine,deliveryDate\n' +
    'TF200-SN-001,TF-200 Prototype,TF-200,12-15-2026\n' +
    'TF500-SN-001,TF-500 Alpha,TF-500,03-01-2027\n',

  'tasks':
    '# Task Templates\n' +
    '# Required: taskNumber, revLevel | No optional columns.\n' +
    '# Existing task numbers are updated with the new rev level; new task numbers are inserted.\n' +
    'taskNumber,revLevel\n' +
    'T-5001,Rev A\n' +
    'T-5002,Rev B\n',

  'users':
    '# User Accounts\n' +
    '# Required: username, badgeNumber, passcode, role | Optional: stampNumber (required for tech/inspector roles)\n' +
    '# Valid roles: tech, inspector, qa, admin, owner. Existing usernames are skipped — update users manually.\n' +
    'username,badgeNumber,stampNumber,passcode,role\n' +
    'jsmith,1042,S-042,changeme123,tech\n' +
    'mjones,1087,,changeme123,qa\n',

  'inventory':
    '# Inventory / Kit Tracker\n' +
    '# Required: kitNumber, poNumber | Optional: itemName, partNumber, aircraftNumber\n' +
    '# Status, stock, and kitState are managed by the Inventory Tracker after import.\n' +
    'kitNumber,poNumber,itemName,partNumber,aircraftNumber\n' +
    'KIT-001,PO-2026-001,Hydraulic Seal Kit,HSK-4400,TF200-SN-001\n' +
    'KIT-002,PO-2026-002,Avionics Harness,,\n',

  'task-planning':
    '# Task Planning (Template Rows — no aircraft S/N)\n' +
    '# Required: taskNumber, plannedHours (HH:MM:SS), target (e.g. 90.00%) | Optional: revLevel, team, plannedProductivity, productLine, estimatedHours\n' +
    '# Run "Assign Product Structure" after import to stamp rows to an aircraft S/N.\n' +
    '# taskNumber and revLevel must match Template #2 (Tasks).\n' +
    'taskNumber,revLevel,plannedHours,target,team,plannedProductivity,productLine,estimatedHours\n' +
    'T-5001,Rev A,120:00:00,90.00%,Structures,85.00%,TF-200,8.5\n' +
    'T-5002,Rev B,80:00:00,88.00%,Avionics,82.00%,TF-500,6.0\n',

  'wo-rev':
    '# Work Orders & Revisions\n' +
    '# Required: woNumber (format MFG-0001), revLevel (e.g. Rev A) | Optional: plannedHours, target, team, aircraftNumber, plannedProductivity, productLine\n' +
    '# One row per WO number. Existing WO numbers are updated.\n' +
    'woNumber,revLevel,plannedHours,target,team,aircraftNumber,plannedProductivity,productLine\n' +
    'MFG-0001,Rev A,12,85.00%,Structures,TF200-SN-001,85.00%,TF-200\n' +
    'MFG-0002,Rev B,8,90.00%,Avionics,,88.00%,TF-500\n',

  'tooling-certs':
    '# Tooling Certifications\n' +
    '# Required: toolId, toolName | Optional: certificationDate, expiryDate (MM-DD-YYYY), certifiedBy\n' +
    '# Existing toolId records are updated; new toolId records are inserted.\n' +
    'toolId,toolName,certificationDate,expiryDate,certifiedBy\n' +
    'TOOL-001,Torque Wrench 3/8",01-15-2026,01-15-2027,J. Smith\n' +
    'TOOL-002,Calibrated Micrometer,03-01-2026,03-01-2027,M. Jones\n',

  'employee-training':
    '# Employee Training Records\n' +
    '# Required: trainingId, employeeName, badgeNumber, trainingType | Optional: taskNumber, mfgWo, department, courseName, completionDate, expiryDate, instructor, email\n' +
    '# Dates: MM-DD-YYYY. Existing trainingId records are skipped.\n' +
    'trainingId,employeeName,badgeNumber,trainingType,taskNumber,mfgWo,department,courseName,completionDate,expiryDate,instructor,email\n' +
    'TR-001,Jane Rivera,1042,task,T-5001,,Structures,Composite Repair,01-20-2026,01-20-2027,R. Torres,jrivera@example.com\n' +
    'TR-002,Mark Chen,1087,general,,,Avionics,FOD Awareness,02-10-2026,,S. Park,\n',

  'delivery-dates':
    '# Aircraft Delivery Dates\n' +
    '# Required: serialNumber, promiseDeliveryDate (MM-DD-YYYY)\n' +
    '# Aircraft must already be registered. Updates the contracted delivery date on existing aircraft.\n' +
    'serialNumber,promiseDeliveryDate\n' +
    'TF200-SN-001,12-15-2026\n' +
    'TF500-SN-001,03-01-2027\n',

  'workforce-baseline':
    '# Workforce Events — Baseline Load\n' +
    '# Required: eventType, employeeName, eventDate (MM-DD-YYYY) | Optional: badgeNumber, department, notes\n' +
    '# Valid eventTypes: new_hire, voluntary, involuntary, retirement\n' +
    '# Use for initial data load only — ongoing events are entered via the KPI Data tab.\n' +
    'eventType,employeeName,badgeNumber,department,eventDate,notes\n' +
    'new_hire,Jane Rivera,1042,Structures,01-15-2026,Hired as structures tech\n' +
    'voluntary,Mark Chen,1087,Avionics,03-20-2026,Resigned\n',

  'safety-baseline':
    '# Safety & OSHA Events — Baseline Load\n' +
    '# Required: eventType, employeeName, eventDate (MM-DD-YYYY) | Optional: badgeNumber, description, daysLost, resolved (0 or 1)\n' +
    '# Valid eventTypes: recordable, lost_time, first_aid, near_miss, training_complete, property_damage\n' +
    '# Use for initial data load only — ongoing events are entered via the KPI Data tab.\n' +
    'eventType,employeeName,badgeNumber,eventDate,description,daysLost,resolved\n' +
    'recordable,John Torres,1055,02-10-2026,Laceration right hand,3,1\n' +
    'near_miss,Amy Park,1103,04-05-2026,Dropped tool near aircraft,0,1\n',
};

function modeResultKey(mode: ImportMode, r: RowResult): string | undefined {
  if (mode === 'tasks') return r.taskNumber;
  if (mode === 'users') return r.username;
  if (mode === 'aircraft') return r.serialNumber;
  if (mode === 'tooling-certs') return r.toolId;
  if (mode === 'employee-training') return r.trainingId;
  return r.key;
}

function parseCsv(text: string): Record<string, string>[] {
  // Strip BOM, then strip comment lines (starting with #)
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.trim().split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  if (lines.length < 2) return [];
  // Strip surrounding quotes from each header/value cell
  const stripQuotes = (s: string) => s.trim().replace(/^["']|["']$/g, '');
  const headers = lines[0].split(',').map(stripQuotes);
  return lines.slice(1).map((line) => {
    const vals = line.split(',').map(stripQuotes);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {obj[h] = vals[i] ?? '';});
    return obj;
  });
}

function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;a.download = filename;a.click();
  URL.revokeObjectURL(url);
}

// ── Admin inbox address — swap to a secret when a real client domain is live ──
const ADMIN_INBOX_EMAIL = 'admin@shoptracksoft.com';

// ── Send Data Request panel ───────────────────────────────────────────────────
function SendDataRequestPanel() {
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [ncrSeed, setNcrSeed] = useState('');
  const [rncrSeed, setRncrSeed] = useState('');
  const [woSeed, setWoSeed] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState('');
  const [sendErr, setSendErr] = useState('');

  async function handleSend() {
    if (!clientName.trim() || !clientEmail.trim()) {setSendErr('Client name and email are required.');return;}
    setSending(true);setSent('');setSendErr('');
    try {
      const body: Record<string, unknown> = { clientName: clientName.trim(), clientEmail: clientEmail.trim() };
      if (ncrSeed.trim()) body.ncrSeed = parseInt(ncrSeed.trim(), 10);
      if (rncrSeed.trim()) body.rncrSeed = parseInt(rncrSeed.trim(), 10);
      if (woSeed.trim()) body.woSeed = parseInt(woSeed.trim(), 10);
      const res = await adminFetch('/api/admin/client-intake/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) {setSendErr(data.message || data.error || 'Send failed');} else
      {setSent(`✓ Data request sent to ${clientEmail.trim()}`);setClientName('');setClientEmail('');setNcrSeed('');setRncrSeed('');setWoSeed('');}
    } catch (err) {setSendErr(String(err));}
    setSending(false);
  }

  return (
    <div className="space-y-4">

      {/* ── Send Data Request card ── */}
      <div className="rounded border p-5 space-y-4" style={{ borderColor: 'hsl(var(--secondary) / 0.35)', background: 'hsl(var(--secondary) / 0.04)' }}>
        {/* Header row: title + mailbox icon */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold mb-0.5" style={{ color: 'hsl(var(--secondary))' }}>Send Data Request to Departments / Client</p>
            <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Emails the departments a .zip of all 8 pre-formatted CSV templates with instructions. They fill them in and return the files — you upload each one here.
            </p>
          </div>
          {/* Mailbox shortcut — opens admin inbox in default email client */}
          <a
            href={`mailto:${ADMIN_INBOX_EMAIL}`}
            title={`Open Admin Inbox — ${ADMIN_INBOX_EMAIL}`}
            className="flex-shrink-0 flex flex-col items-center gap-1 rounded-lg border px-3 py-2 transition-all hover:opacity-75"
            style={{ borderColor: 'hsl(var(--secondary) / 0.4)', background: 'hsl(var(--secondary) / 0.1)', color: 'hsl(var(--secondary))' }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect width="20" height="16" x="2" y="4" rx="2"/>
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
            </svg>
            <span style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.02em' }}>Admin Inbox</span>
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'hsl(var(--foreground))' }}>Client Name <span style={{ color: 'hsl(var(--destructive))' }}>*</span></label>
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Acme Aviation"
            className="w-full rounded border px-3 py-2 text-xs"
            style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--secondary) / 0.3)', color: 'hsl(var(--foreground))' }} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'hsl(var(--foreground))' }}>Client Email <span style={{ color: 'hsl(var(--destructive))' }}>*</span></label>
            <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="contact@client.com"
            className="w-full rounded border px-3 py-2 text-xs"
            style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--secondary) / 0.3)', color: 'hsl(var(--foreground))' }} />
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Legacy Number Seeds <span className="font-normal">(optional — leave blank to start from 1)</span>
          </p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'hsl(var(--foreground))' }}>Last NCR #</label>
              <input type="number" value={ncrSeed} onChange={(e) => setNcrSeed(e.target.value)} placeholder="e.g. 142"
              className="w-full rounded border px-3 py-2 text-xs"
              style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--secondary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'hsl(var(--foreground))' }}>Last Rec NCR #</label>
              <input type="number" value={rncrSeed} onChange={(e) => setRncrSeed(e.target.value)} placeholder="e.g. 38"
              className="w-full rounded border px-3 py-2 text-xs"
              style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--secondary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'hsl(var(--foreground))' }}>Last WO #</label>
              <input type="number" value={woSeed} onChange={(e) => setWoSeed(e.target.value)} placeholder="e.g. 501"
              className="w-full rounded border px-3 py-2 text-xs"
              style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--secondary) / 0.3)', color: 'hsl(var(--foreground))' }} />
            </div>
          </div>
        </div>
        {sendErr && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>⚠ {sendErr}</p>}
        {sent && <p className="text-xs font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>{sent}</p>}
        <button onClick={handleSend} disabled={sending}
        className="px-5 py-2 rounded text-xs font-bold tracking-wider transition-all"
        style={{ background: sending ? 'hsl(var(--secondary) / 0.5)' : 'hsl(var(--secondary))', color: 'hsl(var(--secondary-foreground))', cursor: sending ? 'not-allowed' : 'pointer' }}>
          {sending ? 'Sending…' : '✉ Send Data Request'}
        </button>
      </div>

      {/* ── Received Submissions placeholder — reserved for inbound email parsing ── */}
      <div className="rounded border p-5" style={{ borderColor: 'hsl(var(--border))', background: 'hsl(var(--muted) / 0.3)' }}>
        <div className="flex items-center gap-2 mb-2">
          {/* Inbox tray icon */}
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/>
            <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>
          </svg>
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--muted-foreground))' }}>Received Submissions</p>
          <span className="text-xs rounded px-2 py-0.5 font-semibold" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', fontSize: '10px' }}>Coming Soon</span>
        </div>
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Inbound CSV submissions from departments will appear here once email parsing is configured for the admin address. Departments will be able to reply directly with their completed files and they will land here automatically — ready to review and load into the importer.
        </p>
      </div>

    </div>
  );
}

// ── Generic Registry Panel (reusable for all 8 data types) ───────────────────
interface RegistryCol<T> {label: string;render: (row: T) => React.ReactNode;}

// ── Task Planning Registry (with per-S/N bulk delete + inline team/rev edit) ───
function TaskPlanningRegistry() {
  // #10 — masterRevLevel is annotated by the API from the tasks table so we
  // can show a ⚠ badge when the planning rev lags the master task registry rev.
  type TPRow = { id: number; aircraftNumber: string; taskNumber: string; revLevel: string | null; masterRevLevel: string | null; team: string | null; plannedHours: string; status: string; };
  const [rows, setRows] = useState<TPRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [confirmRow, setConfirmRow] = useState<TPRow | null>(null);
  const [confirmSn, setConfirmSn] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<number | string | null>(null);

  // Inline team/rev edit state
  const [editId, setEditId] = useState<number | null>(null);
  const [editTeam, setEditTeam] = useState('');
  const [editRev, setEditRev] = useState('');
  const [editScope, setEditScope] = useState<'single' | 'forward'>('single');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const res = await adminFetch('/api/admin/registry/task-planning');
      if (!res.ok) throw new Error('Failed to load');
      setRows(await res.json());
    } catch (e) { setError(String(e)); }
    setLoading(false);
  }

  function handleOpen() { if (!open) { setOpen(true); load(); } else setOpen(false); }

  async function handleDeleteRow(row: TPRow) {
    setDeleting(row.id); setError('');
    try {
      const res = await fetch(`/api/admin/registry/task-planning/${row.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      setConfirmRow(null);
    } catch (e) { setError(String(e)); }
    setDeleting(null);
  }

  async function handleDeleteBySn(sn: string) {
    setDeleting(sn); setError('');
    try {
      const res = await adminFetch(`/api/admin/registry/task-planning/by-sn/${encodeURIComponent(sn)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setRows((prev) => prev.filter((r) => r.aircraftNumber !== sn));
      setConfirmSn(null);
    } catch (e) { setError(String(e)); }
    setDeleting(null);
  }

  function startEdit(row: TPRow) {
    setEditId(row.id);
    setEditTeam(row.team ?? '');
    setEditRev(row.revLevel ?? '');
    setEditScope('single');
    setEditError('');
    setConfirmRow(null);
    setConfirmSn(null);
  }

  async function handleSaveEdit(row: TPRow) {
    setSaving(true); setEditError('');
    try {
      const body: Record<string, unknown> = { team: editTeam, revLevel: editRev };

      if (editScope === 'forward') {
        body.applyFromSn = true;
        body.taskNumber = row.taskNumber;
        body.fromSn = row.aircraftNumber;
      }

      const res = await fetch(`/api/admin/registry/task-planning/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');

      if (editScope === 'forward') {
        // Update all rows in local state that match task + S/N >= this row
        const fromSnNum = parseFloat(row.aircraftNumber);
        setRows((prev) => prev.map((r) => {
          if (r.taskNumber !== row.taskNumber) return r;
          const n = parseFloat(r.aircraftNumber);
          if (isNaN(n) || n < fromSnNum) return r;
          return {
            ...r,
            team: editTeam.trim() || null,
            revLevel: editRev.trim() || null,
          };
        }));
      } else {
        setRows((prev) => prev.map((r) => r.id === row.id
          ? { ...r, team: editTeam.trim() || null, revLevel: editRev.trim() || null }
          : r
        ));
      }
      setEditId(null);
    } catch (e) { setEditError(String(e)); }
    setSaving(false);
  }

  // Unique S/Ns present in current data — exclude blank (template rows)
  const uniqueSns = Array.from(new Set(rows.map((r) => r.aircraftNumber))).filter(sn => sn !== '').sort();
  const filtered = rows.filter((r) => {
    const q = search.toLowerCase();
    return r.aircraftNumber.toLowerCase().includes(q) || r.taskNumber.toLowerCase().includes(q) || (r.team ?? '').toLowerCase().includes(q) || (r.revLevel ?? '').toLowerCase().includes(q);
  });

  return (
    <div className="border-t pt-5 mt-2" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>📅 Task Planning Registry</p>
        <button onClick={handleOpen} className="px-3 py-1 rounded text-xs font-semibold transition-all"
          style={{ background: open ? 'hsl(var(--primary) / 0.15)' : 'transparent', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          {open ? '▲ Hide' : '▼ Manage'}
        </button>
      </div>
      {open && (
        <div className="space-y-3">
          {/* Search + Refresh */}
          <div className="flex gap-2 items-center">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search S/N, task, team…"
              className="flex-1 rounded border px-3 py-1.5 text-xs"
              style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', outline: 'none' }} />
            <button onClick={load} disabled={loading} className="px-3 py-1.5 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              {loading ? '…' : '↻ Refresh'}
            </button>
          </div>

          {/* Delete all rows for a specific S/N */}
          {uniqueSns.length > 0 && (
            <div className="rounded border p-3" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
              <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>Delete all rows by S/N</p>
              <div className="flex flex-wrap gap-2">
                {uniqueSns.map((sn) => (
                  <button key={sn} onClick={() => { setConfirmSn(sn); setConfirmRow(null); }}
                    className="px-3 py-1 rounded text-xs font-mono font-semibold transition-all"
                    style={{ background: 'hsl(var(--destructive) / 0.08)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
                    S/N {sn} ({rows.filter((r) => r.aircraftNumber === sn).length})
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>⚠ {error}</p>}

          {/* Confirm delete by S/N */}
          {confirmSn && (
            <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--destructive) / 0.4)', background: 'hsl(var(--destructive) / 0.06)' }}>
              <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--destructive))' }}>Confirm Bulk Delete</p>
              <p className="text-xs mb-3" style={{ color: 'hsl(var(--foreground))' }}>
                Permanently delete all <span className="font-mono font-bold">{rows.filter((r) => r.aircraftNumber === confirmSn).length} task planning rows</span> for{' '}
                <span className="font-mono font-bold">S/N {confirmSn}</span>? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button onClick={() => handleDeleteBySn(confirmSn)} disabled={deleting === confirmSn}
                  className="px-4 py-1.5 rounded text-xs font-bold"
                  style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))', opacity: deleting === confirmSn ? 0.6 : 1 }}>
                  {deleting === confirmSn ? 'Deleting…' : `Yes, Delete All S/N ${confirmSn}`}
                </button>
                <button onClick={() => setConfirmSn(null)} className="px-4 py-1.5 rounded text-xs font-semibold"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>Cancel</button>
              </div>
            </div>
          )}

          {/* Confirm delete single row */}
          {confirmRow && (
            <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--destructive) / 0.4)', background: 'hsl(var(--destructive) / 0.06)' }}>
              <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--destructive))' }}>Confirm Delete</p>
              <p className="text-xs mb-3" style={{ color: 'hsl(var(--foreground))' }}>
                Permanently delete <span className="font-mono font-bold">S/N {confirmRow.aircraftNumber} / Task {confirmRow.taskNumber}</span>? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button onClick={() => handleDeleteRow(confirmRow)} disabled={deleting === confirmRow.id}
                  className="px-4 py-1.5 rounded text-xs font-bold"
                  style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))', opacity: deleting === confirmRow.id ? 0.6 : 1 }}>
                  {deleting === confirmRow.id ? 'Deleting…' : 'Yes, Delete'}
                </button>
                <button onClick={() => setConfirmRow(null)} className="px-4 py-1.5 rounded text-xs font-semibold"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>Cancel</button>
              </div>
            </div>
          )}

          {!loading && filtered.length === 0 && (
            <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No rows found.</p>
          )}

          {filtered.length > 0 && (
            <div className="overflow-x-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
              <table className="w-full text-xs">
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.08)' }}>
                    {['Task #', 'Rev', 'Team', 'Planned Hrs', 'Status', ''].map((h) => (
                      <th key={h} className="px-3 py-2 text-left font-semibold" style={{ color: 'hsl(var(--primary))' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r, i) => (
                    <>
                      <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                        <td className="px-3 py-1.5">{r.taskNumber}</td>
                        <td className="px-3 py-1.5 font-mono">
                          <span>{r.revLevel || '—'}</span>
                          {/* #10 — Rev lag warning: planning rev is behind master task registry */}
                          {r.masterRevLevel && r.revLevel && r.revLevel !== r.masterRevLevel && (
                            <span
                              className="ml-1.5 px-1 py-0.5 rounded text-[10px] font-bold"
                              title={`Master task registry is at ${r.masterRevLevel} — planning row is at ${r.revLevel}`}
                              style={{
                                background: 'hsl(var(--warning) / 0.15)',
                                color: 'hsl(var(--warning))',
                                border: '1px solid hsl(var(--warning) / 0.4)',
                              }}
                            >
                              ⚠ {r.masterRevLevel}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          {r.team
                            ? <span className="font-semibold" style={{ color: 'hsl(var(--primary))' }}>{r.team}</span>
                            : <span style={{ color: 'hsl(var(--destructive))' }}>⚠ unassigned</span>
                          }
                        </td>
                        <td className="px-3 py-1.5">{r.plannedHours}</td>
                        <td className="px-3 py-1.5">{r.status}</td>
                        <td className="px-3 py-1.5 text-right">
                          <div className="flex gap-1.5 justify-end">
                            <button
                              onClick={() => editId === r.id ? setEditId(null) : startEdit(r)}
                              className="px-2 py-0.5 rounded text-xs font-semibold"
                              style={{ background: editId === r.id ? 'hsl(var(--muted))' : 'hsl(var(--primary) / 0.1)', color: editId === r.id ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary))', border: `1px solid ${editId === r.id ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--primary) / 0.3)'}` }}>
                              {editId === r.id ? 'Cancel' : 'Edit Team'}
                            </button>
                            <button onClick={() => { setConfirmRow(r); setConfirmSn(null); setEditId(null); }}
                              className="px-2 py-0.5 rounded text-xs font-semibold"
                              style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.25)' }}>
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                      {/* Inline edit panel — expands below the row */}
                      {editId === r.id && (
                        <tr key={`edit-${r.id}`}>
                          <td colSpan={6} className="px-3 pb-3 pt-1">
                            <div className="rounded border p-3" style={{ borderColor: 'hsl(var(--primary) / 0.3)', background: 'hsl(var(--primary) / 0.05)' }}>
                              <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>
                                Edit Team / Rev — S/N {r.aircraftNumber} · Task {r.taskNumber}
                              </p>
                              <div className="flex flex-wrap gap-2 mb-3">
                                <div className="flex flex-col gap-1">
                                  <label className="text-[10px] font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Team</label>
                                  <input
                                    value={editTeam}
                                    onChange={(e) => setEditTeam(e.target.value)}
                                    placeholder="e.g. Team #4"
                                    className="rounded border px-2 py-1 text-xs font-mono"
                                    style={{ width: '160px', background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))', outline: 'none' }}
                                  />
                                </div>
                                <div className="flex flex-col gap-1">
                                  <label className="text-[10px] font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Rev Level</label>
                                  <input
                                    value={editRev}
                                    onChange={(e) => setEditRev(e.target.value)}
                                    placeholder="e.g. Rev B"
                                    className="rounded border px-2 py-1 text-xs font-mono"
                                    style={{ width: '140px', background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))', outline: 'none' }}
                                  />
                                </div>
                              </div>

                              {/* Scope selector */}
                              <div className="flex gap-2 mb-2">
                                <button
                                  onClick={() => setEditScope('single')}
                                  className="px-3 py-1.5 rounded text-xs font-semibold transition-all"
                                  style={{
                                    background: editScope === 'single' ? 'hsl(var(--primary))' : 'hsl(var(--muted) / 0.3)',
                                    color: editScope === 'single' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                                    border: `1px solid ${editScope === 'single' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.2)'}`,
                                  }}>
                                  This S/N only
                                </button>
                                <button
                                  onClick={() => setEditScope('forward')}
                                  className="px-3 py-1.5 rounded text-xs font-semibold transition-all"
                                  style={{
                                    background: editScope === 'forward' ? 'hsl(var(--primary))' : 'hsl(var(--muted) / 0.3)',
                                    color: editScope === 'forward' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                                    border: `1px solid ${editScope === 'forward' ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.2)'}`,
                                  }}>
                                  S/N {r.aircraftNumber} and all subsequent
                                </button>
                              </div>

                              {/* Scope description */}
                              {editScope === 'single' ? (
                                <p className="text-[10px] mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                  Corrects only S/N <strong style={{ color: 'hsl(var(--foreground))' }}>{r.aircraftNumber}</strong> · task <strong style={{ color: 'hsl(var(--foreground))' }}>{r.taskNumber}</strong>. All other S/Ns are untouched.
                                </p>
                              ) : (
                                <p className="text-[10px] mb-2" style={{ color: 'hsl(var(--warning, var(--primary)))' }}>
                                  S/N effect: applies to S/N <strong style={{ color: 'hsl(var(--foreground))' }}>{r.aircraftNumber}</strong> and every subsequent S/N for task <strong style={{ color: 'hsl(var(--foreground))' }}>{r.taskNumber}</strong> — until a new change is recorded at a later S/N. S/Ns before <strong style={{ color: 'hsl(var(--foreground))' }}>{r.aircraftNumber}</strong> are untouched.
                                </p>
                              )}

                              {editError && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>⚠ {editError}</p>}
                              <div className="flex gap-2">
                                <button
                                  onClick={() => handleSaveEdit(r)}
                                  disabled={saving}
                                  className="px-3 py-1.5 rounded text-xs font-bold"
                                  style={{ background: saving ? 'hsl(var(--muted))' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: saving ? 0.6 : 1, cursor: saving ? 'not-allowed' : 'pointer' }}>
                                  {saving ? 'Saving…' : editScope === 'forward' ? `Apply from S/N ${r.aircraftNumber} onward` : 'Save'}
                                </button>
                                <button onClick={() => setEditId(null)} className="px-3 py-1.5 rounded text-xs font-semibold"
                                  style={{ background: 'hsl(var(--muted) / 0.3)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {rows.length} total rows · {uniqueSns.length} S/Ns
          </p>
        </div>
      )}
    </div>
  );
}


function RegistryPanel<T extends {id: number;}>({
  icon, title, fetchUrl, deleteUrl, cols, searchFn, confirmLabel




}: {icon: string;title: string;fetchUrl: string;deleteUrl: (id: number) => string;cols: RegistryCol<T>[];searchFn: (row: T, q: string) => boolean;confirmLabel: (row: T) => string;}) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  async function load() {
    setLoading(true);setError('');
    try {
      const res = await fetch(fetchUrl);
      if (!res.ok) throw new Error('Failed to load');
      setRows(await res.json());
    } catch (e) {setError(String(e));}
    setLoading(false);
  }

  function handleOpen() {if (!open) {setOpen(true);load();} else setOpen(false);}

  async function handleDelete(row: T) {
    setDeleting(row.id);setError('');
    try {
      const res = await fetch(deleteUrl(row.id), { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      setConfirm(null);
    } catch (e) {setError(String(e));}
    setDeleting(null);
  }

  const filtered = rows.filter((r) => searchFn(r, search.toLowerCase()));

  return (
    <div className="border-t pt-5 mt-2" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>{icon} {title}</p>
        <button onClick={handleOpen} className="px-3 py-1 rounded text-xs font-semibold transition-all"
        style={{ background: open ? 'hsl(var(--primary) / 0.15)' : 'transparent', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          {open ? '▲ Hide' : '▼ Manage'}
        </button>
      </div>
      {open &&
      <div className="space-y-3">
          <div className="flex gap-2 items-center">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…"
          className="flex-1 rounded border px-3 py-1.5 text-xs"
          style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', outline: 'none' }} />
            <button onClick={load} disabled={loading} className="px-3 py-1.5 rounded text-xs font-semibold"
          style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              {loading ? '…' : '↻ Refresh'}
            </button>
          </div>
          {error && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>⚠ {error}</p>}
          {confirm &&
        <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--destructive) / 0.4)', background: 'hsl(var(--destructive) / 0.06)' }}>
              <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--destructive))' }}>Confirm Delete</p>
              <p className="text-xs mb-3" style={{ color: 'hsl(var(--foreground))' }}>
                Permanently delete <span className="font-mono font-bold">{confirmLabel(confirm)}</span>? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button onClick={() => handleDelete(confirm)} disabled={deleting === confirm.id}
            className="px-4 py-1.5 rounded text-xs font-bold"
            style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))', opacity: deleting === confirm.id ? 0.6 : 1 }}>
                  {deleting === confirm.id ? 'Deleting…' : 'Yes, Delete'}
                </button>
                <button onClick={() => setConfirm(null)} className="px-4 py-1.5 rounded text-xs font-semibold"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>Cancel</button>
              </div>
            </div>
        }
          {!loading && filtered.length === 0 &&
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {rows.length === 0 ? 'No records loaded.' : 'No results match your search.'}
            </p>
        }
          {filtered.length > 0 &&
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '300px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '360px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                    {cols.map((c) =>
                <th key={c.label} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap"
                style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{c.label}</th>
                )}
                    <th className="px-3 py-2 text-left font-semibold border-b whitespace-nowrap"
                style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row, i) =>
              <tr key={row.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                      {cols.map((c) =>
                <td key={c.label} className="px-3 py-1.5 border-r border-b"
                style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                          {c.render(row)}
                        </td>
                )}
                      <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                        <button onClick={() => {setConfirm(row);setError('');}} disabled={deleting === row.id}
                  className="px-2 py-0.5 rounded text-xs font-semibold"
                  style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
                          Delete
                        </button>
                      </td>
                    </tr>
              )}
                </tbody>
              </table>
            </div>
        }
          {rows.length > 0 &&
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {filtered.length} of {rows.length} records shown
            </p>
        }
        </div>
      }
    </div>);

}

// ── Aircraft Registry Panel (inside ImportTab) ────────────────────────────────
// ── Assign Product Structure to Aircraft ──────────────────────────────────────
// Reads active aircraft from the registry, lets the admin select one or more,
// then calls POST /api/admin/assign-product-structure to stamp all valid
// product-structure template rows (aircraftNumber='') to each selected S/N.
function AssignProductStructurePanel() {
  const [open, setOpen]             = useState(false);
  const [aircraft, setAircraft]     = useState<{ id: number; serialNumber: string; active: boolean }[]>([]);
  const [templateCount, setTemplateCount] = useState<number | null>(null);
  const [loading, setLoading]       = useState(false);
  const [selected, setSelected]     = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult]         = useState<{
    templateCount: number;
    aircraftCount: number;
    inserted: number;
    updated: number;
    errors: number;
    perAircraft: { sn: string; inserted: number; updated: number; errors: number }[];
  } | null>(null);
  const [error, setError]           = useState('');

  async function handleOpen() {
    if (!open) {
      setOpen(true);
      setLoading(true); setError('');
      try {
        const [acRes, countRes] = await Promise.all([
          adminFetch('/api/admin/aircraft'),
          adminFetch('/api/admin/assign-product-structure/count'),
        ]);
        if (!acRes.ok) throw new Error('Failed to load aircraft');
        if (!countRes.ok) throw new Error('Failed to load template count');
        const rows: { id: number; serialNumber: string; active: boolean }[] = await acRes.json();
        const { distinctTasks: tc }: { distinctTasks: number } = await countRes.json();
        const active = rows.filter((r) => r.active);
        setAircraft(active);
        setTemplateCount(tc);
        // Auto-select all aircraft on open so nothing needs to be manually picked
        setSelected(new Set(active.map((a) => a.serialNumber)));
      } catch (e) { setError(String(e)); }
      setLoading(false);
    } else {
      setOpen(false); setResult(null); setError(''); setTemplateCount(null);
      // Preserve selection so it's still set next time the panel opens
    }
  }

  function toggleSN(sn: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(sn)) next.delete(sn); else next.add(sn);
      return next;
    });
  }

  function selectAll() { setSelected(new Set(aircraft.map((a) => a.serialNumber))); }
  function clearAll()  { setSelected(new Set()); }

  async function handleAssign() {
    if (selected.size === 0) return;
    setSubmitting(true); setError(''); setResult(null);
    try {
      const res = await adminFetch('/api/admin/assign-product-structure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serialNumbers: Array.from(selected) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assignment failed');
      setResult(data);
    } catch (e) { setError(String(e)); }
    setSubmitting(false);
  }

  return (
    <div className="border-t pt-5 mt-2" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>
            📋 Assign Product Structure to Aircraft
          </p>
          <p className="text-xs mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Stamps all planned tasks to one or more active aircraft S/Ns
            {templateCount !== null && (
              <span className="ml-2 font-semibold" style={{ color: templateCount > 0 ? 'hsl(var(--primary))' : 'hsl(var(--destructive))' }}>
                — {templateCount.toLocaleString()} template task{templateCount !== 1 ? 's' : ''} in baseline
              </span>
            )}
          </p>
        </div>
        <button onClick={handleOpen}
          className="px-3 py-1 rounded text-xs font-semibold transition-all"
          style={{ background: open ? 'hsl(var(--primary) / 0.15)' : 'transparent', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          {open ? '▲ Hide' : '▼ Open'}
        </button>
      </div>

      {open && (
        <div className="space-y-4">
          {error && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>⚠ {error}</p>}

          {loading && <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading aircraft…</p>}

          {!loading && aircraft.length === 0 && !error && (
            <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              No active aircraft found. Activate aircraft in the Aircraft Registry first.
            </p>
          )}

          {!loading && aircraft.length > 0 && !result && (
            <>
              <div className="rounded p-3 text-xs space-y-1"
                style={{ background: 'hsl(var(--primary) / 0.06)', border: '1px solid hsl(var(--primary) / 0.2)' }}>
                <p style={{ color: 'hsl(var(--foreground))' }}>
                  <span className="font-semibold">How it works:</span> Select one or more active aircraft below.
                  The system will copy all{templateCount !== null ? <span className="font-semibold" style={{ color: 'hsl(var(--primary))' }}> {templateCount.toLocaleString()} planned task{templateCount !== 1 ? 's' : ''}</span> : ' planned tasks'} (from the product structure baseline) to each selected S/N.
                </p>
                <p style={{ color: 'hsl(var(--muted-foreground))' }}>
                  • Existing task rows for a selected S/N will have their planning fields updated (hours, target, team).
                  Live tracker data (actual hours, status, QA) is never touched.
                </p>
                <p style={{ color: 'hsl(var(--muted-foreground))' }}>
                  • Scales to any client size — 1,500 tasks × 147 aircraft handled automatically.
                </p>
                {templateCount === 0 && (
                  <p className="font-semibold" style={{ color: 'hsl(var(--destructive))' }}>
                    ⚠ No template tasks found. Import your product structure CSV first via the Task Planning bulk import above.
                  </p>
                )}
              </div>

              {/* Select all / clear */}
              <div className="flex gap-2 items-center">
                <button onClick={selectAll}
                  className="px-3 py-1 rounded text-xs font-semibold"
                  style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                  Select All ({aircraft.length})
                </button>
                <button onClick={clearAll}
                  className="px-3 py-1 rounded text-xs font-semibold"
                  style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
                  Clear
                </button>
                <span className="text-xs ml-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {selected.size} of {aircraft.length} selected
                </span>
              </div>

              {/* Aircraft checkbox list */}
              <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '260px' }}>
                <table className="text-xs w-full border-collapse" style={{ minWidth: '300px' }}>
                  <thead>
                    <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                      <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)', width: '40px' }}>✓</th>
                      <th className="px-3 py-2 text-left font-semibold border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Aircraft S/N</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aircraft.map((a, i) => (
                      <tr key={a.id}
                        onClick={() => toggleSN(a.serialNumber)}
                        className="cursor-pointer"
                        style={{
                          background: selected.has(a.serialNumber)
                            ? 'hsl(var(--primary) / 0.08)'
                            : i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)',
                        }}>
                        <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input type="checkbox" readOnly
                            checked={selected.has(a.serialNumber)}
                            className="cursor-pointer"
                            style={{ accentColor: 'hsl(var(--primary))' }} />
                        </td>
                        <td className="px-3 py-1.5 border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                          {a.serialNumber}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Assign button */}
              <button
                onClick={handleAssign}
                disabled={submitting || selected.size === 0}
                className="px-5 py-2 rounded text-xs font-bold transition-all"
                style={{
                  background: selected.size === 0 ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
                  color: selected.size === 0 ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary-foreground))',
                  opacity: submitting ? 0.7 : 1,
                  cursor: selected.size === 0 || submitting ? 'not-allowed' : 'pointer',
                }}>
                {submitting
                  ? `Assigning to ${selected.size} aircraft…`
                  : `Assign Product Structure → ${selected.size} Aircraft`}
              </button>
            </>
          )}

          {/* Results */}
          {result && (
            <div className="space-y-3">
              <div className="rounded p-4 space-y-2"
                style={{ background: result.errors === 0 ? 'hsl(var(--primary) / 0.06)' : 'hsl(var(--destructive) / 0.06)', border: `1px solid ${result.errors === 0 ? 'hsl(var(--primary) / 0.25)' : 'hsl(var(--destructive) / 0.3)'}` }}>
                <p className="text-xs font-bold" style={{ color: result.errors === 0 ? 'hsl(var(--primary))' : 'hsl(var(--destructive))' }}>
                  {result.errors === 0 ? '✓ Assignment Complete' : '⚠ Assignment Completed with Errors'}
                </p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs" style={{ color: 'hsl(var(--foreground))' }}>
                  <span>Template tasks found:</span><span className="font-mono font-semibold">{result.templateCount}</span>
                  <span>Aircraft stamped:</span><span className="font-mono font-semibold">{result.aircraftCount}</span>
                  <span>Rows inserted (new):</span><span className="font-mono font-semibold" style={{ color: 'hsl(var(--primary))' }}>{result.inserted}</span>
                  <span>Rows updated (existing):</span><span className="font-mono font-semibold">{result.updated}</span>
                  {result.errors > 0 && <><span style={{ color: 'hsl(var(--destructive))' }}>Errors:</span><span className="font-mono font-semibold" style={{ color: 'hsl(var(--destructive))' }}>{result.errors}</span></>}
                </div>
              </div>

              {/* Per-aircraft breakdown */}
              <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '240px' }}>
                <table className="text-xs w-full border-collapse" style={{ minWidth: '360px' }}>
                  <thead>
                    <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                      <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Aircraft S/N</th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Inserted</th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Updated</th>
                      <th className="px-3 py-2 text-left font-semibold border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.perAircraft.map((row, i) => (
                      <tr key={row.sn} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                        <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{row.sn}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{row.inserted}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{row.updated}</td>
                        <td className="px-3 py-1.5 border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: row.errors > 0 ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))' }}>{row.errors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button onClick={() => { setResult(null); setSelected(new Set()); handleOpen(); }}
                className="px-4 py-1.5 rounded text-xs font-semibold"
                style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
                ↩ Assign Again
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface AircraftRow {id: number;serialNumber: string;model: string | null;active: boolean;productLine: string | null;promiseDeliveryDate: string | null;createdAt: string | null;}

function AircraftRegistryPanel() {
  const [rows, setRows] = useState<AircraftRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState<number | null>(null);
  const [toggling, setToggling] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<AircraftRow | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [showInactive, setShowInactive] = useState(true);
  const [editingDelivery, setEditingDelivery] = useState<number | null>(null);
  const [deliveryDraft, setDeliveryDraft] = useState('');
  const [savingDelivery, setSavingDelivery] = useState<number | null>(null);
  const [editingProductLine, setEditingProductLine] = useState<number | null>(null);
  const [productLineDraft, setProductLineDraft] = useState('');
  const [savingProductLine, setSavingProductLine] = useState<number | null>(null);
  const [availableProductLines, setAvailableProductLines] = useState<string[]>([]);

  async function load() {
    setLoading(true);setError('');
    try {
      const res = await adminFetch('/api/admin/aircraft');
      if (!res.ok) throw new Error('Failed to load aircraft');
      setRows(await res.json());
    } catch (e) {setError(String(e));}
    setLoading(false);
  }

  function handleOpen() {
    if (!open) {
      setOpen(true);
      load();
      adminFetch('/api/admin/product-lines')
        .then(r => r.json())
        .then((plRows: { name: string; active: boolean }[]) => setAvailableProductLines(plRows.filter(pl => pl.active).map(pl => pl.name)))
        .catch(() => { /* best-effort */ });
    } else {
      setOpen(false);
    }
  }

  async function handleDelete(row: AircraftRow) {
    setDeleting(row.id);setError('');
    try {
      const res = await fetch(`/api/admin/aircraft/${row.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      setConfirm(null);
    } catch (e) {setError(String(e));}
    setDeleting(null);
  }

  async function handleToggleActive(row: AircraftRow) {
    setToggling(row.id);setError('');
    try {
      const res = await fetch(`/api/admin/aircraft/${row.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !row.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      setRows((prev) => prev.map((r) => r.id === row.id ? { ...r, active: !r.active } : r));
    } catch (e) {setError(String(e));}
    setToggling(null);
  }

  async function handleSaveDelivery(row: AircraftRow) {
    setSavingDelivery(row.id);setError('');
    try {
      const res = await fetch(`/api/admin/aircraft/${row.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promiseDeliveryDate: deliveryDraft.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      setRows((prev) => prev.map((r) => r.id === row.id ? { ...r, promiseDeliveryDate: deliveryDraft.trim() || null } : r));
      setEditingDelivery(null);
    } catch (e) {setError(String(e));}
    setSavingDelivery(null);
  }

  async function handleSaveProductLine(row: AircraftRow) {
    setSavingProductLine(row.id); setError('');
    const pl = productLineDraft.trim() || null;
    try {
      const res = await adminFetch('/api/admin/aircraft/' + row.id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productLine: pl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      setRows((prev) => prev.map((r) => r.id === row.id ? { ...r, productLine: pl } : r));
      setEditingProductLine(null);
    } catch (e) { setError(String(e)); }
    setSavingProductLine(null);
  }

  const filtered = rows.filter((r) => {
    const matchesSearch =
      r.serialNumber.toLowerCase().includes(search.toLowerCase()) ||
      (r.model ?? '').toLowerCase().includes(search.toLowerCase());
    const matchesActive = showInactive ? true : r.active;
    return matchesSearch && matchesActive;
  });

  return (
    <div className="border-t pt-5 mt-2" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>
          ✈ Aircraft Registry
        </p>
        <button onClick={handleOpen}
        className="px-3 py-1 rounded text-xs font-semibold transition-all"
        style={{ background: open ? 'hsl(var(--primary) / 0.15)' : 'transparent', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
          {open ? '▲ Hide' : '▼ Manage Aircraft'}
        </button>
      </div>

      {open &&
      <div className="space-y-3">
          <div className="flex gap-2 items-center flex-wrap">
            <input value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search serial number or model…"
          className="flex-1 rounded border px-3 py-1.5 text-xs"
          style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', outline: 'none', minWidth: '160px' }} />
            <button onClick={() => setShowInactive((v) => !v)}
          className="px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap"
          style={{ background: showInactive ? 'hsl(var(--muted))' : 'hsl(var(--primary) / 0.1)', color: showInactive ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary))', border: `1px solid ${showInactive ? 'hsl(var(--border))' : 'hsl(var(--primary) / 0.3)'}` }}>
              {showInactive ? 'Hide Inactive' : 'Show All'}
            </button>
            <button onClick={load} disabled={loading}
          className="px-3 py-1.5 rounded text-xs font-semibold"
          style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              {loading ? '…' : '↻ Refresh'}
            </button>
          </div>

          {error && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>⚠ {error}</p>}

          {/* Confirm delete dialog */}
          {confirm &&
        <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--destructive) / 0.4)', background: 'hsl(var(--destructive) / 0.06)' }}>
              <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--destructive))' }}>Confirm Delete</p>
              <p className="text-xs mb-3" style={{ color: 'hsl(var(--foreground))' }}>
                Permanently delete S/N <span className="font-mono font-bold">{confirm.serialNumber}</span>?
                This cannot be undone. Any tasks, planning rows, or inventory linked to this S/N will lose their reference.
              </p>
              <div className="flex gap-2">
                <button onClick={() => handleDelete(confirm)} disabled={deleting === confirm.id}
            className="px-4 py-1.5 rounded text-xs font-bold"
            style={{ background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))', opacity: deleting === confirm.id ? 0.6 : 1 }}>
                  {deleting === confirm.id ? 'Deleting…' : 'Yes, Delete'}
                </button>
                <button onClick={() => setConfirm(null)}
            className="px-4 py-1.5 rounded text-xs font-semibold"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                  Cancel
                </button>
              </div>
            </div>
        }

          {!loading && filtered.length === 0 &&
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {rows.length === 0 ? 'No aircraft loaded.' : 'No results match your search.'}
            </p>
        }

          {filtered.length > 0 &&
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '320px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '420px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                    <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Aircraft S/N</th>
                    <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Model</th>
                    <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Product Line</th>
                    <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Delivery Date</th>
                    <th className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Status</th>
                    <th className="px-3 py-2 text-left font-semibold border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row, i) =>
              <tr key={row.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)', opacity: row.active ? 1 : 0.6 }}>
                      <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{row.serialNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{row.model || '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', minWidth: '140px' }}>
                        {editingProductLine === row.id ? (
                          <div className="flex items-center gap-1">
                            {availableProductLines.length > 0 ? (
                              <select
                                value={productLineDraft}
                                onChange={(e) => setProductLineDraft(e.target.value)}
                                className="rounded border px-2 py-0.5 text-xs font-mono"
                                style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))', outline: 'none' }}
                                autoFocus>
                                <option value="">— none —</option>
                                {availableProductLines.map(pl => <option key={pl} value={pl}>{pl}</option>)}
                              </select>
                            ) : (
                              <input
                                value={productLineDraft}
                                onChange={(e) => setProductLineDraft(e.target.value)}
                                placeholder="e.g. TF-200"
                                className="rounded border px-2 py-0.5 text-xs font-mono w-24"
                                style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))', outline: 'none' }}
                                onKeyDown={(e) => { if (e.key === 'Enter') void handleSaveProductLine(row); if (e.key === 'Escape') setEditingProductLine(null); }}
                                autoFocus
                              />
                            )}
                            <button onClick={() => void handleSaveProductLine(row)} disabled={savingProductLine === row.id}
                              className="px-2 py-0.5 rounded text-[10px] font-bold"
                              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: savingProductLine === row.id ? 0.6 : 1 }}>
                              {savingProductLine === row.id ? '…' : '✓'}
                            </button>
                            <button onClick={() => setEditingProductLine(null)}
                              className="px-2 py-0.5 rounded text-[10px]"
                              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => { setEditingProductLine(row.id); setProductLineDraft(row.productLine || ''); }}
                            className="text-xs font-mono hover:underline text-left w-full"
                            style={{ color: row.productLine ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}
                            title="Click to assign product line">
                            {row.productLine || '— assign'}
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', minWidth: '160px' }}>
                        {editingDelivery === row.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              value={deliveryDraft}
                              onChange={(e) => setDeliveryDraft(e.target.value)}
                              placeholder="MM-DD-YYYY"
                              className="rounded border px-2 py-0.5 text-xs font-mono w-28"
                              style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))', outline: 'none' }}
                              onKeyDown={(e) => { if (e.key === 'Enter') handleSaveDelivery(row); if (e.key === 'Escape') setEditingDelivery(null); }}
                              autoFocus
                            />
                            <button onClick={() => handleSaveDelivery(row)} disabled={savingDelivery === row.id}
                              className="px-2 py-0.5 rounded text-[10px] font-bold"
                              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: savingDelivery === row.id ? 0.6 : 1 }}>
                              {savingDelivery === row.id ? '…' : '✓'}
                            </button>
                            <button onClick={() => setEditingDelivery(null)}
                              className="px-2 py-0.5 rounded text-[10px]"
                              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => { setEditingDelivery(row.id); setDeliveryDraft(row.promiseDeliveryDate || ''); }}
                            className="text-xs font-mono hover:underline text-left w-full"
                            style={{ color: row.promiseDeliveryDate ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}
                            title="Click to edit delivery date">
                            {row.promiseDeliveryDate || '— set date'}
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: row.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>
                        {row.active ? 'Active' : 'Inactive'}
                      </td>
                      <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                        <div className="flex gap-1.5 items-center">
                          <button
                    onClick={() => handleToggleActive(row)}
                    disabled={toggling === row.id}
                    className="px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap"
                    style={{
                      background: row.active ? 'hsl(var(--muted))' : 'hsl(var(--primary) / 0.1)',
                      color: row.active ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary))',
                      border: `1px solid ${row.active ? 'hsl(var(--border))' : 'hsl(var(--primary) / 0.3)'}`,
                      opacity: toggling === row.id ? 0.5 : 1,
                    }}>
                            {toggling === row.id ? '…' : row.active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button onClick={() => {setConfirm(row);setError('');}}
                  disabled={deleting === row.id}
                  className="px-2 py-0.5 rounded text-xs font-semibold"
                  style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
              )}
                </tbody>
              </table>
            </div>
        }

          {rows.length > 0 &&
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {filtered.length} of {rows.length} aircraft shown
            </p>
        }
        </div>
      }
    </div>);

}

// ── Import Guide ──────────────────────────────────────────────────────────────
function ImportGuide() {
  const [open, setOpen] = useState(false);

  const steps: { num: number; label: string; mode: string; cols: string; required: string; notes: string }[] = [
    {
      num: 1,
      label: '✈ Aircraft',
      mode: 'aircraft',
      cols: 'serialNumber, model',
      required: 'serialNumber',
      notes: 'Register every S/N first. Existing S/Ns are skipped (safe to re-run).',
    },
    {
      num: 2,
      label: '📋 Tasks',
      mode: 'tasks',
      cols: 'taskNumber, revLevel',
      required: 'taskNumber, revLevel',
      notes: 'Master task list. Must exist before Task Planning rows reference them.',
    },
    {
      num: 3,
      label: '👤 Users',
      mode: 'users',
      cols: 'username, badgeNumber, stampNumber, passcode, role',
      required: 'username, badgeNumber, passcode, role',
      notes: 'stampNumber required for tech/inspector roles. Existing usernames are skipped.',
    },
    {
      num: 4,
      label: '📦 Inventory',
      mode: 'inventory',
      cols: 'kitNumber, poNumber, itemName, partNumber',
      required: 'kitNumber, poNumber',
      notes: 'S/N is assigned at runtime in the Inventory Tracker — not needed here.',
    },
    {
      num: 5,
      label: '📊 Task Planning',
      mode: 'task-planning',
      cols: 'taskNumber, revLevel, plannedHours, target, team, plannedProductivity',
      required: 'taskNumber',
      notes: 'Template rows (no S/N) = product structure baseline. Use "Assign Product Structure" to stamp them to each aircraft after import. plannedHours format: 120:00:00.',
    },
    {
      num: 6,
      label: '🔩 WO & Rev',
      mode: 'wo-rev',
      cols: 'woNumber, revLevel, plannedHours, target, team, aircraftNumber, plannedProductivity',
      required: 'woNumber, revLevel',
      notes: 'WO format: MFG-0001. One row per WO. plannedHours format: 120:00:00.',
    },
    {
      num: 7,
      label: '🔧 Tooling Certs',
      mode: 'tooling-certs',
      cols: 'toolId, toolName, certificationDate, expiryDate, certifiedBy',
      required: 'toolId, toolName',
      notes: 'Dates: MM-DD-YYYY. Optional columns can be left blank.',
    },
    {
      num: 8,
      label: '🎓 Employee Training',
      mode: 'employee-training',
      cols: 'trainingId, employeeName, badgeNumber, trainingType, taskNumber, mfgWo, department, courseName, completionDate, expiryDate, instructor, email',
      required: 'trainingId, employeeName, badgeNumber, trainingType',
      notes: 'All other columns optional. Dates: MM-DD-YYYY.',
    },
    {
      num: 9,
      label: '📅 Delivery Dates',
      mode: 'delivery-dates',
      cols: 'serialNumber, promiseDeliveryDate',
      required: 'serialNumber, promiseDeliveryDate',
      notes: 'Aircraft must already be registered (Step 1). Date format: MM-DD-YYYY.',
    },
  ];

  const postSteps = [
    { icon: '🗂', label: 'Save Baseline Snapshot', desc: 'Captures the current state as a permanent read-only record. Do this immediately after the initial import is complete.' },
    { icon: '📊', label: 'Rebuild BQ Views', desc: 'Refreshes the BigQuery views so Looker Studio charts reflect the latest team assignments. Run after every Task Planning or WO & Rev import.' },
    { icon: '🔗', label: 'Assign Product Structure', desc: 'Copies template task-planning rows (no S/N) to each selected aircraft S/N. Run after Step 5 if you imported template rows.' },
  ];

  return (
    <div className="rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.25)', background: 'hsl(var(--primary) / 0.03)' }}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 px-4 py-3 text-left"
      >
        <span className="text-base">📖</span>
        <span className="text-xs font-bold flex-1" style={{ color: 'hsl(var(--primary))' }}>Import Guide — Sequence &amp; Field Reference</span>
        <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{open ? '▲ Hide' : '▼ Show'}</span>
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4">
          <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Run imports in the order below. Steps 1–3 must come before Steps 5–6. Steps 4, 7, 8, and 9 are independent and can be run any time.
            All files must be <span className="font-semibold">comma-separated CSV</span> (not tab-separated). Download a template from any mode's Download Template button for the exact column order.
          </p>

          {/* Step table */}
          <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
            <table className="text-xs w-full border-collapse" style={{ minWidth: '640px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                  {['Step', 'Import Mode', 'Columns', 'Required', 'Notes'].map(h => (
                    <th key={h} className="px-3 py-2 text-left font-semibold border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {steps.map((s, i) => (
                  <tr key={s.num} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                    <td className="px-3 py-2 border-b font-mono font-bold text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{s.num}</td>
                    <td className="px-3 py-2 border-b font-semibold whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{s.label}</td>
                    <td className="px-3 py-2 border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))', fontSize: '0.68rem' }}>{s.cols}</td>
                    <td className="px-3 py-2 border-b font-mono whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))', fontSize: '0.68rem' }}>{s.required}</td>
                    <td className="px-3 py-2 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{s.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* After import steps */}
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>After Import — Run These in Order</p>
            <div className="space-y-2">
              {postSteps.map((ps, i) => (
                <div key={i} className="flex items-start gap-3 rounded px-3 py-2" style={{ background: 'hsl(var(--primary) / 0.06)', border: '1px solid hsl(var(--primary) / 0.12)' }}>
                  <span className="text-sm mt-0.5">{ps.icon}</span>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{ps.label}</p>
                    <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{ps.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Format reminders */}
          <div className="rounded px-3 py-2 text-xs space-y-1" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
            <p className="font-semibold" style={{ color: 'hsl(var(--foreground))' }}>Format reminders</p>
            <p>• <span className="font-mono">plannedHours</span> — use time format <span className="font-mono">120:00:00</span>, not a plain number like <span className="font-mono">120</span></p>
            <p>• <span className="font-mono">woNumber</span> — must match format <span className="font-mono">MFG-0001</span></p>
            <p>• Dates — use <span className="font-mono">MM-DD-YYYY</span> (e.g. <span className="font-mono">05-10-2026</span>)</p>
            <p>• Files must be comma-separated CSV — not tab-separated, not Excel .xlsx</p>
            <p>• First row must be the header row — column names are case-sensitive</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ── BigQuery Views Panel ───────────────────────────────────────────────────────
function BqViewsPanel() {
  const [running, setRunning]   = useState(false);
  const [result, setResult]     = useState<{ ok: boolean; message: string } | null>(null);

  async function handleRebuild() {
    setRunning(true);
    setResult(null);
    try {
      const r = await adminFetch('/api/admin/bq-create-views', { method: 'POST', body: JSON.stringify({}) });
      const data = await r.json();
      if (r.ok && data.ok) {
        setResult({ ok: true, message: `Views rebuilt: ${(data.views as string[]).join(', ')}` });
      } else {
        setResult({ ok: false, message: data.error || 'Rebuild failed' });
      }
    } catch (e) {
      setResult({ ok: false, message: String(e) });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="rounded border p-4 mb-2" style={{ borderColor: 'hsl(var(--primary) / 0.3)', background: 'hsl(var(--primary) / 0.04)' }}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-base">📊</span>
        <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>BigQuery Views</p>
        <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>Run after any bulk import</span>
      </div>
      <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
        Rebuilds the <span className="font-mono">task_planning_deduped</span> and <span className="font-mono">task_planning_team_summary</span> views in BigQuery.
        Run this after importing Task Planning or WO &amp; Rev data so Looker Studio charts reflect the latest team assignments.
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex items-center gap-2">
          <button
            onClick={handleRebuild}
            disabled={running}
            className="px-4 py-1.5 rounded text-xs font-bold transition-all"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: running ? 0.6 : 1 }}
          >
            {running ? 'Rebuilding…' : '🔄 Rebuild BQ Views'}
          </button>
          <span
            className="relative group cursor-default select-none text-xs font-bold rounded-full w-4 h-4 flex items-center justify-center"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
          >
            ?
            <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 rounded px-3 py-2 text-[11px] leading-snug opacity-0 group-hover:opacity-100 transition-opacity z-50"
              style={{ background: 'hsl(var(--popover))', color: 'hsl(var(--popover-foreground))', border: '1px solid hsl(var(--border))', boxShadow: '0 4px 12px hsl(var(--background) / 0.8)' }}>
              <strong>When to run:</strong> After every Task Planning or WO &amp; Rev import. Rebuilds the deduped and team-summary views in BigQuery so Looker Studio charts show the correct team assignments. Not needed for Users, Aircraft, Inventory, Tooling, Training, or Delivery Dates imports.
            </span>
          </span>
        </div>
        {result && (
          <div className="flex items-start gap-2 rounded px-3 py-2 text-xs flex-1"
            style={{ background: result.ok ? 'hsl(var(--portal-status-green) / 0.12)' : 'hsl(var(--destructive) / 0.1)', color: result.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
            <span>{result.ok ? '✓' : '✗'}</span>
            <span className="flex-1">{result.message}</span>
            <button onClick={() => setResult(null)} className="ml-2 opacity-60 hover:opacity-100">✕</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Task Status Backfill Panel ────────────────────────────────────────────────
function TaskStatusBackfillPanel() {
  const [running, setRunning]   = useState(false);
  const [result, setResult]     = useState<{ ok: boolean; message: string } | null>(null);

  async function handleBackfill() {
    setRunning(true);
    setResult(null);
    try {
      const freshToken =
        sessionStorage.getItem('lst_admin_token') ??
        localStorage.getItem('lst_admin_token') ?? '';
      const r = await fetch('/api/admin/backfill-task-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(freshToken ? { 'X-Admin-Token': freshToken } : {}),
        },
      });
      const data = await r.json() as { ok?: boolean; message?: string; updated?: number; skipped?: number; error?: string };
      if (r.ok && data.ok) {
        setResult({ ok: true, message: data.message ?? 'Backfill complete' });
      } else {
        setResult({ ok: false, message: data.error ?? data.message ?? 'Backfill failed' });
      }
    } catch (e) {
      setResult({ ok: false, message: String(e) });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="rounded border p-4 mb-2" style={{ borderColor: 'hsl(var(--portal-status-green) / 0.3)', background: 'hsl(var(--portal-status-green) / 0.04)' }}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-base">✅</span>
        <p className="text-xs font-bold" style={{ color: 'hsl(var(--portal-status-green))' }}>Task Status Backfill</p>
        <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>Run once to sync G-Dash task counts</span>
      </div>
      <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
        Updates <span className="font-mono">task_planning.status</span> to <span className="font-mono">Completed</span> for every task that has a COMPLETE timesheet entry.
        Safe to run multiple times. New completions are synced automatically going forward.
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        <button
          onClick={handleBackfill}
          disabled={running}
          className="px-4 py-1.5 rounded text-xs font-bold transition-all"
          style={{ background: 'hsl(var(--portal-status-green))', color: 'hsl(var(--background))', opacity: running ? 0.6 : 1 }}
        >
          {running ? 'Running…' : '✅ Backfill Task Status'}
        </button>
        {result && (
          <span className="text-xs font-mono" style={{ color: result.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-red))' }}>
            {result.message}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Bulk Import Tab ────────────────────────────────────────────────────────────
function ImportTab() {
  const [mode, setMode] = useState<ImportMode>('aircraft');
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState<Record<string, string>[]>([]);
  const [parseErr, setParseErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [submitErr, setSubmitErr] = useState('');
  const fileRef = React.useRef<HTMLInputElement>(null);

  // ── Clear All Planning Data state ──
  const [clearConfirm, setClearConfirm]   = useState(false);
  const [clearing, setClearing]           = useState(false);
  const [clearResult, setClearResult]     = useState<{ ok: boolean; message: string; counts?: Record<string, number> } | null>(null);

  // ── Baseline Snapshot state ──
  interface SnapshotHeader {
    id: number; label: string; createdBy: string; snapshotAt: string;
    aircraftCount: number; tasksCount: number; workOrdersCount: number;
    taskPlanningCount: number; teamHoursCount: number;
  }
  const [snapLabel, setSnapLabel]           = useState('');
  const [snapping, setSnapping]             = useState(false);
  const [snapResult, setSnapResult]         = useState<{ ok: boolean; message: string } | null>(null);
  const [snapHistory, setSnapHistory]       = useState<SnapshotHeader[]>([]);
  const [snapHistoryOpen, setSnapHistoryOpen] = useState(false);
  const [snapHistoryLoading, setSnapHistoryLoading] = useState(false);
  const [viewSnap, setViewSnap]             = useState<{ header: SnapshotHeader; payload: unknown } | null>(null);
  const [viewLoading, setViewLoading]       = useState(false);

  async function loadSnapHistory() {
    setSnapHistoryLoading(true);
    try {
      const r = await adminFetch('/api/admin/baseline-snapshot');
      if (r.ok) setSnapHistory(await r.json());
    } finally { setSnapHistoryLoading(false); }
  }

  async function handleSaveSnapshot() {
    setSnapping(true); setSnapResult(null);
    try {
      const now = new Date();
      const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      const label = snapLabel.trim() || `Baseline — ${dateStr}`;
      const r = await adminFetch('/api/admin/baseline-snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label }),
      });
      const data = await r.json();
      if (r.ok) {
        setSnapResult({ ok: true, message: `Snapshot saved: "${data.label}" — ${data.counts.aircraft} aircraft, ${data.counts.tasks} tasks, ${data.counts.taskPlanning} task-planning rows.` });
        setSnapLabel('');
        if (snapHistoryOpen) loadSnapHistory();
      } else {
        setSnapResult({ ok: false, message: data.error || 'Snapshot failed' });
      }
    } catch (err) { setSnapResult({ ok: false, message: String(err) }); }
    setSnapping(false);
  }

  async function handleViewSnap(header: SnapshotHeader) {
    if (viewSnap?.header.id === header.id) { setViewSnap(null); return; }
    setViewLoading(true);
    try {
      const r = await adminFetch(`/api/admin/baseline-snapshot/${header.id}`);
      if (r.ok) { const d = await r.json(); setViewSnap({ header, payload: d.payload }); }
    } finally { setViewLoading(false); }
  }

  async function handleClearAll() {
    setClearing(true);
    setClearResult(null);
    try {
      const res  = await adminFetch('/api/admin/clear-planning-data', { method: 'POST' });
      const data = await res.json();
      setClearResult({ ok: res.ok, message: data.message || (res.ok ? 'Done.' : 'Failed.'), counts: data.counts });
    } catch (err) {
      setClearResult({ ok: false, message: String(err) });
    }
    setClearing(false);
    setClearConfirm(false);
  }

  function handleModeChange(m: ImportMode) {
    setMode(m);setCsvText('');setPreview([]);setParseErr('');setSummary(null);setSubmitErr('');
  }

  function handleCsvChange(text: string) {
    setCsvText(text);setSummary(null);setSubmitErr('');
    if (!text.trim()) {setPreview([]);setParseErr('');return;}
    const rows = parseCsv(text);
    if (rows.length === 0) {setParseErr('Could not parse CSV — check the format');setPreview([]);return;}
    const firstRow = rows[0];
    const missing = MODE_REQUIRED[mode].filter((h) => !(h in firstRow));
    if (missing.length > 0) {setParseErr(`Missing required columns: ${missing.join(', ')}`);setPreview([]);return;}
    if (rows.length > MODE_MAX_ROWS[mode]) {
      setParseErr(`Too many rows (${rows.length}). Max ${MODE_MAX_ROWS[mode]} per import. Split into multiple files.`);
      setPreview([]);return;
    }
    setParseErr('');setPreview(rows);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => handleCsvChange(ev.target?.result as string ?? '');
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleSubmit() {
    if (preview.length === 0) return;
    setSubmitting(true);setSubmitErr('');setSummary(null);
    try {
      const res = await adminFetch(MODE_ENDPOINT[mode], {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: preview })
      });
      const data = await res.json();
      if (!res.ok) {setSubmitErr(data.error || 'Import failed');} else
      {setSummary(data as ImportSummary);setCsvText('');setPreview([]);}
    } catch (err) {setSubmitErr(String(err));}
    setSubmitting(false);
  }

  const statusColor = (s: string) => {
    if (s === 'inserted') return 'hsl(var(--portal-status-green))';
    if (s === 'updated') return 'hsl(var(--primary))';
    if (s === 'skipped') return 'hsl(var(--muted-foreground))';
    return 'hsl(var(--destructive))';
  };

  const headers = MODE_HEADERS[mode];

  // Mode button groups — 4 rows for visual grouping
  const modeRows: ImportMode[][] = [
  ['aircraft', 'tasks', 'users'],
  ['inventory', 'task-planning', 'wo-rev'],
  ['tooling-certs', 'employee-training', 'delivery-dates'],
  ['workforce-baseline', 'safety-baseline']];


  // Per-mode label — inline so no named object holds user-visible strings
  function modeLabel(m: ImportMode): string {
    if (m === 'aircraft') return '✈ Aircraft';
    if (m === 'tasks') return '📋 Tasks';
    if (m === 'users') return '👤 Users';
    if (m === 'inventory') return '📦 Inventory';
    if (m === 'task-planning') return '📊 Task Planning';
    if (m === 'wo-rev') return '🔩 WO & Rev';
    if (m === 'tooling-certs') return '🔧 Tooling Certs';
    if (m === 'delivery-dates') return '📅 Delivery Dates';
    if (m === 'workforce-baseline') return '👥 Workforce Baseline';
    if (m === 'safety-baseline') return '🦺 Safety Baseline';
    return '🎓 Employee Training';
  }

  function modeNote(m: ImportMode): string {
    if (m === 'aircraft') return 'Required: serialNumber | Optional: model, productLine (e.g. TF-200), deliveryDate (MM-DD-YYYY — scheduled delivery date, used in Delivery Readiness dashboard). Existing serial numbers are updated.';
    if (m === 'tasks') return 'Required: taskNumber, revLevel. Existing tasks are updated; new tasks get a rev history seed row.';
    if (m === 'users') return 'Required: username, badgeNumber, passcode, role. stampNumber required for tech/inspector. Existing usernames are skipped.';
    if (m === 'inventory') return 'Required: kitNumber, poNumber. Optional: itemName, partNumber, aircraftNumber. Status, stock, and kitState are managed by the Inventory Tracker after import.';
    if (m === 'task-planning') return 'Required: taskNumber. Optional: plannedHours, target, revLevel (e.g. "Rev B"), team, plannedProductivity, productLine (e.g. TF-200), estimatedHours (decimal, e.g. 8.6 — dashboard use only for productivity/capacity calculations). Template rows have no S/N — use Assign Product Structure to stamp them to an aircraft. Task # and Rev Level must match Template #2 (Tasks).';
    if (m === 'wo-rev') return 'Required: woNumber (format: MFG-0001), revLevel (e.g. "Rev A"). Optional: plannedHours, target, team, aircraftNumber, plannedProductivity, productLine (e.g. TF-200). One row per WO number.';
    if (m === 'tooling-certs') return 'Required: toolId, toolName. Optional: certificationDate, expiryDate, certifiedBy. Dates: MM-DD-YYYY.';
    if (m === 'delivery-dates') return 'Required: serialNumber, promiseDeliveryDate. Updates the contracted delivery date on existing aircraft. Aircraft must already be registered. Date format: MM-DD-YYYY.';
    if (m === 'workforce-baseline') return 'Bulk load historical workforce events for KPI Workforce Attrition tab. Required: eventType (new_hire|voluntary|involuntary|retirement|role_change), employeeName, eventDate (MM-DD-YYYY). Optional: badgeNumber, department, notes. Use for initial data load only — ongoing events are entered one at a time via the KPI Data tab.';
    if (m === 'safety-baseline') return 'Bulk load historical safety/OSHA events for KPI Safety & OSHA tab. Required: eventType (recordable|lost_time|first_aid|near_miss|training_complete|property_damage), employeeName, eventDate (MM-DD-YYYY). Optional: badgeNumber, description, daysLost, resolved (0 or 1). Use for initial data load only — ongoing events are entered via the KPI Data tab.';
    return 'Required: trainingId, employeeName, badgeNumber, trainingType. Optional: taskNumber, department, courseName, completionDate, expiryDate, instructor, email.';
  }

  return (
    <div className="space-y-5">

      {/* ── Import Guide ── */}
      <ImportGuide />

      {/* ── Per-Table Clear ── */}
      <ClearDataPanel />

      {/* ── Clear All Planning Data ── */}
      <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--portal-status-red) / 0.35)', background: 'hsl(var(--portal-status-red) / 0.04)' }}>
        <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--portal-status-red))' }}>
          ⚠ Clear All Planning Data
        </p>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Wipes all rows from every import-managed table for this tenant — tasks, task planning, timesheets, QA, NCR, work orders, tooling, training, inventory, team hours, and aircraft summary. Aircraft registry and user accounts are untouched. Use before a fresh client data import.
        </p>

        {!clearConfirm && !clearResult && (
          <button
            onClick={() => setClearConfirm(true)}
            className="px-4 py-1.5 rounded text-xs font-bold tracking-wider transition-all"
            style={{ background: 'hsl(var(--portal-status-red) / 0.12)', color: 'hsl(var(--portal-status-red))', border: '1px solid hsl(var(--portal-status-red) / 0.4)' }}
          >
            Clear All Data
          </button>
        )}

        {clearConfirm && !clearResult && (
          <div className="flex items-center gap-3">
            <p className="text-xs font-semibold" style={{ color: 'hsl(var(--portal-status-red))' }}>
              This cannot be undone. Confirm?
            </p>
            <button
              onClick={handleClearAll}
              disabled={clearing}
              className="px-4 py-1.5 rounded text-xs font-bold tracking-wider transition-all"
              style={{
                background: clearing ? 'hsl(var(--portal-status-red) / 0.4)' : 'hsl(var(--portal-status-red))',
                color: 'hsl(var(--primary-foreground))',
                cursor: clearing ? 'not-allowed' : 'pointer',
              }}
            >
              {clearing ? 'Clearing…' : 'Yes, Clear Everything'}
            </button>
            {!clearing && (
              <button
                onClick={() => setClearConfirm(false)}
                className="px-3 py-1.5 rounded text-xs font-semibold"
                style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {clearResult && (
          <div>
            <p className="text-xs font-semibold mb-2" style={{ color: clearResult.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-red))' }}>
              {clearResult.ok ? '✓' : '✗'} {clearResult.message}
            </p>
            {clearResult.ok && clearResult.counts && (
              <div className="flex flex-wrap gap-2 mb-3">
                {Object.entries(clearResult.counts).filter(([, n]) => n > 0).map(([tbl, n]) => (
                  <span key={tbl} className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold"
                    style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                    {tbl}: {n}
                  </span>
                ))}
              </div>
            )}
            <button
              onClick={() => setClearResult(null)}
              className="px-3 py-1 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Send Data Request panel — always visible at top */}
      <SendDataRequestPanel />

      {/* ── Baseline Snapshot Panel ─────────────────────────────────────── */}
      <div className="rounded border p-4 mb-2" style={{ borderColor: 'hsl(var(--primary) / 0.3)', background: 'hsl(var(--primary) / 0.04)' }}>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-base">🗂</span>
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>Save Baseline Snapshot</p>
          <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>Write-once · permanent history</span>
        </div>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Captures the current state of Aircraft, Tasks, Work Orders, Task Planning, and Team Hours as a permanent read-only record.
          Save this immediately after the initial client data import — and again any time a major planning revision is locked in.
        </p>
        <div className="flex flex-wrap gap-2 items-center mb-2">
          <input
            value={snapLabel}
            onChange={e => setSnapLabel(e.target.value)}
            placeholder={`Baseline — ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}`}
            className="flex-1 min-w-[220px] px-3 py-1.5 rounded text-xs border"
            style={{ background: 'hsl(var(--background))', borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
          />
          <div className="flex items-center gap-2">
            <button
              onClick={handleSaveSnapshot}
              disabled={snapping}
              className="px-4 py-1.5 rounded text-xs font-bold transition-all"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: snapping ? 0.6 : 1 }}
            >
              {snapping ? 'Saving…' : '💾 Save Baseline Snapshot'}
            </button>
            <button
              onClick={() => { setSnapHistoryOpen(o => !o); if (!snapHistoryOpen) loadSnapHistory(); }}
              className="px-3 py-1.5 rounded text-xs font-semibold transition-all"
              style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: snapHistoryOpen ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}
            >
              {snapHistoryOpen ? '▲ Hide History' : '▼ Snapshot History'}
            </button>
            <span
              className="relative group cursor-default select-none text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center flex-shrink-0"
              style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}
            >
              ?
              <span className="pointer-events-none absolute bottom-full right-0 mb-2 w-64 rounded px-3 py-2 text-[11px] leading-snug opacity-0 group-hover:opacity-100 transition-opacity z-50"
                style={{ background: 'hsl(var(--popover))', color: 'hsl(var(--popover-foreground))', border: '1px solid hsl(var(--border))', boxShadow: '0 4px 12px hsl(var(--background) / 0.8)' }}>
                <strong>When to run:</strong> Once after your initial data import is complete and verified. Creates a permanent, write-once snapshot of aircraft, tasks, work orders, task planning, and team hours at that moment. Use it as a historical reference baseline. Safe to run again whenever you want to capture a new milestone — each snapshot is independent and never overwritten.
              </span>
            </span>
          </div>
        </div>

        {snapResult && (
          <div className="flex items-start gap-2 rounded px-3 py-2 text-xs mb-2"
            style={{ background: snapResult.ok ? 'hsl(var(--portal-status-green) / 0.12)' : 'hsl(var(--destructive) / 0.1)', color: snapResult.ok ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
            <span>{snapResult.ok ? '✓' : '✗'}</span>
            <span className="flex-1">{snapResult.message}</span>
            <button onClick={() => setSnapResult(null)} className="ml-2 opacity-60 hover:opacity-100">✕</button>
          </div>
        )}

        {snapHistoryOpen && (
          <div className="mt-2">
            {snapHistoryLoading ? (
              <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
            ) : snapHistory.length === 0 ? (
              <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No snapshots saved yet.</p>
            ) : (
              <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)', maxHeight: '320px' }}>
                <table className="text-xs w-full border-collapse" style={{ minWidth: '640px' }}>
                  <thead>
                    <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                      {['Label', 'Saved At', 'Aircraft', 'Tasks', 'WOs', 'Task Plan', 'Team Hrs', ''].map(h => (
                        <th key={h} className="px-3 py-1.5 text-left font-semibold border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {snapHistory.map((s, i) => (
                      <React.Fragment key={s.id}>
                        <tr style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                          <td className="px-3 py-1.5 border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{s.label}</td>
                          <td className="px-3 py-1.5 border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                            {new Date(s.snapshotAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="px-3 py-1.5 border-b text-center font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{s.aircraftCount}</td>
                          <td className="px-3 py-1.5 border-b text-center font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{s.tasksCount}</td>
                          <td className="px-3 py-1.5 border-b text-center font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{s.workOrdersCount}</td>
                          <td className="px-3 py-1.5 border-b text-center font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{s.taskPlanningCount}</td>
                          <td className="px-3 py-1.5 border-b text-center font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{s.teamHoursCount}</td>
                          <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                            <button
                              onClick={() => handleViewSnap(s)}
                              disabled={viewLoading}
                              className="px-2 py-0.5 rounded text-xs font-semibold"
                              style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: viewSnap?.header.id === s.id ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}
                            >
                              {viewSnap?.header.id === s.id ? 'Hide' : 'View'}
                            </button>
                          </td>
                        </tr>
                        {viewSnap?.header.id === s.id && (
                          <tr>
                            <td colSpan={8} className="px-3 py-3 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', background: 'hsl(var(--background))' }}>
                              <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>Snapshot Payload — Read Only</p>
                              <pre className="text-xs overflow-auto rounded p-3 max-h-64"
                                style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                                {JSON.stringify(viewSnap.payload, null, 2)}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
      {/* ── End Baseline Snapshot Panel ──────────────────────────────────── */}

      {/* ── BigQuery Views Panel ─────────────────────────────────────────── */}
      <BqViewsPanel />
      {/* ── End BigQuery Views Panel ─────────────────────────────────────── */}


      {/* ── End Aircraft Summary Backfill Panel ──────────────────────────── */}

      {/* ── Task Status Backfill Panel ───────────────────────────────────── */}
      <TaskStatusBackfillPanel />
      {/* ── End Task Status Backfill Panel ──────────────────────────────── */}

      <div className="border-t pt-5" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>Manual Import — Upload a CSV File</p>

        {/* Mode selector — grouped rows */}
        <div className="space-y-2">
          {modeRows.map((group, gi) =>
          <div key={gi} className="flex flex-wrap gap-2">
              {group.map((m) =>
            <button key={m} onClick={() => handleModeChange(m)}
            className="px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all"
            style={{
              background: mode === m ? 'hsl(var(--primary))' : 'transparent',
              color: mode === m ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border: mode === m ? 'none' : '1px solid hsl(var(--primary) / 0.25)'
            }}>
                  {modeLabel(m)}
                </button>
            )}
            </div>
          )}
        </div>
      </div>

      {/* Instructions + template download */}
      <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--primary))' }}>
          {modeLabel(mode)} Import (up to {MODE_MAX_ROWS[mode].toLocaleString()} rows)
        </p>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>{modeNote(mode)}</p>
        <div className="flex flex-wrap gap-2 items-center">
          <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
            Columns: <span className="font-mono" style={{ color: 'hsl(var(--primary))' }}>{headers.join(', ')}</span>
          </p>
          {mode === 'task-planning' ? (
            <button
              onClick={() => {
                const a = document.createElement('a');
                a.href = `/api/admin/import/task-planning-template?v=${Date.now()}`;
                a.download = 'task-planning-template.xlsx';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
              }}
              className="px-3 py-1 rounded text-xs font-semibold transition-all"
              style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
            >
              ⬇ Download Protected Excel Template
            </button>
          ) : mode === 'wo-rev' ? (
            <button
              onClick={() => {
                const a = document.createElement('a');
                a.href = `/api/admin/import/wo-rev-template?v=${Date.now()}`;
                a.download = 'wo-rev-template.xlsx';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
              }}
              className="px-3 py-1 rounded text-xs font-semibold transition-all"
              style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
            >
              ⬇ Download Protected Excel Template
            </button>
          ) : (
            <button onClick={() => downloadCsv(MODE_SAMPLE[mode], `${mode}-template.csv`)}
            className="px-3 py-1 rounded text-xs font-semibold transition-all"
            style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}>
              ⬇ Download CSV Template
            </button>
          )}
        </div>
      </div>

      {/* CSV input */}
      <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)' }}>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>Paste CSV or upload a file</p>
          <div className="flex gap-2">
            <button onClick={() => fileRef.current?.click()}
            className="px-3 py-1 rounded text-xs font-semibold transition-all"
            style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              📂 Upload .csv
            </button>
            {csvText &&
            <button onClick={() => {setCsvText('');setPreview([]);setParseErr('');setSummary(null);}}
            className="px-3 py-1 rounded text-xs font-semibold"
            style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}>
                Clear
              </button>
            }
          </div>
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileUpload} />
        <textarea value={csvText} onChange={(e) => handleCsvChange(e.target.value)}
        placeholder={`Paste CSV here…\n\nExample:\n${MODE_SAMPLE[mode]}`}
        rows={8} className="w-full rounded border text-xs font-mono p-2 resize-y"
        style={{ background: 'hsl(var(--background))', borderColor: parseErr ? 'hsl(var(--destructive) / 0.5)' : 'hsl(var(--primary) / 0.2)', color: 'hsl(var(--foreground))', outline: 'none' }} />
        {parseErr && <p className="text-xs mt-1" style={{ color: 'hsl(var(--destructive))' }}>⚠ {parseErr}</p>}
        {!parseErr && preview.length > 0 &&
        <p className="text-xs mt-1 font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>
            ✓ {preview.length} row{preview.length !== 1 ? 's' : ''} parsed — ready to import
          </p>
        }
      </div>

      {/* Preview table */}
      {preview.length > 0 && !parseErr &&
      <div>
          <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>Preview (first 10 rows shown)</p>
          <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '260px' }}>
            <table className="text-xs w-full border-collapse" style={{ minWidth: '400px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                  {headers.map((h) =>
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                )}
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 10).map((row, i) =>
              <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    {headers.map((h) =>
                <td key={h} className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                        {h === 'passcode' ? '••••••' : row[h] || <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}
                      </td>
                )}
                  </tr>
              )}
                {preview.length > 10 &&
              <tr><td colSpan={headers.length} className="px-3 py-2 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>… and {preview.length - 10} more rows</td></tr>
              }
              </tbody>
            </table>
          </div>
          {submitErr && <p className="text-xs mt-2" style={{ color: 'hsl(var(--destructive))' }}>⚠ {submitErr}</p>}
          <button onClick={handleSubmit} disabled={submitting}
        className="mt-3 px-5 py-2 rounded text-xs font-bold tracking-wider transition-all"
        style={{ background: submitting ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: submitting ? 'not-allowed' : 'pointer' }}>
            {submitting ? `Importing ${preview.length} rows…` : `▶ Import ${preview.length} row${preview.length !== 1 ? 's' : ''}`}
          </button>
        </div>
      }

      {/* Results */}
      {summary &&
      <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.03)' }}>
          <div className="flex flex-wrap gap-3 mb-4">
            <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--portal-status-green) / 0.15)', color: 'hsl(var(--portal-status-green))' }}>✓ {summary.inserted} inserted</span>
            {summary.updated !== undefined && summary.updated > 0 &&
          <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>↻ {summary.updated} updated</span>
          }
            {summary.skipped > 0 &&
          <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>⊘ {summary.skipped} skipped</span>
          }
            {summary.errors > 0 &&
          <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }}>✗ {summary.errors} errors</span>
          }
          </div>
          <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)', maxHeight: '360px' }}>
            <table className="text-xs w-full border-collapse" style={{ minWidth: '360px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                  <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Key</th>
                  {(mode === 'task-planning' || mode === 'wo-rev') && (
                    <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Team</th>
                  )}
                  <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Status</th>
                  <th className="px-3 py-2 text-left font-semibold border-b" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Note</th>
                </tr>
              </thead>
              <tbody>
                {summary.results.map((r, i) =>
              <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{modeResultKey(mode, r) ?? '—'}</td>
                    {(mode === 'task-planning' || mode === 'wo-rev') && (
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: (r as unknown as Record<string, string>).team ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>
                        {(r as unknown as Record<string, string>).team || <span style={{ fontStyle: 'italic' }}>—</span>}
                      </td>
                    )}
                    <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: statusColor(r.status) }}>{r.status}</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.message || '—'}</td>
                  </tr>
              )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex gap-2">
            <button onClick={() => downloadCsv('key,status,note\n' + summary.results.map((r) => `${modeResultKey(mode, r) ?? ''},${r.status},${r.message || ''}`).join('\n'), `${mode}-import-results.csv`)}
              className="px-3 py-1 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}>
              ⬇ Download Results CSV
            </button>
            <button onClick={() => setSummary(null)}
              className="px-3 py-1 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border))' }}>
              ✕ Dismiss
            </button>
          </div>
        </div>
      }

      {/* Aircraft Registry Management */}
      <AircraftRegistryPanel />

      {/* Assign Product Structure to Aircraft */}
      <AssignProductStructurePanel />

      {/* Tasks Registry */}
      <RegistryPanel<{id: number;taskNumber: string;revLevel: string;description: string | null;active: boolean;}>
        icon="📋" title="Task Registry"
        fetchUrl="/api/admin/registry/tasks"
        deleteUrl={(id) => `/api/admin/registry/tasks/${id}`}
        cols={[
        { label: 'Task #', render: (r) => <span className="font-mono font-semibold">{r.taskNumber}</span> },
        { label: 'Rev Level', render: (r) => r.revLevel },
        { label: 'Description', render: (r) => r.description || '—' },
        { label: 'Status', render: (r) => <span style={{ color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>{r.active ? 'Active' : 'Inactive'}</span> }]
        }
        searchFn={(r, q) => r.taskNumber.toLowerCase().includes(q) || r.revLevel.toLowerCase().includes(q) || (r.description ?? '').toLowerCase().includes(q)}
        confirmLabel={(r) => `${r.taskNumber} ${r.revLevel}`} />
      

      {/* Users Registry */}
      <RegistryPanel<{id: number;username: string;badgeNumber: string;stampNumber: string | null;role: string;active: boolean;}>
        icon="👤" title="User Registry"
        fetchUrl="/api/admin/registry/users"
        deleteUrl={(id) => `/api/admin/registry/users/${id}`}
        cols={[
        { label: 'Username', render: (r) => <span className="font-mono font-semibold">{r.username.toLowerCase()}</span> },
        { label: 'Badge #', render: (r) => r.badgeNumber },
        { label: 'Stamp #', render: (r) => r.stampNumber || '—' },
        { label: 'Role', render: (r) => r.role },
        { label: 'Status', render: (r) => <span style={{ color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>{r.active ? 'Active' : 'Inactive'}</span> }]
        }
        searchFn={(r, q) => r.username.toLowerCase().includes(q) || r.badgeNumber.toLowerCase().includes(q) || r.role.toLowerCase().includes(q)}
        confirmLabel={(r) => r.username.toLowerCase()} />
      

      {/* Inventory Registry */}
      <RegistryPanel<{id: number;aircraftNumber: string;itemName: string;partNumber: string | null;poNumber: string | null;status: string;stock: number;}>
        icon="📦" title="Inventory Registry"
        fetchUrl="/api/admin/registry/inventory"
        deleteUrl={(id) => `/api/admin/registry/inventory/${id}`}
        cols={[
        { label: 'S/N', render: (r) => <span className="font-mono font-semibold">{r.aircraftNumber}</span> },
        { label: 'Item Name', render: (r) => r.itemName },
        { label: 'Kit / Part #', render: (r) => r.partNumber || '—' },
        { label: 'PO #', render: (r) => r.poNumber || '—' },
        { label: 'Status', render: (r) => r.status },
        { label: 'Stock', render: (r) => String(r.stock) }]
        }
        searchFn={(r, q) => r.aircraftNumber.toLowerCase().includes(q) || r.itemName.toLowerCase().includes(q) || (r.partNumber ?? '').toLowerCase().includes(q) || (r.poNumber ?? '').toLowerCase().includes(q)}
        confirmLabel={(r) => `${r.itemName} (S/N ${r.aircraftNumber})`} />
      

      {/* Task Planning Registry */}
      <TaskPlanningRegistry />
      

      {/* WO & Rev Registry — woNumber and revLevel are the primary key;
           team and aircraftNumber are optional. Re-populate via Bulk Import → WO & Rev. */}
      <RegistryPanel<{id: number;woNumber: string | null;revLevel: string | null;team: string | null;aircraftNumber: string | null;actualHours: string;plannedHours: string;}>
        icon="🔩" title="WO & Rev Registry"
        fetchUrl="/api/admin/registry/team-hours"
        deleteUrl={(id) => `/api/admin/registry/team-hours/${id}`}
        cols={[
        { label: 'WO #', render: (r) => <span className="font-mono font-semibold">{r.woNumber || <span style={{ fontStyle: 'italic', color: 'hsl(var(--muted-foreground))' }}>—</span>}</span> },
        { label: 'Rev', render: (r) => r.revLevel || '—' },
        { label: 'Team', render: (r) => r.team || <span style={{ fontStyle: 'italic', color: 'hsl(var(--muted-foreground))' }}>—</span> },
        { label: 'S/N', render: (r) => <span className="font-mono">{r.aircraftNumber || '—'}</span> },
        { label: 'Actual Hrs', render: (r) => r.actualHours },
        { label: 'Planned Hrs', render: (r) => r.plannedHours || '—' }]
        }
        searchFn={(r, q) => (r.woNumber || '').toLowerCase().includes(q) || (r.team || '').toLowerCase().includes(q) || (r.aircraftNumber || '').toLowerCase().includes(q)}
        confirmLabel={(r) => `${r.woNumber || 'No WO'} ${r.revLevel || ''}`} />
      

      {/* Tooling Certs Registry */}
      <RegistryPanel<{id: number;toolId: string;toolName: string;certificationDate: string | null;expiryDate: string | null;certifiedBy: string | null;active: boolean;}>
        icon="🔧" title="Tooling Certifications Registry"
        fetchUrl="/api/admin/registry/tooling"
        deleteUrl={(id) => `/api/admin/registry/tooling/${id}`}
        cols={[
        { label: 'Tool ID', render: (r) => <span className="font-mono font-semibold">{r.toolId}</span> },
        { label: 'Tool Name', render: (r) => r.toolName },
        { label: 'Cert Date', render: (r) => r.certificationDate || '—' },
        { label: 'Expiry', render: (r) => r.expiryDate || '—' },
        { label: 'Certified By', render: (r) => r.certifiedBy || '—' },
        { label: 'Status', render: (r) => <span style={{ color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>{r.active ? 'Active' : 'Inactive'}</span> }]
        }
        searchFn={(r, q) => r.toolId.toLowerCase().includes(q) || r.toolName.toLowerCase().includes(q) || (r.certifiedBy ?? '').toLowerCase().includes(q)}
        confirmLabel={(r) => `${r.toolName} (${r.toolId})`} />
      

      {/* Employee Training Registry */}
      <RegistryPanel<{id: number;trainingId: string;employeeName: string;badgeNumber: string;trainingType: string;taskNumber: string | null;completionDate: string | null;expiryDate: string | null;}>
        icon="🎓" title="Employee Training Registry"
        fetchUrl="/api/admin/registry/training"
        deleteUrl={(id) => `/api/admin/registry/training/${id}`}
        cols={[
        { label: 'Training ID', render: (r) => <span className="font-mono font-semibold">{r.trainingId}</span> },
        { label: 'Employee', render: (r) => r.employeeName },
        { label: 'Badge #', render: (r) => r.badgeNumber },
        { label: 'Type', render: (r) => r.trainingType },
        { label: 'Task #', render: (r) => r.taskNumber || '—' },
        { label: 'Completed', render: (r) => r.completionDate || '—' },
        { label: 'Expiry', render: (r) => r.expiryDate || '—' }]
        }
        searchFn={(r, q) => r.employeeName.toLowerCase().includes(q) || r.badgeNumber.toLowerCase().includes(q) || r.trainingType.toLowerCase().includes(q) || (r.taskNumber ?? '').toLowerCase().includes(q)}
        confirmLabel={(r) => `${r.employeeName} — ${r.trainingType}`} />
      
    </div>);

}

// ── Tab: Support Issue Log + Passcode Reset ────────────────────────────────────
interface SupportIssue {
  id: number;
  tenant_id: number;
  reported_by: string;
  tenant_name: string;
  description: string;
  status: string;
  resolution: string | null;
  created_at: string;
  updated_at: string;
}

const ISSUE_STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved'
};

function issueStatusColor(status: string): string {
  if (status === 'open') return 'hsl(var(--portal-status-amber))';
  if (status === 'in_progress') return 'hsl(var(--primary))';
  if (status === 'resolved') return 'hsl(var(--portal-status-green))';
  return 'hsl(var(--muted-foreground))';
}

function SupportTab() {
  // ── Issue log ──
  const [issues, setIssues] = useState<SupportIssue[]>([]);
  const [loadingIssues, setLoadingIssues] = useState(true);
  const [showLogForm, setShowLogForm] = useState(false);
  const [newDesc, setNewDesc] = useState('');
  const [newTenant, setNewTenant] = useState('');
  const [logSaving, setLogSaving] = useState(false);
  const [logErr, setLogErr] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [editResolution, setEditResolution] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);

  // ── Passcode reset ──
  const [users, setUsers] = useState<UserRow[]>([]);
  const [showResetPanel, setShowResetPanel] = useState(false);
  const [resetUserId, setResetUserId] = useState('');
  const [resetPasscode, setResetPasscode] = useState('');
  const [resetMsg, setResetMsg] = useState('');
  const [resetErr, setResetErr] = useState('');
  const [resetting, setResetting] = useState(false);

  // ── SLA panel ──
  const [showSla, setShowSla] = React.useState(false);
  const [slaCopied, setSlaCopied] = React.useState(false);

  const loadIssues = useCallback(() => {
    setLoadingIssues(true);
    adminFetch('/api/support/issues').
    then((r) => r.json()).
    then((data: SupportIssue[]) => setIssues(Array.isArray(data) ? data : [])).
    finally(() => setLoadingIssues(false));
  }, []);

  useEffect(() => {loadIssues();}, [loadIssues]);

  useEffect(() => {
    if (showResetPanel && users.length === 0) {
      adminFetch('/api/admin/users').then((r) => r.json()).then((data: UserRow[]) => {
        setUsers(data.filter((u) => u.active && u.role !== 'admin' && u.role !== 'system' && u.username !== 'system'));
      });
    }
  }, [showResetPanel, users.length]);

  async function handleLogIssue() {
    if (!newDesc.trim()) {setLogErr('Description is required');return;}
    setLogSaving(true);setLogErr('');
    const res = await adminFetch('/api/support/issues', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: newDesc, tenantName: newTenant })
    });
    if (!res.ok) {const d = await res.json();setLogErr(d.error || 'Failed');} else
    {setNewDesc('');setNewTenant('');setShowLogForm(false);loadIssues();}
    setLogSaving(false);
  }

  async function handleUpdateIssue(issue: SupportIssue, status: string) {
    setSavingId(issue.id);
    const resolution = editResolution[issue.id] ?? issue.resolution ?? '';
    await fetch(`/api/support/issues/${issue.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, resolution })
    });
    setSavingId(null);
    loadIssues();
  }

  async function handleResetPasscode() {
    if (!resetUserId || !resetPasscode.trim()) {setResetErr('Select a user and enter a new passcode');return;}
    if (resetPasscode.trim().length < 4) {setResetErr('Passcode must be at least 4 characters');return;}
    setResetting(true);setResetErr('');setResetMsg('');
    const res = await adminFetch('/api/helpdesk/reset-passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: parseInt(resetUserId, 10), newPasscode: resetPasscode })
    });
    const d = await res.json();
    if (!res.ok) setResetErr(d.error || d.message || 'Failed');else
    {setResetMsg(d.message || 'Passcode reset successfully');setResetUserId('');setResetPasscode('');}
    setResetting(false);
  }

  const openCount = issues.filter((i) => i.status === 'open').length;
  const inProgCount = issues.filter((i) => i.status === 'in_progress').length;
  const resolvedCount = issues.filter((i) => i.status === 'resolved').length;

  const SLA_TEXT = `SHOPTRACK 360 — CLIENT SUPPORT & SERVICE LEVEL AGREEMENT
Version: 1.0 | Effective: October 2026 | Platform: ShopTrack 360 (shoptrack360.com)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. OVERVIEW
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ShopTrack 360 is a managed, multi-tenant SaaS platform. Each client organization accesses the platform through a dedicated tenant (subdomain or custom domain). All support is handled directly by the ShopTrack 360 team — clients have a single point of contact and never interact with underlying infrastructure providers.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
2. SUPPORT CONTACT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Clients report all issues directly to their designated ShopTrack 360 contact. There is no ticketing portal — communication is direct (email or phone as established at onboarding).

Support Hours: Monday – Friday, 6:00 AM – 6:00 PM PT
(Extended coverage available by arrangement for clients operating second shifts.)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
3. ISSUE CLASSIFICATION
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CRITICAL  — Platform is unusable or data integrity is at risk
            Examples: Login failures, NCR submissions not saving, QA queue not loading, module completely inaccessible

HIGH      — Core workflow is impaired but a workaround exists
            Examples: Report not generating, RNCR not auto-creating, incorrect data displayed

MEDIUM    — Non-blocking issue affecting usability
            Examples: UI layout problem, filter not working, minor display error

LOW       — Cosmetic or informational
            Examples: Label wording, column order preference, color/style request

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
4. RESPONSE & RESOLUTION TARGETS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CRITICAL  — Response: Within 2 business hours | Resolution: Same business day
HIGH      — Response: Within 2 business hours | Resolution: Next business day
MEDIUM    — Response: Within 4 business hours | Resolution: Within 3 business days
LOW       — Response: Within 1 business day   | Resolution: Scheduled at next release

Response time = acknowledgment that the issue has been received and is being investigated.
Resolution time = fix deployed or confirmed workaround provided.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
5. UPTIME COMMITMENT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ShopTrack 360 targets 99.5% monthly uptime, measured across the platform's core modules (authentication, workspace, NCR workflow, QA queue, receiving, reports).

Scheduled maintenance windows (typically off-hours) are excluded from uptime calculations and communicated at least 24 hours in advance when possible.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
6. SUPPORT TIERS — WHO DOES WHAT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CLIENT
  • Reports issues to their ShopTrack 360 contact
  • Provides screenshots, steps to reproduce, and affected user/tenant info
  • Does not contact any third-party vendor or infrastructure provider

SHOPTRACK 360 TEAM (Tier 1)
  • Receives and triages all client reports
  • Resolves data issues, user access problems, and configuration changes directly
  • Escalates application bugs for development resolution
  • Communicates status and resolution back to the client

DEVELOPMENT (Tier 2 — Behind the Scenes)
  • Investigates and fixes application-level bugs
  • Deploys patches and updates
  • The client never interacts with this layer

INFRASTRUCTURE (Tier 3 — Invisible to Client)
  • Hosting, DNS, database connectivity
  • Escalated through internal channels only
  • The client never sees or contacts this layer

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
7. OUT OF SCOPE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  • Issues caused by client-side network or device problems
  • Feature requests (handled separately through the product roadmap)
  • Data entry errors made by client users
  • Third-party integrations not managed by ShopTrack 360

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
8. ONBOARDING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Upon signing up, each client receives:
  • Tenant provisioning (subdomain or custom domain)
  • Admin credentials and initial user setup
  • A walkthrough of the platform modules relevant to their operation
  • Direct contact information for their ShopTrack 360 support contact

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
9. DATA & CONFIDENTIALITY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
All client data is stored in an isolated tenant partition. ShopTrack 360 does not share data between tenants. Access to client data by the ShopTrack 360 team is limited to support and maintenance purposes only.`;

  function fallbackCopy() {
    const el = document.createElement('textarea');
    el.value = SLA_TEXT;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.focus();
    el.select();
    try {
      document.execCommand('copy');
      setSlaCopied(true);
      setTimeout(() => setSlaCopied(false), 2500);
    } catch {
      // silently fail — clipboard unavailable in this context
    } finally {
      document.body.removeChild(el);
    }
  }

  function handleCopySla() {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(SLA_TEXT).then(() => {
        setSlaCopied(true);
        setTimeout(() => setSlaCopied(false), 2500);
      }).catch(() => fallbackCopy());
    } else {
      fallbackCopy();
    }
  }

  return (
    <div className="space-y-6">

      {/* ── Client Support & SLA ── */}
      <div className="rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}>
        <button
          className="w-full flex items-center justify-between px-4 py-3 text-left"
          onClick={() => setShowSla((v) => !v)}>
          <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            📄 Client Support &amp; SLA
          </span>
          <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {showSla ? '▲ collapse' : '▼ expand'}
          </span>
        </button>

        {showSla && (
          <div className="px-4 pb-4 border-t" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
            <div className="flex items-center justify-between mt-3 mb-2">
              <p className="text-[11px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
                View-only reference. Copy to clipboard to share with a prospect or client.
              </p>
              <button
                onClick={handleCopySla}
                className="ml-4 shrink-0 px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all"
                style={{ background: slaCopied ? 'hsl(var(--portal-status-green))' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
                {slaCopied ? '✓ Copied!' : 'Copy to Clipboard'}
              </button>
            </div>
            <pre
              className="text-[11px] font-mono leading-relaxed rounded p-3 overflow-x-auto whitespace-pre-wrap"
              style={{ background: 'hsl(var(--muted) / 0.5)', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--primary) / 0.1)' }}>
              {SLA_TEXT}
            </pre>
          </div>
        )}
      </div>

      {/* ── Passcode Reset Panel ── */}
      <div className="rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}>
        <button
          className="w-full flex items-center justify-between px-4 py-3 text-left"
          onClick={() => setShowResetPanel((v) => !v)}>
          
          <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            🔑 Passcode Reset Tool
          </span>
          <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {showResetPanel ? '▲ collapse' : '▼ expand'}
          </span>
        </button>

        {showResetPanel &&
        <div className="px-4 pb-4 space-y-3 border-t" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
            <p className="text-[11px] mt-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Reset a user's passcode without requiring their current one. Cannot reset Admin or System accounts.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
              <div>
                <label className="text-[10px] tracking-[0.2em] uppercase font-mono block mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Select User
                </label>
                <select
                value={resetUserId}
                onChange={(e) => setResetUserId(e.target.value)}
                className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent"
                style={{ borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}>
                
                  <option value="">— choose user —</option>
                  {users.map((u) =>
                <option key={u.id} value={String(u.id)}>
                      {u.username.toLowerCase()} ({ROLE_LABELS[u.role] ?? u.role})
                    </option>
                )}
                </select>
              </div>

              <div>
                <label className="text-[10px] tracking-[0.2em] uppercase font-mono block mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  New Passcode
                </label>
                <input
                type="text"
                value={resetPasscode}
                onChange={(e) => setResetPasscode(e.target.value)}
                placeholder="min 4 characters"
                className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent"
                style={{ borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary))';e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';}}
                onBlur={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.3)';e.currentTarget.style.boxShadow = 'none';}} />
              
              </div>

              <div className="flex items-end">
                <button
                onClick={handleResetPasscode}
                disabled={resetting}
                className="w-full px-4 py-2 rounded text-xs font-bold tracking-wider transition-all"
                style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: resetting ? 0.6 : 1 }}>
                
                  {resetting ? 'Resetting…' : 'Reset Passcode'}
                </button>
              </div>
            </div>

            {resetErr && <p className="text-xs font-mono mt-1" style={{ color: 'hsl(var(--destructive))' }}>{resetErr}</p>}
            {resetMsg && <p className="text-xs font-mono mt-1" style={{ color: 'hsl(var(--portal-status-green))' }}>✓ {resetMsg}</p>}
          </div>
        }
      </div>

      {/* ── Issue Log ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-4">
            <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              📋 Support Issue Log
            </span>
            <div className="flex items-center gap-2 text-[10px] font-mono">
              <span style={{ color: issueStatusColor('open') }}>● {openCount} Open</span>
              <span style={{ color: issueStatusColor('in_progress') }}>● {inProgCount} In Progress</span>
              <span style={{ color: issueStatusColor('resolved') }}>● {resolvedCount} Resolved</span>
            </div>
          </div>
          <button
            onClick={() => setShowLogForm((v) => !v)}
            className="px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            
            + Log Issue
          </button>
        </div>

        {/* New issue form */}
        {showLogForm &&
        <div className="mb-4 p-4 rounded border space-y-3" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="text-[10px] tracking-[0.2em] uppercase font-mono block mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Issue Description *
                </label>
                <textarea
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                rows={3}
                placeholder="Describe the client's issue…"
                className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent resize-none"
                style={{ borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary))';e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';}}
                onBlur={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.3)';e.currentTarget.style.boxShadow = 'none';}} />
              
              </div>
              <div>
                <label className="text-[10px] tracking-[0.2em] uppercase font-mono block mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Client / Tenant Name
                </label>
                <input
                type="text"
                value={newTenant}
                onChange={(e) => setNewTenant(e.target.value)}
                placeholder="optional"
                className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent"
                style={{ borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                onFocus={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary))';e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';}}
                onBlur={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.3)';e.currentTarget.style.boxShadow = 'none';}} />
              
              </div>
            </div>
            {logErr && <p className="text-xs font-mono" style={{ color: 'hsl(var(--destructive))' }}>{logErr}</p>}
            <div className="flex gap-2">
              <button
              onClick={handleLogIssue}
              disabled={logSaving}
              className="px-4 py-2 rounded text-xs font-bold tracking-wider transition-all"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: logSaving ? 0.6 : 1 }}>
              
                {logSaving ? 'Saving…' : 'Save Issue'}
              </button>
              <button
              onClick={() => {setShowLogForm(false);setNewDesc('');setNewTenant('');setLogErr('');}}
              className="px-4 py-2 rounded text-xs font-bold tracking-wider transition-all"
              style={{ background: 'transparent', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
              
                Cancel
              </button>
            </div>
          </div>
        }

        {/* Issue table */}
        {loadingIssues ?
        <p className="text-xs font-mono py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p> :
        issues.length === 0 ?
        <p className="text-xs font-mono py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>No issues logged yet.</p> :

        <div className="overflow-x-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.12)' }}>
            <table className="w-full text-xs font-mono border-collapse">
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.08)' }}>
                  {['#', 'Date', 'Reported By', 'Client', 'Description', 'Status', 'Actions'].map((h) =>
                <th key={h} className="px-3 py-2 text-left font-bold tracking-wider border-b border-r last:border-r-0"
                style={{ borderColor: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--muted-foreground))' }}>
                      {h}
                    </th>
                )}
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) =>
              <React.Fragment key={issue.id}>
                    <tr
                  className="cursor-pointer transition-colors"
                  style={{ background: expandedId === issue.id ? 'hsl(var(--primary) / 0.05)' : 'transparent' }}
                  onClick={() => setExpandedId(expandedId === issue.id ? null : issue.id)}>
                  
                      <td className="px-3 py-2 border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                        {issue.id}
                      </td>
                      <td className="px-3 py-2 border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                        {new Date(issue.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-2 border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                        {issue.reported_by}
                      </td>
                      <td className="px-3 py-2 border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                        {issue.tenant_name || '—'}
                      </td>
                      <td className="px-3 py-2 border-b border-r max-w-xs" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                        <span className="line-clamp-1">{issue.description}</span>
                      </td>
                      <td className="px-3 py-2 border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: issueStatusColor(issue.status) }}>
                        {ISSUE_STATUS_LABELS[issue.status] ?? issue.status}
                      </td>
                      <td className="px-3 py-2 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                        <span className="text-[10px]" style={{ color: 'hsl(var(--primary))' }}>
                          {expandedId === issue.id ? '▲ collapse' : '▼ details'}
                        </span>
                      </td>
                    </tr>

                    {expandedId === issue.id &&
                <tr>
                        <td colSpan={7} className="px-4 py-3 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', background: 'hsl(var(--primary) / 0.03)' }}>
                          <div className="space-y-3">
                            <div>
                              <p className="text-[10px] tracking-[0.2em] uppercase font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Full Description</p>
                              <p style={{ color: 'hsl(var(--foreground))' }}>{issue.description}</p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div>
                                <label className="text-[10px] tracking-[0.2em] uppercase font-mono block mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                  Resolution / Notes
                                </label>
                                <textarea
                            rows={3}
                            value={editResolution[issue.id] ?? issue.resolution ?? ''}
                            onChange={(e) => setEditResolution((prev) => ({ ...prev, [issue.id]: e.target.value }))}
                            placeholder="Add resolution notes…"
                            className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent resize-none"
                            style={{ borderColor: 'hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                            onFocus={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary))';e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';}}
                            onBlur={(e) => {e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.3)';e.currentTarget.style.boxShadow = 'none';}} />
                          
                              </div>
                              <div>
                                <label className="text-[10px] tracking-[0.2em] uppercase font-mono block mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
                                  Update Status
                                </label>
                                <div className="flex flex-col gap-2">
                                  {Object.entries(ISSUE_STATUS_LABELS).map(([val, label]) =>
                            <button
                              key={val}
                              onClick={() => handleUpdateIssue(issue, val)}
                              disabled={savingId === issue.id || issue.status === val}
                              className="px-3 py-1.5 rounded text-xs font-bold tracking-wider text-left transition-all"
                              style={{
                                background: issue.status === val ? issueStatusColor(val) : 'transparent',
                                color: issue.status === val ? 'hsl(var(--primary-foreground))' : issueStatusColor(val),
                                border: `1px solid ${issueStatusColor(val)}`,
                                opacity: savingId === issue.id ? 0.6 : 1
                              }}>
                              
                                      {issue.status === val ? `● ${label} (current)` : `→ Mark ${label}`}
                                    </button>
                            )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                }
                  </React.Fragment>
              )}
              </tbody>
            </table>
          </div>
        }
      </div>

    </div>);

}

// ── Main Admin Page ────────────────────────────────────────────────────────────
export default function AdminPage() {
  // Persist planner identity and active tab in sessionStorage so navigating
  // away (← Portal) and back doesn't force a re-login or reset the tab.
  // IMPORTANT: role defaults to null (not 'admin') so a missing/stale session
  // always shows the login gate rather than silently granting admin access.
  const [planner, setPlanner] = useState<string | null>(() => {
    const portalRole = (sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase();
    const portalUser = (sessionStorage.getItem('lst_portal_user') ?? '').toLowerCase();

    if (['owner', 'system', 'admin'].includes(portalRole) && portalUser) {
      // Active portal session — always overwrite cached admin role with the
      // live portal role so a stale 'admin' entry never hides System Status
      // from an owner session.
      sessionStorage.setItem(ADMIN_SESSION_KEY, portalUser);
      sessionStorage.setItem(ADMIN_ROLE_SESSION_KEY, portalRole);
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      localStorage.removeItem(ADMIN_TOKEN_KEY);
      return portalUser;
    }

    // No active portal session — wipe any stale cached role so the PinGate
    // always issues a fresh role from the auth endpoint. Without this, a
    // previous 'admin' entry survives and hides System Status permanently.
    sessionStorage.removeItem(ADMIN_ROLE_SESSION_KEY);
    sessionStorage.removeItem(ADMIN_SESSION_KEY);

    return null;
  });
  const [adminRole, setAdminRole] = useState<string>(() => {
    const portalRole = (sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase();
    if (['owner', 'system', 'admin'].includes(portalRole)) return portalRole;
    // No portal session — role will be set by PinGate handleUnlock.
    return '';
  });
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<AdminTab>(() => {
    const qTab = searchParams.get('tab') as AdminTab | null;
    const validTabs: AdminTab[] = ['records', 'users', 'audit', 'system-status', 'import', 'support', 'instructions', 'tenants', 'kpi-data', 'product-lines'];
    if (qTab && validTabs.includes(qTab)) return qTab;
    return (sessionStorage.getItem(ADMIN_TAB_KEY) as AdminTab) ?? 'records';
  });

  function handleUnlock(username: string, role: string, token: string) {
    sessionStorage.setItem(ADMIN_SESSION_KEY, username.toLowerCase());
    sessionStorage.setItem(ADMIN_ROLE_SESSION_KEY, role);
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    setPlanner(username.toLowerCase());
    setAdminRole(role);
  }

  function handleTabChange(t: AdminTab) {
    sessionStorage.setItem(ADMIN_TAB_KEY, t);
    setTab(t);
  }

  const [sysStatusUnlocked, setSysStatusUnlocked] = useState(
    () => adminRole === 'owner' || sessionStorage.getItem(SYS_STATUS_SESSION_KEY) === '1'
  );

  if (!planner || !adminRole) return <PinGate onUnlock={handleUnlock} />;

  // Redirect away from tabs the current role cannot see
  const ownerOnly: AdminTab[]            = ['system-status'];
  const ownerSystemAdminOnly: AdminTab[] = ['tenants', 'product-lines'];
  const effectiveTab: AdminTab =
    (adminRole !== 'owner' && ownerOnly.includes(tab)) ||
    (!['owner', 'system', 'admin'].includes(adminRole) && ownerSystemAdminOnly.includes(tab))
      ? 'records'
      : tab;

  const TAB_META = Object.fromEntries(
    admin.tabs.map((t) => [t.id, { icon: t.icon, label: t.label }])
  ) as Record<AdminTab, {icon: string;label: string;}>;

  const visibleTabs = (Object.entries(TAB_META) as [AdminTab, {icon: string;label: string;}][]).filter(([id]) => {
    if (id === 'system-status') return adminRole === 'owner';
    if (ownerSystemAdminOnly.includes(id as AdminTab)) return ['owner', 'system', 'admin'].includes(adminRole);
    return true;
  });
  // activeTab removed — use TAB_META[effectiveTab] directly

  return (
    <>
      <Helmet>
        <title>Admin Panel — ShopTrack 360</title>
        <meta name="description" content="ShopTrack 360 admin panel — manage users and access records." />
        <link rel="canonical" href="/admin" />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
        {/* Top bar */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}>
          
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150 whitespace-nowrap"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
              onMouseEnter={(e) => {(e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted))';(e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--primary) / 0.4)';}}
              onMouseLeave={(e) => {(e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted) / 0.5)';(e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--border))';}}>← Workspace


            </a>
            <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>|</span>
            <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              ⚙ <span>{admin.pageTitle}</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              👤 <span className="font-semibold" style={{ color: 'hsl(var(--primary))' }}>{planner}</span>
            </span>
            <span style={{ color: 'hsl(var(--primary) / 0.2)' }}>|</span>
            <span className="text-xs font-bold tracking-widest uppercase font-mono"><span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span> <span style={{ color: 'hsl(var(--accent))' }}>360</span></span>
          </div>
        </div>

        {/* Tab bar */}
        <div
          className="flex items-center gap-1 px-4 py-2 border-b overflow-x-auto"
          style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}>
          
          {visibleTabs.map(([id, meta]) =>
          <button
            key={id}
            onClick={() => handleTabChange(id)}
            className="px-4 py-2 rounded text-xs font-bold tracking-wider whitespace-nowrap transition-all"
            style={{
              background: effectiveTab === id ? 'hsl(var(--primary))' : 'transparent',
              color: effectiveTab === id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border: effectiveTab === id ? 'none' : '1px solid hsl(var(--primary) / 0.2)'
            }}>
            
              {meta.icon} {meta.label}
            </button>
          )}
        </div>

        {/* Tab content */}
        <div className="flex-1 p-4 md:p-6 overflow-auto">
          <div className="max-w-6xl mx-auto">
            {/* Section header */}
            <div className="flex items-center gap-2 mb-5">
              <span className="text-lg">{TAB_META[effectiveTab].icon}</span>
              <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                {TAB_META[effectiveTab].label}
              </h1>
              <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            </div>

            {effectiveTab === 'records' && <RecordsTab />}
            {effectiveTab === 'users' && <UsersTab adminRole={adminRole} />}
            {effectiveTab === 'audit' && <AuditLogTab />}
            {effectiveTab === 'import' && <ImportTab />}
            {effectiveTab === 'support' && <SupportTab />}
            {effectiveTab === 'instructions' && <InstructionsTab adminRole={adminRole} />}
            {effectiveTab === 'tenants' && <TenantsAdminTab adminRole={adminRole} />}
            {effectiveTab === 'kpi-data' && <KpiDataTab adminRole={adminRole} />}
            {effectiveTab === 'product-lines' && <ProductLinesPanel />}

            {effectiveTab === 'system-status' && (
            sysStatusUnlocked ?
            <SystemStatusTab /> :
            <SystemStatusGate onUnlock={() => setSysStatusUnlocked(true)} />)
            }
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{admin.footerNote}</span>
          </span>
        </div>
      </div>
    </>);

}