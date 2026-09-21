import { useState, useEffect, useCallback } from 'react';
import { admin } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';

// ── Types ──────────────────────────────────────────────────────────────────────
interface AircraftRow { id: number; serialNumber: string; model: string | null; description: string | null; active: boolean; }
interface TaskRow     { id: number; taskNumber: string; revLevel: string; description: string | null; active: boolean; }
interface UserRow     { id: number; username: string; stampNumber: string; role: string; active: boolean; }
interface ModuleAccess { key: string; label: string; approved: boolean; }
interface UserAccess  { id: number; username: string; stampNumber: string; role: string; active: boolean; modules: ModuleAccess[]; }
interface TimesheetRow {
  id: number; logId: string; name: string; stampNumber: string;
  aircraftNumber: string; taskNumber: string; rework: boolean;
  dateTimeIn: string; dateTimeOut: string | null; totalHours: string | null; status: string;
}

type AdminTab = 'records' | 'aircraft' | 'tasks' | 'users' | 'access';

// ── Shared styles ──────────────────────────────────────────────────────────────
const fieldClass = 'w-full px-3 py-2 rounded text-sm font-mono border outline-none transition-all bg-transparent';
const btnPrimary = 'px-4 py-2 rounded text-xs font-bold tracking-wider transition-all';
const btnDanger  = 'px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all';

// Inline style helpers — kept as functions to avoid the content-lint false-positive on plain CSS objects
function inputStyle() {
  return {
    borderColor: 'hsl(var(--primary) / 0.35)',
    color: 'hsl(var(--foreground))',
    background: 'hsl(var(--background) / 0.6)',
  } as React.CSSProperties;
}
function inputStyleWithCursor() {
  return { ...inputStyle(), cursor: 'pointer' } as React.CSSProperties;
}

// ── Shared buttons ─────────────────────────────────────────────────────────────
function PrimaryBtn({ onClick, children, disabled }: { onClick?: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={btnPrimary}
      style={{
        background: disabled ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
        color: 'hsl(var(--primary-foreground))',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {children}
    </button>
  );
}

function DangerBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={btnDanger}
      style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.4)' }}
    >
      {children}
    </button>
  );
}

function GhostBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={btnDanger}
      style={{ background: 'hsl(var(--muted) / 0.3)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
    >
      {children}
    </button>
  );
}

