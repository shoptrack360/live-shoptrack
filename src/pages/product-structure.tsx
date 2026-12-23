/**
 * ProductStructurePage — shared component for TF and QD product structure pages.
 * Rendered by /planning/tf-product-structure and /planning/qd-product-structure.
 *
 * Tabs:
 *   1. S/N Assignment  — pick S/N from registry, assign to this product line
 *   2. Task Rev Control — view tasks for a selected S/N, update rev with effectivity
 *   3. Records          — immutable baseline + rev-change log
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';

const SESSION_KEY = 'lst_planning_planner';

// ── Types ──────────────────────────────────────────────────────────────────────
interface PsRow {
  id: number;
  productLine: string;
  aircraftNumber: string;
  model: string | null;
  baselinedAt: string | null;
  baselinedBy: string | null;
  taskCount: number;
  status: string;
  createdAt: string;
}

interface AircraftOption {
  id: number;
  serialNumber: string;
  model: string | null;
  productLine: string | null;
}

interface TaskPlanRow {
  id: number;
  taskNumber: string;
  revLevel: string | null;
  masterRevLevel: string | null;
  team: string | null;
  plannedHours: string;
  productLine: string | null;
}

interface PsRecord {
  id: number;
  eventType: string;
  productLine: string | null;
  aircraftNumber: string | null;
  taskNumber: string | null;
  fromRev: string | null;
  toRev: string | null;
  effectiveSn: string | null;
  taskCount: number | null;
  performedBy: string | null;
  notes: string | null;
  createdAt: string;
}

// ── Shared style helpers ───────────────────────────────────────────────────────
const fieldClass = 'w-full rounded border px-3 py-2 text-xs outline-none transition-all';
const inputStyle = (): React.CSSProperties => ({
  background: 'hsl(var(--background))',
  borderColor: 'hsl(var(--primary) / 0.3)',
  color: 'hsl(var(--foreground))',
});

function PrimaryBtn({ onClick, disabled, children }: { onClick?: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="px-4 py-2 rounded text-xs font-semibold transition-all"
      style={{ background: disabled ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: disabled ? 'not-allowed' : 'pointer' }}>
      {children}
    </button>
  );
}

function GhostBtn({ onClick, disabled, children, danger }: { onClick?: () => void; disabled?: boolean; children: React.ReactNode; danger?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="px-3 py-1.5 rounded text-xs font-semibold transition-all"
      style={{ background: danger ? 'hsl(var(--destructive) / 0.08)' : 'hsl(var(--primary) / 0.08)', color: danger ? 'hsl(var(--destructive))' : 'hsl(var(--primary))', border: `1px solid ${danger ? 'hsl(var(--destructive) / 0.3)' : 'hsl(var(--primary) / 0.25)'}`, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 }}>
      {children}
    </button>
  );
}

// ── Login Gate ─────────────────────────────────────────────────────────────────
function LoginGate({ onAuth }: { onAuth: (user: string) => void }) {
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit() {
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/admin/planner-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: pass }),
      });
      const data = await res.json();
      if (!res.ok) { setErr(data.error || 'Invalid passcode'); setLoading(false); return; }
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user: data.user, token: data.token }));
      onAuth(data.user);
    } catch { setErr('Connection error'); }
    setLoading(false);
  }

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        className="w-full max-w-sm rounded-xl border p-8 shadow-xl"
        style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.25)' }}>
        <div className="flex items-center gap-2 mb-6">
          <div className="w-8 h-8 rounded flex items-center justify-center text-sm font-bold" style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>PS</div>
          <div>
            <p className="text-[10px] font-mono tracking-widest">
              <span style={{ color: 'hsl(var(--primary))' }}>SHOPTRACK</span>{' '}
              <span style={{ color: 'hsl(var(--accent))' }}>360</span>
            </p>
            <p className="text-base font-semibold" style={{ color: 'hsl(var(--foreground))' }}>Product Structure</p>
          </div>
        </div>
        <p className="text-xs mb-1 font-semibold" style={{ color: 'hsl(var(--primary))' }}>Planner Passcode</p>
        <input type="password" value={pass} onChange={e => setPass(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          placeholder="Enter passcode" className={fieldClass + ' mb-3'} style={{ ...inputStyle(), padding: '10px 12px' }} />
        {err && <p className="text-xs mb-3 px-3 py-1.5 rounded" style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleSubmit} disabled={loading}>{loading ? 'Verifying…' : 'Enter Module'}</PrimaryBtn>
        <button onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }} className="mt-4 text-xs block" style={{ color: 'hsl(var(--muted-foreground))' }}>← Workspace</button>
      </motion.div>
    </div>
  );
}

// ── How-To Accordion ─────────────────────────────────────────────────────────────
function HowToAccordion({ accentColor, productLine }: { accentColor: string; productLine: string }) {
  const [open, setOpen] = useState(false);
  const accentVar = `hsl(var(${accentColor}))`;

  const steps: { label: string; detail: string }[] = [
    {
      label: 'What is a Product Structure?',
      detail: `A Product Structure is the master engineering baseline for a product line (${productLine}). It defines every task that must be performed on each aircraft in the program — including planned hours, productivity targets, and team assignments. It is the foundation for all KPI comparisons between planned and actual performance.`,
    },
    {
      label: 'Step 1 — Prerequisite: import template tasks',
      detail: `Before assigning any S/N, the ${productLine} template tasks must already be loaded via Admin → Import → Task Planning (Mode 5). Import rows with a blank aircraftNumber — these become the baseline template. Without template tasks, the Baseline operation has nothing to stamp.`,
    },
    {
      label: 'Step 2 — Assign an aircraft S/N',
      detail: `Select an aircraft serial number from the "Pick from registry" dropdown. Only S/Ns already registered in the Aircraft Registry appear here. Click "+ Assign S/N" to link that aircraft to the ${productLine} product structure. Status will show PENDING until you run Baseline.`,
    },
    {
      label: 'Step 3 — Run Baseline',
      detail: `Click the Baseline button on the assigned S/N row. This stamps all ${productLine} template tasks to that aircraft, copying planned hours, targets, and team assignments. Status changes to BASELINED and the task count is recorded. Baselining is a write-once operation — it cannot be undone from this page.`,
    },
    {
      label: 'Step 4 — Verify in PS Records',
      detail: 'Switch to the PS Records tab to confirm the baseline event was logged. Each entry records: event type, S/N, task count, who performed it, and timestamp. This log is immutable — it cannot be edited or deleted.',
    },
    {
      label: 'Updating planned hours or targets later',
      detail: 'To update planned hours or targets for a task, re-import the baseline via Admin → Import with the corrected values, then re-run Baseline for the affected aircraft. Only planning fields are updated — live timesheet data (actual hours, QA status, rework) is never overwritten.',
    },
    {
      label: 'Removing an S/N assignment',
      detail: 'Click Remove on any row to unlink that S/N from the product structure. This does NOT delete task planning rows or timesheet data for that aircraft — it only removes the product structure association. The removal is logged to PS Records.',
    },
  ];

  return (
    <div className="mb-5 rounded border overflow-hidden" style={{ borderColor: `hsl(var(${accentColor}) / 0.25)` }}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-2.5 text-left transition-colors"
        style={{
          background: open ? `hsl(var(${accentColor}) / 0.08)` : `hsl(var(${accentColor}) / 0.04)`,
          color: accentVar,
        }}
      >
        <span className="text-xs font-semibold tracking-wide">How-To: S/N Assignment &amp; Baseline Process</span>
        <span className="text-xs ml-2" style={{ color: 'hsl(var(--muted-foreground))' }}>{open ? '▲ Hide' : '▼ Show'}</span>
      </button>
      {open && (
        <div className="divide-y" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, background: 'hsl(var(--card))' }}>
          {steps.map((s, i) => (
            <div key={i} className="px-4 py-3">
              <p className="text-[11px] font-semibold mb-1" style={{ color: accentVar }}>{s.label}</p>
              <p className="text-xs leading-relaxed" style={{ color: 'hsl(var(--muted-foreground))' }}>{s.detail}</p>
            </div>
          ))}
          <div className="px-4 py-2.5" style={{ background: `hsl(var(${accentColor}) / 0.04)` }}>
            <p className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
              The product structure is the engineering baseline for all productivity KPIs. It must be imported and assigned before the KPI dashboard can show meaningful planned vs. actual comparisons.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────
interface Props {
  productLine: 'TF-200' | 'QD-400';
  pageTitle: string;
  accentColor: string; // CSS var name e.g. '--primary'
}

export default function ProductStructurePage({ productLine, pageTitle, accentColor }: Props) {
  const navigate = useNavigate();

  // Superuser bypass: owner/system/admin skip the planner passcode gate entirely.
  const portalRoleInit = typeof window !== 'undefined'
    ? (sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase()
    : '';
  const portalUserInit = typeof window !== 'undefined'
    ? (sessionStorage.getItem('lst_portal_user') ?? '').toLowerCase()
    : '';
  const isSuperuserInit = ['owner', 'system', 'admin'].includes(portalRoleInit) && !!portalUserInit;

  const [authed, setAuthed] = useState(isSuperuserInit);
  const [user, setUser] = useState(isSuperuserInit ? portalUserInit : '');
  const [tab, setTab] = useState<'assign' | 'revcontrol' | 'records'>('assign');

  // S/N Assignment state
  const [psRows, setPsRows] = useState<PsRow[]>([]);
  const [aircraftOptions, setAircraftOptions] = useState<AircraftOption[]>([]);
  const [selectedSn, setSelectedSn] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);
  const [assignErr, setAssignErr] = useState('');
  const [assignMsg, setAssignMsg] = useState('');
  const [baselineLoading, setBaselineLoading] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState<number | null>(null);

  // Rev Control state
  const [rcSn, setRcSn] = useState('');
  const [rcTasks, setRcTasks] = useState<TaskPlanRow[]>([]);
  const [rcLoading, setRcLoading] = useState(false);
  const [rcErr, setRcErr] = useState('');
  const [revForm, setRevForm] = useState<{ taskNumber: string; fromRev: string } | null>(null);
  const [toRev, setToRev] = useState('');
  const [effectiveSn, setEffectiveSn] = useState('');
  const [revNotes, setRevNotes] = useState('');
  const [revLoading, setRevLoading] = useState(false);
  const [revMsg, setRevMsg] = useState('');

  // Records state
  const [records, setRecords] = useState<PsRecord[]>([]);
  const [recLoading, setRecLoading] = useState(false);

  // ── Auth check ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (stored) {
      try { const p = JSON.parse(stored); setAuthed(true); setUser(p.user || ''); } catch { /* ignore */ }
    }
  }, []);

  function getToken(): string {
    const stored = sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY) ?? '';
    try { return JSON.parse(stored)?.token ?? ''; } catch { return ''; }
  }

  function planFetch(url: string, opts: RequestInit = {}) {
    return fetch(url, { ...opts, headers: { ...(opts.headers as Record<string, string> || {}), 'X-Portal-Token': getToken(), 'Content-Type': 'application/json' } });
  }

  // ── Load PS rows + aircraft options ────────────────────────────────────────
  const loadPs = useCallback(async () => {
    const [psRes, acRes] = await Promise.all([
      planFetch(`/api/planning/product-structure?productLine=${encodeURIComponent(productLine)}`),
      planFetch('/api/admin/aircraft'),
    ]);
    if (psRes.ok) setPsRows(await psRes.json());
    if (acRes.ok) {
      const all: AircraftOption[] = await acRes.json();
      setAircraftOptions(all.filter(a => !a.productLine || a.productLine === productLine));
    }
  }, [productLine]);

  useEffect(() => { if (authed) loadPs(); }, [authed, loadPs]);

  // ── Assign S/N ─────────────────────────────────────────────────────────────
  async function handleAssign() {
    if (!selectedSn) { setAssignErr('Select an S/N'); return; }
    setAssignLoading(true); setAssignErr(''); setAssignMsg('');
    const ac = aircraftOptions.find(a => a.serialNumber === selectedSn);
    const res = await planFetch('/api/planning/product-structure', {
      method: 'POST',
      body: JSON.stringify({ productLine, aircraftNumber: selectedSn, model: ac?.model || null }),
    });
    const data = await res.json();
    if (!res.ok) { setAssignErr(data.error || 'Failed'); }
    else { setAssignMsg(`S/N ${selectedSn} assigned to ${productLine}`); setSelectedSn(''); loadPs(); }
    setAssignLoading(false);
  }

  // ── Baseline ───────────────────────────────────────────────────────────────
  async function handleBaseline(aircraftNumber: string) {
    setBaselineLoading(aircraftNumber); setAssignErr(''); setAssignMsg('');
    const res = await planFetch('/api/planning/product-structure/baseline', {
      method: 'POST',
      body: JSON.stringify({ productLine, aircraftNumber, performedBy: user }),
    });
    const data = await res.json();
    if (!res.ok) setAssignErr(data.error || 'Baseline failed');
    else { setAssignMsg(`Baselined ${data.inserted} tasks to S/N ${aircraftNumber}`); loadPs(); }
    setBaselineLoading(null);
  }

  // ── Delete PS assignment ───────────────────────────────────────────────────
  async function handleDeletePs(id: number, aircraftNumber: string) {
    if (!confirm(`Remove S/N ${aircraftNumber} from ${productLine} product structure? Task planning rows are NOT deleted.`)) return;
    setDeleteLoading(id);
    const res = await planFetch(`/api/planning/product-structure/${id}`, { method: 'DELETE' });
    if (res.ok) { loadPs(); setAssignMsg(`Removed ${aircraftNumber}`); }
    else { const d = await res.json(); setAssignErr(d.error || 'Delete failed'); }
    setDeleteLoading(null);
  }

  // ── Load tasks for Rev Control ─────────────────────────────────────────────
  async function loadRcTasks(sn: string) {
    if (!sn) { setRcTasks([]); return; }
    setRcLoading(true); setRcErr('');
    const res = await planFetch(`/api/admin/registry/task-planning?aircraftNumber=${encodeURIComponent(sn)}`);
    if (res.ok) {
      const all: TaskPlanRow[] = await res.json();
      setRcTasks(all.filter(t => t.productLine === productLine || !t.productLine));
    } else setRcErr('Failed to load tasks');
    setRcLoading(false);
  }

  // ── Submit Rev Update ──────────────────────────────────────────────────────
  async function handleRevUpdate() {
    if (!revForm || !toRev || !effectiveSn) { setRevMsg('Fill in new Rev and effective S/N'); return; }
    setRevLoading(true); setRevMsg('');
    const res = await planFetch('/api/planning/product-structure/rev-update', {
      method: 'POST',
      body: JSON.stringify({
        productLine,
        taskNumber: revForm.taskNumber,
        fromRev: revForm.fromRev,
        toRev,
        effectiveSn,
        performedBy: user,
        notes: revNotes,
      }),
    });
    const data = await res.json();
    if (!res.ok) setRevMsg(data.error || 'Rev update failed');
    else {
      setRevMsg(`Rev updated: ${revForm.taskNumber} → ${toRev} effective S/N ${effectiveSn} (${data.updated} rows)`);
      setRevForm(null); setToRev(''); setEffectiveSn(''); setRevNotes('');
      loadRcTasks(rcSn);
    }
    setRevLoading(false);
  }

  // ── Load Records ───────────────────────────────────────────────────────────
  async function loadRecords() {
    setRecLoading(true);
    const res = await planFetch(`/api/planning/ps-records?productLine=${encodeURIComponent(productLine)}`);
    if (res.ok) setRecords(await res.json());
    setRecLoading(false);
  }

  useEffect(() => { if (authed && tab === 'records') loadRecords(); }, [authed, tab]);

  if (!authed) return <LoginGate onAuth={u => { setAuthed(true); setUser(u); }} />;

  const accentVar = `hsl(var(${accentColor}))`;
  const tabs: { id: 'assign' | 'revcontrol' | 'records'; label: string }[] = [
    { id: 'assign', label: 'S/N Assignment' },
    { id: 'revcontrol', label: 'Rev Control' },
    { id: 'records', label: 'PS Records' },
  ];

  // S/Ns already assigned
  const assignedSns = new Set(psRows.map(r => r.aircraftNumber));
  const availableOptions = aircraftOptions.filter(a => !assignedSns.has(a.serialNumber));

  return (
    <>
      <Helmet>
        <title>{pageTitle} — ShopTrack 360</title>
        <meta name="description" content={`${productLine} Product Structure management — S/N assignment, Rev control, baseline records`} />
      </Helmet>
      <div className="min-h-screen" style={{ background: 'hsl(var(--background))' }}>
        {/* Header */}
        <div className="border-b px-6 py-4 flex items-center justify-between" style={{ borderColor: `hsl(var(${accentColor}) / 0.2)`, background: `hsl(var(${accentColor}) / 0.04)` }}>
          <div>
            <p className="text-[10px] font-mono tracking-widest mb-0.5" style={{ color: accentVar }}>
              <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
              <span style={{ color: 'hsl(var(--accent))' }}>360</span>
              {' · PRODUCT STRUCTURE'}
            </p>
            <h1 className="text-2xl font-bold" style={{ color: 'hsl(var(--foreground))' }}>{pageTitle}</h1>
            <p className="text-xs font-mono mt-0.5" style={{ color: accentVar }}>{user}</p>
          </div>
          <button onClick={() => navigate('/planning')} className="text-xs font-semibold px-3 py-1.5 rounded border transition-all"
            style={{ borderColor: `hsl(var(${accentColor}) / 0.3)`, color: accentVar, background: 'transparent' }}>
            ← Planning
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b px-6" style={{ borderColor: `hsl(var(${accentColor}) / 0.15)` }}>
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className="px-4 py-3 text-xs font-semibold border-b-2 transition-all mr-1"
              style={{
                borderBottomColor: tab === t.id ? accentVar : 'transparent',
                color: tab === t.id ? accentVar : 'hsl(var(--muted-foreground))',
              }}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="px-6 py-6 max-w-5xl">

          {/* ── Tab 1: S/N Assignment ── */}
          {tab === 'assign' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
              <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Assign aircraft serial numbers from the registry to the <strong>{productLine}</strong> product structure.
                After assigning, run <strong>Baseline</strong> to stamp all {productLine} template tasks to that S/N.
              </p>

              {/* ── How-to dropdown ── */}
              <HowToAccordion accentColor={accentColor} productLine={productLine} />

              {/* Assign form */}
              <div className="rounded border p-4 mb-5" style={{ borderColor: `hsl(var(${accentColor}) / 0.2)`, background: `hsl(var(${accentColor}) / 0.04)` }}>
                <p className="text-xs font-bold mb-3" style={{ color: accentVar }}>Assign S/N to {productLine}</p>
                <div className="flex gap-3 items-end flex-wrap">
                  <div className="flex-1 min-w-[200px]">
                    <p className="text-[10px] font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Select Aircraft S/N</p>
                    <select value={selectedSn} onChange={e => setSelectedSn(e.target.value)}
                      className={fieldClass} style={inputStyle()}>
                      <option value="">— Pick from registry —</option>
                      {availableOptions.map(a => (
                        <option key={a.id} value={a.serialNumber}>{a.serialNumber}{a.model ? ` · ${a.model}` : ''}</option>
                      ))}
                    </select>
                  </div>
                  <PrimaryBtn onClick={handleAssign} disabled={assignLoading || !selectedSn}>
                    {assignLoading ? 'Assigning…' : '+ Assign S/N'}
                  </PrimaryBtn>
                </div>
                {assignErr && <p className="text-xs mt-2 px-3 py-1.5 rounded" style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))' }}>{assignErr}</p>}
                {assignMsg && <p className="text-xs mt-2 px-3 py-1.5 rounded" style={{ background: `hsl(var(${accentColor}) / 0.1)`, color: accentVar }}>{assignMsg}</p>}
              </div>

              {/* Assigned S/Ns table */}
              <p className="text-xs font-bold mb-2" style={{ color: accentVar }}>{psRows.length} S/N{psRows.length !== 1 ? 's' : ''} assigned to {productLine}</p>
              {psRows.length === 0 ? (
                <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No S/Ns assigned yet. Pick one above.</p>
              ) : (
                <div className="overflow-auto rounded border" style={{ borderColor: `hsl(var(${accentColor}) / 0.2)` }}>
                  <table className="text-xs w-full border-collapse" style={{ minWidth: '600px' }}>
                    <thead>
                      <tr style={{ background: `hsl(var(${accentColor}) / 0.1)`, color: accentVar }}>
                        {['Aircraft S/N', 'Model', 'Status', 'Tasks', 'Baselined At', 'Baselined By', 'Actions'].map(h => (
                          <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: `hsl(var(${accentColor}) / 0.15)` }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {psRows.map((r, i) => (
                        <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : `hsl(var(${accentColor}) / 0.03)` }}>
                          <td className="px-3 py-2 border-r border-b font-mono font-semibold" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--foreground))' }}>{r.aircraftNumber}</td>
                          <td className="px-3 py-2 border-r border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{r.model || '—'}</td>
                          <td className="px-3 py-2 border-r border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)` }}>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold" style={{
                              background: r.status === 'baselined' ? 'hsl(var(--portal-status-green) / 0.15)' : 'hsl(var(--portal-status-amber) / 0.15)',
                              color: r.status === 'baselined' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-amber))',
                            }}>{(r.status ?? '').toUpperCase()}</span>
                          </td>
                          <td className="px-3 py-2 border-r border-b font-mono text-center" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--foreground))' }}>{r.taskCount}</td>
                          <td className="px-3 py-2 border-r border-b font-mono text-[10px]" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>
                            {r.baselinedAt ? new Date(r.baselinedAt).toLocaleString() : '—'}
                          </td>
                          <td className="px-3 py-2 border-r border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{r.baselinedBy || '—'}</td>
                          <td className="px-3 py-2 border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)` }}>
                            <div className="flex gap-1.5">
                              {r.status !== 'baselined' && (
                                <GhostBtn onClick={() => handleBaseline(r.aircraftNumber)} disabled={baselineLoading === r.aircraftNumber}>
                                  {baselineLoading === r.aircraftNumber ? 'Baselining…' : '⚡ Baseline'}
                                </GhostBtn>
                              )}
                              <GhostBtn danger onClick={() => handleDeletePs(r.id, r.aircraftNumber)} disabled={deleteLoading === r.id}>
                                {deleteLoading === r.id ? '…' : 'Remove'}
                              </GhostBtn>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.div>
          )}

          {/* ── Tab 2: Rev Control ── */}
          {tab === 'revcontrol' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
              <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
                Select an S/N to view its task list. Click <strong>Update Rev</strong> on any task to record a new Rev level with S/N effectivity.
                The new Rev will apply to that S/N and all higher S/Ns in this product line.
              </p>

              {/* S/N picker */}
              <div className="flex gap-3 items-end mb-5 flex-wrap">
                <div className="min-w-[220px]">
                  <p className="text-[10px] font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Select S/N</p>
                  <select value={rcSn} onChange={e => { setRcSn(e.target.value); loadRcTasks(e.target.value); setRevForm(null); setRevMsg(''); }}
                    className={fieldClass} style={inputStyle()}>
                    <option value="">— Pick a baselined S/N —</option>
                    {psRows.filter(r => r.status === 'baselined').map(r => (
                      <option key={r.id} value={r.aircraftNumber}>{r.aircraftNumber}{r.model ? ` · ${r.model}` : ''}</option>
                    ))}
                  </select>
                </div>
                {rcSn && <GhostBtn onClick={() => loadRcTasks(rcSn)}>↻ Refresh</GhostBtn>}
              </div>

              {rcErr && <p className="text-xs mb-3" style={{ color: 'hsl(var(--destructive))' }}>{rcErr}</p>}

              {/* Rev update form */}
              {revForm && (
                <div className="rounded border p-4 mb-4" style={{ borderColor: `hsl(var(${accentColor}) / 0.3)`, background: `hsl(var(${accentColor}) / 0.05)` }}>
                  <p className="text-xs font-bold mb-3" style={{ color: accentVar }}>Update Rev — {revForm.taskNumber}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                    <div>
                      <p className="text-[10px] font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Current Rev</p>
                      <input value={revForm.fromRev} readOnly className={fieldClass} style={{ ...inputStyle(), opacity: 0.6 }} />
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>New Rev *</p>
                      <input value={toRev} onChange={e => setToRev(e.target.value)} placeholder="e.g. Rev B" className={fieldClass} style={inputStyle()} />
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Effective from S/N *</p>
                      <select value={effectiveSn} onChange={e => setEffectiveSn(e.target.value)} className={fieldClass} style={inputStyle()}>
                        <option value="">— Select S/N —</option>
                        {psRows.filter(r => r.status === 'baselined').map(r => (
                          <option key={r.id} value={r.aircraftNumber}>{r.aircraftNumber}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="mb-3">
                    <p className="text-[10px] font-semibold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Notes (optional)</p>
                    <input value={revNotes} onChange={e => setRevNotes(e.target.value)} placeholder="Engineering change reason…" className={fieldClass} style={inputStyle()} />
                  </div>
                  {revMsg && <p className="text-xs mb-3 px-3 py-1.5 rounded" style={{ background: `hsl(var(${accentColor}) / 0.1)`, color: accentVar }}>{revMsg}</p>}
                  <div className="flex gap-2">
                    <PrimaryBtn onClick={handleRevUpdate} disabled={revLoading}>{revLoading ? 'Updating…' : 'Apply Rev Update'}</PrimaryBtn>
                    <GhostBtn onClick={() => { setRevForm(null); setRevMsg(''); }}>Cancel</GhostBtn>
                  </div>
                </div>
              )}

              {revMsg && !revForm && <p className="text-xs mb-3 px-3 py-1.5 rounded" style={{ background: `hsl(var(${accentColor}) / 0.1)`, color: accentVar }}>{revMsg}</p>}

              {/* Task table */}
              {rcSn && (
                rcLoading ? <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading tasks…</p> :
                rcTasks.length === 0 ? <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No tasks found for S/N {rcSn}. Run Baseline first.</p> :
                <div className="overflow-auto rounded border" style={{ borderColor: `hsl(var(${accentColor}) / 0.2)` }}>
                  <p className="text-[10px] font-mono px-3 py-1.5 border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.15)`, color: 'hsl(var(--muted-foreground))' }}>
                    {rcTasks.length} tasks · S/N {rcSn}
                  </p>
                  <table className="text-xs w-full border-collapse" style={{ minWidth: '560px' }}>
                    <thead>
                      <tr style={{ background: `hsl(var(${accentColor}) / 0.1)`, color: accentVar }}>
                        {['Task #', 'Rev', 'Master Rev', 'Team', 'Planned Hrs', 'Action'].map(h => (
                          <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: `hsl(var(${accentColor}) / 0.15)` }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rcTasks.map((t, i) => {
                        const revLag = t.masterRevLevel && t.revLevel !== t.masterRevLevel;
                        return (
                          <tr key={t.id} style={{ background: i % 2 === 0 ? 'transparent' : `hsl(var(${accentColor}) / 0.03)` }}>
                            <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--foreground))' }}>{t.taskNumber}</td>
                            <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: revLag ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--foreground))' }}>
                              {t.revLevel || 'Rev A'}{revLag && ' ⚠'}
                            </td>
                            <td className="px-3 py-1.5 border-r border-b font-mono text-[10px]" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{t.masterRevLevel || '—'}</td>
                            <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{t.team || '—'}</td>
                            <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{t.plannedHours}</td>
                            <td className="px-3 py-1.5 border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)` }}>
                              <GhostBtn onClick={() => { setRevForm({ taskNumber: t.taskNumber, fromRev: t.revLevel || 'Rev A' }); setToRev(''); setEffectiveSn(rcSn); setRevNotes(''); setRevMsg(''); }}>
                                Update Rev
                              </GhostBtn>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {!rcSn && <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Select a baselined S/N above to view its task list.</p>}
            </motion.div>
          )}

          {/* ── Tab 3: PS Records ── */}
          {tab === 'records' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
              <div className="flex items-center justify-between mb-4">
                <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Immutable log of all baseline stamps, rev changes, and import snapshots for <strong>{productLine}</strong>.
                </p>
                <GhostBtn onClick={loadRecords}>↻ Refresh</GhostBtn>
              </div>
              {recLoading ? <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p> :
              records.length === 0 ? <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No records yet. Baseline an S/N to create the first entry.</p> :
              <div className="overflow-auto rounded border" style={{ borderColor: `hsl(var(${accentColor}) / 0.2)` }}>
                <table className="text-xs w-full border-collapse" style={{ minWidth: '700px' }}>
                  <thead>
                    <tr style={{ background: `hsl(var(${accentColor}) / 0.1)`, color: accentVar }}>
                      {['Date', 'Event', 'S/N', 'Task #', 'Rev Change', 'Eff. S/N', 'Tasks', 'By', 'Notes'].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: `hsl(var(${accentColor}) / 0.15)` }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((r, i) => (
                      <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : `hsl(var(${accentColor}) / 0.03)` }}>
                        <td className="px-3 py-1.5 border-r border-b font-mono text-[10px]" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>
                          {new Date(r.createdAt).toLocaleString()}
                        </td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)` }}>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold" style={{
                            background: r.eventType === 'baseline' ? `hsl(var(${accentColor}) / 0.15)` : r.eventType === 'rev_change' ? 'hsl(var(--portal-status-amber) / 0.15)' : 'hsl(var(--portal-status-purple) / 0.15)',
                            color: r.eventType === 'baseline' ? accentVar : r.eventType === 'rev_change' ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--portal-status-purple))',
                          }}>{(r.eventType ?? '').replace('_', ' ').toUpperCase()}</span>
                        </td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--foreground))' }}>{r.aircraftNumber || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--foreground))' }}>{r.taskNumber || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--portal-status-amber))' }}>
                          {r.fromRev && r.toRev ? `${r.fromRev} → ${r.toRev}` : r.toRev || '—'}
                        </td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{r.effectiveSn || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono text-center" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--foreground))' }}>{r.taskCount ?? '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{r.performedBy || '—'}</td>
                        <td className="px-3 py-1.5 border-b" style={{ borderColor: `hsl(var(${accentColor}) / 0.1)`, color: 'hsl(var(--muted-foreground))' }}>{r.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
            </motion.div>
          )}
        </div>
      </div>
    </>
  );
}
