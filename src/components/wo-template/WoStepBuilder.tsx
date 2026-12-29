/**
 * WoStepBuilder — dynamic planning step editor for a WO.
 * Lets planners add, edit, reorder, and update status of custom steps
 * on top of the fixed 6/7-step workflow.
 */
import { useState, useEffect, useCallback } from 'react';
import type { WoTemplate, WoSession } from './types';

interface WoStep {
  id: number;
  woId: number;
  stepNumber: number;
  title: string;
  description: string | null;
  team: string | null;
  estimatedHours: number | null;
  status: string;
  assignedTo: string | null;
  notes: string | null;
}

interface Props {
  wo: WoTemplate;
  session: WoSession;
}

const STATUS_OPTIONS = ['planned', 'in-progress', 'complete', 'hold'];

const statusColor: Record<string, string> = {
  planned:      'hsl(var(--muted-foreground))',
  'in-progress':'hsl(var(--primary))',
  complete:     '#16a34a',
  hold:         '#d97706',
};

export default function WoStepBuilder({ wo, session }: Props) {
  const [steps, setSteps] = useState<WoStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrated, setMigrated] = useState(true);
  const [migrating, setMigrating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add form state
  const [addTitle, setAddTitle] = useState('');
  const [addDesc, setAddDesc] = useState('');
  const [addTeam, setAddTeam] = useState('');
  const [addHours, setAddHours] = useState('');
  const [addAssigned, setAddAssigned] = useState('');
  const [addNotes, setAddNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit form state
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editTeam, setEditTeam] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editAssigned, setEditAssigned] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const token = sessionStorage.getItem('wo_template_session')
    ? JSON.parse(sessionStorage.getItem('wo_template_session') ?? '{}').token as string | undefined
    : undefined;

  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const fetchSteps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/wo-template/steps?woId=${wo.id}`, { headers: authHeaders });
      if (res.status === 500) { setMigrated(false); setLoading(false); return; }
      const data = await res.json() as { records: WoStep[] };
      setSteps(data.records ?? []);
      setMigrated(true);
    } catch {
      setMigrated(false);
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wo.id]);

  useEffect(() => { void fetchSteps(); }, [fetchSteps]);

  async function runMigration() {
    setMigrating(true);
    try {
      await fetch('/api/admin/migrate/wo-steps', { method: 'POST', headers: authHeaders });
      await fetchSteps();
    } finally {
      setMigrating(false);
    }
  }

  async function handleAdd() {
    if (!addTitle.trim()) return;
    setSaving(true);
    try {
      await fetch('/api/wo-template/steps', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          woId: wo.id,
          title: addTitle.trim(),
          description: addDesc.trim() || undefined,
          team: addTeam.trim() || undefined,
          estimatedHours: addHours ? Number(addHours) : undefined,
          assignedTo: addAssigned.trim() || undefined,
          notes: addNotes.trim() || undefined,
        }),
      });
      setAddTitle(''); setAddDesc(''); setAddTeam('');
      setAddHours(''); setAddAssigned(''); setAddNotes('');
      setShowAddForm(false);
      await fetchSteps();
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(id: number, status: string) {
    await fetch(`/api/wo-template/steps/${id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status }),
    });
    setSteps(prev => prev.map(s => s.id === id ? { ...s, status } : s));
  }

  function startEdit(step: WoStep) {
    setEditingId(step.id);
    setEditTitle(step.title);
    setEditDesc(step.description ?? '');
    setEditTeam(step.team ?? '');
    setEditHours(step.estimatedHours != null ? String(step.estimatedHours) : '');
    setEditAssigned(step.assignedTo ?? '');
    setEditNotes(step.notes ?? '');
  }

  async function saveEdit(id: number) {
    setSaving(true);
    try {
      await fetch(`/api/wo-template/steps/${id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDesc.trim() || null,
          team: editTeam.trim() || null,
          estimatedHours: editHours ? Number(editHours) : null,
          assignedTo: editAssigned.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });
      setEditingId(null);
      await fetchSteps();
    } finally {
      setSaving(false);
    }
  }

  async function reorder(idx: number, dir: 'up' | 'down') {
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= steps.length) return;
    // eslint-disable-next-line security/detect-object-injection
    const a = steps[idx];
    // eslint-disable-next-line security/detect-object-injection
    const b = steps[swapIdx];
    // Swap stepNumbers
    await Promise.all([
      fetch(`/api/wo-template/steps/${a.id}`, {
        method: 'PATCH', headers: authHeaders,
        body: JSON.stringify({ stepNumber: b.stepNumber }),
      }),
      fetch(`/api/wo-template/steps/${b.id}`, {
        method: 'PATCH', headers: authHeaders,
        body: JSON.stringify({ stepNumber: a.stepNumber }),
      }),
    ]);
    await fetchSteps();
  }

  const totalHours = steps.reduce((s, r) => s + (r.estimatedHours ?? 0), 0);
  const isReadOnly = session.role === 'auditor';

  const inputCss: React.CSSProperties = {
    background: 'hsl(var(--muted) / 0.4)',
    border: '1px solid hsl(var(--border))',
    borderRadius: 4,
    color: 'hsl(var(--foreground))',
    fontSize: 12,
    padding: '4px 8px',
    width: '100%',
    fontFamily: 'var(--font-sans)',
  };

  if (!migrated) {
    return (
      <div className="p-6">
        <div style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))', borderRadius: 8, padding: 20 }}>
          <p className="text-sm mb-3" style={{ color: 'hsl(var(--foreground))' }}>
            The <code>wo_steps</code> table hasn't been created yet.
          </p>
          <button
            onClick={() => void runMigration()}
            disabled={migrating}
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', borderRadius: 4, padding: '6px 16px', fontSize: 12, cursor: 'pointer' }}>
            {migrating ? 'Running…' : 'Run Migration'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-5">
      {/* Subbar */}
      <div className="flex items-center gap-4 mb-4 flex-wrap">
        <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {wo.woNumber}
        </span>
        <span className="text-xs" style={{ color: 'hsl(var(--foreground))' }}>
          {steps.length} step{steps.length !== 1 ? 's' : ''}
        </span>
        {totalHours > 0 && (
          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {totalHours}h est.
          </span>
        )}
        <div className="ml-auto flex gap-2">
          <button
            onClick={() => void fetchSteps()}
            style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', borderRadius: 4, padding: '4px 12px', fontSize: 11, cursor: 'pointer', color: 'hsl(var(--foreground))' }}>
            Refresh
          </button>
          {!isReadOnly && (
            <button
              onClick={() => setShowAddForm(v => !v)}
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', borderRadius: 4, padding: '4px 12px', fontSize: 11, cursor: 'pointer' }}>
              + Add Step
            </button>
          )}
        </div>
      </div>

      {/* Add form */}
      {showAddForm && !isReadOnly && (
        <div style={{ background: 'hsl(var(--muted) / 0.3)', border: '1px solid hsl(var(--border))', borderRadius: 6, padding: 14, marginBottom: 16 }}>
          <p className="text-xs font-semibold mb-3" style={{ color: 'hsl(var(--foreground))' }}>New Step</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
            <div>
              <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Title *</label>
              <input value={addTitle} onChange={e => setAddTitle(e.target.value)} style={inputCss} placeholder="Step title" />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Team</label>
              <input value={addTeam} onChange={e => setAddTeam(e.target.value)} style={inputCss} placeholder="e.g. Avionics" />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigned To</label>
              <input value={addAssigned} onChange={e => setAddAssigned(e.target.value)} style={inputCss} placeholder="Name or stamp" />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Est. Hours</label>
              <input value={addHours} onChange={e => setAddHours(e.target.value)} type="number" min="0" style={inputCss} placeholder="0" />
            </div>
            <div className="md:col-span-2">
              <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Description</label>
              <textarea value={addDesc} onChange={e => setAddDesc(e.target.value)} rows={2} style={{ ...inputCss, resize: 'vertical' }} placeholder="Optional description" />
            </div>
            <div className="md:col-span-2">
              <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Notes</label>
              <textarea value={addNotes} onChange={e => setAddNotes(e.target.value)} rows={2} style={{ ...inputCss, resize: 'vertical' }} placeholder="Optional notes" />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void handleAdd()} disabled={saving || !addTitle.trim()}
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', borderRadius: 4, padding: '5px 14px', fontSize: 11, cursor: 'pointer', opacity: saving || !addTitle.trim() ? 0.6 : 1 }}>
              {saving ? 'Saving…' : 'Add Step'}
            </button>
            <button onClick={() => setShowAddForm(false)}
              style={{ background: 'transparent', border: '1px solid hsl(var(--border))', borderRadius: 4, padding: '5px 14px', fontSize: 11, cursor: 'pointer', color: 'hsl(var(--muted-foreground))' }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Steps table */}
      {loading ? (
        <p className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading steps…</p>
      ) : steps.length === 0 ? (
        <div style={{ border: '1px dashed hsl(var(--border))', borderRadius: 6, padding: 24, textAlign: 'center' }}>
          <p className="text-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>No planning steps yet. Add the first step above.</p>
        </div>
      ) : (
        <div style={{ border: '1px solid hsl(var(--border))', borderRadius: 6, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--muted) / 0.4)', borderBottom: '1px solid hsl(var(--border))' }}>
                {['#', 'Title / Description', 'Team', 'Est h', 'Assigned', 'Status', ''].map(h => (
                  <th key={h} style={{ padding: '6px 10px', textAlign: 'left', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'hsl(var(--muted-foreground))', fontWeight: 600 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {steps.map((step, idx) => (
                <>
                  <tr key={step.id} style={{ borderBottom: '1px solid hsl(var(--border) / 0.5)', background: editingId === step.id ? 'hsl(var(--muted) / 0.2)' : 'transparent' }}>
                    <td style={{ padding: '8px 10px', color: 'hsl(var(--muted-foreground))', fontFamily: 'monospace', fontSize: 11 }}>{step.stepNumber}</td>
                    <td style={{ padding: '8px 10px', maxWidth: 260 }}>
                      <div style={{ fontWeight: 600, color: 'hsl(var(--foreground))' }}>{step.title}</div>
                      {step.description && <div style={{ color: 'hsl(var(--muted-foreground))', fontSize: 11, marginTop: 2 }}>{step.description}</div>}
                    </td>
                    <td style={{ padding: '8px 10px', color: 'hsl(var(--muted-foreground))' }}>{step.team ?? '—'}</td>
                    <td style={{ padding: '8px 10px', color: 'hsl(var(--muted-foreground))' }}>{step.estimatedHours ?? '—'}</td>
                    <td style={{ padding: '8px 10px', color: 'hsl(var(--muted-foreground))' }}>{step.assignedTo ?? '—'}</td>
                    <td style={{ padding: '8px 10px' }}>
                      {isReadOnly ? (
                        <span style={{ fontSize: 11, color: statusColor[step.status] ?? 'hsl(var(--foreground))' }}>{step.status}</span>
                      ) : (
                        <select
                          value={step.status}
                          onChange={e => void handleStatusChange(step.id, e.target.value)}
                          style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))', borderRadius: 3, fontSize: 11, padding: '2px 6px', color: statusColor[step.status] ?? 'hsl(var(--foreground))' }}>
                          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      )}
                    </td>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                      {!isReadOnly && (
                        <div className="flex gap-1">
                          <button onClick={() => void reorder(idx, 'up')} disabled={idx === 0}
                            style={{ background: 'transparent', border: '1px solid hsl(var(--border))', borderRadius: 3, padding: '1px 6px', fontSize: 10, cursor: idx === 0 ? 'default' : 'pointer', opacity: idx === 0 ? 0.3 : 1, color: 'hsl(var(--foreground))' }}>↑</button>
                          <button onClick={() => void reorder(idx, 'down')} disabled={idx === steps.length - 1}
                            style={{ background: 'transparent', border: '1px solid hsl(var(--border))', borderRadius: 3, padding: '1px 6px', fontSize: 10, cursor: idx === steps.length - 1 ? 'default' : 'pointer', opacity: idx === steps.length - 1 ? 0.3 : 1, color: 'hsl(var(--foreground))' }}>↓</button>
                          <button onClick={() => editingId === step.id ? setEditingId(null) : startEdit(step)}
                            style={{ background: editingId === step.id ? 'hsl(var(--primary))' : 'transparent', color: editingId === step.id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))', borderRadius: 3, padding: '1px 8px', fontSize: 10, cursor: 'pointer' }}>
                            {editingId === step.id ? 'Close' : 'Edit'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                  {editingId === step.id && (
                    <tr key={`edit-${step.id}`} style={{ background: 'hsl(var(--muted) / 0.15)', borderBottom: '1px solid hsl(var(--border))' }}>
                      <td colSpan={7} style={{ padding: '12px 14px' }}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
                          <div>
                            <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Title</label>
                            <input value={editTitle} onChange={e => setEditTitle(e.target.value)} style={inputCss} />
                          </div>
                          <div>
                            <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Team</label>
                            <input value={editTeam} onChange={e => setEditTeam(e.target.value)} style={inputCss} />
                          </div>
                          <div>
                            <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Assigned To</label>
                            <input value={editAssigned} onChange={e => setEditAssigned(e.target.value)} style={inputCss} />
                          </div>
                          <div>
                            <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Est. Hours</label>
                            <input value={editHours} onChange={e => setEditHours(e.target.value)} type="number" min="0" style={inputCss} />
                          </div>
                          <div className="md:col-span-2">
                            <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Description</label>
                            <textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} rows={2} style={{ ...inputCss, resize: 'vertical' }} />
                          </div>
                          <div className="md:col-span-2">
                            <label className="text-[10px] uppercase tracking-wide mb-1 block" style={{ color: 'hsl(var(--muted-foreground))' }}>Notes</label>
                            <textarea value={editNotes} onChange={e => setEditNotes(e.target.value)} rows={2} style={{ ...inputCss, resize: 'vertical' }} />
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => void saveEdit(step.id)} disabled={saving}
                            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', borderRadius: 4, padding: '5px 14px', fontSize: 11, cursor: 'pointer' }}>
                            {saving ? 'Saving…' : 'Save'}
                          </button>
                          <button onClick={() => setEditingId(null)}
                            style={{ background: 'transparent', border: '1px solid hsl(var(--border))', borderRadius: 4, padding: '5px 14px', fontSize: 11, cursor: 'pointer', color: 'hsl(var(--muted-foreground))' }}>
                            Cancel
                          </button>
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
    </div>
  );
}