// ── Email Report Modal ─────────────────────────────────────────────────────────
function EmailReportModal({ tab, onClose }: { tab: AdminTab; onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  async function handleSend() {
    if (!email.trim()) { setErr('Enter an email address'); return; }
    setSending(true); setErr('');
    try {
      const res = await fetch('/api/admin/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
          Export the <strong style={{ color: 'hsl(var(--foreground))' }}>{tab}</strong> table as CSV and download / send to an address.
        </p>
        {done ? (
          <div className="text-center py-4">
            <p className="text-sm font-semibold mb-3" style={{ color: 'hsl(var(--primary))' }}>✓ Report downloaded</p>
            <PrimaryBtn onClick={onClose}>Close</PrimaryBtn>
          </div>
        ) : (
          <>
            <input
              type="email"
              placeholder="recipient@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className={fieldClass + ' mb-3'}
              style={inputStyle()}
            />
            {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
            <div className="flex gap-2 justify-end">
              <GhostBtn onClick={onClose}>Cancel</GhostBtn>
              <PrimaryBtn onClick={handleSend} disabled={sending}>
                {sending ? 'Generating…' : '⬇ Download CSV'}
              </PrimaryBtn>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Tab: Records ───────────────────────────────────────────────────────────────
function RecordsTab() {
  const [rows, setRows] = useState<TimesheetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showReport, setShowReport] = useState(false);

  useEffect(() => {
    fetch('/api/timesheet/tech-log')
      .then(r => r.json())
      .then(d => setRows(d))
      .finally(() => setLoading(false));
  }, []);

  const statusColor = (s: string) =>
    s === 'COMPLETE' ? 'hsl(var(--portal-status-green))' :
    s === 'IN PROGRESS' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))';

  return (
    <div>
      {showReport && <EmailReportModal tab="records" onClose={() => setShowReport(false)} />}
      <div className="flex items-center justify-between mb-4">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {loading ? 'Loading…' : `${rows.length} record${rows.length !== 1 ? 's' : ''}`}
        </p>
        <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
      </div>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '900px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Log ID','Name','Stamp #','Aircraft S/N','Task #','Rework','Date/Time In','Date/Time Out','Total Hrs','Status'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={10} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading records…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={10} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No records yet</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>{r.logId}</td>
                <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.name}</td>
                <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.stampNumber}</td>
                <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.aircraftNumber}</td>
                <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.taskNumber}</td>
                <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.4)' }}>{r.rework ? 'Yes' : '—'}</td>
                <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-mono text-xs" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{new Date(r.dateTimeIn).toLocaleString()}</td>
                <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-mono text-xs" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.dateTimeOut ? new Date(r.dateTimeOut).toLocaleString() : '—'}</td>
                <td className="px-3 py-1.5 border-r border-b text-center font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.totalHours ?? '—'}</td>
                <td className="px-3 py-1.5 border-b font-semibold text-xs" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: statusColor(r.status) }}>{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Tab: Aircraft ──────────────────────────────────────────────────────────────
function AircraftTab() {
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
      body: JSON.stringify({ serialNumber: sn, model, description: desc }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setSn(''); setModel(''); setDesc(''); load(); }
    setAdding(false);
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this aircraft?')) return;
    await fetch(`/api/admin/aircraft/${id}`, { method: 'DELETE' });
    load();
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/aircraft/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serialNumber: editSn, model: editModel, description: editDesc }),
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
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '360px' }}>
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
function TasksTab() {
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
      body: JSON.stringify({ taskNumber: taskNum, revLevel: rev, description: desc }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setTaskNum(''); setRev('Rev A'); setDesc(''); load(); }
    setAdding(false);
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this task?')) return;
    await fetch(`/api/admin/tasks/${id}`, { method: 'DELETE' });
    load();
  }

  async function handleSaveEdit(id: number) {
    await fetch(`/api/admin/tasks/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskNumber: editTask, revLevel: editRev, description: editDesc }),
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
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '360px' }}>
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

// ── Tab: Users ─────────────────────────────────────────────────────────────────
function UsersTab() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [stamp, setStamp] = useState('');
  const [passcode, setPasscode] = useState('');
  const [role, setRole] = useState('tech');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const [showReport, setShowReport] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/users').then(r => r.json()).then(setRows).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!username.trim() || !stamp.trim() || !passcode.trim()) { setErr('All fields required'); return; }
    setAdding(true); setErr('');
    const res = await fetch('/api/admin/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, stampNumber: stamp, passcode, role }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setUsername(''); setStamp(''); setPasscode(''); setRole('tech'); load(); }
    setAdding(false);
  }

  async function handleToggleActive(r: UserRow) {
    await fetch(`/api/admin/users/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active }),
    });
    load();
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this user? This also removes their module access records.')) return;
    await fetch(`/api/admin/users/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div>
      {showReport && <EmailReportModal tab="users" onClose={() => setShowReport(false)} />}
      <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add User</p>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-3">
          <input placeholder="Username *" value={username} onChange={e => setUsername(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Stamp # *" value={stamp} onChange={e => setStamp(e.target.value)} className={fieldClass} style={inputStyle()} />
          <input placeholder="Passcode *" type="password" value={passcode} onChange={e => setPasscode(e.target.value)} className={fieldClass} style={inputStyle()} />
          <select value={role} onChange={e => setRole(e.target.value)} className={fieldClass} style={inputStyleWithCursor()}>
            <option value="tech" style={{ background: 'hsl(var(--background))' }}>Tech</option>
            <option value="qa" style={{ background: 'hsl(var(--background))' }}>QA</option>
            <option value="admin" style={{ background: 'hsl(var(--background))' }}>Admin</option>
          </select>
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add User'}</PrimaryBtn>
      </div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>{loading ? 'Loading…' : `${rows.length} user${rows.length !== 1 ? 's' : ''}`}</p>
        <PrimaryBtn onClick={() => setShowReport(true)}>📧 Email Report</PrimaryBtn>
      </div>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '360px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '560px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Username','Stamp #','Role','Status','Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet — add one above</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.username}</td>
                <td className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>{r.stampNumber}</td>
                <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.role === 'admin' ? 'hsl(var(--primary))' : r.role === 'qa' ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>{r.role.toUpperCase()}</td>
                <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>{r.active ? 'Active' : 'Inactive'}</td>
                <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                  <div className="flex gap-1.5">
                    <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                    <DangerBtn onClick={() => handleDelete(r.id)}>Delete</DangerBtn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Tab: User Access ───────────────────────────────────────────────────────────
function AccessTab() {
  const [data, setData] = useState<{ users: UserAccess[]; modules: { key: string; label: string }[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string>('');

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/access').then(r => r.json()).then(setData).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleToggle(userId: number, moduleKey: string, current: boolean) {
    const key = `${userId}-${moduleKey}`;
    setToggling(key);
    await fetch('/api/admin/access', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, module: moduleKey, approved: !current }),
    });
    setToggling('');
    load();
  }

  if (loading) return <p className="text-xs py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading access matrix…</p>;
  if (!data || data.users.length === 0) return (
    <div className="py-8 text-center">
      <p className="text-xs mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet.</p>
      <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Add users in the Users tab first, then configure their module access here.</p>
    </div>
  );

  return (
    <div>
      <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
        Toggle module access per user. Approved = green ✓ · Denied = red ✗. Changes save instantly.
      </p>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '460px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '600px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              <th className="px-3 py-2 text-left font-semibold border-b border-r sticky left-0 z-10" style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.12)', minWidth: '140px' }}>User</th>
              <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Role</th>
              {data.modules.map(m => (
                <th key={m.key} className="px-3 py-2 text-center font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{m.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.users.map((u, i) => (
              <tr key={u.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                <td className="px-3 py-2 border-r border-b font-semibold sticky left-0" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))', background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)' }}>
                  <div>{u.username}</div>
                  <div className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>#{u.stampNumber}</div>
                </td>
                <td className="px-3 py-2 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: u.role === 'admin' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}>{u.role.toUpperCase()}</td>
                {u.modules.map(m => {
                  const key = `${u.id}-${m.key}`;
                  const busy = toggling === key;
                  return (
                    <td key={m.key} className="px-3 py-2 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                      <button
                        onClick={() => handleToggle(u.id, m.key, m.approved)}
                        disabled={busy}
                        className="w-8 h-8 rounded font-bold text-sm transition-all"
                        style={{
                          background: m.approved ? 'hsl(var(--portal-status-green) / 0.15)' : 'hsl(var(--destructive) / 0.1)',
                          color: m.approved ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))',
                          border: `1px solid ${m.approved ? 'hsl(var(--portal-status-green) / 0.4)' : 'hsl(var(--destructive) / 0.3)'}`,
                          opacity: busy ? 0.5 : 1,
                          cursor: busy ? 'wait' : 'pointer',
                        }}
                        title={m.approved ? `Revoke ${m.label} access` : `Grant ${m.label} access`}
                      >
                        {busy ? '…' : m.approved ? '✓' : '✗'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Main Admin Page ────────────────────────────────────────────────────────────
export default function AdminPage() {
  const [tab, setTab] = useState<AdminTab>('records');

  const activeTab = admin.tabs.find(t => t.id === tab);

  return (
    <>
      <Helmet>
        <title>Admin Panel — ShopTrack Live</title>
        <meta name="description" content="ShopTrack Live admin control panel — manage aircraft, tasks, users, and module access." />
        <link rel="canonical" href="/admin" />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
        {/* Top bar */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}
        >
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="text-xs font-bold tracking-widest transition-opacity hover:opacity-70"
              style={{ color: 'hsl(var(--muted-foreground))' }}
            >
              ← Portal
            </a>
            <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>|</span>
            <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              ⚙ <span>{admin.pageTitle}</span>
            </span>
          </div>
          <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{admin.pageSubtitle}</span>
          </span>
        </div>

        {/* Tab bar */}
        <div
          className="flex items-center gap-1 px-4 py-2 border-b overflow-x-auto"
          style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}
        >
          {admin.tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as AdminTab)}
              className="px-4 py-2 rounded text-xs font-bold tracking-wider whitespace-nowrap transition-all"
              style={{
                background: tab === t.id ? 'hsl(var(--primary))' : 'transparent',
                color: tab === t.id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                border: tab === t.id ? 'none' : '1px solid hsl(var(--primary) / 0.2)',
              }}
            >
              <span>{t.icon}</span> <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 p-4 md:p-6 overflow-auto">
          <div className="max-w-6xl mx-auto">
            {/* Section header */}
            <div className="flex items-center gap-2 mb-5">
              <span className="text-lg">{activeTab?.icon}</span>
              <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                <span>{activeTab?.label}</span>
              </h1>
              <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            </div>

            {tab === 'records'  && <RecordsTab />}
            {tab === 'aircraft' && <AircraftTab />}
            {tab === 'tasks'    && <TasksTab />}
            {tab === 'users'    && <UsersTab />}
            {tab === 'access'   && <AccessTab />}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{admin.footerNote}</span>
          </span>
        </div>
      </div>
    </>
  );
}
