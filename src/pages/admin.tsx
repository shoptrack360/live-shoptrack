import { useState, useEffect, useCallback, useRef } from 'react';
import { admin } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';

// ── Types ──────────────────────────────────────────────────────────────────────
interface AircraftRow { id: number; serialNumber: string; model: string | null; description: string | null; active: boolean; }
interface TaskRow     { id: number; taskNumber: string; revLevel: string; description: string | null; active: boolean; }
interface ModuleAccess { key: string; label: string; approved: boolean; }
interface UserAccess  { id: number; username: string; stampNumber: string; role: string; active: boolean; modules: ModuleAccess[]; }
interface UserRow     { id: number; username: string; badgeNumber: string; stampNumber: string | null; hasPasscode: boolean; role: string; active: boolean; }

type AdminTab = 'records' | 'aircraft' | 'tasks' | 'users';

// Roles that require a stamp number
const STAMP_ROLES = ['tech', 'inspector'];

const ROLE_LABELS: Record<string, string> = {
  tech:       'Tech',
  inspector:  'Inspector',
  qa:         'QA',
  planner:    'Product Planner',
  mrb:        'MRB Eng',
  leadership: 'Leadership',
  admin:      'Admin',
  portal:     'Portal',
};

function roleColor(role: string): string {
  if (role === 'admin')      return 'hsl(var(--primary))';
  if (role === 'planner')    return 'hsl(var(--portal-status-green))';
  if (role === 'mrb')        return 'hsl(var(--portal-status-amber))';
  if (role === 'leadership') return 'hsl(var(--accent))';
  if (role === 'qa')         return 'hsl(var(--portal-status-amber))';
  if (role === 'portal')     return 'hsl(var(--secondary))';
  return 'hsl(var(--muted-foreground))';
}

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

// ── Split-button dropdown for report actions ───────────────────────────────────
function ReportDropdown() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  async function triggerNow() {
    setOpen(false);
    setStatus('running');
    setMsg('');
    try {
      const res = await fetch('/api/admin/planning-report', { method: 'POST' });
      if (!res.ok) throw new Error(await res.text());
      // Trigger CSV download
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const cd = res.headers.get('Content-Disposition') ?? '';
      const match = cd.match(/filename="([^"]+)"/);
      a.href = url;
      a.download = match ? match[1] : 'planning-report.csv';
      a.click();
      URL.revokeObjectURL(url);
      setStatus('done');
      setMsg('Report downloaded.');
      setTimeout(() => { setStatus('idle'); setMsg(''); }, 4000);
    } catch (err) {
      setStatus('error');
      setMsg(String(err));
      setTimeout(() => { setStatus('idle'); setMsg(''); }, 5000);
    }
  }

  const statusColor = status === 'done' ? 'hsl(var(--portal-status-green))' : status === 'error' ? 'hsl(var(--destructive))' : 'hsl(var(--muted-foreground))';

  return (
    <div className="flex flex-col items-end gap-1">
      <div ref={ref} className="relative flex">
        {/* Main button */}
        <button
          onClick={triggerNow}
          disabled={status === 'running'}
          className="px-4 py-2 rounded-l text-xs font-bold tracking-wider transition-all"
          style={{
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
            opacity: status === 'running' ? 0.6 : 1,
            cursor: status === 'running' ? 'wait' : 'pointer',
            borderRight: '1px solid hsl(var(--primary-foreground) / 0.2)',
          }}
        >
          {status === 'running' ? '⏳ Generating…' : '📥 Download Report'}
        </button>
        {/* Chevron toggle */}
        <button
          onClick={() => setOpen(o => !o)}
          className="px-2 py-2 rounded-r text-xs font-bold transition-all"
          style={{
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
          }}
          aria-label="Report options"
        >
          {open ? '▲' : '▼'}
        </button>
        {/* Dropdown */}
        {open && (
          <div
            className="absolute right-0 top-full mt-1 z-50 rounded border min-w-[220px] py-1"
            style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.3)', boxShadow: '0 4px 20px hsl(var(--primary) / 0.15)' }}
          >
            <p className="px-3 py-1.5 text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Manual Override
            </p>
            <div className="h-px mx-2 mb-1" style={{ background: 'hsl(var(--primary) / 0.15)' }} />
            <button
              onClick={triggerNow}
              className="w-full text-left px-3 py-2 text-xs font-mono transition-all hover:bg-primary/10"
              style={{ color: 'hsl(var(--foreground))' }}
            >
              📥 Download CSV now
            </button>
            <div className="h-px mx-2 my-1" style={{ background: 'hsl(var(--primary) / 0.1)' }} />
            <p className="px-3 py-2 text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              🕐 Auto-report runs daily at 5:00 PM MST
            </p>
          </div>
        )}
      </div>
      {msg && (
        <p className="text-[10px] font-mono" style={{ color: statusColor }}>{msg}</p>
      )}
    </div>
  );
}

