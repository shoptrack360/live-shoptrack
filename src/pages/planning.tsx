/**
 * /planning — Product Planning Module
 *
 * Standalone page with its own planner/admin login gate.
 * Session persisted in sessionStorage under lst_planning_planner.
 * Completely independent from /admin.
 *
 * Tabs: Aircraft | Tasks
 */
import { useState, useEffect, useCallback } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { planning } from 'virtual:content';

const SESSION_KEY = 'lst_planning_planner';

// ── Types ──────────────────────────────────────────────────────────────────────
interface AircraftRow { id: number; serialNumber: string; model: string | null; description: string | null; active: boolean; }
interface TaskRow     { id: number; taskNumber: string; revLevel: string; description: string | null; active: boolean; }

type PlanTab = 'aircraft' | 'tasks';

// ── Shared styles ──────────────────────────────────────────────────────────────
const fieldClass = 'w-full px-3 py-2 rounded text-sm font-mono border outline-none transition-all bg-transparent';
const btnPrimary = 'px-4 py-2 rounded text-xs font-bold tracking-wider transition-all';
const btnDanger  = 'px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all';

function inputStyle(): React.CSSProperties {
  return { borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))', background: 'hsl(var(--background) / 0.6)' };
}
function inputStyleWithCursor(): React.CSSProperties {
  return { ...inputStyle(), cursor: 'pointer' };
}

// ── Shared buttons ─────────────────────────────────────────────────────────────
function PrimaryBtn({ onClick, children, disabled }: { onClick?: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className={btnPrimary}
      style={{ background: disabled ? 'hsl(var(--muted))' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.6 : 1 }}>
      {children}
    </button>
  );
}
function DangerBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={btnDanger}
      style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.4)' }}>
      {children}
    </button>
  );
}
function GhostBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={btnDanger}
      style={{ background: 'hsl(var(--muted) / 0.3)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      {children}
    </button>
  );
}

