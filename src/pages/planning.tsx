/**
 * /planning — Product Planning Module
 *
 * Tabs: Aircraft | Tasks | Work Orders | Records
 * Independent planner/admin login gate (lst_planning_planner).
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { planning } from 'virtual:content';

const SESSION_KEY = 'lst_planning_planner';

// ── Types ──────────────────────────────────────────────────────────────────────
interface AircraftRow        { id: number; serialNumber: string; model: string | null; description: string | null; active: boolean; productLine?: string | null; }
interface PlanningProductLine { name: string; targetAircraftInFlow: number; }
interface TaskRow       { id: number; taskNumber: string; revLevel: string; description: string | null; active: boolean; teams?: string; }
interface WorkOrderRow  { id: number; orderNumber: string; customerName: string | null; description: string | null; revLevel: string | null; active: boolean; }
interface HistoryRow    {
  id: number; entityType: string; entityId: number; entityRef: string;
  action: string; field: string | null; oldValue: string | null; newValue: string | null;
  changedBy: string | null; changedAt: string;
}

interface ToolingCertRow {
  id: number; toolId: string; toolName: string; description: string | null;
  certificationDate: string | null; expiryDate: string | null; certifiedBy: string | null; active: boolean;
}
interface EmployeeTrainingRow {
  id: number; trainingId: string; employeeName: string; badgeNumber: string;
  trainingType: string; taskNumber: string | null; mfgWo: string | null;
  completionDate: string | null; expiryDate: string | null; instructor: string | null; active: boolean;
}

type PlanTab = 'aircraft' | 'tasks' | 'workorders' | 'tooling' | 'training' | 'records';

// ── Shared styles ──────────────────────────────────────────────────────────────
const fieldClass = 'w-full px-3 py-2 rounded text-sm font-mono border outline-none transition-all bg-transparent';
const btnBase    = 'px-4 py-2 rounded text-xs font-bold tracking-wider transition-all';
const btnSmall   = 'px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all';

function inputStyle(): React.CSSProperties {
  return { borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))', background: 'hsl(var(--background) / 0.6)' };
}

// ── Shared buttons ─────────────────────────────────────────────────────────────
function PrimaryBtn({ onClick, children, disabled }: { onClick?: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className={btnBase}
      style={{ background: disabled ? 'hsl(var(--muted))' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.6 : 1 }}>
      {children}
    </button>
  );
}
function GhostBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={btnSmall}
      style={{ background: 'hsl(var(--muted) / 0.3)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      {children}
    </button>
  );
}

// ── Email / CSV Report Modal ───────────────────────────────────────────────────
function ReportModal({ tab, onClose }: { tab: string; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  async function handleDownload() {
    if (!email.trim()) { setErr('Enter an email address'); return; }
    setSending(true); setErr('');
    try {
      const res = await fetch('/api/admin/report', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tab, email }),
      });
      if (!res.ok) throw new Error('Report failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `ShopTrack-${tab}-report.csv`; a.click();
      URL.revokeObjectURL(url);
      setDone(true);
    } catch { setErr('Failed to generate report. Try again.'); }
    finally { setSending(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'hsl(var(--background) / 0.85)', backdropFilter: 'blur(4px)' }}>
      <div className="rounded-lg border p-6 w-full max-w-sm" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.3)' }}>
        <h3 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--primary))' }}>📧 Email Report</h3>
        <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Export the <strong style={{ color: 'hsl(var(--foreground))' }}>{tab}</strong> table as CSV and download.
        </p>
        {done ? (
          <div className="text-center py-4">
            <p className="text-sm font-semibold mb-3" style={{ color: 'hsl(var(--primary))' }}>✓ Report downloaded</p>
            <PrimaryBtn onClick={onClose}>Close</PrimaryBtn>
          </div>
        ) : (
          <>
            <input type="email" placeholder="recipient@example.com" value={email}
              onChange={e => setEmail(e.target.value)} className={fieldClass + ' mb-3'} style={inputStyle()} />
            {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
            <div className="flex gap-2 justify-end">
              <GhostBtn onClick={onClose}>Cancel</GhostBtn>
              <PrimaryBtn onClick={handleDownload} disabled={sending}>{sending ? 'Generating…' : '⬇ Download CSV'}</PrimaryBtn>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Tab: Aircraft ──────────────────────────────────────────────────────────────
function AircraftTab({ planner }: { planner: string }) {
  const [rows, setRows]         = useState<AircraftRow[]>([]);
  const [loading, setLoading]   = useState(true);
  const [sn, setSn]             = useState('');
  const [model, setModel]       = useState('');
  const [desc, setDesc]         = useState('');
  const [adding, setAdding]     = useState(false);
  const [err, setErr]           = useState('');
  const [editId, setEditId]     = useState<number | null>(null);
  const [editSn, setEditSn]     = useState('');
  const [editModel, setEditModel] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [showReport, setShowReport] = useState(false);
  // Product line filter — populated from tenant_product_lines
  const [lineFilter, setLineFilter]     = useState('');
  const [productLines, setProductLines] = useState<PlanningProductLine[]>([]);

  useEffect(() => {
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    fetch('/api/admin/product-lines', { headers: token ? { 'X-Portal-Token': token } : {} })
      .then(r => r.ok ? r.json() : [])
      .then((pl: { name: string; active: number | boolean; targetAircraftInFlow?: number }[]) => {
        setProductLines(
          pl.filter(p => p.active).map(p => ({
            name: p.name,
            targetAircraftInFlow: p.targetAircraftInFlow ?? 10,
          }))
        );
      })
      .catch(() => { /* best-effort */ });
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/aircraft').then(r => r.json()).then(setRows).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!sn.trim()) { setErr('Serial number required'); return; }
    setAdding(true); setErr('');
    const res = await fetch('/api/admin/aircraft', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serialNumber: sn, model, description: desc, changedBy: planner }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setSn(''); setModel(''); setDesc(''); load(); }
    setAdding(false);
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/aircraft/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serialNumber: editSn, model: editModel, description: editDesc, changedBy: planner }),
    });
    setEditId(null); load();
  }

  async function handleToggleActive(r: AircraftRow) {
    await fetch(`/api/admin/aircraft/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active, changedBy: planner }),
    });
    load();
  }

  return (
    <div>
      {showReport && <ReportModal tab="aircraft" onClose={() => setShowReport(false)} />}
      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add Aircraft</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <input placeholder="Aircraft S/N *" value={sn} onChange={e => setSn(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Model (optional)" value={model} onChange={e => setModel(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Description (optional)" value={desc} onChange={e => setDesc(e.target.value)} className={fieldClass} style={inputStyle()} />
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add Aircraft'}</PrimaryBtn>
      </div>
      <div className="flex items-center justify-between mb-2 gap-3 flex-wrap">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : `${rows.length} aircraft`}</p>
        <div className="flex items-center gap-2">
          {productLines.length > 0 && (
            <select
              value={lineFilter}
              onChange={e => setLineFilter(e.target.value)}
              className="text-[10px] font-mono rounded-sm px-2 py-1 outline-none"
              style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: lineFilter ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}
            >
              <option value="">All product lines</option>
              {productLines.map(pl => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
            </select>
          )}
          <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
        </div>
      </div>
      {/* ── Mfg Plan Capacity Banner ─────────────────────────────────────────── */}
      {productLines.length > 0 && !loading && (
        <div className="flex flex-wrap gap-2 mb-3">
          {productLines.map(pl => {
            const activeCount = rows.filter(r => r.active && r.productLine === pl.name).length;
            const target = pl.targetAircraftInFlow;
            const pct = target > 0 ? Math.min(100, Math.round((activeCount / target) * 100)) : 0;
            const atCapacity = activeCount >= target;
            const color = atCapacity ? 'var(--portal-status-green)' : activeCount >= Math.round(target * 0.7) ? 'var(--portal-status-amber)' : 'var(--destructive)';
            return (
              <div key={pl.name}
                className="flex flex-col gap-1 rounded border px-3 py-2 min-w-[140px]"
                style={{ borderColor: `hsl(${color} / 0.3)`, background: `hsl(${color} / 0.06)` }}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] font-mono font-bold" style={{ color: `hsl(${color})` }}>{pl.name}</span>
                  <span className="text-[10px] font-mono" style={{ color: `hsl(${color})` }}>
                    {activeCount} / {target} a/c
                  </span>
                </div>
                {/* Progress bar */}
                <div className="rounded-full overflow-hidden h-1.5 w-full" style={{ background: `hsl(${color} / 0.15)` }}>
                  <div className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, background: `hsl(${color})` }} />
                </div>
                <span className="text-[9px] font-mono" style={{ color: `hsl(${color} / 0.8)` }}>
                  {atCapacity ? 'At capacity' : `${target - activeCount} below target`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '600px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Aircraft S/N','Model','Description','Active','Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No aircraft yet — add one above</td></tr>
            ) : rows.filter(r => !lineFilter || r.productLine === lineFilter).map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                {editId === r.id ? (
                  <>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editSn} onChange={e => setEditSn(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editModel} onChange={e => setEditModel(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editDesc} onChange={e => setEditDesc(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5"><PrimaryBtn onClick={() => handleSaveEdit(r.id)}>Save</PrimaryBtn><GhostBtn onClick={() => setEditId(null)}>Cancel</GhostBtn></div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.serialNumber}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.model || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? '✓' : '✗'}</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5">
                        <GhostBtn onClick={() => { setEditId(r.id); setEditSn(r.serialNumber); setEditModel(r.model || ''); setEditDesc(r.description || ''); }}>Edit</GhostBtn>
                        <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Rev history row type ───────────────────────────────────────────────────────
interface RevHistoryRow {
  id: number;
  taskNumber: string;
  revLevel: string;
  effectiveFromSn: string;
  changedBy: string | null;
  createdAt: string;
}

// ── Rev Change Panel (inline, per task row) ────────────────────────────────────
function RevChangePanel({
  taskNumber, currentRev, planner, onDone, onCancel,
}: {
  taskNumber: string; currentRev: string; planner: string;
  onDone: () => void; onCancel: () => void;
}) {
  const [newRev, setNewRev]   = useState('');
  const [effSn, setEffSn]     = useState('');
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState('');

  async function submit() {
    if (!newRev.trim()) { setErr('New rev level required'); return; }
    if (!effSn.trim())  { setErr('Effective-from S/N required'); return; }
    setSaving(true); setErr('');
    const res = await fetch('/api/admin/tasks/rev-history', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskNumber, revLevel: newRev.trim(), effectiveFromSn: effSn.trim(), changedBy: planner }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); setSaving(false); return; }
    onDone();
  }

  return (
    <div className="rounded border p-3 mt-1" style={{ borderColor: 'hsl(var(--primary) / 0.25)', background: 'hsl(var(--primary) / 0.06)' }}>
      <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>
        Rev Change — {taskNumber} <span className="font-normal opacity-60">(current: {currentRev || '—'})</span>
      </p>
      <div className="flex flex-wrap gap-2 mb-2">
        <input
          placeholder="New Rev Level (e.g. Rev B)"
          value={newRev} onChange={e => setNewRev(e.target.value)}
          className={fieldClass} style={{ ...inputStyle(), width: '180px' }}
        />
        <input
          placeholder="Effective from S/N (e.g. 1052)"
          value={effSn} onChange={e => setEffSn(e.target.value)}
          className={fieldClass} style={{ ...inputStyle(), width: '200px' }}
        />
      </div>
      <p className="text-xs mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
        S/N {effSn || '____'} and all subsequent S/Ns will see <strong>{newRev || '(new rev)'}</strong> for this task.
        Earlier S/Ns stay on <strong>{currentRev || '—'}</strong>.
      </p>
      {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
      <div className="flex gap-2">
        <PrimaryBtn onClick={submit} disabled={saving}>{saving ? 'Saving…' : 'Record Rev Change'}</PrimaryBtn>
        <GhostBtn onClick={onCancel}>Cancel</GhostBtn>
      </div>
    </div>
  );
}

// ── Rev History Drawer (inline, per task row) ──────────────────────────────────
function RevHistoryDrawer({ taskNumber, onClose }: { taskNumber: string; onClose: () => void }) {
  const [rows, setRows]     = useState<RevHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/admin/tasks/rev-history?taskNumber=${encodeURIComponent(taskNumber)}`)
      .then(r => r.json()).then(setRows).finally(() => setLoading(false));
  }, [taskNumber]);

  return (
    <div className="rounded border mt-1 p-3" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.03)' }}>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>Rev History — {taskNumber}</p>
        <GhostBtn onClick={onClose}>Close</GhostBtn>
      </div>
      {loading ? (
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>No history yet.</p>
      ) : (
        <table className="text-xs w-full border-collapse">
          <thead>
            <tr style={{ color: 'hsl(var(--primary))' }}>
              {['Rev Level', 'Effective from S/N', 'Changed By', 'Date'].map(h => (
                <th key={h} className="px-2 py-1 text-left font-semibold border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                <td className="px-2 py-1 font-mono font-semibold border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.revLevel}</td>
                <td className="px-2 py-1 font-mono border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                  {r.effectiveFromSn === '0' ? <span style={{ color: 'hsl(var(--muted-foreground))' }}>All (baseline)</span> : `S/N ${r.effectiveFromSn}+`}
                </td>
                <td className="px-2 py-1 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.changedBy || '—'}</td>
                <td className="px-2 py-1 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                  {new Date(r.createdAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ── Tab: Tasks ─────────────────────────────────────────────────────────────────
function TasksTab({ planner }: { planner: string }) {
  const [rows, setRows]         = useState<TaskRow[]>([]);
  const [loading, setLoading]   = useState(true);
  const [taskNum, setTaskNum]   = useState('');
  const [desc, setDesc]         = useState('');
  const [adding, setAdding]     = useState(false);
  const [err, setErr]           = useState('');
  const [editId, setEditId]     = useState<number | null>(null);
  const [editTask, setEditTask] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [showReport, setShowReport]   = useState(false);
  // Rev change / history state — keyed by taskNumber
  const [revChangeFor, setRevChangeFor]   = useState<string | null>(null);
  const [revHistoryFor, setRevHistoryFor] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/admin/tasks').then(r => r.json()),
      fetch('/api/admin/task-teams').then(r => r.json()).catch(() => ({})),
    ]).then(([taskRows, teamMap]: [TaskRow[], Record<string, string>]) => {
      setRows(taskRows.map(t => ({ ...t, teams: teamMap[t.taskNumber] ?? '—' })));
    }).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!taskNum.trim()) { setErr('Task number required'); return; }
    setAdding(true); setErr('');
    const res = await fetch('/api/admin/tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskNumber: taskNum, description: desc, changedBy: planner }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setTaskNum(''); setDesc(''); load(); }
    setAdding(false);
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/tasks/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskNumber: editTask, description: editDesc, changedBy: planner }),
    });
    setEditId(null); load();
  }

  async function handleToggleActive(r: TaskRow) {
    await fetch(`/api/admin/tasks/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active, changedBy: planner }),
    });
    load();
  }

  return (
    <div>
      {showReport && <ReportModal tab="tasks" onClose={() => setShowReport(false)} />}
      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add Task</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <input placeholder="Task Number * (e.g. T-5003)" value={taskNum} onChange={e => setTaskNum(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Description (optional)" value={desc} onChange={e => setDesc(e.target.value)} className={fieldClass} style={inputStyle()} />
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add Task'}</PrimaryBtn>
      </div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : `${rows.length} task${rows.length !== 1 ? 's' : ''}`}</p>
        <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
      </div>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '520px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '720px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Task #','Current Rev','Team','Description','Active','Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No tasks yet — add one above</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                {editId === r.id ? (
                  <>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editTask} onChange={e => setEditTask(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.revLevel || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.teams ?? '—'}</td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editDesc} onChange={e => setEditDesc(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5"><PrimaryBtn onClick={() => handleSaveEdit(r.id)}>Save</PrimaryBtn><GhostBtn onClick={() => setEditId(null)}>Cancel</GhostBtn></div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                      <div>{r.taskNumber}</div>
                      {/* Inline rev change / history panels */}
                      {revChangeFor === r.taskNumber && (
                        <RevChangePanel
                          taskNumber={r.taskNumber} currentRev={r.revLevel} planner={planner}
                          onDone={() => { setRevChangeFor(null); load(); }}
                          onCancel={() => setRevChangeFor(null)}
                        />
                      )}
                      {revHistoryFor === r.taskNumber && (
                        <RevHistoryDrawer taskNumber={r.taskNumber} onClose={() => setRevHistoryFor(null)} />
                      )}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.revLevel || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.teams ?? '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? '✓' : '✗'}</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex flex-wrap gap-1.5">
                        <GhostBtn onClick={() => { setEditId(r.id); setEditTask(r.taskNumber); setEditDesc(r.description || ''); }}>Edit</GhostBtn>
                        <GhostBtn onClick={() => { setRevChangeFor(revChangeFor === r.taskNumber ? null : r.taskNumber); setRevHistoryFor(null); }}>
                          {revChangeFor === r.taskNumber ? 'Cancel Rev' : 'Rev Change'}
                        </GhostBtn>
                        <GhostBtn onClick={() => { setRevHistoryFor(revHistoryFor === r.taskNumber ? null : r.taskNumber); setRevChangeFor(null); }}>
                          {revHistoryFor === r.taskNumber ? 'Hide History' : 'Rev History'}
                        </GhostBtn>
                        <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Tab: Work Orders ───────────────────────────────────────────────────────────
function WorkOrdersTab({ planner }: { planner: string }) {
  const [rows, setRows]               = useState<WorkOrderRow[]>([]);
  const [loading, setLoading]         = useState(true);
  const [orderNum, setOrderNum]       = useState('');
  const [customer, setCustomer]       = useState('');
  const [desc, setDesc]               = useState('');
  const [adding, setAdding]           = useState(false);
  const [err, setErr]                 = useState('');
  const [editId, setEditId]           = useState<number | null>(null);
  const [editOrder, setEditOrder]     = useState('');
  const [editCustomer, setEditCustomer] = useState('');
  const [editDesc, setEditDesc]       = useState('');
  const [editRev, setEditRev]         = useState('');
  const [showReport, setShowReport]   = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/work-orders').then(r => r.json()).then(d => setRows(Array.isArray(d) ? d : [])).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!orderNum.trim()) { setErr('Order number required'); return; }
    setAdding(true); setErr('');
    const res = await fetch('/api/admin/work-orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: orderNum, customerName: customer, description: desc, changedBy: planner }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setOrderNum(''); setCustomer(''); setDesc(''); load(); }
    setAdding(false);
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/work-orders/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: editOrder, customerName: editCustomer, description: editDesc, revLevel: editRev, changedBy: planner }),
    });
    setEditId(null); load();
  }

  async function handleToggleActive(r: WorkOrderRow) {
    await fetch(`/api/admin/work-orders/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active, changedBy: planner }),
    });
    load();
  }

  return (
    <div>
      {showReport && <ReportModal tab="workorders" onClose={() => setShowReport(false)} />}
      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add Work Order</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <input placeholder="Order Number *" value={orderNum} onChange={e => setOrderNum(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Customer Name (optional)" value={customer} onChange={e => setCustomer(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Description (optional)" value={desc} onChange={e => setDesc(e.target.value)} className={fieldClass} style={inputStyle()} />
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add Work Order'}</PrimaryBtn>
      </div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : `${rows.length} work order${rows.length !== 1 ? 's' : ''}`}</p>
        <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
      </div>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '720px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Order #','Rev','Customer','Description','Active','Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No work orders yet — add one above</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                {editId === r.id ? (
                  <>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editOrder} onChange={e => setEditOrder(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editRev} onChange={e => setEditRev(e.target.value)} placeholder="e.g. Rev A" className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editCustomer} onChange={e => setEditCustomer(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editDesc} onChange={e => setEditDesc(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5"><PrimaryBtn onClick={() => handleSaveEdit(r.id)}>Save</PrimaryBtn><GhostBtn onClick={() => setEditId(null)}>Cancel</GhostBtn></div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.orderNumber}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.revLevel || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.customerName || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? '✓' : '✗'}</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5">
                        <GhostBtn onClick={() => { setEditId(r.id); setEditOrder(r.orderNumber); setEditCustomer(r.customerName || ''); setEditDesc(r.description || ''); setEditRev(r.revLevel || ''); }}>Edit</GhostBtn>
                        <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Tab: Tooling Certification ─────────────────────────────────────────────────
function ToolingCertTab({ planner }: { planner: string }) {
  const [rows, setRows]                   = useState<ToolingCertRow[]>([]);
  const [loading, setLoading]             = useState(true);
  const [toolId, setToolId]               = useState('');
  const [toolName, setToolName]           = useState('');
  const [desc, setDesc]                   = useState('');
  const [certDate, setCertDate]           = useState('');
  const [expiryDate, setExpiryDate]       = useState('');
  const [certifiedBy, setCertifiedBy]     = useState('');
  const [adding, setAdding]               = useState(false);
  const [err, setErr]                     = useState('');
  const [editId, setEditId]               = useState<number | null>(null);
  const [editToolId, setEditToolId]       = useState('');
  const [editToolName, setEditToolName]   = useState('');
  const [editDesc, setEditDesc]           = useState('');
  const [editCertDate, setEditCertDate]   = useState('');
  const [editExpiry, setEditExpiry]       = useState('');
  const [editCertBy, setEditCertBy]       = useState('');
  const [showReport, setShowReport]       = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/tooling-certs').then(r => r.json()).then(setRows).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!toolId.trim())   { setErr('Tool ID required'); return; }
    if (!toolName.trim()) { setErr('Tool name required'); return; }
    setAdding(true); setErr('');
    const res = await fetch('/api/admin/tooling-certs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolId, toolName, description: desc, certificationDate: certDate, expiryDate, certifiedBy, changedBy: planner }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setToolId(''); setToolName(''); setDesc(''); setCertDate(''); setExpiryDate(''); setCertifiedBy(''); load(); }
    setAdding(false);
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/tooling-certs/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolId: editToolId, toolName: editToolName, description: editDesc, certificationDate: editCertDate, expiryDate: editExpiry, certifiedBy: editCertBy, changedBy: planner }),
    });
    setEditId(null); load();
  }

  async function handleToggleActive(r: ToolingCertRow) {
    await fetch(`/api/admin/tooling-certs/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active, changedBy: planner }),
    });
    load();
  }

  return (
    <div>
      {showReport && <ReportModal tab="tooling-certs" onClose={() => setShowReport(false)} />}
      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add Tooling Certification</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <input placeholder="Tool ID * (e.g. TOOL-001)" value={toolId} onChange={e => setToolId(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Tool Name *" value={toolName} onChange={e => setToolName(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Description (optional)" value={desc} onChange={e => setDesc(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Cert Date (e.g. 2024-01-15)" value={certDate} onChange={e => setCertDate(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Expiry Date (e.g. 2025-01-15)" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Certified By (optional)" value={certifiedBy} onChange={e => setCertifiedBy(e.target.value)} className={fieldClass} style={inputStyle()} />
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add Certification'}</PrimaryBtn>
      </div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : `${rows.length} certification${rows.length !== 1 ? 's' : ''}`}</p>
        <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
      </div>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '780px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Tool ID','Tool Name','Description','Cert Date','Expiry Date','Certified By','Active','Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No certifications yet — add one above</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                {editId === r.id ? (
                  <>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editToolId} onChange={e => setEditToolId(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editToolName} onChange={e => setEditToolName(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editDesc} onChange={e => setEditDesc(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editCertDate} onChange={e => setEditCertDate(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editExpiry} onChange={e => setEditExpiry(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editCertBy} onChange={e => setEditCertBy(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5"><PrimaryBtn onClick={() => handleSaveEdit(r.id)}>Save</PrimaryBtn><GhostBtn onClick={() => setEditId(null)}>Cancel</GhostBtn></div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.toolId}</td>
                    <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.toolName}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.certificationDate || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.expiryDate ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>{r.expiryDate || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.certifiedBy || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? '✓' : '✗'}</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5">
                        <GhostBtn onClick={() => { setEditId(r.id); setEditToolId(r.toolId); setEditToolName(r.toolName); setEditDesc(r.description || ''); setEditCertDate(r.certificationDate || ''); setEditExpiry(r.expiryDate || ''); setEditCertBy(r.certifiedBy || ''); }}>Edit</GhostBtn>
                        <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Training Search View ───────────────────────────────────────────────────────
type TrainingDetailMode =
  | { kind: 'none' }
  | { kind: 'employee'; name: string; badge: string }
  | { kind: 'task'; taskNumber: string };

function TrainingPanelView({ rows }: { rows: EmployeeTrainingRow[] }) {
  const [query, setQuery]   = useState('');
  const [detail, setDetail] = useState<TrainingDetailMode>({ kind: 'none' });

  const q = query.trim().toLowerCase();

  // Unique employees
  const allEmployees = Array.from(
    rows.reduce((map, r) => {
      const key = `${r.employeeName}||${r.badgeNumber}`;
      if (!map.has(key)) map.set(key, { name: r.employeeName, badge: r.badgeNumber });
      return map;
    }, new Map<string, { name: string; badge: string }>())
  ).map(([, v]) => v).sort((a, b) => a.name.localeCompare(b.name));

  // Unique tasks
  const allTasks = Array.from(
    rows.reduce((map, r) => {
      const tn = r.taskNumber || '';
      if (tn && !map.has(tn)) map.set(tn, tn);
      return map;
    }, new Map<string, string>())
  ).map(([, v]) => v).sort();

  // Filtered results
  const matchedEmployees = q
    ? allEmployees.filter(e => e.name.toLowerCase().includes(q) || e.badge.toLowerCase().includes(q))
    : [];
  const matchedTasks = q
    ? allTasks.filter(t => t.toLowerCase().includes(q))
    : [];

  const panelBorder = 'hsl(var(--primary) / 0.18)';
  const dimText     = { color: 'hsl(var(--muted-foreground))' };

  // ── Summary stats (shown when no query) ──
  const totalEmployees = allEmployees.length;
  const totalTasks     = allTasks.length;
  const totalRecords   = rows.length;
  const expiredCount   = rows.filter(r => {
    if (!r.expiryDate) return false;
    return new Date(r.expiryDate) < new Date();
  }).length;

  // ── Detail: Employee ──
  if (detail.kind === 'employee') {
    const empRows = rows.filter(r => r.employeeName === detail.name && r.badgeNumber === detail.badge)
      .sort((a, b) => (b.completionDate || '').localeCompare(a.completionDate || ''));
    const uniqueTasks = new Set(empRows.map(r => r.taskNumber).filter(Boolean)).size;
    const expiredRows = empRows.filter(r => r.expiryDate && new Date(r.expiryDate) < new Date());
    const soonRows    = empRows.filter(r => {
      if (!r.expiryDate) return false;
      const d = new Date(r.expiryDate);
      const now = new Date();
      const diff = (d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= 90;
    });

    return (
      <div>
        {/* Back */}
        <button type="button" onClick={() => setDetail({ kind: 'none' })}
          className="flex items-center gap-1.5 mb-3 text-xs font-mono transition-colors"
          style={{ color: 'hsl(var(--primary))', background: 'none', border: 'none', cursor: 'pointer' }}>
          ‹ Back to search
        </button>

        {/* Summary card */}
        <div className="rounded border p-4 mb-4" style={{ borderColor: panelBorder, background: 'hsl(var(--primary) / 0.04)' }}>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-bold" style={{ color: 'hsl(var(--foreground))' }}>{detail.name}</p>
              <p className="text-[10px] font-mono mt-0.5" style={dimText}>Badge {detail.badge}</p>
            </div>
            <div className="flex gap-3 flex-wrap">
              <div className="text-center">
                <p className="text-lg font-bold" style={{ color: 'hsl(var(--primary))' }}>{empRows.length}</p>
                <p className="text-[10px]" style={dimText}>Records</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold" style={{ color: 'hsl(var(--primary))' }}>{uniqueTasks}</p>
                <p className="text-[10px]" style={dimText}>Tasks</p>
              </div>
              {expiredRows.length > 0 && (
                <div className="text-center">
                  <p className="text-lg font-bold" style={{ color: 'hsl(var(--destructive))' }}>{expiredRows.length}</p>
                  <p className="text-[10px]" style={{ color: 'hsl(var(--destructive))' }}>Expired</p>
                </div>
              )}
              {soonRows.length > 0 && (
                <div className="text-center">
                  <p className="text-lg font-bold" style={{ color: 'hsl(var(--portal-status-amber))' }}>{soonRows.length}</p>
                  <p className="text-[10px]" style={{ color: 'hsl(var(--portal-status-amber))' }}>Expiring soon</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Records list */}
        <div className="overflow-auto rounded border" style={{ borderColor: panelBorder, maxHeight: '420px' }}>
          <table className="text-xs border-collapse" style={{ minWidth: 'max-content', width: '100%' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                {['Task #', 'Training Type', 'Completion', 'Expiry', 'Instructor', 'Training ID'].map(h => (
                  <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap"
                    style={{ borderColor: panelBorder }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {empRows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center" style={dimText}>No records</td></tr>
              ) : empRows.map((r, i) => {
                const isExpired = !!r.expiryDate && new Date(r.expiryDate) < new Date();
                const isSoon    = !isExpired && !!r.expiryDate && (() => {
                  const diff = (new Date(r.expiryDate!).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
                  return diff >= 0 && diff <= 90;
                })();
                return (
                  <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: panelBorder, color: 'hsl(var(--foreground))' }}>{r.taskNumber || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: panelBorder, color: 'hsl(var(--foreground))' }}>{r.trainingType}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: panelBorder, ...dimText }}>{r.completionDate || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: panelBorder, color: isExpired ? 'hsl(var(--destructive))' : isSoon ? 'hsl(var(--portal-status-amber))' : r.expiryDate ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>{r.expiryDate || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: panelBorder, ...dimText }}>{r.instructor || '—'}</td>
                    <td className="px-3 py-1.5 border-b font-mono" style={{ borderColor: panelBorder, ...dimText }}>{r.trainingId}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ── Detail: Task ──
  if (detail.kind === 'task') {
    const taskRows = rows.filter(r => r.taskNumber === detail.taskNumber)
      .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
    const uniqueEmps = new Set(taskRows.map(r => r.employeeName)).size;
    const expiredRows = taskRows.filter(r => r.expiryDate && new Date(r.expiryDate) < new Date());

    return (
      <div>
        <button type="button" onClick={() => setDetail({ kind: 'none' })}
          className="flex items-center gap-1.5 mb-3 text-xs font-mono transition-colors"
          style={{ color: 'hsl(var(--primary))', background: 'none', border: 'none', cursor: 'pointer' }}>
          ‹ Back to search
        </button>

        <div className="rounded border p-4 mb-4" style={{ borderColor: panelBorder, background: 'hsl(var(--primary) / 0.04)' }}>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-[10px] font-mono mb-0.5" style={dimText}>Task Number</p>
              <p className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{detail.taskNumber}</p>
            </div>
            <div className="flex gap-3 flex-wrap">
              <div className="text-center">
                <p className="text-lg font-bold" style={{ color: 'hsl(var(--primary))' }}>{taskRows.length}</p>
                <p className="text-[10px]" style={dimText}>Records</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold" style={{ color: 'hsl(var(--primary))' }}>{uniqueEmps}</p>
                <p className="text-[10px]" style={dimText}>Employees</p>
              </div>
              {expiredRows.length > 0 && (
                <div className="text-center">
                  <p className="text-lg font-bold" style={{ color: 'hsl(var(--destructive))' }}>{expiredRows.length}</p>
                  <p className="text-[10px]" style={{ color: 'hsl(var(--destructive))' }}>Expired</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-auto rounded border" style={{ borderColor: panelBorder, maxHeight: '420px' }}>
          <table className="text-xs border-collapse" style={{ minWidth: 'max-content', width: '100%' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                {['Employee', 'Badge #', 'Training Type', 'Completion', 'Expiry', 'Training ID'].map(h => (
                  <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap"
                    style={{ borderColor: panelBorder }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {taskRows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center" style={dimText}>No records</td></tr>
              ) : taskRows.map((r, i) => {
                const isExpired = !!r.expiryDate && new Date(r.expiryDate) < new Date();
                const isSoon    = !isExpired && !!r.expiryDate && (() => {
                  const diff = (new Date(r.expiryDate!).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
                  return diff >= 0 && diff <= 90;
                })();
                return (
                  <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: panelBorder, color: 'hsl(var(--primary))' }}>{r.employeeName}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: panelBorder, ...dimText }}>{r.badgeNumber}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: panelBorder, color: 'hsl(var(--foreground))' }}>{r.trainingType}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: panelBorder, ...dimText }}>{r.completionDate || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: panelBorder, color: isExpired ? 'hsl(var(--destructive))' : isSoon ? 'hsl(var(--portal-status-amber))' : r.expiryDate ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>{r.expiryDate || '—'}</td>
                    <td className="px-3 py-1.5 border-b font-mono" style={{ borderColor: panelBorder, ...dimText }}>{r.trainingId}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ── Default: Search ──
  return (
    <div>
      {/* Search bar */}
      <div className="relative mb-4">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm select-none" style={dimText}>⌕</span>
        <input
          value={query}
          onChange={e => { setQuery(e.target.value); setDetail({ kind: 'none' }); }}
          placeholder="Search by employee name, badge number, or task number…"
          className="w-full pl-8 pr-8 py-2 text-sm font-mono rounded-sm outline-none"
          style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
          autoComplete="off"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs"
            style={{ ...dimText, background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
        )}
      </div>

      {/* No query — summary stats */}
      {!q && (
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
          {[
            { label: 'Total Records',  value: totalRecords,   color: 'hsl(var(--primary))' },
            { label: 'Employees',      value: totalEmployees, color: 'hsl(var(--primary))' },
            { label: 'Tasks',          value: totalTasks,     color: 'hsl(var(--primary))' },
            ...(expiredCount > 0 ? [{ label: 'Expired Certs', value: expiredCount, color: 'hsl(var(--destructive))' }] : []),
          ].map(s => (
            <div key={s.label} className="rounded border p-3 text-center" style={{ borderColor: panelBorder, background: 'hsl(var(--primary) / 0.03)' }}>
              <p className="text-2xl font-bold" style={{ color: s.color }}>{s.value}</p>
              <p className="text-[10px] mt-0.5" style={dimText}>{s.label}</p>
            </div>
          ))}
          <div className="rounded border p-3 flex items-center justify-center" style={{ borderColor: panelBorder, background: 'hsl(var(--primary) / 0.03)' }}>
            <p className="text-[10px] text-center" style={dimText}>Type a name, badge #,<br />or task number to search</p>
          </div>
        </div>
      )}

      {/* Query results */}
      {q && (matchedEmployees.length > 0 || matchedTasks.length > 0) && (
        <div className="space-y-4">
          {matchedEmployees.length > 0 && (
            <div>
              <p className="text-[10px] font-mono font-bold tracking-widest mb-1.5" style={{ color: 'hsl(var(--primary))' }}>
                EMPLOYEES ({matchedEmployees.length})
              </p>
              <div className="rounded border overflow-hidden" style={{ borderColor: panelBorder }}>
                {matchedEmployees.map((emp, i) => {
                  const empRecords = rows.filter(r => r.employeeName === emp.name && r.badgeNumber === emp.badge);
                  const hasExpired = empRecords.some(r => r.expiryDate && new Date(r.expiryDate) < new Date());
                  return (
                    <button key={`${emp.badge}-${emp.name}`} type="button"
                      onClick={() => setDetail({ kind: 'employee', name: emp.name, badge: emp.badge })}
                      className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-3 transition-colors"
                      style={{ borderBottom: i < matchedEmployees.length - 1 ? `1px solid ${panelBorder}` : 'none', background: 'transparent', cursor: 'pointer' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.06)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                      <div>
                        <span className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{emp.name}</span>
                        <span className="text-[10px] font-mono ml-2" style={dimText}>Badge {emp.badge}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {hasExpired && <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--destructive) / 0.12)', color: 'hsl(var(--destructive))' }}>expired</span>}
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>{empRecords.length} records</span>
                        <span className="text-xs" style={dimText}>›</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedTasks.length > 0 && (
            <div>
              <p className="text-[10px] font-mono font-bold tracking-widest mb-1.5" style={{ color: 'hsl(var(--primary))' }}>
                TASKS ({matchedTasks.length})
              </p>
              <div className="rounded border overflow-hidden" style={{ borderColor: panelBorder }}>
                {matchedTasks.map((tn, i) => {
                  const taskRecords = rows.filter(r => r.taskNumber === tn);
                  const uniqueEmps  = new Set(taskRecords.map(r => r.employeeName)).size;
                  return (
                    <button key={tn} type="button"
                      onClick={() => setDetail({ kind: 'task', taskNumber: tn })}
                      className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-3 transition-colors"
                      style={{ borderBottom: i < matchedTasks.length - 1 ? `1px solid ${panelBorder}` : 'none', background: 'transparent', cursor: 'pointer' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'hsl(var(--primary) / 0.06)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                      <span className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{tn}</span>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>{uniqueEmps} emp · {taskRecords.length} rec</span>
                        <span className="text-xs" style={dimText}>›</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* No results */}
      {q && matchedEmployees.length === 0 && matchedTasks.length === 0 && (
        <p className="text-xs text-center py-6" style={dimText}>No employees or tasks match "{query}"</p>
      )}
    </div>
  );
}

// ── Tab: Employee Training ─────────────────────────────────────────────────────
function EmployeeTrainingTab({ planner }: { planner: string }) {
  const [rows, setRows]                       = useState<EmployeeTrainingRow[]>([]);
  const [loading, setLoading]                 = useState(true);
  const [idPrefix, setIdPrefix]               = useState('TRN');
  const [nextIdPreview, setNextIdPreview]     = useState('');
  const [employeeName, setEmployeeName]       = useState('');
  const [badgeNumber, setBadgeNumber]         = useState('');
  const [trainingType, setTrainingType]       = useState('');
  const [taskNumber, setTaskNumber]           = useState('');
  const [mfgWo, setMfgWo]                     = useState('');
  const [completionDate, setCompletionDate]   = useState('');
  const [expiryDate, setExpiryDate]           = useState('');
  const [instructor, setInstructor]           = useState('');
  const [adding, setAdding]                   = useState(false);
  const [err, setErr]                         = useState('');
  const [editId, setEditId]                   = useState<number | null>(null);
  const [editTrainingId, setEditTrainingId]   = useState('');
  const [editEmpName, setEditEmpName]         = useState('');
  const [editBadge, setEditBadge]             = useState('');
  const [editType, setEditType]               = useState('');
  const [editTaskNumber, setEditTaskNumber]   = useState('');
  const [editMfgWo, setEditMfgWo]             = useState('');
  const [editCompletion, setEditCompletion]   = useState('');
  const [editExpiry, setEditExpiry]           = useState('');
  const [editInstructor, setEditInstructor]   = useState('');
  const [showReport, setShowReport]           = useState(false);
  const [taskNumbers, setTaskNumbers]         = useState<string[]>([]);

  // Bulk-add state
  const [bulkMode, setBulkMode]               = useState(false);
  const [selectedTasks, setSelectedTasks]     = useState<Set<string>>(new Set());
  const [taskFilter, setTaskFilter]           = useState('');
  const [bulkResult, setBulkResult]           = useState<{ ok: number; fail: number } | null>(null);

  const loadRecords = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/employee-training').then(r => r.json()).then(setRows).finally(() => setLoading(false));
  }, []);
  useEffect(() => { loadRecords(); }, [loadRecords]);
  // Reset adding on mount — guards against stale state from a prior render cycle
  useEffect(() => { setAdding(false); }, []);

  // Load task numbers from task_planning for the dropdown
  useEffect(() => {
    fetch('/api/admin/task-planning/task-numbers')
      .then(r => r.json())
      .then((d: { taskNumbers?: string[] }) => { if (Array.isArray(d.taskNumbers)) setTaskNumbers(d.taskNumbers); })
      .catch(() => { /* non-fatal */ });
  }, []);

  // Fetch next-ID preview whenever prefix changes
  useEffect(() => {
    const p = idPrefix.trim().toUpperCase() || 'TRN';
    fetch(`/api/admin/employee-training/next-id?prefix=${encodeURIComponent(p)}&count=1`)
      .then(r => r.json())
      .then((d: { nextId?: string }) => { if (d.nextId) setNextIdPreview(d.nextId); })
      .catch(() => {});
  }, [idPrefix]);

  function toggleTask(tn: string) {
    setSelectedTasks(prev => {
      const next = new Set(prev);
      next.has(tn) ? next.delete(tn) : next.add(tn);
      return next;
    });
  }

  function toggleAllFiltered() {
    const filtered = taskNumbers.filter(tn => tn.toLowerCase().includes(taskFilter.toLowerCase()));
    const allSelected = filtered.every(tn => selectedTasks.has(tn));
    setSelectedTasks(prev => {
      const next = new Set(prev);
      if (allSelected) { filtered.forEach(tn => next.delete(tn)); }
      else             { filtered.forEach(tn => next.add(tn)); }
      return next;
    });
  }

  async function handleAdd() {
    if (!employeeName.trim()) { setErr('Employee name required'); return; }
    if (!badgeNumber.trim())  { setErr('Badge number required'); return; }
    if (!trainingType.trim()) { setErr('Training type required'); return; }

    const prefix = idPrefix.trim().toUpperCase() || 'TRN';

    if (bulkMode) {
      if (selectedTasks.size === 0) { setErr('Select at least one task'); return; }
      setAdding(true); setErr(''); setBulkResult(null);
      // Safety net: never let the button stay stuck longer than 15 seconds
      const safetyTimer = setTimeout(() => setAdding(false), 15_000);
      try {
        // Single request — server handles all inserts sequentially with no ID races
        const tasks = Array.from(selectedTasks);
        const res = await fetch('/api/admin/employee-training/bulk', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rows: tasks.map(tn => ({ taskNumber: tn })),
            employeeName, badgeNumber, trainingType,
            mfgWo, completionDate, expiryDate, instructor,
            changedBy: planner,
          }),
        });
        const d = await res.json() as { ok?: number; fail?: number; error?: string };
        if (!res.ok) {
          setErr(d.error || 'Bulk insert failed');
        } else {
          setBulkResult({ ok: d.ok ?? 0, fail: d.fail ?? 0 });
          if ((d.ok ?? 0) > 0) {
            setEmployeeName(''); setBadgeNumber(''); setTrainingType('');
            setMfgWo(''); setCompletionDate(''); setExpiryDate(''); setInstructor('');
            setSelectedTasks(new Set()); setTaskFilter('');
            loadRecords();
            fetch(`/api/admin/employee-training/next-id?prefix=${encodeURIComponent(prefix)}&count=1`)
              .then(r => r.json()).then((nd: { nextId?: string }) => { if (nd.nextId) setNextIdPreview(nd.nextId); }).catch(() => {});
          }
        }
      } catch (e) {
        setErr('Unexpected error — please try again');
      } finally {
        clearTimeout(safetyTimer);
        setAdding(false);
      }
      return;
    }

    // Single add — server auto-generates the trainingId (v2: no next-id pre-fetch)
    setAdding(true); setErr('');
    // Safety net: never let the button stay stuck longer than 15 seconds
    const safetyTimer = setTimeout(() => setAdding(false), 15_000);
    try {
      const res = await fetch('/api/admin/employee-training', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeName, badgeNumber, trainingType, taskNumber, mfgWo, completionDate, expiryDate, instructor, changedBy: planner }),
      });
      if (!res.ok) {
        let errMsg = 'Failed';
        try { const d = await res.json() as { error?: string }; errMsg = d.error || `HTTP ${res.status}`; } catch { errMsg = `HTTP ${res.status}`; }
        setErr(errMsg);
      } else {
        setEmployeeName(''); setBadgeNumber(''); setTrainingType(''); setTaskNumber('');
        setMfgWo(''); setCompletionDate(''); setExpiryDate(''); setInstructor('');
        loadRecords();
        // Refresh next-ID preview
        fetch(`/api/admin/employee-training/next-id?prefix=${encodeURIComponent(prefix)}&count=1`)
          .then(r => r.json()).then((d: { nextId?: string }) => { if (d.nextId) setNextIdPreview(d.nextId); }).catch(() => {});
      }
    } catch (e) {
      setErr('Unexpected error — please try again');
    } finally {
      clearTimeout(safetyTimer);
      setAdding(false);
    }
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/employee-training/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trainingId: editTrainingId, employeeName: editEmpName, badgeNumber: editBadge, trainingType: editType, taskNumber: editTaskNumber, mfgWo: editMfgWo, completionDate: editCompletion, expiryDate: editExpiry, instructor: editInstructor, changedBy: planner }),
    });
    setEditId(null); loadRecords();
  }

  async function handleToggleActive(r: EmployeeTrainingRow) {
    await fetch(`/api/admin/employee-training/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active, changedBy: planner }),
    });
    loadRecords();
  }

  // Derived for bulk checklist
  const filteredTaskNumbers = taskNumbers.filter(tn =>
    tn.toLowerCase().includes(taskFilter.toLowerCase())
  );
  const allFilteredSelected = filteredTaskNumbers.length > 0 && filteredTaskNumbers.every(tn => selectedTasks.has(tn));

  const [filterText, setFilterText] = useState('');
  const [filterField, setFilterField] = useState<'all' | 'employeeName' | 'badgeNumber' | 'taskNumber' | 'trainingType'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'panels'>('table');

  const filteredRows = rows.filter(r => {
    if (!filterText.trim()) return true;
    const q = filterText.trim().toLowerCase();
    if (filterField === 'employeeName') return r.employeeName.toLowerCase().includes(q);
    if (filterField === 'badgeNumber')  return r.badgeNumber.toLowerCase().includes(q);
    if (filterField === 'taskNumber')   return (r.taskNumber ?? '').toLowerCase().includes(q);
    if (filterField === 'trainingType') return r.trainingType.toLowerCase().includes(q);
    // 'all' — search across key fields
    return (
      r.employeeName.toLowerCase().includes(q) ||
      r.badgeNumber.toLowerCase().includes(q)  ||
      (r.taskNumber ?? '').toLowerCase().includes(q)   ||
      r.trainingType.toLowerCase().includes(q) ||
      r.trainingId.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      {showReport && <ReportModal tab="employee-training" onClose={() => setShowReport(false)} />}
      {/* Datalist for single-task autocomplete */}
      <datalist id="et-task-numbers">
        {taskNumbers.map(tn => <option key={tn} value={tn} />)}
      </datalist>

      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        {/* Header row with mode toggle */}
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>+ Add Employee Training Record</p>
          <button
            type="button"
            onClick={() => { setBulkMode(b => !b); setSelectedTasks(new Set()); setTaskFilter(''); setBulkResult(null); setErr(''); }}
            className="flex items-center gap-1.5 text-[10px] font-mono tracking-wide px-2.5 py-1 rounded-sm transition-all"
            style={{
              background: bulkMode ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--primary) / 0.06)',
              border: `1px solid hsl(var(--primary) / ${bulkMode ? '0.5' : '0.2'})`,
              color: bulkMode ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
            }}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
            </svg>
            {bulkMode ? 'Bulk mode ON' : 'Bulk mode'}
          </button>
        </div>

        {/* ID prefix + auto-generated ID preview */}
        <div className="flex flex-wrap items-center gap-3 mb-3 p-2.5 rounded-sm" style={{ background: 'hsl(var(--primary) / 0.06)', border: '1px solid hsl(var(--primary) / 0.15)' }}>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>ID PREFIX</span>
            <input
              value={idPrefix}
              onChange={e => setIdPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
              maxLength={12}
              className="text-xs font-mono px-2 py-1 rounded-sm w-24 text-center outline-none"
              style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', fontWeight: 600 }}
              placeholder="TRN"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>NEXT ID →</span>
            <span className="text-xs font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>
              {nextIdPreview || `${idPrefix.trim().toUpperCase() || 'TRN'}-0001`}
            </span>
            {bulkMode && selectedTasks.size > 1 && nextIdPreview && (
              <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {' '}… through {(() => {
                  const parts = nextIdPreview.split('-');
                  const seq = parseInt(parts[parts.length - 1], 10);
                  const pfx = parts.slice(0, -1).join('-');
                  return `${pfx}-${String(seq + selectedTasks.size - 1).padStart(4, '0')}`;
                })()}
              </span>
            )}
          </div>
          <span className="text-[10px] ml-auto hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
            System-generated · change prefix to match client numbering
          </span>
        </div>

        {/* Shared employee fields — always visible */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <input placeholder="Employee Name *" value={employeeName} onChange={e => setEmployeeName(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Badge # *" value={badgeNumber} onChange={e => setBadgeNumber(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Training Type * (e.g. Safety, Ops)" value={trainingType} onChange={e => setTrainingType(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Mfg WO (optional)" value={mfgWo} onChange={e => setMfgWo(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Completion Date (e.g. 2024-03-10)" value={completionDate} onChange={e => setCompletionDate(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Expiry Date (optional)" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Instructor (optional)" value={instructor} onChange={e => setInstructor(e.target.value)} className={fieldClass} style={inputStyle()} />
          {/* Single-task field — only shown when NOT in bulk mode */}
          {!bulkMode && (
            <div className="relative">
              <input
                list="et-task-numbers"
                placeholder={taskNumbers.length > 0 ? `Task # — ${taskNumbers.length} available` : 'Task # (optional)'}
                value={taskNumber}
                onChange={e => setTaskNumber(e.target.value)}
                className={fieldClass}
                style={inputStyle()}
                autoComplete="off"
              />
              {taskNumber && (
                <button type="button" onClick={() => setTaskNumber('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs"
                  style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', cursor: 'pointer' }}
                  title="Clear">✕</button>
              )}
            </div>
          )}
        </div>

        {/* Bulk task checklist */}
        {bulkMode && (
          <div className="mb-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--primary))' }}>
                SELECT TASKS — {selectedTasks.size} selected{taskNumbers.length > 0 ? ` of ${taskNumbers.length}` : ''}
              </p>
              <div className="flex items-center gap-2">
                <input
                  placeholder="Filter tasks…"
                  value={taskFilter}
                  onChange={e => setTaskFilter(e.target.value)}
                  className="text-xs font-mono px-2 py-1 rounded-sm outline-none"
                  style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', width: '130px' }}
                />
                {filteredTaskNumbers.length > 0 && (
                  <button type="button" onClick={toggleAllFiltered}
                    className="text-[10px] font-mono px-2 py-1 rounded-sm transition-all"
                    style={{ background: 'hsl(var(--primary) / 0.1)', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--primary))' }}>
                    {allFilteredSelected ? 'Deselect all' : 'Select all'}
                  </button>
                )}
              </div>
            </div>
            {taskNumbers.length === 0 ? (
              <p className="text-xs font-mono py-3 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                No task numbers found — import task planning data first
              </p>
            ) : (
              <div className="rounded-sm border overflow-y-auto" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '200px', background: 'hsl(var(--background))' }}>
                {filteredTaskNumbers.length === 0 ? (
                  <p className="text-xs font-mono py-3 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No tasks match "{taskFilter}"</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-0">
                    {filteredTaskNumbers.map(tn => {
                      const checked = selectedTasks.has(tn);
                      return (
                        <button
                          key={tn}
                          type="button"
                          onClick={() => toggleTask(tn)}
                          className="flex items-center gap-2 px-3 py-2 text-xs font-mono text-left transition-all"
                          style={{
                            background: checked ? 'hsl(var(--primary) / 0.12)' : 'transparent',
                            color: checked ? 'hsl(var(--primary))' : 'hsl(var(--foreground))',
                            borderBottom: '1px solid hsl(var(--primary) / 0.06)',
                          }}
                        >
                          <span className="flex-shrink-0 w-3.5 h-3.5 rounded-sm flex items-center justify-center"
                            style={{ background: checked ? 'hsl(var(--primary))' : 'transparent', border: `1px solid hsl(var(--primary) / ${checked ? '1' : '0.4'})` }}>
                            {checked && <svg width="8" height="8" viewBox="0 0 10 10" fill="none"><polyline points="1.5,5 4,7.5 8.5,2.5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                          </span>
                          {tn}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Bulk result banner */}
        {bulkResult && (
          <div className="mb-2 px-3 py-2 rounded-sm text-xs font-mono" style={{
            background: bulkResult.fail === 0 ? 'hsl(var(--portal-status-green) / 0.1)' : 'hsl(var(--portal-status-amber) / 0.1)',
            border: `1px solid hsl(var(--portal-status-${bulkResult.fail === 0 ? 'green' : 'amber'}) / 0.3)`,
            color: `hsl(var(--portal-status-${bulkResult.fail === 0 ? 'green' : 'amber'}))`,
          }}>
            {bulkResult.ok} record{bulkResult.ok !== 1 ? 's' : ''} added{bulkResult.fail > 0 ? ` · ${bulkResult.fail} failed (duplicate IDs?)` : ' successfully'}
          </div>
        )}

        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>
          {adding
            ? (bulkMode ? `Adding ${selectedTasks.size} records…` : 'Adding…')
            : (bulkMode && selectedTasks.size > 0 ? `+ Add ${selectedTasks.size} Training Record${selectedTasks.size !== 1 ? 's' : ''}` : '+ Add Training Record')
          }
        </PrimaryBtn>
      </div>
      {/* Usage tip */}
      <div className="flex items-start gap-2 rounded-sm px-3 py-2 mb-3 text-[11px]"
        style={{ background: 'hsl(var(--primary) / 0.06)', border: '1px solid hsl(var(--primary) / 0.2)', color: 'hsl(var(--muted-foreground))' }}>
        <span style={{ color: 'hsl(var(--primary))', flexShrink: 0 }}>ℹ</span>
        <span>
          To <strong style={{ color: 'hsl(var(--foreground))' }}>remove a task from a tech's training list</strong>, find their record in the table below and click <strong style={{ color: 'hsl(var(--foreground))' }}>Deactivate</strong> in the Actions column. The record stays in the log but is marked inactive and excluded from the Panels view. Use <strong style={{ color: 'hsl(var(--foreground))' }}>Activate</strong> to reinstate it.
        </span>
      </div>

      {/* View toggle + actions bar */}
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {loading ? 'Loading…' : (
            filterText.trim()
              ? `${filteredRows.length} of ${rows.length} record${rows.length !== 1 ? 's' : ''}`
              : `${rows.length} training record${rows.length !== 1 ? 's' : ''}`
          )}
        </p>
        <div className="flex items-center gap-2">
          <div className="flex rounded-sm overflow-hidden" style={{ border: '1px solid hsl(var(--primary) / 0.25)' }}>
            <button type="button" onClick={() => setViewMode('table')}
              className="text-[10px] font-mono px-2.5 py-1 transition-all"
              style={{ background: viewMode === 'table' ? 'hsl(var(--primary))' : 'transparent', color: viewMode === 'table' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))' }}>
              ⊞ Table
            </button>
            <button type="button" onClick={() => setViewMode('panels')}
              className="text-[10px] font-mono px-2.5 py-1 transition-all"
              style={{ background: viewMode === 'panels' ? 'hsl(var(--primary))' : 'transparent', color: viewMode === 'panels' ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))', borderLeft: '1px solid hsl(var(--primary) / 0.25)' }}>
              ⊟ Panels
            </button>
          </div>
          <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
        </div>
      </div>

      {viewMode === 'table' ? (
        <>
          {/* Filter bar */}
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <select value={filterField} onChange={e => setFilterField(e.target.value as typeof filterField)}
              className="text-xs font-mono px-2 py-1 rounded-sm outline-none flex-shrink-0"
              style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--muted-foreground))' }}>
              <option value="all">All fields</option>
              <option value="employeeName">Employee</option>
              <option value="badgeNumber">Badge #</option>
              <option value="taskNumber">Task #</option>
              <option value="trainingType">Training type</option>
            </select>
            <div className="relative flex-1 min-w-[160px]">
              <input value={filterText} onChange={e => setFilterText(e.target.value)} placeholder="Filter records…"
                className="text-xs font-mono px-2 py-1 rounded-sm outline-none w-full pr-6"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }} />
              {filterText && (
                <button type="button" onClick={() => setFilterText('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs leading-none"
                  style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
              )}
            </div>
            {filterText.trim() && filteredRows.length === 0 && (
              <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--destructive))' }}>No matches</span>
            )}
          </div>
          <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
            <table className="text-xs w-full border-collapse" style={{ minWidth: '1000px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                  {['Training ID','Employee','Badge #','Training Type','Task #','Mfg WO','Completion','Expiry','Instructor','Active','Actions'].map(h => (
                    <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && !loading ? (
                  <tr><td colSpan={11} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No training records yet — add one above</td></tr>
                ) : filteredRows.length === 0 ? (
                  <tr><td colSpan={11} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No records match the current filter</td></tr>
                ) : filteredRows.map((r, i) => (
                  <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    {editId === r.id ? (
                      <>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editTrainingId} onChange={e => setEditTrainingId(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editEmpName} onChange={e => setEditEmpName(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editBadge} onChange={e => setEditBadge(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editType} onChange={e => setEditType(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input list="et-task-numbers" value={editTaskNumber} onChange={e => setEditTaskNumber(e.target.value)} placeholder="Task #" className={fieldClass} style={inputStyle()} autoComplete="off" />
                        </td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editMfgWo} onChange={e => setEditMfgWo(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editCompletion} onChange={e => setEditCompletion(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editExpiry} onChange={e => setEditExpiry(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editInstructor} onChange={e => setEditInstructor(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                        <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <div className="flex gap-1.5"><PrimaryBtn onClick={() => handleSaveEdit(r.id)}>Save</PrimaryBtn><GhostBtn onClick={() => setEditId(null)}>Cancel</GhostBtn></div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.trainingId}</td>
                        <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.employeeName}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.badgeNumber}</td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.trainingType}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.taskNumber || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.mfgWo ? 'hsl(var(--accent))' : 'hsl(var(--muted-foreground))' }}>{r.mfgWo || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.completionDate || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.expiryDate ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>{r.expiryDate || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.instructor || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? '✓' : '✗'}</td>
                        <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <div className="flex gap-1.5">
                            <GhostBtn onClick={() => { setEditId(r.id); setEditTrainingId(r.trainingId); setEditEmpName(r.employeeName); setEditBadge(r.badgeNumber); setEditType(r.trainingType); setEditTaskNumber(r.taskNumber || ''); setEditMfgWo(r.mfgWo || ''); setEditCompletion(r.completionDate || ''); setEditExpiry(r.expiryDate || ''); setEditInstructor(r.instructor || ''); }}>Edit</GhostBtn>
                            <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* ── Three-panel view ─────────────────────────────────────────── */
        <TrainingPanelView rows={rows} />
      )}
    </div>
  );
}

// ── Tab: Records (Change Log + Registry Snapshots) ─────────────────────────────
function RecordsTab() {
  const [history, setHistory]       = useState<HistoryRow[]>([]);
  const [aircraft, setAircraft]     = useState<AircraftRow[]>([]);
  const [tasks, setTasks]           = useState<TaskRow[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [loading, setLoading]       = useState(true);
  const [showRegistry, setShowRegistry] = useState(false);
  const [logSearch, setLogSearch]   = useState('');

  const loadHistory = useCallback((search: string) => {
    setLoading(true);
    const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    fetch(`/api/admin/planning-history${qs}`).then(r => r.json())
      .then((h: HistoryRow[]) => setHistory(Array.isArray(h) ? h : []))
      .finally(() => setLoading(false));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch(`/api/admin/planning-history${logSearch.trim() ? `?search=${encodeURIComponent(logSearch.trim())}` : ''}`).then(r => r.json()),
      fetch('/api/admin/aircraft').then(r => r.json()),
      fetch('/api/admin/tasks').then(r => r.json()),
      fetch('/api/admin/work-orders').then(r => r.json()),
    ]).then(([h, a, t, w]) => {
      setHistory(Array.isArray(h) ? h : []); setAircraft(Array.isArray(a) ? a : []); setTasks(Array.isArray(t) ? t : []); setWorkOrders(Array.isArray(w) ? w : []);
    }).finally(() => setLoading(false));
  }, [logSearch]);
  useEffect(() => { load(); }, [load]);

  // Debounce search — re-fetch history 400ms after user stops typing
  useEffect(() => {
    const t = setTimeout(() => loadHistory(logSearch), 400);
    return () => clearTimeout(t);
  }, [logSearch, loadHistory]);

  const actionColor = (action: string) => {
    if (action === 'added')       return 'hsl(var(--portal-status-green))';
    if (action === 'deleted')     return 'hsl(var(--destructive))';
    if (action === 'deactivated') return 'hsl(var(--portal-status-amber))';
    if (action === 'activated')   return 'hsl(var(--portal-status-green))';
    return 'hsl(var(--primary))';
  };
  const entityColor = (type: string) => {
    if (type === 'aircraft')  return 'hsl(var(--primary))';
    if (type === 'workorder') return 'hsl(var(--portal-status-green))';
    return 'hsl(var(--portal-status-amber))';
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>Planning Change History</p>
          <p className="text-[10px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {loading ? 'Loading…' : `${history.length} event${history.length !== 1 ? 's' : ''} · ${aircraft.length} aircraft · ${tasks.length} tasks · ${workOrders.length} work orders`}
          </p>
        </div>
        <button onClick={() => setShowRegistry(s => !s)}
          className="px-3 py-1.5 rounded text-xs font-mono tracking-wider transition-all"
          style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: showRegistry ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}>
          {showRegistry ? '▲ Hide Registry' : '▼ Show Registry'}
        </button>
      </div>

      {/* Change log */}
      <div>
        <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
          <p className="text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            📋 Change Log — newest first
          </p>
          <input
            type="text"
            value={logSearch}
            onChange={e => setLogSearch(e.target.value)}
            placeholder="Search by name, ID, task…"
            className="text-xs font-mono rounded px-2 py-1 w-52"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}
          />
        </div>
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
          <table className="text-xs w-full border-collapse" style={{ minWidth: '700px' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                {['When','By','Type','Ref','Action','Field','Old Value','New Value'].map(h => (
                  <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</td></tr>
              ) : history.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  No changes recorded yet — history starts from the first add, edit, or delete.
                </td></tr>
              ) : history.map((r, i) => (
                <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                  <td className="px-3 py-1.5 border-r border-b font-mono whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{new Date(r.changedAt).toLocaleString()}</td>
                  <td className="px-3 py-1.5 border-r border-b font-mono font-semibold whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.changedBy ?? <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}</td>
                  <td className="px-3 py-1.5 border-r border-b font-mono uppercase text-[10px] font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: entityColor(r.entityType) }}>{r.entityType}</td>
                  <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.entityRef}</td>
                  <td className="px-3 py-1.5 border-r border-b font-semibold uppercase text-[10px]" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: actionColor(r.action) }}>{r.action}</td>
                  <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.field ?? '—'}</td>
                  <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--destructive) / 0.8)' }}>{r.oldValue ?? '—'}</td>
                  <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--portal-status-green))' }}>{r.newValue ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Registry snapshots */}
      {showRegistry && (
        <>
          {/* Aircraft */}
          <div>
            <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>✈ Aircraft Serial Numbers — current state</p>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '240px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '500px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                    {['Aircraft S/N','Model','Description','Status'].map(h => (
                      <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {aircraft.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No aircraft registered</td></tr>
                  ) : aircraft.map((r, i) => (
                    <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                      <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.serialNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.model ?? '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description ?? '—'}</td>
                      <td className="px-3 py-1.5 border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? 'Active' : 'Inactive'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tasks */}
          <div>
            <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>📝 Task Registry — current state</p>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '240px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '500px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                    {['Task #','S/N Control','Description','Status'].map(h => (
                      <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tasks.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No tasks registered</td></tr>
                  ) : tasks.map((r, i) => (
                    <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                      <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.taskNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.revLevel}</td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description ?? '—'}</td>
                      <td className="px-3 py-1.5 border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? 'Active' : 'Inactive'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Work Orders */}
          <div>
            <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>🗂 Work Order Registry — current state</p>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '240px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '520px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                    {['Order #','Customer','Description','Status'].map(h => (
                      <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {workOrders.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-4 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No work orders registered</td></tr>
                  ) : workOrders.map((r, i) => (
                    <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                      <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.orderNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.customerName ?? '—'}</td>
                      <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description ?? '—'}</td>
                      <td className="px-3 py-1.5 border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? 'Active' : 'Inactive'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Login Gate ─────────────────────────────────────────────────────────────────
function PlannerGate({ onUnlock }: { onUnlock: (username: string) => void }) {
  const navigate = useNavigate();
  // NO pre-fill — two-gate auth standard requires blank username every time.
  const [username, setUsername] = useState('');
  const [pin, setPin]           = useState('');
  const [err, setErr]           = useState('');
  const [loading, setLoading]   = useState(false);
  const [shaking, setShaking]   = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !pin.trim()) { setErr('Enter your username and passcode'); return; }
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/admin/planner-auth', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: pin.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onUnlock(data.username);
      } else {
        setErr(data.message || data.error || 'Invalid credentials');
        setShaking(true); setPin('');
        setTimeout(() => setShaking(false), 500);
      }
    } catch {
      setErr('Connection error — try again');
      setShaking(true); setTimeout(() => setShaking(false), 500);
    } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'hsl(var(--background))' }}>
      <div className="w-full max-w-sm">
        <div className="relative rounded-sm p-8" style={{
          background: 'hsl(var(--card))',
          border: '1px solid hsl(var(--primary) / 0.2)',
          animation: shaking ? 'shake 0.4s ease' : 'none',
        }}>
          {/* Reticle corners */}
          <span className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2" style={{ borderColor: 'hsl(var(--primary))' }} />
          <span className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2" style={{ borderColor: 'hsl(var(--primary))' }} />

          {/* Back to workspace */}
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="flex items-center gap-1.5 mb-5 text-[10px] font-mono tracking-[0.15em] uppercase transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'hsl(var(--foreground))'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
            Workspace
          </button>

          {/* Step indicator */}
          <div className="flex items-center gap-2 mb-6">
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'hsl(var(--portal-status-green))', color: 'hsl(var(--pure-white, 255 255 255))' }}>✓</span>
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
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
            <h1 className="text-base font-semibold tracking-wide text-center" style={{ color: 'hsl(var(--foreground))' }}>{planning.gateTitle}</h1>
            <p className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>{planning.gateSubtitle}</p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {/* Username */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--primary))' }}>Username</label>
              <input
                type="text"
                value={username}
                onChange={e => { setUsername(e.target.value); setErr(''); }}
                placeholder="Username"
                className="rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                autoComplete="off"
              />
            </div>
            {/* Passcode */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--primary))' }}>Module Passcode</label>
              <input
                type="text"
                inputMode="numeric"
                value={pin}
                onChange={e => { setPin(e.target.value); setErr(''); }}
                placeholder="000000"
                className="rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full"
                style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
                autoComplete="new-password"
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
              className="mt-1 py-2.5 rounded-sm text-sm font-semibold tracking-widest uppercase transition-all duration-150"
              style={{ background: loading ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >
              {loading ? planning.gateVerifying : 'Enter Module'}
            </button>
          </form>
        </div>
      </div>
      <style>{`@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }`}</style>
    </div>
  );
}

// ── Planning Workspace ─────────────────────────────────────────────────────────
function PlanningWorkspace({ planner, onLock }: { planner: string; onLock: () => void }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<PlanTab>('aircraft');

  const TABS: { id: PlanTab; icon: string; label: string }[] = [
    { id: 'aircraft',   icon: planning.tabAircraftIcon,   label: planning.tabAircraftLabel   },
    { id: 'tasks',      icon: planning.tabTasksIcon,      label: planning.tabTasksLabel      },
    { id: 'workorders', icon: planning.tabWorkOrdersIcon, label: planning.tabWorkOrdersLabel },
    { id: 'tooling',    icon: '🔧',                       label: 'Tooling Certification'     },
    { id: 'training',   icon: '🎓',                       label: 'Employee Training'         },
    { id: 'records',    icon: planning.tabRecordsIcon,    label: planning.tabRecordsLabel    },
  ];

  const activeTab = TABS.find(t => t.id === tab)!;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
      <div className="fixed inset-0 pointer-events-none" style={{
        backgroundImage: `linear-gradient(hsl(var(--primary) / 0.03) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--primary) / 0.03) 1px, transparent 1px)`,
        backgroundSize: '40px 40px',
      }} />

      {/* Page header — matches Receiving module style */}
      <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 pt-8 pb-4">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1">
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
          </p>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
            Product Planning
          </h1>
          <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>
            {planner}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onLock}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}>
            Lock
          </button>
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}>
            ← Workspace
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="relative z-10 flex items-center gap-1 px-4 py-2 border-b overflow-x-auto"
        style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className="px-4 py-2 rounded text-xs font-bold tracking-wider whitespace-nowrap transition-all"
            style={{
              background: tab === t.id ? 'hsl(var(--primary))' : 'transparent',
              color: tab === t.id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border: tab === t.id ? 'none' : '1px solid hsl(var(--primary) / 0.2)',
            }}>
            <span>{t.icon}</span> <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="relative z-10 flex-1 p-4 md:p-6 overflow-auto">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-lg">{activeTab.icon}</span>
            <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              <span>{activeTab.label}</span>
            </h1>
            <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
          </div>
          {tab === 'aircraft'   && <AircraftTab        planner={planner} />}
          {tab === 'tasks'      && <TasksTab           planner={planner} />}
          {tab === 'workorders' && <WorkOrdersTab      planner={planner} />}
          {tab === 'tooling'    && <ToolingCertTab     planner={planner} />}
          {tab === 'training'   && <EmployeeTrainingTab planner={planner} />}
          {tab === 'records'    && <RecordsTab />}
        </div>
      </div>

      {/* Footer */}
      <div className="relative z-10 px-4 py-2 border-t text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
        <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          <span>{planning.footerNote}</span>
        </span>
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function PlanningPage() {
  const [planner, setPlanner] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Read sessionStorage only on client to avoid SSR mismatch and stale-session bypass
    const stored = sessionStorage.getItem(SESSION_KEY);
    setPlanner(stored);
    setReady(true);
  }, []);

  function handleUnlock(username: string) {
    sessionStorage.setItem(SESSION_KEY, username.toLowerCase());
    setPlanner(username);
  }
  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    setPlanner(null);
  }

  return (
    <>
      <Helmet>
        <title>{planning.seoTitle}</title>
        <meta name="description" content="Product Planning module — authorized personnel only." />
        <link rel="canonical" href="https://shoptrack360.com/planning" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {!ready
        ? <div className="min-h-screen" style={{ background: 'hsl(var(--background))' }} />
        : planner
          ? <PlanningWorkspace planner={planner} onLock={handleLock} />
          : <PlannerGate onUnlock={handleUnlock} />
      }
    </>
  );
}