// ── History row type ───────────────────────────────────────────────────────────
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

// ── Tab: Records (Planning History + current registry snapshot) ────────────────
function RecordsTab() {
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [aircraft, setAircraft] = useState<AircraftRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showRegistry, setShowRegistry] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/admin/planning-history').then(r => r.json()),
      fetch('/api/admin/aircraft').then(r => r.json()),
      fetch('/api/admin/tasks').then(r => r.json()),
    ]).then(([h, a, t]) => {
      setHistory(h);
      setAircraft(a);
      setTasks(t);
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const actionColor = (action: string) => {
    if (action === 'added')       return 'hsl(var(--portal-status-green))';
    if (action === 'deleted')     return 'hsl(var(--destructive))';
    if (action === 'deactivated') return 'hsl(var(--portal-status-amber))';
    if (action === 'activated')   return 'hsl(var(--portal-status-green))';
    return 'hsl(var(--primary))'; // updated
  };

  const entityColor = (type: string) =>
    type === 'aircraft' ? 'hsl(var(--primary))' : 'hsl(var(--portal-status-amber))';

  return (
    <div className="flex flex-col gap-6">
      {/* Header row */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
            Planning Change History
          </p>
          <p className="text-[10px] mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {loading ? 'Loading…' : `${history.length} event${history.length !== 1 ? 's' : ''} · ${aircraft.length} aircraft · ${tasks.length} tasks in registry`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setShowRegistry(s => !s); }}
            className="px-3 py-1.5 rounded text-xs font-mono tracking-wider transition-all"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: showRegistry ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}
          >
            {showRegistry ? '▲ Hide Registry' : '▼ Show Registry'}
          </button>
          <ReportDropdown />
        </div>
      </div>

      {/* ── History log ── */}
      <div>
        <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>
          📋 Change Log — newest first
        </p>
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
          <table className="text-xs w-full border-collapse" style={{ minWidth: '700px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                  {['When', 'By', 'Type', 'Ref', 'Action', 'Field', 'Old Value', 'New Value'].map(h => (
                    <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</td></tr>
                ) : history.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    No changes recorded yet — the history log starts from the first add, edit, or delete after the baseline is set.
                  </td></tr>
                ) : history.map((r, i) => (
                  <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    <td className="px-3 py-1.5 border-r border-b font-mono whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                      {new Date(r.changedAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--primary))' }}>
                      {r.changedBy ?? <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-mono uppercase text-[10px] font-bold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: entityColor(r.entityType) }}>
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
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Registry snapshot (collapsible) ── */}
      {showRegistry && (
        <>
          <div>
            <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>
              ✈ Aircraft Registry — current state
            </p>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '240px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '500px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                    {['S/N', 'Model', 'Description', 'Status'].map(h => (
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

          <div>
            <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>
              📋 Task Registry — current state
            </p>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '240px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '500px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                    {['Task #', 'Rev Level', 'Description', 'Status'].map(h => (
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
        </>
      )}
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

// ── Passcode Reset Modal ───────────────────────────────────────────────────────
function ResetPasscodeModal({ user, onClose, onDone }: { user: UserRow; onClose: () => void; onDone: () => void }) {
  const [newCode, setNewCode] = useState('');
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState('');
  const [done, setDone]       = useState(false);

  async function handleSave() {
    if (!newCode.trim()) { setErr('Enter a new passcode'); return; }
    setSaving(true); setErr('');
    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: newCode.trim() }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); setSaving(false); return; }
    setDone(true); setSaving(false); onDone();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'hsl(var(--background) / 0.85)', backdropFilter: 'blur(4px)' }}>
      <div className="rounded-lg border p-6 w-full max-w-sm mx-4" style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--primary) / 0.35)' }}>
        <h3 className="text-sm font-bold mb-1" style={{ color: 'hsl(var(--primary))' }}>🔑 Reset Passcode</h3>
        <p className="text-xs mb-4" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Set a new passcode for <span className="font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{user.username}</span>.
          The old passcode will be replaced immediately.
        </p>
        {done ? (
          <div className="text-center py-2">
            <p className="text-sm font-semibold mb-3" style={{ color: 'hsl(var(--portal-status-green))' }}>✓ Passcode updated</p>
            <button onClick={onClose} className="px-4 py-2 rounded text-xs font-bold"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>Close</button>
          </div>
        ) : (
          <>
            <input
              type="password" placeholder="New passcode" value={newCode}
              onChange={e => { setNewCode(e.target.value); setErr(''); }}
              autoFocus autoComplete="new-password"
              className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent mb-3"
              style={{ borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))' }}
            />
            {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
            <div className="flex gap-2 justify-end">
              <GhostBtn onClick={onClose}>Cancel</GhostBtn>
              <PrimaryBtn onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : '✓ Set Passcode'}</PrimaryBtn>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Tab: User Access (registry + module permissions) ──────────────────────────
function UsersTab() {
  // ── User registry ──
  const [rows, setRows]           = useState<UserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [uUsername, setUUsername] = useState('');
  const [uBadge, setUBadge]       = useState('');
  const [uStamp, setUStamp]       = useState('');
  const [uPasscode, setUPasscode] = useState('');
  const [uRole, setURole]         = useState('tech');
  const [adding, setAdding]       = useState(false);
  const [addErr, setAddErr]       = useState('');
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);

  const needsStamp = STAMP_ROLES.includes(uRole);

  const loadUsers = useCallback(() => {
    setLoadingUsers(true);
    fetch('/api/admin/users').then(r => r.json()).then(setRows).finally(() => setLoadingUsers(false));
  }, []);
  useEffect(() => { loadUsers(); }, [loadUsers]);

  async function handleAddUser() {
    if (!uUsername.trim() || !uBadge.trim() || !uPasscode.trim()) {
      setAddErr('Username, badge number, and passcode are required'); return;
    }
    if (needsStamp && !uStamp.trim()) {
      setAddErr('Stamp number is required for Tech and Inspector roles'); return;
    }
    setAdding(true); setAddErr('');
    const res = await fetch('/api/admin/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uUsername, badgeNumber: uBadge, stampNumber: uStamp || undefined, passcode: uPasscode, role: uRole }),
    });
    if (!res.ok) { const d = await res.json(); setAddErr(d.error || 'Failed'); }
    else { setUUsername(''); setUBadge(''); setUStamp(''); setUPasscode(''); setURole('tech'); loadUsers(); }
    setAdding(false);
  }

  async function handleToggleActive(r: UserRow) {
    await fetch(`/api/admin/users/${r.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !r.active }),
    });
    loadUsers();
  }

  async function handleDeleteUser(id: number) {
    if (!confirm('Delete this user? This also removes their module access records.')) return;
    await fetch(`/api/admin/users/${id}`, { method: 'DELETE' });
    loadUsers();
  }

  // ── Module access matrix ──
  const [accessData, setAccessData] = useState<{ users: UserAccess[]; modules: { key: string; label: string }[] } | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(true);
  const [toggling, setToggling] = useState<string>('');

  const loadAccess = useCallback(() => {
    setLoadingAccess(true);
    fetch('/api/admin/access').then(r => r.json()).then(setAccessData).finally(() => setLoadingAccess(false));
  }, []);
  useEffect(() => { loadAccess(); }, [loadAccess]);

  async function handleToggleModule(userId: number, moduleKey: string, current: boolean) {
    const key = `${userId}-${moduleKey}`;
    setToggling(key);
    await fetch('/api/admin/access', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, module: moduleKey, approved: !current }),
    });
    setToggling('');
    loadAccess();
  }

  return (
    <div className="flex flex-col gap-8">
      {resetTarget && (
        <ResetPasscodeModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={() => { loadUsers(); setResetTarget(null); }}
        />
      )}

      {/* ── User Registry ── */}
      <div>
        <p className="text-[10px] tracking-widest uppercase font-mono mb-3" style={{ color: 'hsl(var(--primary))' }}>
          👤 User Registry
        </p>
        <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
          <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add User</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-3">
            <input placeholder="Username *" value={uUsername} onChange={e => setUUsername(e.target.value)} className={fieldClass} style={inputStyle()} autoComplete="off" />
            <input placeholder="Badge Number *" value={uBadge} onChange={e => setUBadge(e.target.value)} className={fieldClass} style={inputStyle()} />
            <input
              placeholder={needsStamp ? 'Stamp # *' : 'Stamp # (Tech/Inspector only)'}
              value={uStamp} onChange={e => setUStamp(e.target.value)}
              className={fieldClass} style={{ ...inputStyle(), opacity: needsStamp ? 1 : 0.5 }}
            />
            <input placeholder="Passcode *" type="password" value={uPasscode} onChange={e => setUPasscode(e.target.value)} className={fieldClass} style={inputStyle()} autoComplete="new-password" />
            <select value={uRole} onChange={e => { setURole(e.target.value); setUStamp(''); }} className={fieldClass} style={inputStyleWithCursor()}>
              {Object.entries(ROLE_LABELS).map(([v, l]) => (
                <option key={v} value={v} style={{ background: 'hsl(var(--background))' }}>{l}</option>
              ))}
            </select>
          </div>
          {addErr && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{addErr}</p>}
          <PrimaryBtn onClick={handleAddUser} disabled={adding}>{adding ? 'Adding…' : '+ Add User'}</PrimaryBtn>
        </div>
        <p className="text-xs mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {loadingUsers ? 'Loading…' : `${rows.length} user${rows.length !== 1 ? 's' : ''} registered`}
        </p>
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '360px' }}>
          <table className="text-xs w-full border-collapse" style={{ minWidth: '700px' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                {['Username', 'Badge #', 'Stamp #', 'Passcode', 'Role', 'Status', 'Actions'].map(h => (
                  <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && !loadingUsers ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet — add one above</td></tr>
              ) : rows.map((r, i) => (
                <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                  <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>{r.username}</td>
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
                    {ROLE_LABELS[r.role] ?? r.role.toUpperCase()}
                  </td>
                  <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                    {r.active ? 'Active' : 'Inactive'}
                  </td>
                  <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                    <div className="flex gap-1.5 flex-wrap">
                      <GhostBtn onClick={() => setResetTarget(r)}>Reset Passcode</GhostBtn>
                      <GhostBtn onClick={() => handleToggleActive(r)}>{r.active ? 'Deactivate' : 'Activate'}</GhostBtn>
                      <DangerBtn onClick={() => handleDeleteUser(r.id)}>Delete</DangerBtn>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Module Access Matrix ── */}
      <div>
        <p className="text-[10px] tracking-widest uppercase font-mono mb-3" style={{ color: 'hsl(var(--primary))' }}>
          🔐 Module Access Matrix
        </p>
        {loadingAccess ? (
          <p className="text-xs py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading access matrix…</p>
        ) : !accessData || accessData.users.length === 0 ? (
          <p className="text-xs py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet — add users above, then configure module access here.</p>
        ) : (
          <>
            <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Toggle module access per user. <span style={{ color: 'hsl(var(--portal-status-green))' }}>✓ Approved</span> · <span style={{ color: 'hsl(var(--destructive))' }}>✗ Denied</span>. Changes save instantly.
            </p>
            <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '360px' }}>
              <table className="text-xs w-full border-collapse" style={{ minWidth: '600px' }}>
                <thead>
                  <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                    <th className="px-3 py-2 text-left font-semibold border-b border-r sticky left-0 z-10" style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.12)', minWidth: '140px' }}>User</th>
                    <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Role</th>
                    {accessData.modules.map(m => (
                      <th key={m.key} className="px-3 py-2 text-center font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{m.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {accessData.users.map((u, i) => (
                    <tr key={u.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                      <td className="px-3 py-2 border-r border-b font-semibold sticky left-0" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))', background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)' }}>
                        <div>{u.username}</div>
                        {u.stampNumber && <div className="font-mono text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>#{u.stampNumber}</div>}
                      </td>
                      <td className="px-3 py-2 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: roleColor(u.role) }}>{ROLE_LABELS[u.role] ?? u.role.toUpperCase()}</td>
                      {u.modules.map(m => {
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
          </>
        )}
      </div>
    </div>
  );
}

// ── Planner Login Gate ─────────────────────────────────────────────────────────
// Validates username + passcode against the users table (role: planner or admin)

function PinGate({ onUnlock }: { onUnlock: (username: string) => void }) {
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [shaking, setShaking] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !pin.trim()) { setErr('Enter your username and passcode'); return; }
    setLoading(true); setErr('');
    try {
      const res = await fetch('/api/admin/planner-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), passcode: pin.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onUnlock(data.username);
      } else {
        setErr(data.error || 'Invalid credentials');
        setShaking(true);
        setPin('');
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
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
      {/* Background grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />
      <div
        className="relative z-10 rounded-lg border p-8 w-full max-w-sm mx-4"
        style={{
          background: 'hsl(var(--card))',
          borderColor: 'hsl(var(--primary) / 0.35)',
          boxShadow: '0 0 40px hsl(var(--primary) / 0.12)',
          animation: shaking ? 'shake 0.4s ease' : 'none',
        }}
      >
        {/* Corner reticles */}
        <span className="absolute top-0 left-0 w-4 h-4 border-t border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute top-0 right-0 w-4 h-4 border-t border-r" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 left-0 w-4 h-4 border-b border-l" style={{ borderColor: 'hsl(var(--primary))' }} />
        <span className="absolute bottom-0 right-0 w-4 h-4 border-b border-r" style={{ borderColor: 'hsl(var(--primary))' }} />

        <div className="text-center mb-6">
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Authorization Required
          </p>
          <h2 className="text-base font-bold tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            ⚙ Product Planning
          </h2>
          <p className="text-[10px] font-mono mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Sign in with your planner credentials
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="text"
            placeholder="Username"
            value={username}
            onChange={e => { setUsername(e.target.value); setErr(''); }}
            className="w-full px-4 py-3 rounded text-sm font-mono border outline-none bg-transparent"
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoFocus
            autoComplete="off"
          />
          <input
            type="password"
            inputMode="numeric"
            placeholder="Passcode"
            value={pin}
            onChange={e => { setPin(e.target.value); setErr(''); }}
            className="w-full px-4 py-3 rounded text-center text-lg font-mono tracking-[0.5em] border outline-none bg-transparent"
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoComplete="current-password"
          />
          {err && (
            <p className="text-xs text-center" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded text-xs font-bold tracking-[0.2em] uppercase font-mono transition-all"
            style={{ background: loading ? 'hsl(var(--muted))' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: loading ? 'wait' : 'pointer' }}
          >
            {loading ? '⏳ Verifying…' : '⚡ Authorize'}
          </button>
          <a
            href="/"
            onClick={e => { e.preventDefault(); window.history.back(); }}
            className="text-center text-[10px] tracking-widest uppercase font-mono transition-opacity hover:opacity-70"
            style={{ color: 'hsl(var(--muted-foreground))' }}
          >
            ← Back to Portal
          </a>
        </form>
      </div>
      <style>{`@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }`}</style>
    </div>
  );
}

const ADMIN_SESSION_KEY = 'lst_admin_planner';
const ADMIN_TAB_KEY     = 'lst_admin_tab';

// ── Main Admin Page ────────────────────────────────────────────────────────────
export default function AdminPage() {
  // Persist planner identity and active tab in sessionStorage so navigating
  // away (← Portal) and back doesn't force a re-login or reset the tab.
  const [planner, setPlanner] = useState<string | null>(
    () => sessionStorage.getItem(ADMIN_SESSION_KEY)
  );
  const [tab, setTab] = useState<AdminTab>(
    () => (sessionStorage.getItem(ADMIN_TAB_KEY) as AdminTab) ?? 'records'
  );

  function handleUnlock(username: string) {
    sessionStorage.setItem(ADMIN_SESSION_KEY, username);
    setPlanner(username);
  }

  function handleTabChange(t: AdminTab) {
    sessionStorage.setItem(ADMIN_TAB_KEY, t);
    setTab(t);
  }

  if (!planner) return <PinGate onUnlock={handleUnlock} />;

  const TAB_META: Record<AdminTab, { icon: string; label: string }> = {
    records:  { icon: '📋', label: 'Records' },
    aircraft: { icon: '✈', label: 'Aircraft' },
    tasks:    { icon: '📝', label: 'Tasks' },
    users:    { icon: '👥', label: 'User Access' },
  };
  const activeTab = TAB_META[tab];

  return (
    <>
      <Helmet>
        <title>Product Planning — Live-ShopTrack</title>
        <meta name="description" content="Live-ShopTrack product planning — manage aircraft, tasks, and module access." />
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
              onClick={e => { e.preventDefault(); window.history.back(); }}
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
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              👤 <span className="font-semibold" style={{ color: 'hsl(var(--primary))' }}>{planner}</span>
            </span>
            <span style={{ color: 'hsl(var(--primary) / 0.2)' }}>|</span>
            <span className="text-xs font-bold tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--foreground))' }}>
              Live-ShopTrack
            </span>
          </div>
        </div>

        {/* Tab bar */}
        <div
          className="flex items-center gap-1 px-4 py-2 border-b overflow-x-auto"
          style={{ borderColor: 'hsl(var(--primary) / 0.15)', background: 'hsl(var(--primary) / 0.03)' }}
        >
          {(Object.entries(TAB_META) as [AdminTab, { icon: string; label: string }][]).map(([id, meta]) => (
            <button
              key={id}
              onClick={() => handleTabChange(id)}
              className="px-4 py-2 rounded text-xs font-bold tracking-wider whitespace-nowrap transition-all"
              style={{
                background: tab === id ? 'hsl(var(--primary))' : 'transparent',
                color: tab === id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                border: tab === id ? 'none' : '1px solid hsl(var(--primary) / 0.2)',
              }}
            >
              {meta.icon} {meta.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 p-4 md:p-6 overflow-auto">
          <div className="max-w-6xl mx-auto">
            {/* Section header */}
            <div className="flex items-center gap-2 mb-5">
              <span className="text-lg">{activeTab.icon}</span>
              <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                {activeTab.label}
              </h1>
              <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            </div>

            {tab === 'records'  && <RecordsTab />}
            {tab === 'aircraft' && <AircraftTab planner={planner} />}
            {tab === 'tasks'    && <TasksTab planner={planner} />}
            {tab === 'users'    && <UsersTab />}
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
