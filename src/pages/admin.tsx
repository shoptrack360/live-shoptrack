import { useState, useEffect, useCallback } from 'react';
import React from 'react';
import { admin } from 'virtual:content';
import { Helmet } from '@dr.pogodin/react-helmet';
import AuditLogTab from '../components/admin/AuditLogTab';
import { STATUS_REPORT, STATUS_REPORT_DATE, STATUS_BADGE, SESSION_LOG } from '../lib/status-report';

// ── Types ──────────────────────────────────────────────────────────────────────
interface ModuleAccess { key: string; label: string; approved: boolean; }
interface UserAccess  { id: number; username: string; stampNumber: string; role: string; active: boolean; modules: ModuleAccess[]; }
interface UserRow     { id: number; username: string; badgeNumber: string; stampNumber: string | null; hasPasscode: boolean; role: string; active: boolean; }

type AdminTab = 'records' | 'users' | 'audit' | 'system-status' | 'import';

// Roles that require a stamp number
const STAMP_ROLES = ['tech', 'inspector'];

const ROLE_LABELS: Record<string, string> = {
  tech:                   'Tech',
  inspector:              'Inspector',
  qa:                     'QA',
  planner:                'Product Planner',
  p_planning:             'P Planning',
  mrb:                    'MRB Eng',
  manufacturing_engineer: 'Manufacturing Engineer',
  mrb_engineer:           'MRB Engineer',
  leadership:             'Leadership',
  admin:                  'Admin',
  portal:                 'Portal',
  system:                 'System',
  demo:                   'Demo',
};

