import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import ModuleLoginGate, { clearModuleSession } from '../components/ModuleLoginGate';
import { tooling_cert } from 'virtual:content';

// ── Date helpers ──────────────────────────────────────────────────────────────
// Normalize any date string to YYYY-MM-DD for <input type="date">.
// Accepts: "2026-10-17", "10/17/2026", "17/10/2026" (ambiguous — treated as MM/DD).
function toInputDate(val: string | null | undefined): string {
  if (!val) return '';
  // Already ISO
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  // MM/DD/YYYY
  const m = val.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return '';
}

// ── Auth fetch helper ─────────────────────────────────────────────────────────
function adminFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const token = sessionStorage.getItem('lst_portal_token')
    || localStorage.getItem('lst_portal_token');
  if (token) headers.set('X-Portal-Token', token);
  return fetch(url, { ...init, headers });
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface ToolRecord {
  id: number;
  toolId: string;
  toolName: string;
  description: string | null;
  certificationDate: string | null;
  expiryDate: string | null;
  certifiedBy: string | null;
  active: boolean;
  createdAt: string;
}

type ToolStatus = 'current' | 'due-in-60' | 'due-soon' | 'past-due' | 'inactive';
type StatusFilter = 'all' | ToolStatus;
type View = 'dashboard' | 'add' | 'edit';


// ── Status logic ──────────────────────────────────────────────────────────────

function getStatus(tool: ToolRecord): ToolStatus {
  if (!tool.active) return 'inactive';
  if (!tool.expiryDate) return 'current';
  const now = new Date();
  const expiry = new Date(tool.expiryDate);
  const diffDays = Math.floor((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'past-due';
  if (diffDays <= 30) return 'due-soon';
  if (diffDays <= 60) return 'due-in-60';
  return 'current';
}

function statusLabel(s: ToolStatus) {
  if (s === 'current') return 'Current';
  if (s === 'due-in-60') return 'Due in 60';
  if (s === 'due-soon') return 'Due in 30';
  if (s === 'past-due') return 'Past Due';
  return 'Inactive';
}

function statusColor(s: ToolStatus): string {
  if (s === 'current') return 'hsl(var(--portal-status-green))';
  if (s === 'due-in-60') return 'hsl(var(--primary))';
  if (s === 'due-soon') return 'hsl(var(--portal-status-amber))';
  if (s === 'past-due') return 'hsl(var(--portal-status-red))';
  return 'hsl(var(--muted-foreground))';
}

function statusBg(s: ToolStatus): string {
  if (s === 'current') return 'hsl(var(--portal-status-green) / 0.1)';
  if (s === 'due-in-60') return 'hsl(var(--primary) / 0.1)';
  if (s === 'due-soon') return 'hsl(var(--portal-status-amber) / 0.1)';
  if (s === 'past-due') return 'hsl(var(--portal-status-red) / 0.1)';
  return 'hsl(var(--muted) / 0.5)';
}

function daysUntilExpiry(expiryDate: string | null): string {
  if (!expiryDate) return '—';
  const now = new Date();
  const expiry = new Date(expiryDate);
  const diff = Math.floor((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diff < 0) return `${Math.abs(diff)}d overdue`;
  if (diff === 0) return 'Expires today';
  return `${diff}d remaining`;
}

// ── Shared style helpers ──────────────────────────────────────────────────────

const labelCls = 'text-[9px] font-mono font-semibold tracking-[0.2em] uppercase';
const fieldCls = 'w-full px-3 py-2 rounded-sm text-xs font-mono bg-transparent outline-none transition-colors duration-150';
const fieldStyle = (focused: boolean) => ({
  border: `1px solid hsl(var(--primary) / ${focused ? '0.6' : '0.2'})`,
  color: 'hsl(var(--foreground))',
  background: 'hsl(var(--background))'
});

function Reticle({ corner }: {corner: 'tl' | 'tr' | 'bl' | 'br';}) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0', tr: 'top-0 right-0',
    bl: 'bottom-0 left-0', br: 'bottom-0 right-0'
  };
  return (
    <div className={`absolute ${pos[corner]} w-3 h-3 pointer-events-none`}
    style={{
      borderTop: corner.startsWith('b') ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
      borderBottom: corner.startsWith('t') ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
      borderLeft: corner.endsWith('r') ? 'none' : '1px solid hsl(var(--primary) / 0.5)',
      borderRight: corner.endsWith('l') ? 'none' : '1px solid hsl(var(--primary) / 0.5)'
    }} />);


}

// ── Focused input helper ──────────────────────────────────────────────────────

function FocusedInput({
  label, value, onChange, type = 'text', placeholder, required



}: {label: string;value: string;onChange: (v: string) => void;type?: string;placeholder?: string;required?: boolean;}) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <label className={labelCls} style={{ color: 'hsl(var(--primary))' }}>{label}{required && ' *'}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className={fieldCls}
        style={fieldStyle(focused)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)} />
      
    </div>);

}

