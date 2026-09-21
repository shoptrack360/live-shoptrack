import { useState, useEffect, useCallback } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { admin_profile } from 'virtual:content';

// ── Types ──────────────────────────────────────────────────────────────────────
interface UserRow {
  id: number;
  username: string;
  badgeNumber: string;
  stampNumber: string | null;
  hasPasscode: boolean;
  role: string;
  active: boolean;
}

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
};

function roleColor(role: string): string {
  if (role === 'admin')      return 'hsl(var(--primary))';
  if (role === 'planner')    return 'hsl(var(--portal-status-green))';
  if (role === 'mrb')        return 'hsl(var(--portal-status-amber))';
  if (role === 'leadership') return 'hsl(var(--accent))';
  if (role === 'qa')         return 'hsl(var(--portal-status-amber))';
  return 'hsl(var(--muted-foreground))';
}

// ── Shared styles ──────────────────────────────────────────────────────────────
const fieldClass = 'w-full px-3 py-2 rounded text-sm font-mono border outline-none transition-all bg-transparent';
const btnPrimary = 'px-4 py-2 rounded text-xs font-bold tracking-wider transition-all';
const btnDanger  = 'px-3 py-1.5 rounded text-xs font-bold tracking-wider transition-all';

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
    setDone(true);
    setSaving(false);
    onDone();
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
            <button
              onClick={onClose}
              className="px-4 py-2 rounded text-xs font-bold"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >Close</button>
          </div>
        ) : (
          <>
            <input
              type="password"
              placeholder="New passcode"
              value={newCode}
              onChange={e => { setNewCode(e.target.value); setErr(''); }}
              autoFocus
              autoComplete="new-password"
              className="w-full px-3 py-2 rounded text-sm font-mono border outline-none bg-transparent mb-3"
              style={{ borderColor: 'hsl(var(--primary) / 0.35)', color: 'hsl(var(--foreground))' }}
            />
            {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
            <div className="flex gap-2 justify-end">
              <button
                onClick={onClose}
                className="px-3 py-1.5 rounded text-xs font-bold"
                style={{ background: 'hsl(var(--muted) / 0.3)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
              >Cancel</button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-1.5 rounded text-xs font-bold"
                style={{ background: saving ? 'hsl(var(--muted))' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', cursor: saving ? 'wait' : 'pointer' }}
              >{saving ? 'Saving…' : '✓ Set Passcode'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Users Panel ────────────────────────────────────────────────────────────────
function UsersPanel() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [username, setUsername]   = useState('');
  const [badge, setBadge]         = useState('');
  const [stamp, setStamp]         = useState('');
  const [passcode, setPasscode]   = useState('');
  const [role, setRole]           = useState('tech');
  const [adding, setAdding]       = useState(false);
  const [err, setErr]             = useState('');
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);

  const needsStamp = STAMP_ROLES.includes(role);

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/users').then(r => r.json()).then(setRows).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function handleAdd() {
    if (!username.trim() || !badge.trim() || !passcode.trim()) {
      setErr('Username, badge number, and passcode are required');
      return;
    }
    if (needsStamp && !stamp.trim()) {
      setErr('Stamp number is required for Tech and Inspector roles');
      return;
    }
    setAdding(true); setErr('');
    const res = await fetch('/api/admin/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, badgeNumber: badge, stampNumber: stamp || undefined, passcode, role }),
    });
    if (!res.ok) { const d = await res.json(); setErr(d.error || 'Failed'); }
    else { setUsername(''); setBadge(''); setStamp(''); setPasscode(''); setRole('tech'); load(); }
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
      {resetTarget && (
        <ResetPasscodeModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={() => { load(); setResetTarget(null); }}
        />
      )}
      {/* Add user form */}
      <div className="rounded border p-4 mb-5" style={{ borderColor: 'hsl(var(--primary) / 0.2)', background: 'hsl(var(--primary) / 0.04)' }}>
        <p className="text-xs font-bold mb-3" style={{ color: 'hsl(var(--primary))' }}>+ Add User</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-3">
          <input
            placeholder="Username *"
            value={username}
            onChange={e => setUsername(e.target.value)}
            className={fieldClass} style={inputStyle()}
          />
          <input
            placeholder="Badge Number *"
            value={badge}
            onChange={e => setBadge(e.target.value)}
            className={fieldClass} style={inputStyle()}
          />
          <input
            placeholder={needsStamp ? 'Stamp # *' : 'Stamp # (optional — Tech/Inspector only)'}
            value={stamp}
            onChange={e => setStamp(e.target.value)}
            className={fieldClass}
            style={{ ...inputStyle(), opacity: needsStamp ? 1 : 0.5 }}
          />
          <input
            placeholder="Passcode *"
            type="password"
            value={passcode}
            onChange={e => setPasscode(e.target.value)}
            className={fieldClass} style={inputStyle()}
          />
          <select value={role} onChange={e => { setRole(e.target.value); setStamp(''); }} className={fieldClass} style={inputStyleWithCursor()}>
            <option value="tech"       style={{ background: 'hsl(var(--background))' }}>Tech</option>
            <option value="inspector"  style={{ background: 'hsl(var(--background))' }}>Inspector</option>
            <option value="qa"         style={{ background: 'hsl(var(--background))' }}>QA</option>
            <option value="planner"    style={{ background: 'hsl(var(--background))' }}>Product Planner</option>
            <option value="mrb"        style={{ background: 'hsl(var(--background))' }}>MRB Eng</option>
            <option value="leadership" style={{ background: 'hsl(var(--background))' }}>Leadership</option>
            <option value="admin"      style={{ background: 'hsl(var(--background))' }}>Admin</option>
          </select>
        </div>
        {err && <p className="text-xs mb-2" style={{ color: 'hsl(var(--destructive))' }}>{err}</p>}
        <PrimaryBtn onClick={handleAdd} disabled={adding}>{adding ? 'Adding…' : '+ Add User'}</PrimaryBtn>
      </div>

      {/* User table */}
      <p className="text-xs mb-2" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {loading ? 'Loading…' : `${rows.length} user${rows.length !== 1 ? 's' : ''} registered`}
      </p>
      <div className="overflow-auto rounded border" style={{ borderColor: 'hsl(var(--primary) / 0.2)', maxHeight: '400px' }}>
        <table className="text-xs w-full border-collapse" style={{ minWidth: '700px' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))' }}>
              {['Username', 'Badge #', 'Stamp #', 'Passcode', 'Role', 'Status', 'Actions'].map(h => (
                <th key={h} className="px-3 py-2 text-left font-semibold border-b border-r whitespace-nowrap"
                  style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading ? (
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
                <td className="px-3 py-1.5 border-r border-b font-mono tracking-widest" style={{ borderColor: 'hsl(var(--primary) / 0.08)', color: r.hasPasscode ? 'hsl(var(--portal-status-green))' : 'hsl(var(--destructive))' }}>
                  {r.hasPasscode ? '••••  ✓' : 'NOT SET'}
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

// ── Main Profile Page ──────────────────────────────────────────────────────────
export default function AdminProfilePage() {
  return (
    <>
      <Helmet>
        <title>Admin — Live-ShopTrack</title>
        <meta name="description" content="Manage user accounts, roles, passcodes, and activation status." />
        <link rel="canonical" href="/admin-profile" />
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
              👤 Admin
            </span>
          </div>
          <span className="text-xs font-bold tracking-widest uppercase font-mono" style={{ color: 'hsl(var(--foreground))' }}>
            Live-ShopTrack
          </span>
        </div>

        {/* Content */}
        <div className="flex-1 p-4 md:p-8 overflow-auto">
          <div className="max-w-4xl mx-auto">
            {/* Section header */}
            <div className="flex items-center gap-2 mb-6">
              <span className="text-lg">👤</span>
              <h1 className="text-sm font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
                <span>{admin_profile.sectionTitle}</span>
              </h1>
              <div className="flex-1 h-px ml-2" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
            </div>

            <p className="text-xs mb-6" style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span>{admin_profile.sectionDescription}</span>
            </p>

            <UsersPanel />
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{admin_profile.footerNote}</span>
          </span>
        </div>
      </div>
    </>
  );
}