function roleColor(role: string): string {
  if (role === 'admin')                  return 'hsl(var(--primary))';
  if (role === 'planner')                return 'hsl(var(--portal-status-green))';
  if (role === 'p_planning')             return 'hsl(var(--portal-status-green))';
  if (role === 'mrb')                    return 'hsl(var(--portal-status-amber))';
  if (role === 'mrb_engineer')           return 'hsl(var(--portal-status-amber))';
  if (role === 'manufacturing_engineer') return 'hsl(var(--secondary))';
  if (role === 'leadership')             return 'hsl(var(--accent))';
  if (role === 'qa')                     return 'hsl(var(--portal-status-amber))';
  if (role === 'portal')                 return 'hsl(var(--secondary))';
  if (role === 'system')                 return 'hsl(var(--primary))';
  if (role === 'demo')                   return 'hsl(var(--muted-foreground))';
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

// ── Monthly Archive Downloader ─────────────────────────────────────────────────
function ArchiveDownloader() {
  // Default to current month
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [month, setMonth]   = useState(defaultMonth);
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [msg, setMsg]       = useState('');

  async function handleDownload() {
    if (!month) return;
    setStatus('running'); setMsg('');
    try {
      const res = await fetch(`/api/admin/records-archive?month=${encodeURIComponent(month)}`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({ error: 'No records found for that month' }));
        throw new Error(d.error ?? 'Download failed');
      }
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      const cd   = res.headers.get('Content-Disposition') ?? '';
      const match = cd.match(/filename="([^"]+)"/);
      a.href     = url;
      a.download = match ? match[1] : `records-${month}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus('done');
      setMsg(`records-${month}.csv downloaded`);
      setTimeout(() => { setStatus('idle'); setMsg(''); }, 4000);
    } catch (err) {
      setStatus('error');
      setMsg(String(err));
      setTimeout(() => { setStatus('idle'); setMsg(''); }, 5000);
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
          onChange={e => setMonth(e.target.value)}
          className="px-2 py-1.5 rounded text-xs font-mono border outline-none bg-transparent"
          style={{ borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))', colorScheme: 'dark' }}
        />
        {/* Download button */}
        <button
          onClick={handleDownload}
          disabled={status === 'running' || !month}
          className="px-4 py-2 rounded text-xs font-bold tracking-wider transition-all"
          style={{
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
            opacity: status === 'running' || !month ? 0.6 : 1,
            cursor: status === 'running' || !month ? 'not-allowed' : 'pointer',
          }}
        >
          {status === 'running' ? '⏳ Exporting…' : '📥 Export Month'}
        </button>
      </div>
      {msg && <p className="text-[10px] font-mono" style={{ color: msgColor }}>{msg}</p>}
    </div>
  );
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

// ── Tab: Records (Admin audit log — user & access changes only) ────────────────
function RecordsTab() {
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/planning-history').then(r => r.json()).then(setHistory).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const actionColor = (action: string) => {
    if (action === 'added')       return 'hsl(var(--portal-status-green))';
    if (action === 'deleted')     return 'hsl(var(--destructive))';
    if (action === 'deactivated') return 'hsl(var(--portal-status-amber))';
    if (action === 'activated')   return 'hsl(var(--portal-status-green))';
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
              style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.4)' }}
            >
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

      {/* ── History log ── */}
      <div>
        <p className="text-[10px] tracking-widest uppercase font-mono mb-2" style={{ color: 'hsl(var(--primary))' }}>
          📋 Change Log — newest first
        </p>
        <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '420px' }}>
          <table className="text-xs w-full border-collapse" style={{ minWidth: '760px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
                  {['Record ID', 'When', 'By', 'Type', 'Ref', 'Action', 'Field', 'Old Value', 'New Value'].map(h => (
                    <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={9} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</td></tr>
                ) : history.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    No changes recorded yet — the history log starts from the first add, edit, or delete after the baseline is set.
                  </td></tr>
                ) : history.map((r, i) => (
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
                ))}
            </tbody>
          </table>
        </div>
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

  const [showAddForm, setShowAddForm]     = useState(false);
  const [showUserTable, setShowUserTable] = useState(false);
  const [showMatrix, setShowMatrix]       = useState(false);

  // ── Inline edit state ──
  const [editUserId, setEditUserId]     = useState<number | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editBadge, setEditBadge]       = useState('');
  const [editStamp, setEditStamp]       = useState('');
  const [editRole, setEditRole]         = useState('tech');
  const [editErr, setEditErr]           = useState('');
  const [editSaving, setEditSaving]     = useState(false);

  const needsStamp = STAMP_ROLES.includes(uRole);

  const loadUsers = useCallback(() => {
    setLoadingUsers(true);
    fetch('/api/admin/users').then(r => r.json()).then((data: UserRow[]) => {
      // newest first — highest id = most recently inserted
      setRows([...data].sort((a, b) => b.id - a.id));
    }).finally(() => setLoadingUsers(false));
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

  function startEdit(r: UserRow) {
    setEditUserId(r.id);
    setEditUsername(r.username);
    setEditBadge(r.badgeNumber || '');
    setEditStamp(r.stampNumber || '');
    setEditRole(r.role);
    setEditErr('');
  }

  async function handleSaveUserEdit(id: number) {
    if (!editUsername.trim() || !editBadge.trim()) {
      setEditErr('Username and badge number are required'); return;
    }
    if (STAMP_ROLES.includes(editRole) && !editStamp.trim()) {
      setEditErr('Stamp number is required for Tech and Inspector roles'); return;
    }
    setEditSaving(true); setEditErr('');
    const res = await fetch(`/api/admin/users/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username:    editUsername.trim(),
        badgeNumber: editBadge.trim(),
        stampNumber: editStamp.trim() || null,
        role:        editRole,
      }),
    });
    if (!res.ok) { const d = await res.json(); setEditErr(d.error || 'Save failed'); }
    else { setEditUserId(null); loadUsers(); }
    setEditSaving(false);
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
              onClick={() => setShowAddForm(s => !s)}
              className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
              style={{ border: '1px solid hsl(var(--portal-status-green) / 0.4)', color: 'hsl(var(--portal-status-green))', background: showAddForm ? 'hsl(var(--portal-status-green) / 0.1)' : 'transparent' }}
            >
              {showAddForm ? '▲ Close Form' : '+ Add User'}
            </button>
            <button
              onClick={() => setShowUserTable(s => !s)}
              className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
              style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: showUserTable ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}
            >
              {showUserTable ? '▲ Hide List' : '▼ Show List'}
            </button>
          </div>
        </div>

        {/* Add User form — collapsible */}
        {showAddForm && (
          <div className="rounded border p-4 mb-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
            <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>New User</p>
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
        )}

        {/* User table — collapsible, newest first */}
        {showUserTable && (
          <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '400px' }}>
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
                  <tr><td colSpan={7} className="px-4 py-6 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet — use "+ Add User" above</td></tr>
                ) : rows.map((r, i) => (
                  <tr key={r.id} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    {editUserId === r.id ? (
                      <>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input value={editUsername} onChange={e => setEditUsername(e.target.value)} className={fieldClass} style={inputStyle()} placeholder="Username *" />
                        </td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input value={editBadge} onChange={e => setEditBadge(e.target.value)} className={fieldClass} style={inputStyle()} placeholder="Badge # *" />
                        </td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <input value={editStamp} onChange={e => setEditStamp(e.target.value)} className={fieldClass} style={inputStyle()} placeholder={STAMP_ROLES.includes(editRole) ? 'Stamp # *' : 'Stamp # (opt)'} />
                        </td>
                        <td className="px-3 py-1.5 border-r border-b font-mono text-xs" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                          — (use Reset)
                        </td>
                        <td className="px-2 py-1 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <select value={editRole} onChange={e => setEditRole(e.target.value)} className={fieldClass} style={inputStyleWithCursor()}>
                            {Object.entries(ROLE_LABELS).map(([v, l]) => (
                              <option key={v} value={v} style={{ background: 'hsl(var(--background))' }}>{l}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>—</td>
                        <td className="px-2 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)' }}>
                          <div className="flex flex-col gap-1">
                            {editErr && <p className="text-[10px]" style={{ color: 'hsl(var(--destructive))' }}>{editErr}</p>}
                            <div className="flex gap-1.5 flex-wrap">
                              <PrimaryBtn onClick={() => handleSaveUserEdit(r.id)} disabled={editSaving}>{editSaving ? 'Saving…' : 'Save'}</PrimaryBtn>
                              <GhostBtn onClick={() => { setEditUserId(null); setEditErr(''); }}>Cancel</GhostBtn>
                            </div>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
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
                            <GhostBtn onClick={() => startEdit(r)}>Edit</GhostBtn>
                            <GhostBtn onClick={() => setResetTarget(r)}>Reset Passcode</GhostBtn>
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
        )}
      </div>

      {/* ── Module Access Matrix ── */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <p className="text-[10px] tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
            🔐 Module Access Matrix
          </p>
          <button
            onClick={() => setShowMatrix(s => !s)}
            className="px-3 py-1 rounded text-[10px] font-mono tracking-wider transition-all"
            style={{ border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))', background: showMatrix ? 'hsl(var(--primary) / 0.1)' : 'transparent' }}
          >
            {showMatrix ? '▲ Hide Matrix' : '▼ Show Matrix'}
          </button>
        </div>
        {showMatrix && (
          loadingAccess ? (
            <p className="text-xs py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading access matrix…</p>
          ) : !accessData || accessData.users.length === 0 ? (
            <p className="text-xs py-4" style={{ color: 'hsl(var(--muted-foreground))' }}>No users yet — add users above, then configure module access here.</p>
          ) : (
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
          )
        )}
      </div>
    </div>
  );
}

// ── System Status Tab ──────────────────────────────────────────────────────────
const SYS_STATUS_SESSION_KEY = 'lst_admin_sys_status';
const SYS_STATUS_USER        = 'Admin';
const SYS_STATUS_PASS        = 'eF2@irplane';

function SystemStatusGate({ onUnlock }: { onUnlock: () => void }) {
  const [username, setUsername] = useState('');
  const [pass, setPass]         = useState('');
  const [err, setErr]           = useState('');
  const [shaking, setShaking]   = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (username.trim() === SYS_STATUS_USER && pass.trim() === SYS_STATUS_PASS) {
      sessionStorage.setItem(SYS_STATUS_SESSION_KEY, '1');
      onUnlock();
    } else {
      setErr('Invalid credentials');
      setPass('');
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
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
          animation: shaking ? 'shake 0.4s ease' : 'none',
        }}
      >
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
            onChange={e => { setUsername(e.target.value); setErr(''); }}
            className="w-full px-4 py-2.5 rounded text-sm font-mono border outline-none bg-transparent"
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoFocus
            autoComplete="off"
          />
          <input
            type="password"
            placeholder="Passcode"
            value={pass}
            onChange={e => { setPass(e.target.value); setErr(''); }}
            className="w-full px-4 py-2.5 rounded text-sm font-mono border outline-none bg-transparent"
            style={{ borderColor: 'hsl(var(--primary) / 0.4)', color: 'hsl(var(--foreground))' }}
            autoComplete="current-password"
          />
          {err && <p className="text-xs text-center" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
          <button
            type="submit"
            className="w-full py-2.5 rounded text-xs font-bold tracking-[0.2em] uppercase font-mono transition-all"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: 'pointer' }}
          >
            ⚡ Authorize
          </button>
        </form>
      </div>
    </div>
  );
}

function SystemStatusTab() {
  const url = 'https://shoptrack360.com/system-status';
  const previewUrl = 'https://e8miftci25.preview.c24.airoapp.ai/system-status';

  // ── Global Planned Productivity Benchmark ──────────────────────────────────
  const [benchmark, setBenchmark]       = useState<number | null>(null);
  const [benchmarkInput, setBenchmarkInput] = useState('');
  const [benchmarkSaving, setBenchmarkSaving] = useState(false);
  const [benchmarkMsg, setBenchmarkMsg] = useState('');

  // ── Counter Seeds ───────────────────────────────────────────────────────────
  const [ncrSeed,  setNcrSeed]  = useState('');
  const [rncrSeed, setRncrSeed] = useState('');
  const [woSeed,   setWoSeed]   = useState('');
  const [seedSaving, setSeedSaving] = useState(false);
  const [seedMsg,    setSeedMsg]    = useState('');

  useEffect(() => {
    fetch('/api/admin/tenant-settings')
      .then(r => r.json())
      .then(d => {
        const val = d.plannedProductivity ?? 85;
        setBenchmark(val);
        setBenchmarkInput(String(val));
        setNcrSeed(String(d.ncrCounterSeed  ?? 0));
        setRncrSeed(String(d.rncrCounterSeed ?? 0));
        setWoSeed(String(d.woCounterSeed    ?? 0));
      })
      .catch(() => { setBenchmark(85); setBenchmarkInput('85'); });
  }, []);

  async function saveBenchmark() {
    const val = parseInt(benchmarkInput, 10);
    if (isNaN(val) || val < 0 || val > 100) { setBenchmarkMsg('Enter a value between 0 and 100'); return; }
    setBenchmarkSaving(true); setBenchmarkMsg('');
    const res = await fetch('/api/admin/tenant-settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plannedProductivity: val }),
    });
    if (res.ok) { setBenchmark(val); setBenchmarkMsg('Saved'); setTimeout(() => setBenchmarkMsg(''), 2500); }
    else { setBenchmarkMsg('Save failed'); }
    setBenchmarkSaving(false);
  }

  async function saveSeeds() {
    const ncr  = parseInt(ncrSeed,  10);
    const rncr = parseInt(rncrSeed, 10);
    const wo   = parseInt(woSeed,   10);
    if ([ncr, rncr, wo].some(v => isNaN(v) || v < 0)) {
      setSeedMsg('All values must be non-negative integers'); return;
    }
    setSeedSaving(true); setSeedMsg('');
    const res = await fetch('/api/admin/tenant-settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ncrCounterSeed: ncr, rncrCounterSeed: rncr, woCounterSeed: wo }),
    });
    if (res.ok) { setSeedMsg('Saved'); setTimeout(() => setSeedMsg(''), 2500); }
    else { setSeedMsg('Save failed'); }
    setSeedSaving(false);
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
              onChange={e => setBenchmarkInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveBenchmark()}
              className="w-20 text-sm font-mono text-center rounded border px-2 py-1.5 outline-none"
              style={{
                background: 'hsl(var(--background))',
                border: '1px solid hsl(var(--primary) / 0.35)',
                color: 'hsl(var(--foreground))',
              }}
            />
            <span className="text-sm font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>%</span>
          </div>
          <button
            onClick={saveBenchmark}
            disabled={benchmarkSaving || benchmark === null}
            className="px-4 py-1.5 rounded text-xs font-bold tracking-wider transition-all disabled:opacity-50"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
          >
            {benchmarkSaving ? 'Saving…' : 'Save'}
          </button>
          {benchmarkMsg && (
            <span className="text-xs font-mono" style={{ color: benchmarkMsg === 'Saved' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
              {benchmarkMsg}
            </span>
          )}
          {benchmark !== null && (
            <span className="text-xs ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Current: <span className="font-mono font-bold" style={{ color: 'hsl(var(--primary))' }}>{benchmark}%</span>
            </span>
          )}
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
            { label: 'Shop NCR seed', prefix: 'NCR-', value: ncrSeed,  setter: setNcrSeed,  example: 'e.g. 847 → next is NCR-0848' },
            { label: 'Rec NCR seed',  prefix: 'RNCR-', value: rncrSeed, setter: setRncrSeed, example: 'e.g. 312 → next is RNCR-0313' },
            { label: 'WO seed',       prefix: 'WOT-',  value: woSeed,   setter: setWoSeed,   example: 'e.g. 99 → next is WOT-0100'  },
          ].map(({ label, prefix, value, setter, example }) => (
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
                  onChange={e => setter(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && saveSeeds()}
                  className="w-24 text-sm font-mono text-center rounded-r border px-2 py-1.5 outline-none"
                  style={{
                    background: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--primary) / 0.35)',
                    color: 'hsl(var(--foreground))',
                  }}
                />
              </div>
              <span className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{example}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={saveSeeds}
            disabled={seedSaving}
            className="px-4 py-1.5 rounded text-xs font-bold tracking-wider transition-all disabled:opacity-50"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
          >
            {seedSaving ? 'Saving…' : 'Save Counter Seeds'}
          </button>
          {seedMsg && (
            <span className="text-xs font-mono" style={{ color: seedMsg === 'Saved' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
              {seedMsg}
            </span>
          )}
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
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
          >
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
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}
          >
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
          'Share the Production URL with clients, prospects, and IT contacts — it requires no login.',
          'The page includes: technology stack, data flow diagram, all 10 modules, SaaS architecture, security posture, and the client onboarding roadmap.',
          'To update the content, ask Airo to edit the system-status page — changes go live on next publish.',
          'The page is indexed by search engines but contains no sensitive operational data.',
        ].map((note, i) => (
          <div key={i} className="flex items-start gap-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span className="shrink-0 mt-0.5" style={{ color: 'hsl(var(--primary))' }}>▸</span>
            <span>{note}</span>
          </div>
        ))}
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
              ShopTrack 360 — Current Build Status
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
            {SESSION_LOG.map((entry, i) => (
              <div
                key={i}
                className="flex items-start gap-3 px-3 py-2 text-xs"
                style={{
                  background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)',
                  borderBottom: i < SESSION_LOG.length - 1 ? '1px solid hsl(var(--primary) / 0.08)' : 'none',
                }}
              >
                <span className="shrink-0 font-mono text-[10px] font-bold pt-0.5 w-10 text-right"
                  style={{ color: 'hsl(var(--primary))' }}>
                  {entry.date}
                </span>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>{entry.summary}</span>
              </div>
            ))}
          </div>
        </div>

        {STATUS_REPORT.map((section) => (
          <div key={section.title} className="flex flex-col gap-2">
            <p className="text-[10px] tracking-widest uppercase font-mono flex items-center gap-1.5"
              style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span>{section.icon}</span>
              <span>{section.title}</span>
            </p>
            <div className="rounded-lg overflow-hidden border" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
              {section.rows.map((row, i) => (
                <div
                  key={i}
                  className="flex items-start gap-3 px-3 py-2 text-xs"
                  style={{
                    background: i % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--primary) / 0.03)',
                    borderBottom: i < section.rows.length - 1 ? '1px solid hsl(var(--primary) / 0.08)' : 'none',
                  }}
                >
                  <span
                    className="shrink-0 mt-0.5 text-[9px] font-bold font-mono tracking-wider px-1.5 py-0.5 rounded"
                    style={{
                      color: STATUS_BADGE[row.status].color,
                      background: `${STATUS_BADGE[row.status].color}18`,
                      border: `1px solid ${STATUS_BADGE[row.status].color}40`,
                      minWidth: '52px',
                      textAlign: 'center',
                    }}
                  >
                    {STATUS_BADGE[row.status].label}
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span style={{ color: 'hsl(var(--foreground))' }}>{row.item}</span>
                    {row.note && (
                      <span className="font-mono text-[10px]" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        {row.note}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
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
      const res = await fetch('/api/admin/admin-auth', {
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
            ⚙ Admin Panel
          </h2>
          <p className="text-[10px] font-mono mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Sign in with your admin credentials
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
            className="text-center text-[10px] tracking-widest uppercase font-mono transition-opacity hover:opacity-70"
            style={{ color: 'hsl(var(--muted-foreground))' }}
          >
            ← Workspace
          </a>
        </form>
      </div>
      <style>{`@keyframes shake { 0%,100%{transform:translateX(0)} 20%,60%{transform:translateX(-8px)} 40%,80%{transform:translateX(8px)} }`}</style>
    </div>
  );
}

const ADMIN_SESSION_KEY = 'lst_admin_planner';
const ADMIN_TAB_KEY     = 'lst_admin_tab';

// ── Bulk Import Tab ────────────────────────────────────────────────────────────
// Supports two import types: Tasks (task number + rev level) and Users.
// Input: paste CSV text or upload a .csv file.
// The component parses CSV client-side, previews the rows, then POSTs to the
// bulk import endpoints and shows a per-row result table.

type ImportMode = 'tasks' | 'users' | 'aircraft';

interface RowResult      { taskNumber?: string; username?: string; serialNumber?: string; status: string; message?: string; }
interface ImportSummary  { inserted: number; updated?: number; skipped: number; errors: number; results: RowResult[]; }

const TASK_HEADERS     = ['taskNumber', 'revLevel', 'description'];
const USER_HEADERS     = ['username', 'badgeNumber', 'stampNumber', 'passcode', 'role'];
const AIRCRAFT_HEADERS = ['serialNumber', 'model', 'description'];

const TASK_SAMPLE_CSV =
  'taskNumber,revLevel,description\n' +
  'T-5001,Rev A,Wing Assembly\n' +
  'T-5002,Rev B,Fuselage Skin\n' +
  'T-5003,Rev C,Landing Gear Install\n';

const USER_SAMPLE_CSV =
  'username,badgeNumber,stampNumber,passcode,role\n' +
  'jsmith,B-1001,S-201,pass1234,tech\n' +
  'mjones,B-1002,,pass5678,planner\n' +
  'kwilson,B-1003,S-202,pass9012,inspector\n';

const AIRCRAFT_SAMPLE_CSV =
  'serialNumber,model,description\n' +
  '1050,737-800,Line 1 Production\n' +
  '1051,737-800,Line 2 Production\n' +
  '1052,737-900,Line 3 Production\n';

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.trim().split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim());
  return lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim());
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
    return obj;
  });
}

function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function ImportTab() {
  const [mode, setMode]           = useState<ImportMode>('tasks');
  const [csvText, setCsvText]     = useState('');
  const [preview, setPreview]     = useState<Record<string, string>[]>([]);
  const [parseErr, setParseErr]   = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary]     = useState<ImportSummary | null>(null);
  const [submitErr, setSubmitErr] = useState('');
  const fileRef = React.useRef<HTMLInputElement>(null);

  const expectedHeaders = mode === 'tasks' ? TASK_HEADERS : mode === 'users' ? USER_HEADERS : AIRCRAFT_HEADERS;
  const sampleCsv       = mode === 'tasks' ? TASK_SAMPLE_CSV : mode === 'users' ? USER_SAMPLE_CSV : AIRCRAFT_SAMPLE_CSV;
  const endpoint        = mode === 'tasks' ? '/api/admin/import/tasks' : mode === 'users' ? '/api/admin/import/users' : '/api/admin/import/aircraft';
  const maxRows         = mode === 'tasks' ? 1000 : mode === 'users' ? 500 : 1000;

  function handleModeChange(m: ImportMode) {
    setMode(m); setCsvText(''); setPreview([]); setParseErr(''); setSummary(null); setSubmitErr('');
  }

  function handleCsvChange(text: string) {
    setCsvText(text); setSummary(null); setSubmitErr('');
    if (!text.trim()) { setPreview([]); setParseErr(''); return; }
    const rows = parseCsv(text);
    if (rows.length === 0) { setParseErr('Could not parse CSV — check the format'); setPreview([]); return; }
    // Validate headers
    const firstRow = rows[0];
    const missing  = expectedHeaders.filter(h => !(h in firstRow));
    if (missing.length > 0) {
      setParseErr(`Missing required columns: ${missing.join(', ')}`);
      setPreview([]); return;
    }
    if (rows.length > maxRows) {
      setParseErr(`Too many rows (${rows.length}). Max ${maxRows} per import. Split into multiple files.`);
      setPreview([]); return;
    }
    setParseErr(''); setPreview(rows);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => handleCsvChange((ev.target?.result as string) ?? '');
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleSubmit() {
    if (preview.length === 0) return;
    setSubmitting(true); setSubmitErr(''); setSummary(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: preview }),
      });
      const data = await res.json();
      if (!res.ok) { setSubmitErr(data.error || 'Import failed'); }
      else { setSummary(data as ImportSummary); setCsvText(''); setPreview([]); }
    } catch (err) {
      setSubmitErr(String(err));
    }
    setSubmitting(false);
  }

  const statusColor = (s: string) => {
    if (s === 'inserted') return 'hsl(var(--portal-status-green))';
    if (s === 'updated')  return 'hsl(var(--primary))';
    if (s === 'skipped')  return 'hsl(var(--muted-foreground))';
    return 'hsl(var(--destructive))';
  };

  return (
    <div className="space-y-5">

      {/* Mode selector */}
      <div className="flex gap-2">
        {(['tasks', 'users', 'aircraft'] as ImportMode[]).map(m => (
          <button
            key={m}
            onClick={() => handleModeChange(m)}
            className="px-4 py-2 rounded text-xs font-bold tracking-wider transition-all"
            style={{
              background: mode === m ? 'hsl(var(--primary))' : 'transparent',
              color: mode === m ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border: mode === m ? 'none' : '1px solid hsl(var(--primary) / 0.25)',
            }}
          >
            {m === 'tasks' ? '📋 Tasks' : m === 'users' ? '👤 Users' : '✈ Aircraft'}
          </button>
        ))}
      </div>

      {/* Instructions + template download */}
      <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-1" style={{ color: 'hsl(var(--primary))' }}>
          {mode === 'tasks' ? 'Import Tasks (up to 1 000 rows)' : mode === 'users' ? 'Import Users (up to 500 rows)' : 'Import Aircraft S/Ns (up to 1 000 rows)'}
        </p>
        <p className="text-xs mb-3" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {mode === 'tasks'
            ? 'Required columns: taskNumber, revLevel. Optional: description. Existing tasks are updated; new tasks are inserted with a rev history seed row.'
            : mode === 'users'
            ? 'Required columns: username, badgeNumber, passcode. Optional: stampNumber (required for tech/inspector roles), role (default: tech). Existing usernames are skipped — use User Access tab to edit them.'
            : 'Required column: serialNumber. Optional: model, description. Existing serial numbers are skipped — use the Aircraft tab to edit them.'}
        </p>
        <div className="flex flex-wrap gap-2 items-center">
          <p className="text-xs font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
            Required columns: <span className="font-mono" style={{ color: 'hsl(var(--primary))' }}>{expectedHeaders.join(', ')}</span>
          </p>
          <button
            onClick={() => downloadCsv(sampleCsv, `${mode}-import-template.csv`)}
            className="px-3 py-1 rounded text-xs font-semibold transition-all"
            style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
          >
            ⬇ Download CSV Template
          </button>
        </div>
      </div>

      {/* CSV input */}
      <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)' }}>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-bold" style={{ color: 'hsl(var(--primary))' }}>Paste CSV or upload a file</p>
          <div className="flex gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              className="px-3 py-1 rounded text-xs font-semibold transition-all"
              style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}
            >
              📂 Upload .csv
            </button>
            {csvText && (
              <button
                onClick={() => { setCsvText(''); setPreview([]); setParseErr(''); setSummary(null); }}
                className="px-3 py-1 rounded text-xs font-semibold"
                style={{ background: 'hsl(var(--destructive) / 0.1)', color: 'hsl(var(--destructive))', border: '1px solid hsl(var(--destructive) / 0.3)' }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileUpload} />
        <textarea
          value={csvText}
          onChange={e => handleCsvChange(e.target.value)}
          placeholder={`Paste CSV here…\n\nExample:\n${sampleCsv}`}
          rows={8}
          className="w-full rounded border text-xs font-mono p-2 resize-y"
          style={{
            background: 'hsl(var(--background))',
            borderColor: parseErr ? 'hsl(var(--destructive) / 0.5)' : 'hsl(var(--primary) / 0.2)',
            color: 'hsl(var(--foreground))',
            outline: 'none',
          }}
        />
        {parseErr && <p className="text-xs mt-1" style={{ color: 'hsl(var(--destructive))' }}>⚠ {parseErr}</p>}
        {!parseErr && preview.length > 0 && (
          <p className="text-xs mt-1 font-semibold" style={{ color: 'hsl(var(--portal-status-green))' }}>
            ✓ {preview.length} row{preview.length !== 1 ? 's' : ''} parsed — ready to import
          </p>
        )}
      </div>

      {/* Preview table */}
      {preview.length > 0 && !parseErr && (
        <div>
          <p className="text-xs font-bold mb-2" style={{ color: 'hsl(var(--primary))' }}>Preview (first 10 rows shown)</p>
          <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '260px' }}>
            <table className="text-xs w-full border-collapse" style={{ minWidth: '400px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                  {expectedHeaders.map(h => (
                    <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 10).map((row, i) => (
                  <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.03)' }}>
                    {expectedHeaders.map(h => (
                      <td key={h} className="px-3 py-1.5 border-r border-b font-mono" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                        {h === 'passcode' ? '••••••' : (row[h] || <span style={{ color: 'hsl(var(--muted-foreground))' }}>—</span>)}
                      </td>
                    ))}
                  </tr>
                ))}
                {preview.length > 10 && (
                  <tr>
                    <td colSpan={expectedHeaders.length} className="px-3 py-2 text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      … and {preview.length - 10} more rows
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {submitErr && <p className="text-xs mt-2" style={{ color: 'hsl(var(--destructive))' }}>⚠ {submitErr}</p>}

          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="mt-3 px-5 py-2 rounded text-xs font-bold tracking-wider transition-all"
            style={{
              background: submitting ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))',
              color: 'hsl(var(--primary-foreground))',
              cursor: submitting ? 'not-allowed' : 'pointer',
            }}
          >
            {submitting
              ? `Importing ${preview.length} rows…`
              : `▶ Import ${preview.length} ${mode === 'tasks' ? 'Task' : mode === 'users' ? 'User' : 'Aircraft'}${preview.length !== 1 ? 's' : ''}`}
          </button>
        </div>
      )}

      {/* Results */}
      {summary && (
        <div className="rounded border p-4" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.03)' }}>
          {/* Summary badges */}
          <div className="flex flex-wrap gap-3 mb-4">
            <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--portal-status-green) / 0.15)', color: 'hsl(var(--portal-status-green))' }}>
              ✓ {summary.inserted} inserted
            </span>
            {summary.updated !== undefined && summary.updated > 0 && (
              <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
                ↻ {summary.updated} updated
              </span>
            )}
            {summary.skipped > 0 && (
              <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
                ⊘ {summary.skipped} skipped
              </span>
            )}
            {summary.errors > 0 && (
              <span className="px-3 py-1 rounded text-xs font-bold" style={{ background: 'hsl(var(--destructive) / 0.15)', color: 'hsl(var(--destructive))' }}>
                ✗ {summary.errors} errors
              </span>
            )}
          </div>

          {/* Per-row result table */}
          <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.15)', maxHeight: '360px' }}>
            <table className="text-xs w-full border-collapse" style={{ minWidth: '360px' }}>
              <thead>
                <tr style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))' }}>
                  <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>
                    {mode === 'tasks' ? 'Task #' : mode === 'users' ? 'Username' : 'Serial Number'}
                  </th>
                  <th className="px-3 py-2 text-left font-semibold border-b border-r" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Status</th>
                  <th className="px-3 py-2 text-left font-semibold border-b" style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>Note</th>
                </tr>
              </thead>
              <tbody>
                {summary.results.map((r, i) => (
                  <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'hsl(var(--primary) / 0.02)' }}>
                    <td className="px-3 py-1.5 border-r border-b font-mono font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--foreground))' }}>
                      {mode === 'tasks' ? r.taskNumber : mode === 'users' ? r.username : r.serialNumber}
                    </td>
                    <td className="px-3 py-1.5 border-r border-b font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: statusColor(r.status) }}>
                      {r.status}
                    </td>
                    <td className="px-3 py-1.5 border-b" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: 'hsl(var(--muted-foreground))' }}>
                      {r.message || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            onClick={() => downloadCsv(
              (mode === 'tasks' ? 'taskNumber,status,note\n' : mode === 'users' ? 'username,status,note\n' : 'serialNumber,status,note\n') +
              summary.results.map(r => `${mode === 'tasks' ? r.taskNumber : mode === 'users' ? r.username : r.serialNumber},${r.status},${r.message || ''}`).join('\n'),
              `${mode}-import-results.csv`
            )}
            className="mt-3 px-3 py-1 rounded text-xs font-semibold"
            style={{ background: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.25)' }}
          >
            ⬇ Download Results CSV
          </button>
        </div>
      )}
    </div>
  );
}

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

  const [sysStatusUnlocked, setSysStatusUnlocked] = useState(
    () => sessionStorage.getItem(SYS_STATUS_SESSION_KEY) === '1'
  );

  if (!planner) return <PinGate onUnlock={handleUnlock} />;

  const TAB_META: Record<AdminTab, { icon: string; label: string }> = {
    records:        { icon: '📋', label: 'Records' },
    users:          { icon: '👥', label: 'User Access' },
    audit:          { icon: '🔍', label: 'Audit Log' },
    'system-status': { icon: '🌐', label: 'System Status' },
    import:         { icon: '📥', label: 'Bulk Import' },
  };
  const activeTab = TAB_META[tab];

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
          style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.06)' }}
        >
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150 whitespace-nowrap"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
              onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted))'; (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--primary) / 0.4)'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted) / 0.5)'; (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--border))'; }}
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
              ShopTrack 360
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

            {tab === 'records'        && <RecordsTab />}
            {tab === 'users'          && <UsersTab />}
            {tab === 'audit'          && <AuditLogTab />}
            {tab === 'import'         && <ImportTab />}
            {tab === 'system-status'  && (
              sysStatusUnlocked
                ? <SystemStatusTab />
                : <SystemStatusGate onUnlock={() => setSysStatusUnlocked(true)} />
            )}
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