// ── Status chip ───────────────────────────────────────────────────────────────

function StatusChip({ status }: {status: ReturnType<typeof getStatus>;}) {
  return (
    <span
      className="text-[9px] font-mono font-semibold tracking-[0.15em] uppercase px-2 py-0.5 rounded-sm"
      style={{ color: statusColor(status), background: statusBg(status), border: `1px solid ${statusColor(status)}33` }}>
      
      {statusLabel(status)}
    </span>);

}

// ── Tool icon ─────────────────────────────────────────────────────────────────

function ToolIcon({ size = 16 }: {size?: number;}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
    </svg>);

}

// ── Add / Edit Form ───────────────────────────────────────────────────────────

interface ToolFormProps {
  initial?: ToolRecord;
  onSave: (record: ToolRecord) => void;
  onCancel: () => void;
  authUser: string;
  isReadOnly?: boolean;
}

function ToolForm({ initial, onSave, onCancel, authUser, isReadOnly = false }: ToolFormProps) {
  const [toolId, setToolId] = useState(initial?.toolId ?? '');
  const [toolName, setToolName] = useState(initial?.toolName ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [certificationDate, setCertDate] = useState(toInputDate(initial?.certificationDate));
  const [expiryDate, setExpiryDate] = useState(toInputDate(initial?.expiryDate));
  const [certifiedBy, setCertifiedBy] = useState(initial?.certifiedBy ?? '');
  const [active, setActive] = useState(initial?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!(toolId ?? '').trim()) {setError('Tool ID is required.');return;}
    if (!(toolName ?? '').trim()) {setError('Tool name is required.');return;}
    setSaving(true);
    try {
      const isEdit = !!initial;
      const url = isEdit ? `/api/admin/tooling-certs/${initial!.id}` : '/api/admin/tooling-certs';
      const method = isEdit ? 'PUT' : 'POST';

      // Debug: identify null values before trim
      const vals = { toolId, toolName, description, certificationDate, expiryDate, certifiedBy, authUser };
      const nullKeys = Object.entries(vals).filter(([, v]) => v === null).map(([k]) => k);
      if (nullKeys.length) throw new Error(`DEBUG null fields: ${nullKeys.join(', ')}`);

      const res = await adminFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolId: (toolId ?? '').trim(),
          toolName: (toolName ?? '').trim(),
          description: (description ?? '').trim() || null,
          certificationDate: (certificationDate ?? '').trim() || null,
          expiryDate: (expiryDate ?? '').trim() || null,
          certifiedBy: (certifiedBy ?? '').trim() || null,
          active,
          changedBy: authUser ?? null,
        })
      });
      const data = (await res.json()) as ToolRecord & {error?: string; message?: string;};
      if (!res.ok) throw new Error(data.message ?? data.error ?? `Save failed (${res.status})`);
      onSave(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: 'easeOut' as const }}
      className="relative rounded-sm p-6 flex flex-col gap-5"
      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-sm flex items-center justify-center" style={{ background: 'hsl(var(--primary) / 0.12)', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))' }}>
            <ToolIcon size={14} />
          </div>
          <span className="text-[10px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--primary))' }}>
            {initial ? 'Edit Tool Record' : 'Add Tool Record'}
          </span>
        </div>
        <button onClick={onCancel} className="text-xs font-mono px-3 py-1 rounded-sm transition-colors duration-150"
        style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
          Cancel
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FocusedInput label="Tool ID" value={toolId} onChange={setToolId} placeholder="e.g. TOOL-001" required />
          <FocusedInput label="Tool Name" value={toolName} onChange={setToolName} placeholder="e.g. Torque Wrench" required />
        </div>
        <FocusedInput label="Description" value={description} onChange={setDescription} placeholder="Optional description" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FocusedInput label="Certification Date" value={certificationDate} onChange={setCertDate} type="date" />
          <FocusedInput label="Expiry Date" value={expiryDate} onChange={setExpiryDate} type="date" />
        </div>
        <FocusedInput label="Certified By" value={certifiedBy} onChange={setCertifiedBy} placeholder="Inspector / certifying authority" />

        {/* Active toggle */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActive((v) => !v)}
            className="relative w-9 h-5 rounded-full transition-colors duration-200 flex-shrink-0"
            style={{ background: active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground) / 0.4)' }}>
            
            <span
              className="absolute top-0.5 w-4 h-4 rounded-full transition-transform duration-200"
              style={{ background: 'hsl(var(--background))', transform: active ? 'translateX(18px)' : 'translateX(2px)' }} />
            
          </button>
          <span className={labelCls} style={{ color: active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>
            {active ? 'Active' : 'Inactive'}
          </span>
        </div>

        {error &&
        <p className="text-xs font-mono px-3 py-2 rounded-sm"
        style={{ color: 'hsl(var(--portal-status-red))', background: 'hsl(var(--portal-status-red) / 0.08)', border: '1px solid hsl(var(--portal-status-red) / 0.2)' }}>
            {error}
          </p>
        }

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={saving || isReadOnly}
            className="flex-1 py-2 rounded-sm text-xs font-semibold tracking-widest uppercase transition-all duration-150"
            style={{ background: saving || isReadOnly ? 'hsl(var(--primary) / 0.5)' : 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            {isReadOnly ? 'View Only' : saving ? 'Saving…' : initial ? 'Save Changes' : 'Add Tool'}
          </button>
        </div>
      </form>
    </motion.div>);

}

// ── Tool Detail Panel ─────────────────────────────────────────────────────────

interface ToolDetailProps {
  tool: ToolRecord;
  onEdit: () => void;
  onBack: () => void;
}

function ToolDetail({ tool, onEdit, onBack }: ToolDetailProps) {
  const status = getStatus(tool);
  const days = daysUntilExpiry(tool.expiryDate);

  const rows: {label: string;value: string | null;}[] = [
  { label: 'Tool ID', value: tool.toolId },
  { label: 'Tool Name', value: tool.toolName },
  { label: 'Description', value: tool.description },
  { label: 'Certification Date', value: tool.certificationDate },
  { label: 'Expiry Date', value: tool.expiryDate },
  { label: 'Certified By', value: tool.certifiedBy },
  { label: 'Days Remaining', value: days },
  { label: 'Record Created', value: tool.createdAt ? new Date(tool.createdAt).toLocaleDateString() : null }];


  return (
    <motion.div
      key={tool.id}
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -8 }}
      transition={{ duration: 0.22, ease: 'easeOut' as const }}
      className="relative rounded-sm p-5 flex flex-col gap-4"
      style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}>
      
      <Reticle corner="tl" /><Reticle corner="tr" /><Reticle corner="bl" /><Reticle corner="br" />

      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-mono tracking-[0.2em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {tool.toolId}
            </span>
            <StatusChip status={status} />
          </div>
          <h2 className="text-sm font-semibold" style={{ color: 'hsl(var(--foreground))' }}>{tool.toolName}</h2>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <button onClick={onBack} className="text-[10px] font-mono px-2.5 py-1 rounded-sm transition-colors duration-150"
          style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.15)' }}>
            ← Back
          </button>
          <button onClick={onEdit} className="text-[10px] font-mono px-2.5 py-1 rounded-sm transition-colors duration-150"
          style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)', background: 'hsl(var(--primary) / 0.06)' }}>
            Edit
          </button>
        </div>
      </div>

      {/* Status bar */}
      <div className="rounded-sm px-4 py-3 flex items-center justify-between"
      style={{ background: statusBg(status), border: `1px solid ${statusColor(status)}33` }}>
        <span className="text-xs font-mono font-semibold" style={{ color: statusColor(status) }}>
          {statusLabel(status)}
        </span>
        <span className="text-xs font-mono" style={{ color: statusColor(status) }}>
          {days}
        </span>
      </div>

      {/* Detail rows */}
      <div className="flex flex-col gap-2.5">
        {rows.map(({ label, value }) =>
        <div key={label} className="flex flex-col gap-0.5">
            <span className={labelCls} style={{ color: 'hsl(var(--primary) / 0.7)' }}>{label}</span>
            <span className="text-xs font-mono" style={{ color: value ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))' }}>
              {value ?? '—'}
            </span>
          </div>
        )}
      </div>

      {/* Active badge */}
      <div className="flex items-center gap-2 pt-1">
        <span className={labelCls} style={{ color: 'hsl(var(--muted-foreground))' }}>Status</span>
        <span className="text-[9px] font-mono font-semibold tracking-[0.15em] uppercase px-2 py-0.5 rounded-sm"
        style={{
          color: tool.active ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))',
          background: tool.active ? 'hsl(var(--portal-status-green) / 0.1)' : 'hsl(var(--muted) / 0.5)',
          border: `1px solid ${tool.active ? 'hsl(var(--portal-status-green) / 0.3)' : 'hsl(var(--muted-foreground) / 0.2)'}`
        }}>
          {tool.active ? 'Active' : 'Inactive'}
        </span>
      </div>
    </motion.div>);

}

