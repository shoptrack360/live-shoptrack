import { wo_template } from 'virtual:content';
/**
 * /wo-template — Work Order Template Workflow page.
 *
 * Own login (wo_template_session in sessionStorage), own header.
 * Roles allowed: admin, qa, tech, inspector, manufacturing_engineer
 *
 * View states:
 *   'log'      — list of all WO Templates
 *   'new'      — creation form
 *   'workflow' — 7-step form for a specific WO Template
 */
import { Helmet } from '@dr.pogodin/react-helmet';
import { useState, useEffect, useCallback } from 'react';
import type { WoTemplate, WoSession } from '../components/wo-template/types';
import { woStatusLabel, woStatusColor } from '../components/wo-template/types';
import WoTemplateWorkflow from '../components/wo-template/WoTemplateWorkflow';

const SESSION_KEY = 'wo_template_session';

const ALLOWED_ROLES = ['admin', 'qa', 'tech', 'inspector', 'manufacturing_engineer'];

type ViewState = 'log' | 'new' | 'workflow';

// ── Shared styles ─────────────────────────────────────────────────────────────
const fieldClass = 'w-full px-3 py-2 rounded text-sm font-mono border outline-none transition-all bg-transparent';

function inputStyle(): React.CSSProperties {
  return {
    borderColor: 'hsl(var(--primary) / 0.35)',
    color: 'hsl(var(--foreground))',
    background: 'hsl(var(--background) / 0.6)',
  };
}