// ── Email Report Modal ─────────────────────────────────────────────────────────
function EmailReportModal({ tab, onClose }: { tab: PlanTab; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  async function handleSend() {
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
      a.href = url;
      a.download = `ShopTrack-${tab}-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setDone(true);
    } catch {
      setErr('Failed to generate report. Try again.');
    } finally {
      setSending(false);
    }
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
              <PrimaryBtn onClick={handleSend} disabled={sending}>{sending ? 'Generating…' : '⬇ Download CSV'}</PrimaryBtn>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Tab: Aircraft ──────────────────────────────────────────────────────────────
function AircraftTab({ planner }: { planner: string }) {
  const [rows, setRows] = useState<AircraftRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sn, setSn] = useState('');
  const [model, setModel] = useState('');
  const [desc, setDesc] = useState('');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editSn, setEditSn] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [showReport, setShowReport] = useState(false);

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

  async function handleDelete(id: number) {
    if (!confirm('Delete this aircraft?')) return;
    await fetch(`/api/admin/aircraft/${id}`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changedBy: planner }),
    });
    load();
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/aircraft/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serialNumber: editSn, model: editModel, description: editDesc, changedBy: planner }),
    });
    setEditId(null); load();
  }

  return (
    <div>
      {showReport && <EmailReportModal tab="aircraft" onClose={() => setShowReport(false)} />}
      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add Aircraft</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <input placeholder="Serial Number *" value={sn} onChange={e => setSn(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Model (optional)" value={model} onChange={e => setModel(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Description (optional)" value={desc} onChange={e => setDesc(e.target.value)} className={fieldClass} style={inputStyle()} />
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add Aircraft'}</PrimaryBtn>
      </div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : `${rows.length} aircraft`}</p>
        <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
      </div>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '600px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Serial Number','Model','Description','Active','Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No aircraft yet — add one above</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                {editId === r.id ? (
                  <>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editSn} onChange={e => setEditSn(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editModel} onChange={e => setEditModel(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editDesc} onChange={e => setEditDesc(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5">
                        <PrimaryBtn onClick={() => handleSaveEdit(r.id)}>Save</PrimaryBtn>
                        <GhostBtn onClick={() => setEditId(null)}>Cancel</GhostBtn>
                      </div>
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
                        <DangerBtn onClick={() => handleDelete(r.id)}>Delete</DangerBtn>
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

// ── Tab: Tasks ─────────────────────────────────────────────────────────────────
function TasksTab({ planner }: { planner: string }) {
  const [rows, setRows] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [taskNum, setTaskNum] = useState('');
  const [rev, setRev] = useState('Rev A');
  const [desc, setDesc] = useState('');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [editTask, setEditTask] = useState('');
  const [editRev, setEditRev] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [showReport, setShowReport] = useState(false);

  const REV_OPTIONS = ['Rev A','Rev B','Rev C','Rev D','Rev E','Rev F','Rev G','Rev H','Rev I','Rev J','Rev K'];

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/tasks').then(r => r.json()).then(setRows).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!taskNum.trim()) { setErr('Task number required'); return; }
    setAdding(true); setErr('');
    const res = await fetch('/api/admin/tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskNumber: taskNum, revLevel: rev, description: desc, changedBy: planner }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setTaskNum(''); setRev('Rev A'); setDesc(''); load(); }
    setAdding(false);
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this task?')) return;
    await fetch(`/api/admin/tasks/${id}`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changedBy: planner }),
    });
    load();
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/tasks/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskNumber: editTask, revLevel: editRev, description: editDesc, changedBy: planner }),
    });
    setEditId(null); load();
  }

  return (
    <div>
      {showReport && <EmailReportModal tab="tasks" onClose={() => setShowReport(false)} />}
      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add Task</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
          <input placeholder="Task Number * (e.g. T-5003)" value={taskNum} onChange={e => setTaskNum(e.target.value)} className={fieldClass} style={inputStyle()} />
          <select value={rev} onChange={e => setRev(e.target.value)} className={fieldClass} style={inputStyleWithCursor()}>
            {REV_OPTIONS.map(o => <option key={o} value={o} style={{ background: 'hsl(var(--background))' }}>{o}</option>)}
          </select>
          <input placeholder="Description (optional)" value={desc} onChange={e => setDesc(e.target.value)} className={fieldClass} style={inputStyle()} />
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add Task'}</PrimaryBtn>
      </div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : `${rows.length} task${rows.length !== 1 ? 's' : ''}`}</p>
        <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
      </div>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '560px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Task #','Rev Level','Description','Active','Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No tasks yet — add one above</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                {editId === r.id ? (
                  <>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editTask} onChange={e => setEditTask(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <select value={editRev} onChange={e => setEditRev(e.target.value)} className={fieldClass} style={inputStyleWithCursor()}>
                        {REV_OPTIONS.map(o => <option key={o} value={o} style={{ background: 'hsl(var(--background))' }}>{o}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}><input value={editDesc} onChange={e => setEditDesc(e.target.value)} className={fieldClass} style={inputStyle()} /></td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5">
                        <PrimaryBtn onClick={() => handleSaveEdit(r.id)}>Save</PrimaryBtn>
                        <GhostBtn onClick={() => setEditId(null)}>Cancel</GhostBtn>
                      </div>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.taskNumber}</td>
                    <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.revLevel}</td>
                    <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.description || '—'}</td>
                    <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? '✓' : '✗'}</td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <div className="flex gap-1.5">
                        <GhostBtn onClick={() => { setEditId(r.id); setEditTask(r.taskNumber); setEditRev(r.revLevel); setEditDesc(r.description || ''); }}>Edit</GhostBtn>
                        <DangerBtn onClick={() => handleDelete(r.id)}>Delete</DangerBtn>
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

// ── Login Gate ─────────────────────────────────────────────────────────────────
function PlannerGate({ onUnlock }: { onUnlock: (username: string) => void }) {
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
        setErr(data.error || 'Invalid credentials');
        setShaking(true); setPin('');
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
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden" style={{ background: 'hsl(var(--background))' }}>
      <div className="absolute inset-0 pointer-events-none" style={{
        backgroundImage: `linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)`,
        backgroundSize: '40px 40px',
      }} />
      <div className="relative z-10 rounded-lg border p-8 w-full max-w-sm mx-4" style={{
        background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.35)',
        boxShadow: '0 0 40px hsl(var(--primary) / 0.12)',
        animation: shaking ? 'shake 0.4s ease' : 'none',
      }}>
        <span className="absolute top-0 left-0 w-4 h-4 border-t border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute top-0 right-0 w-4 h-4 border-t border-r" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 left-0 w-4 h-4 border-b border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 right-0 w-4 h-4 border-b border-r" style={{ borderColor: 'hsl(var(--primary))' }} />

        <div className="text-center mb-6">
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Authorization Required
          </p>
          <h1 className="text-base font-bold tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            {planning.gateTitle}
          </h1>
          <p className="text-[10px] font-mono mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {planning.gateSubtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input type="text" placeholder="Username" value={username}
            onChange={e => { setUsername(e.target.value); setErr(''); }}
            className={fieldClass} style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoFocus autoComplete="off" />
          <input type="password" inputMode="numeric" placeholder="Passcode" value={pin}
            onChange={e => { setPin(e.target.value); setErr(''); }}
            className={`${fieldClass} text-center text-lg tracking-[0.5em]`}
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoComplete="current-password" />
          {err && <p className="text-xs text-center" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
          <button type="submit" disabled={loading} className="w-full py-3 rounded text-xs font-bold tracking-[0.2em] uppercase font-mono transition-all"
            style={{ background: loading ? 'hsl(var(--muted))' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: loading ? 'wait' : 'pointer' }}>
            {loading ? planning.gateVerifying : planning.gateAuthorize}
          </button>
          <a href="/" onClick={e => { e.preventDefault(); window.history.back(); }}
            className="text-center text-[10px] tracking-widest uppercase font-mono transition-opacity hover:opacity-70"
            style={{ color: 'hsl(var(--muted-foreground))' }}>
            {planning.gateBack}
          </a>
        </form>
      </div>
      <style>{`@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }`}</style>
    </div>
  );
}

// ── Planning Workspace ─────────────────────────────────────────────────────────
function PlanningWorkspace({ planner, onLock }: { planner: string; onLock: () => void }) {
  const [tab, setTab] = useState<PlanTab>('aircraft');

  const TAB_META: Record<PlanTab, { icon: string; label: string }> = {
    aircraft: { icon: planning.tabAircraftIcon, label: planning.tabAircraftLabel },
    tasks:    { icon: planning.tabTasksIcon,    label: planning.tabTasksLabel    },
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
      {/* Background grid */}
      <div className="fixed inset-0 pointer-events-none" style={{
        backgroundImage: `linear-gradient(hsl(var(--primary) / 0.03) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--primary) / 0.03) 1px, transparent 1px)`,
        backgroundSize: '40px 40px',
      }} />

      {/* Top bar */}
      <div className="relative z-10 flex items-center justify-between px-4 py-3 border-b"
        style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}>
        <div className="flex items-center gap-3">
          <a href="/" onClick={e => { e.preventDefault(); window.history.back(); }}
            className="text-xs font-bold tracking-widest transition-opacity hover:opacity-70"
            style={{ color: 'hsl(var(--muted-foreground))' }}>
            ← Portal
          </a>
          <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>|</span>
          <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            ⚙ {planning.moduleLabel}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            👤 <span className="font-semibold" style={{ color: 'hsl(var(--primary))' }}>{planner}</span>
          </span>
          <span style={{ color: 'hsl(var(--primary) / 0.2)' }}>|</span>
          <button type="button" onClick={onLock}
            className="text-[10px] tracking-[0.2em] uppercase font-mono px-3 py-1.5 rounded-sm transition-all duration-150"
            style={{ border: '1px solid hsl(var(--destructive) / 0.5)', color: 'hsl(var(--destructive))', background: 'transparent' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--destructive) / 0.08)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
            {planning.lockSession}
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="relative z-10 flex items-center gap-1 px-4 py-2 border-b overflow-x-auto"
        style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}>
        {(Object.entries(TAB_META) as [PlanTab, { icon: string; label: string }][]).map(([id, meta]) => (
          <button key={id} onClick={() => setTab(id)}
            className="px-4 py-2 rounded text-xs font-bold tracking-wider whitespace-nowrap transition-all"
            style={{
              background: tab === id ? 'hsl(var(--primary))' : 'transparent',
              color: tab === id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border: tab === id ? 'none' : '1px solid hsl(var(--primary) / 0.2)',
            }}>
            {meta.icon} {meta.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="relative z-10 flex-1 p-4 md:p-6 overflow-auto">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-lg">{TAB_META[tab].icon}</span>
            <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              {TAB_META[tab].label}
            </h1>
            <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
          </div>
          {tab === 'aircraft' && <AircraftTab planner={planner} />}
          {tab === 'tasks'    && <TasksTab planner={planner} />}
        </div>
      </div>

      {/* Footer */}
      <div className="relative z-10 px-4 py-2 border-t text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
        <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {planning.footerNote}
        </span>
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function PlanningPage() {
  const [planner, setPlanner] = useState<string | null>(
    () => sessionStorage.getItem(SESSION_KEY)
  );

  function handleUnlock(username: string) {
    sessionStorage.setItem(SESSION_KEY, username);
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
        <link rel="canonical" href="https://live-shoptrack.com/planning" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {planner
        ? <PlanningWorkspace planner={planner} onLock={handleLock} />
        : <PlannerGate onUnlock={handleUnlock} />
      }
    </>
  );
}