// ── Main tracker content ──────────────────────────────────────────────────────

interface TrackerContentProps {
  authUser: string;
  authRole: string;
  onLock: () => void;
  isReadOnly?: boolean;
}

function TrackerContent({ authUser, authRole, onLock, isReadOnly = false }: TrackerContentProps) {
  const canAddTool = ['admin', 'system', 'owner'].includes((authRole ?? '').toLowerCase());
  const navigate = useNavigate();
  const [tools, setTools] = useState<ToolRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selected, setSelected] = useState<ToolRecord | null>(null);
  const [view, setView] = useState<View>('dashboard');
  const [editTarget, setEditTarget] = useState<ToolRecord | null>(null);

  const fetchTools = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/tooling-certs');
      if (res.ok) {
        const data = (await res.json()) as ToolRecord[];
        setTools(Array.isArray(data) ? data : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {void fetchTools();}, [fetchTools]);

  // Derived filtered list
  const filtered = tools.filter((t) => {
    if (filter === 'all') return true;
    return getStatus(t) === filter;
  });

  // KPI counts
  const counts = {
    all: tools.length,
    current: tools.filter((t) => getStatus(t) === 'current').length,
    'due-in-60': tools.filter((t) => getStatus(t) === 'due-in-60').length,
    'due-soon': tools.filter((t) => getStatus(t) === 'due-soon').length,
    'past-due': tools.filter((t) => getStatus(t) === 'past-due').length,
    inactive: tools.filter((t) => getStatus(t) === 'inactive').length
  };

  function handleSave(record: ToolRecord) {
    setTools((prev) => {
      const idx = prev.findIndex((t) => t.id === record.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = record;
        return next;
      }
      return [...prev, record];
    });
    setSelected(record);
    setView('dashboard');
    setEditTarget(null);
  }

  function handleEdit(tool: ToolRecord) {
    setEditTarget(tool);
    setView('edit');
  }

  const STATUS_FILTERS: {key: StatusFilter;label: string;}[] = [
  { key: 'all', label: 'All' },
  { key: 'current', label: 'Current' },
  { key: 'due-soon', label: 'Due in 30' },
  { key: 'due-in-60', label: 'Due in 60' },
  { key: 'past-due', label: 'Past Due' },
  { key: 'inactive', label: 'Inactive' }];


  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--background))' }}>
      <Helmet>
        <title>Tooling Cert Tracker — ShopTrack 360</title>
        <meta name="description" content="Tooling certification tracker for ShopTrack 360. Admin access required." />
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      {/* Page header */}
      <div className="flex items-center justify-between px-4 sm:px-6 pt-8 pb-4">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1">
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
          </p>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>{tooling_cert.pageTitle}</h1>
          <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>{authUser}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canAddTool && (
            <button
              onClick={() => {setView('add');setEditTarget(null);setSelected(null);}}
              className="text-[10px] font-mono px-2.5 py-1.5 rounded-sm transition-all duration-150 whitespace-nowrap"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
              {tooling_cert.addButtonLabel}
            </button>
          )}
          <button
            onClick={onLock}
            className="text-[10px] font-mono px-2.5 py-1.5 rounded-sm transition-all duration-150 whitespace-nowrap"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}>
            {tooling_cert.lockButtonLabel}
          </button>
          <button
            onClick={() => navigate('/')}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}>
            ← Workspace
          </button>
        </div>
      </div>
      {/* KPI strip */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-px border-b" style={{ borderColor: 'hsl(var(--primary) / 0.1)', background: 'hsl(var(--primary) / 0.05)' }}>
        {STATUS_FILTERS.map(({ key, label }) => {
          const count = counts[key as keyof typeof counts];
          const active = filter === key;
          const color = key === 'current' ? 'hsl(var(--portal-status-green))' :
          key === 'due-in-60' ? 'hsl(var(--primary))' :
          key === 'due-soon' ? 'hsl(var(--portal-status-amber))' :
          key === 'past-due' ? 'hsl(var(--portal-status-red))' :
          key === 'inactive' ? 'hsl(var(--muted-foreground))' :
          'hsl(var(--primary))';
          return (
            <button
              key={key}
              onClick={() => setFilter(key as StatusFilter)}
              className="flex flex-col items-center justify-center py-3 gap-0.5 transition-colors duration-150"
              style={{
                background: active ? 'hsl(var(--card))' : 'transparent',
                borderBottom: active ? `2px solid ${color}` : '2px solid transparent', color: "#0cede6"
              }}>
              
              <span className="text-lg font-bold font-mono leading-none" style={{ color }}>{count}</span>
              <span className="text-[9px] font-mono tracking-[0.15em] uppercase" style={{ color: active ? color : 'hsl(var(--muted-foreground))' }}>{label}</span>
            </button>);

        })}
      </div>
      {/* Body */}
      <div className="flex-1 flex flex-col lg:flex-row gap-0 overflow-hidden">

        {/* Left — tool list */}
        <div className="w-full lg:w-72 xl:w-80 flex-shrink-0 border-b lg:border-b-0 lg:border-r overflow-y-auto"
        style={{ borderColor: 'hsl(var(--primary) / 0.1)', maxHeight: 'calc(100vh - 130px)' }}>
          {loading ?
          <div className="flex items-center justify-center py-16">
              <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</span>
            </div> :
          filtered.length === 0 ?
          <div className="flex flex-col items-center justify-center py-16 gap-2 px-6 text-center">
              <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {filter === 'all' ? 'No tools in database.' : `No ${filter.replace('-', ' ')} tools.`}
              </span>
            </div> :

          <div className="flex flex-col">
              {filtered.map((tool) => {
              const status = getStatus(tool);
              const isSelected = selected?.id === tool.id;
              return (
                <button
                  key={tool.id}
                  onClick={() => {setSelected(tool);setView('dashboard');}}
                  className="w-full text-left px-4 py-3 flex items-start gap-3 transition-colors duration-100 border-b"
                  style={{
                    borderColor: 'hsl(var(--primary) / 0.08)',
                    background: isSelected ? 'hsl(var(--primary) / 0.07)' : 'transparent',
                    borderLeft: isSelected ? `2px solid ${statusColor(status)}` : '2px solid transparent'
                  }}>
                  
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>{tool.toolId}</span>
                        <StatusChip status={status} />
                      </div>
                      <p className="text-xs font-medium truncate" style={{ color: 'hsl(var(--foreground))' }}>{tool.toolName}</p>
                      {tool.expiryDate &&
                    <p className="text-[10px] font-mono mt-0.5" style={{ color: statusColor(status) }}>
                          {daysUntilExpiry(tool.expiryDate)}
                        </p>
                    }
                    </div>
                  </button>);

            })}
            </div>
          }
        </div>

        {/* Right — detail / form */}
        <div className="flex-1 p-4 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 130px)' }}>
          <AnimatePresence mode="wait">
            {view === 'add' &&
            <ToolForm
              key="add"
              authUser={authUser}
              isReadOnly={isReadOnly}
              onSave={handleSave}
              onCancel={() => setView('dashboard')} />

            }
            {view === 'edit' && editTarget &&
            <ToolForm
              key={`edit-${editTarget.id}`}
              initial={editTarget}
              authUser={authUser}
              isReadOnly={isReadOnly}
              onSave={(rec) => {
                handleSave(rec);
                setSelected(rec);
              }}
              onCancel={() => {setView('dashboard');}} />

            }
            {view === 'dashboard' && selected &&
            <ToolDetail
              key={`detail-${selected.id}`}
              tool={tools.find((t) => t.id === selected.id) ?? selected}
              onEdit={() => handleEdit(tools.find((t) => t.id === selected.id) ?? selected)}
              onBack={() => setSelected(null)} />

            }
            {view === 'dashboard' && !selected &&
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center justify-center h-64 gap-3">
              
                <div className="w-10 h-10 rounded-sm flex items-center justify-center" style={{ background: 'hsl(var(--primary) / 0.08)', border: '1px solid hsl(var(--primary) / 0.2)', color: 'hsl(var(--primary) / 0.5)' }}>
                  <ToolIcon size={18} />
                </div>
                <p className="text-xs font-mono text-center" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {tooling_cert.emptyStateMessage}
                </p>
              </motion.div>
            }
          </AnimatePresence>
        </div>
      </div>
    </div>);

}

// ── Page export ───────────────────────────────────────────────────────────────

export default function ToolingCertPage() {
  const [isReadOnly, setIsReadOnly] = useState(() =>
    !['admin', 'system', 'owner'].includes((sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase())
  );
  const navigate = useNavigate();
  const [authUser, setAuthUser] = useState('');
  const [authRole, setAuthRole] = useState('');

  function handleLock() {
    clearModuleSession('tooling-cert');
    navigate('/');
  }

  return (
    <ModuleLoginGate
      module="tooling-cert"
      onAuth={(username, role) => { setAuthUser(username); setAuthRole(role); sessionStorage.setItem('lst_portal_role', role); setIsReadOnly(!['admin', 'system', 'owner'].includes(role)); }}>
      <TrackerContent authUser={authUser} authRole={authRole} onLock={handleLock} isReadOnly={isReadOnly} />
    </ModuleLoginGate>);

}