// ── Login Gate ────────────────────────────────────────────────────────────────
function WoLoginGate({ onLogin }: { onLogin: (s: WoSession) => void }) {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, passcode, module: 'wo_template' }),
      });
      const data = await res.json() as { ok?: boolean; role?: string; stampNumber?: string; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? 'Login failed');
      if (!ALLOWED_ROLES.includes(data.role ?? '')) throw new Error('Access denied for your role');
      onLogin({ username, role: data.role ?? 'tech', stampNumber: data.stampNumber });
    } catch (err) {
      setError(String(err).replace('Error: ', ''));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'hsl(var(--background))' }}>
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <p className="text-[10px] font-mono tracking-[0.2em] uppercase mb-1" style={{ color: 'hsl(var(--primary))' }}>
            Live-ShopTrack
          </p>
          <h1 className="text-xl font-bold" style={{ color: 'hsl(var(--foreground))' }}>WO Template</h1>
          <p className="text-xs mt-1" style={{ color: 'hsl(var(--muted-foreground))' }}>Sign in to access the Work Order Template workflow</p>
        </div>
        <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-3">
          <input
            className={fieldClass}
            style={inputStyle()}
            placeholder="Portal username"
            value={username}
            onChange={e => setUsername(e.target.value)}
            autoComplete="username"
          />
          <input
            type="password"
            className={fieldClass}
            style={inputStyle()}
            placeholder="Passcode"
            value={passcode}
            onChange={e => setPasscode(e.target.value)}
            autoComplete="current-password"
          />
          {error && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="py-2 rounded font-semibold text-sm"
            style={{
              background: 'hsl(var(--primary))',
              color: 'hsl(var(--primary-foreground))',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
        <div className="mt-4 text-center">
          <a href="/" className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>← Back to Portal</a>
        </div>
      </div>
    </div>
  );
}

// ── WO Log ────────────────────────────────────────────────────────────────────
function WoLog({
  session, onOpen, onNew,
}: { session: WoSession; onOpen: (wo: WoTemplate) => void; onNew: () => void }) {
  const [rows, setRows] = useState<WoTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('ALL');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/wo-template');
      const data = await res.json() as WoTemplate[];
      setRows(data);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = filter === 'ALL' ? rows : rows.filter(r => r.woStatus === filter);

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      {/* Header row */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <h2 className="text-base font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>
          WO Template Log
        </h2>
        {session.role === 'admin' && (
          <button
            onClick={onNew}
            className="px-4 py-2 rounded text-xs font-bold tracking-wider"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
          >
            + New WO Template
          </button>
        )}
      </div>

      {/* Filter chips */}
      <div className="flex flex-wrap gap-2 mb-4">
        {(['ALL', 'OPEN', 'STEP4_SIGNED', 'QA1_PASSED', 'QA1_FAILED', 'FINAL_APPROVED', 'CLOSED'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className="px-3 py-1 rounded-full text-xs font-semibold transition-all"
            style={{
              background: filter === f ? 'hsl(var(--primary))' : 'hsl(var(--muted) / 0.5)',
              color: filter === f ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
              border: filter === f ? 'none' : '1px solid hsl(var(--border) / 0.3)',
            }}
          >
            {f === 'ALL' ? 'All' : woStatusLabel(f)}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-lg p-8 text-center"
          style={{ border: '1px dashed hsl(var(--border) / 0.4)', color: 'hsl(var(--muted-foreground))' }}
        >
          <p className="text-sm">No WO Templates found.</p>
          {session.role === 'admin' && (
            <button
              onClick={onNew}
              className="mt-3 px-4 py-2 rounded text-xs font-bold"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
            >
              + Create First WO Template
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map(wo => (
            <button
              key={wo.id}
              onClick={() => onOpen(wo)}
              className="w-full text-left rounded-lg px-4 py-3 transition-all"
              style={{
                background: 'hsl(var(--card))',
                border: '1px solid hsl(var(--border) / 0.3)',
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--primary) / 0.4)'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'hsl(var(--border) / 0.3)'; }}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-bold font-mono text-sm shrink-0" style={{ color: 'hsl(var(--primary))' }}>
                    {wo.woNumber}
                  </span>
                  <span className="text-xs truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    WO #{wo.workOrderNumber} &nbsp;·&nbsp; {wo.aircraftSN} &nbsp;·&nbsp; Task {wo.taskNumber}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-semibold"
                    style={{
                      background: `${woStatusColor(wo.woStatus)}22`,
                      color: woStatusColor(wo.woStatus),
                    }}
                  >
                    {woStatusLabel(wo.woStatus)}
                  </span>
                  <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    Step {wo.currentStep > 7 ? 7 : wo.currentStep}/7
                  </span>
                </div>
              </div>
              {wo.woDescription && (
                <p className="text-xs mt-1 truncate" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {wo.woDescription}
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── New WO Form ───────────────────────────────────────────────────────────────
function WoNewForm({
  session, onCreated, onCancel,
}: { session: WoSession; onCreated: (id: number) => void; onCancel: () => void }) {
  const [form, setForm] = useState({
    workOrderNumber: '',
    aircraftSN: '',
    taskNumber: '',
    revLevel: '',
    woDescription: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [nextNum, setNextNum] = useState('WOT-…');

  useEffect(() => {
    fetch('/api/wo-template/next-number')
      .then(r => r.json() as Promise<{ nextNumber: string }>)
      .then(d => setNextNum(d.nextNumber))
      .catch(() => { /* ignore */ });
  }, []);

  function set(k: keyof typeof form, v: string) {
    setForm(prev => ({ ...prev, [k]: v }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.workOrderNumber || !form.aircraftSN || !form.taskNumber) {
      setError('Work Order #, Aircraft S/N, and Task # are required');
      return;
    }
    setSaving(true); setError('');
    try {
      const res = await fetch('/api/wo-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          woNumber: nextNum,
          workOrderNumber: form.workOrderNumber,
          aircraftSN: form.aircraftSN,
          taskNumber: form.taskNumber,
          revLevel: form.revLevel || null,
          initiatedBy: session.username,
          woDescription: form.woDescription || null,
        }),
      });
      const data = await res.json() as { ok?: boolean; id?: number; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? 'Create failed');
      onCreated(data.id!);
    } catch (err) {
      setError(String(err).replace('Error: ', ''));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6">
      <div className="flex items-center gap-3 mb-5">
        <button onClick={onCancel} className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>← Back</button>
        <h2 className="text-base font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>
          New WO Template &nbsp;
          <span style={{ color: 'hsl(var(--primary))' }}>{nextNum}</span>
        </h2>
      </div>

      <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Work Order # *</label>
            <input className={fieldClass} style={inputStyle()} value={form.workOrderNumber} onChange={e => set('workOrderNumber', e.target.value)} placeholder="e.g. WO-2024-001" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Aircraft S/N *</label>
            <input className={fieldClass} style={inputStyle()} value={form.aircraftSN} onChange={e => set('aircraftSN', e.target.value)} placeholder="e.g. SN-12345" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Task # *</label>
            <input className={fieldClass} style={inputStyle()} value={form.taskNumber} onChange={e => set('taskNumber', e.target.value)} placeholder="e.g. T-101" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Rev Level</label>
            <input className={fieldClass} style={inputStyle()} value={form.revLevel} onChange={e => set('revLevel', e.target.value)} placeholder="e.g. Rev A" />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold" style={{ color: 'hsl(var(--muted-foreground))' }}>Work Order Description</label>
          <textarea
            className={fieldClass}
            style={{ ...inputStyle(), minHeight: '80px', resize: 'vertical' }}
            value={form.woDescription}
            onChange={e => set('woDescription', e.target.value)}
            placeholder="Brief description of the work order scope…"
          />
        </div>

        {error && <p className="text-xs" style={{ color: 'hsl(var(--destructive))' }}>{error}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded text-sm font-semibold"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', opacity: saving ? 0.7 : 1 }}
          >
            {saving ? 'Creating…' : 'Create WO Template'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded text-sm"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function WoTemplatePage() {
  const [session, setSession] = useState<WoSession | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [view, setView] = useState<ViewState>('log');
  const [activeWo, setActiveWo] = useState<WoTemplate | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) setSession(JSON.parse(raw) as WoSession);
    } catch { /* ignore */ }
    setSessionLoaded(true);
  }, []);

  function handleLogin(s: WoSession) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    setSession(s);
  }

  function handleLock() {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setView('log');
    setActiveWo(null);
  }

  function openWo(wo: WoTemplate) {
    setActiveWo(wo);
    setView('workflow');
  }

  function openNew() {
    setActiveWo(null);
    setView('new');
  }

  function backToLog() {
    setActiveWo(null);
    setView('log');
  }

  async function afterCreate(id: number) {
    try {
      const res = await fetch(`/api/wo-template?id=${id}`);
      const data = await res.json() as WoTemplate;
      setActiveWo(data);
      setView('workflow');
    } catch { backToLog(); }
  }

  function handleRefresh(updated: WoTemplate) {
    setActiveWo(updated);
  }

  if (!sessionLoaded) return null;

  if (!session) {
    return (
      <>
        <Helmet>
          <title>WO Template — Live-ShopTrack</title>
          <meta name="description" content="Work Order Template workflow — internal use only." />
          <meta name="robots" content="noindex,nofollow" />
        </Helmet>
        <WoLoginGate onLogin={handleLogin} />
      </>
    );
  }

  return (
    <>
      <Helmet>
        <title>WO Template — Live-ShopTrack</title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
        <h1 className="sr-only">Work Order Template</h1>

        {/* Header */}
        <header
          className="shrink-0 flex items-center justify-between px-4 py-2 gap-3"
          style={{ borderBottom: '1px solid hsl(var(--border) / 0.3)', background: 'hsl(var(--background))' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-[10px] font-mono tracking-[0.2em] uppercase shrink-0" style={{ color: 'hsl(var(--primary))' }}>
              Live-ShopTrack
            </span>
            <span className="text-xs font-semibold truncate" style={{ color: 'hsl(var(--foreground))' }}>
              WO Template
              {activeWo && (
                <span style={{ color: 'hsl(var(--primary))' }}> — {activeWo.woNumber}</span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs hidden sm:inline" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {session.username} &nbsp;·&nbsp; {session.role}
            </span>
            <button
              onClick={handleLock}
              className="px-3 py-1 rounded text-xs font-semibold"
              style={{ background: 'hsl(var(--muted) / 0.5)', color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--border) / 0.3)' }}
            >
              Lock
            </button>
          </div>
        </header>

        {/* Sub-nav */}
        <div
          className="flex items-center justify-between px-4 pt-2 pb-0"
          style={{ borderBottom: '1px solid hsl(var(--border) / 0.2)' }}
        >
          <div className="flex items-center gap-0">
            <button
              onClick={backToLog}
              className="px-5 py-2 text-sm font-semibold transition-colors"
              style={{
                borderBottom: view === 'log' ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                color: view === 'log' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                background: 'transparent',
              }}
            >
              WO Log
            </button>
            {activeWo && (
              <button
                onClick={() => setView('workflow')}
                className="px-5 py-2 text-sm font-semibold transition-colors"
                style={{
                  borderBottom: view === 'workflow' ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                  color: view === 'workflow' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                  background: 'transparent',
                }}
              >
                {activeWo.woNumber}
              </button>
            )}
          </div>
          <a
            href="/"
            className="flex items-center gap-1 px-3 py-1.5 mb-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150 whitespace-nowrap"
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
            onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted))'; (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--primary) / 0.4)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.background = 'hsl(var(--muted) / 0.5)'; (e.currentTarget as HTMLAnchorElement).style.borderColor = 'hsl(var(--border))'; }}
          >
            ← Portal
          </a>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {view === 'log' && (
            <WoLog session={session} onOpen={openWo} onNew={openNew} />
          )}
          {view === 'new' && (
            <WoNewForm
              session={session}
              onCreated={id => void afterCreate(id)}
              onCancel={backToLog}
            />
          )}
          {view === 'workflow' && activeWo && (
            <WoTemplateWorkflow
              wo={activeWo}
              session={session}
              onRefresh={handleRefresh}
            />
          )}
        </div>

        {/* Footer */}
        <footer
          className="shrink-0 mt-auto"
          style={{ borderTop: '1px solid hsl(var(--border) / 0.5)', background: 'hsl(var(--background))' }}
        >
          <div className="max-w-5xl mx-auto px-8 py-1 flex items-center justify-between gap-4">
            <span className="text-[10px] font-mono tracking-[0.18em] uppercase shrink-0" style={{ color: 'hsl(var(--primary))' }}>
              Live-ShopTrack
            </span>
            <span className="text-[10px] font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
              All actions are audit-logged · ShopTrack Live v2.4.1
            </span>
            <span className="text-[10px] font-mono tracking-[0.12em] uppercase shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Confidential
            </span>
          </div>
        </footer>
      </div>
    </>
  );
}
