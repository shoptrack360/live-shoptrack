import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router';
import { timesheet } from 'virtual:content';
import ModuleLoginGate from '../components/ModuleLoginGate';
import IndirectHoursPanel from '../components/IndirectHoursPanel';
import NcrClockInForm from '../components/NcrClockInForm';

// ── Types ─────────────────────────────────────────────────────────────────────

type ClockMode = 'task' | 'shop-ncr' | 'rec-ncr' | 'indirect';

interface TimesheetRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  ncrNumber?: string | null;
  poNumber?: string | null;
  kitNumber?: string | null;
  partNumber?: string | null;
  rework: boolean;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
  qaStatus: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: '2-digit', day: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

function statusColor(s: string): string {
  const u = s.toUpperCase();
  if (u === 'COMPLETE') return 'hsl(var(--portal-status-green))';
  if (u === 'IN PROGRESS') return 'hsl(var(--primary))';
  if (u === 'REWORK') return 'hsl(var(--portal-status-amber))';
  return 'hsl(var(--muted-foreground))';
}

function Reticle({ corner }: { corner: 'tl' | 'tr' | 'bl' | 'br' }) {
  const pos: Record<string, string> = {
    tl: 'top-0 left-0 border-t border-l',
    tr: 'top-0 right-0 border-t border-r',
    bl: 'bottom-0 left-0 border-b border-l',
    br: 'bottom-0 right-0 border-b border-r',
  };
  return (
    <span
      className={`absolute w-4 h-4 ${pos[corner]}`}
      style={{ borderColor: 'hsl(var(--primary))' }}
    />
  );
}

// ── Shared select style helpers ───────────────────────────────────────────────

function onSelectFocus(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onSelectBlur(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}
function onInputFocus(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onInputBlur(e: React.FocusEvent<HTMLInputElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}

function selectStyle(): React.CSSProperties {
  return {
    background: 'hsl(var(--background))',
    border: '1px solid hsl(var(--primary) / 0.3)',
    color: 'hsl(var(--foreground))',
    appearance: 'none',
    WebkitAppearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%230ea5e9' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 10px center',
    paddingRight: '28px',
  };
}

// ── Clock-In Form ─────────────────────────────────────────────────────────────

interface ClockInFormProps {
  onSuccess: (row: TimesheetRow) => void;
  isReadOnly?: boolean;
}

function ClockInForm({ onSuccess, isReadOnly = false }: ClockInFormProps) {
  const [name, setName] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_user') ?? '') : ''
  );
  // Stamp is always sourced from session — never user-editable.
  const [stampNumber] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_stamp') ?? '') : ''
  );
  const sessionRole = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_role') ?? '') : '';
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole);
  const [aircraftNumber, setAircraftNumber] = useState('');
  const [taskNumber, setTaskNumber] = useState('');
  const [rework, setRework] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [aircraftOptions, setAircraftOptions] = useState<string[]>([]);
  const [taskOptions, setTaskOptions] = useState<string[]>([]);
  const [dropdownsLoading, setDropdownsLoading] = useState(true);
  const [tasksLoading, setTasksLoading] = useState(false);

  // Initial load — fetch aircraft list + static task list (no S/N yet)
  useEffect(() => {
    fetch('/api/timesheet/dropdowns')
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { aircraft: string[]; tasks: string[] }) => {
        setAircraftOptions(data.aircraft);
        setTaskOptions(data.tasks);
      })
      .catch(() => { /* keep empty — user can still type */ })
      .finally(() => setDropdownsLoading(false));
  }, []);

  // Re-fetch task list with S/N-resolved rev levels whenever aircraft selection changes
  function handleAircraftChange(sn: string) {
    setAircraftNumber(sn);
    setTaskNumber(''); // clear stale task selection
    if (!sn) return;
    setTasksLoading(true);
    fetch(`/api/timesheet/dropdowns?aircraftSN=${encodeURIComponent(sn)}`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { tasks: string[] }) => {
        setTaskOptions(data.tasks);
      })
      .catch(() => { /* keep existing options on error */ })
      .finally(() => setTasksLoading(false));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    // Admin/system/owner have no stamp — only require stamp for regular tech accounts
    if (!name || (!stampNumber && !isAdminRole) || !aircraftNumber || !taskNumber) {
      setError('All fields are required.');
      return;
    }
    setLoading(true);
    try {
      // The task dropdown value is the full display string: "01-0300  (Rev B)"
      // Split it into bare taskNumber + taskRevLevel before sending to the API.
      const parenIdx = taskNumber.lastIndexOf('(');
      const bareTask = parenIdx > 0
        ? taskNumber.slice(0, parenIdx).trim()
        : taskNumber.trim();
      const revMatch = taskNumber.match(/\(([^)]+)\)\s*$/);
      const resolvedRevLevel = revMatch ? revMatch[1].trim() : undefined;

      const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/timesheet/clock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(portalToken ? { 'X-Portal-Token': portalToken } : {}) },
        body: JSON.stringify({
          name,
          stampNumber,
          aircraftNumber,
          taskNumber: bareTask,
          taskRevLevel: resolvedRevLevel,
          rework,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Clock-in failed');
      }
      const row: TimesheetRow = await res.json();
      onSuccess(row);
      setName(''); setAircraftNumber(''); setTaskNumber(''); setRework(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clock-in failed');
    } finally {
      setLoading(false);
    }
  }

  const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
  const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Tech Name */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{timesheet.form.fields.nameLabel}</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={timesheet.form.fields.namePlaceholder}
            className={fieldClass}
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            disabled={isReadOnly}
          />
        </div>

        {/* Stamp # — read-only, sourced from session */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{timesheet.form.fields.stampLabel}</span>
          </label>
          <div
            className={`${fieldClass} flex items-center`}
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))', opacity: 0.6, cursor: 'default', userSelect: 'none' }}
          >
            {stampNumber ? '••••' : <span style={{ color: 'hsl(var(--muted-foreground))' }}>No stamp</span>}
          </div>
        </div>

        {/* Aircraft S/N — dropdown */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{timesheet.form.fields.aircraftLabel}</span>
          </label>
          <select
            value={aircraftNumber}
            onChange={e => handleAircraftChange(e.target.value)}
            className={fieldClass}
            style={selectStyle()}
            onFocus={onSelectFocus}
            onBlur={onSelectBlur}
            disabled={dropdownsLoading || isReadOnly}
          >
            <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
              {dropdownsLoading ? 'Loading…' : timesheet.form.fields.aircraftPlaceholder}
            </option>
            {aircraftOptions.map(opt => (
              <option key={opt} value={opt} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* Task # — combined Task + Rev dropdown */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{timesheet.form.fields.taskLabel}</span>
          </label>
          <select
            value={taskNumber}
            onChange={e => setTaskNumber(e.target.value)}
            className={fieldClass}
            style={selectStyle()}
            onFocus={onSelectFocus}
            onBlur={onSelectBlur}
            disabled={dropdownsLoading || tasksLoading || isReadOnly}
          >
            <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
              {dropdownsLoading || tasksLoading ? 'Loading…' : timesheet.form.fields.taskPlaceholder}
            </option>
            {taskOptions.map(opt => (
              <option key={opt} value={opt} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Rework toggle */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setRework(r => !r)}
          className="relative w-10 h-5 rounded-full transition-colors duration-200 flex-shrink-0"
          style={{ background: rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted))' }}
          aria-pressed={rework}
          aria-label="Toggle rework"
          disabled={isReadOnly}
        >
          <span
            className="absolute top-0.5 w-4 h-4 rounded-full transition-transform duration-200"
            style={{
              background: 'hsl(var(--foreground))',
              transform: rework ? 'translateX(1.25rem)' : 'translateX(0.125rem)',
            }}
          />
        </button>
        <span
          className="text-xs font-mono font-semibold"
          style={{ color: rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}
        >
          {rework ? <span>{timesheet.form.reworkOn}</span> : <span>{timesheet.form.reworkOff}</span>}
        </span>
        {rework && (
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}>
            Hours → Rework Bucket
          </span>
        )}
      </div>

      {error && (
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{error}</p>
      )}

      <motion.button
        type="submit"
        disabled={loading || isReadOnly}
        className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150 disabled:opacity-50"
        style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--portal-btn-text))' }}
        whileHover={{ filter: 'brightness(1.15)' }}
        whileTap={{ scale: 0.98 }}
      >
        {loading ? <span>{timesheet.form.submittingLabel}</span> : <span>{isReadOnly ? 'View Only' : timesheet.form.submitLabel}</span>}
      </motion.button>
    </form>
  );
}

// ── Stamp Verify Mini-Gate ─────────────────────────────────────────────────────

interface StampGateProps {
  label: string;
  onConfirm: (stamp: string) => void;
  onCancel: () => void;
  error: string;
  loading: boolean;
}

function StampGate({ label, onConfirm, onCancel, error, loading }: StampGateProps) {
  const [stamp, setStamp] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (stamp.trim()) onConfirm(stamp.trim());
  }

  return (
    <motion.form
      onSubmit={handleSubmit}
      className="flex flex-col gap-2 pt-1"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.15 }}
    >
      <span className="text-[10px] font-mono tracking-[0.15em] uppercase" style={{ color: 'hsl(var(--muted-foreground))' }}>
        {label}
      </span>
      <div className="flex gap-2">
        <input
          type="password"
          value={stamp}
          onChange={e => setStamp(e.target.value)}
          placeholder="Stamp #"
          autoFocus
          className="flex-1 rounded-sm px-3 py-2 text-sm font-mono outline-none transition-all duration-150"
          style={{
            background: 'hsl(var(--background))',
            border: '1px solid hsl(var(--primary) / 0.5)',
            color: 'hsl(var(--foreground))',
          }}
          onFocus={e => { e.currentTarget.style.border = '1px solid hsl(var(--primary))'; e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)'; }}
          onBlur={e => { e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.5)'; e.currentTarget.style.boxShadow = 'none'; }}
          disabled={loading}
        />
        <button
          type="submit"
          disabled={loading || !stamp.trim()}
          className="px-3 py-2 rounded-sm text-[11px] font-mono font-bold tracking-[0.08em] uppercase transition-all duration-150 disabled:opacity-50"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
        >
          {loading ? '…' : 'OK'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-3 py-2 rounded-sm text-[11px] font-mono tracking-[0.08em] uppercase transition-all duration-150"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}
        >
          ✕
        </button>
      </div>
      {error && (
        <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{error}</span>
      )}
    </motion.form>
  );
}

// ── Paused Task Card ───────────────────────────────────────────────────────────

interface PausedCardProps {
  row: TimesheetRow;
  onResume: (row: TimesheetRow) => void;
  isReadOnly?: boolean;
  sessionRole?: string;
}

function PausedCard({ row, onResume, isReadOnly = false, sessionRole = '' }: PausedCardProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);

  async function handleResume(stamp: string) {
    // Admin/system/owner bypass stamp match — they have no stamp
    if (!isAdminRole && stamp !== row.stampNumber) {
      setError('Stamp number does not match. Try again.');
      return;
    }
    setError('');
    setLoading(true);
    const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    try {
      const res = await fetch('/api/timesheet/clock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(portalToken ? { 'X-Portal-Token': portalToken } : {}) },
        body: JSON.stringify({
          name: row.name,
          stampNumber: row.stampNumber,
          aircraftNumber: row.aircraftNumber,
          taskNumber: row.taskNumber,
          rework: row.rework,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Resume failed');
      }
      const newRow: TimesheetRow = await res.json();
      setGateOpen(false);
      onResume(newRow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resume failed');
      setLoading(false);
    }
  }

  return (
    <motion.div
      className="relative rounded-sm p-4 flex flex-col gap-3"
      style={{
        background: 'hsl(var(--card))',
        border: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.4)' : 'hsl(var(--primary) / 0.3)'}`,
      }}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.2 }}
    >
      {/* top accent line */}
      <div className="absolute top-0 left-0 right-0 h-px" style={{ background: row.rework ? 'hsl(var(--portal-status-amber) / 0.5)' : 'hsl(var(--primary) / 0.4)' }} />

      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-xs font-bold font-mono truncate" style={{ color: 'hsl(var(--foreground))' }}>
            {row.aircraftNumber} — {row.taskNumber}
          </span>
          <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Paused · {row.rework ? <span style={{ color: 'hsl(var(--portal-status-amber))' }}>Rework</span> : 'Standard'} · {row.totalHours ?? '0'}h logged
          </span>
        </div>
        <span className="shrink-0 text-[9px] font-mono font-bold tracking-[0.15em] px-2 py-0.5 rounded-sm" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' }}>
          PAUSED
        </span>
      </div>

      {!isReadOnly && (
        <>
          {!gateOpen ? (
            <button
              type="button"
              onClick={() => { setError(''); setGateOpen(true); }}
              className="w-full py-2 rounded-sm text-[11px] font-mono font-bold tracking-[0.1em] uppercase transition-all duration-150"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
              onMouseEnter={e => { e.currentTarget.style.opacity = '0.85'; }}
              onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
            >
              ▶ Resume
            </button>
          ) : (
            <AnimatePresence>
              <StampGate
                key="resume-gate"
                label="Enter your stamp number to resume"
                onConfirm={handleResume}
                onCancel={() => { setGateOpen(false); setError(''); }}
                error={error}
                loading={loading}
              />
            </AnimatePresence>
          )}
        </>
      )}
    </motion.div>
  );
}

// ── Active Session Card ────────────────────────────────────────────────────────

interface ActiveCardProps {
  row: TimesheetRow;
  onClockOut: (id: number, status: 'IN PROGRESS' | 'COMPLETE') => void;
  clockingOut: boolean;
  isReadOnly?: boolean;
  sessionRole?: string;
}

function ActiveCard({ row, onClockOut, clockingOut, isReadOnly = false, sessionRole = '' }: ActiveCardProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole);
  const [elapsed, setElapsed] = useState('');
  // gate state: null = no gate, 'pause' | 'complete' = which action is pending
  const [gateAction, setGateAction] = useState<'pause' | 'complete' | null>(null);
  const [gateError, setGateError] = useState('');

  useEffect(() => {
    function tick() {
      const diff = Date.now() - new Date(row.dateTimeIn).getTime();
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setElapsed(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [row.dateTimeIn]);

  function handleGateConfirm(stamp: string) {
    // Admin/system/owner bypass stamp match — they have no stamp
    if (!isAdminRole && stamp !== row.stampNumber) {
      setGateError('Stamp number does not match. Try again.');
      return;
    }
    const action = gateAction;
    setGateAction(null);
    setGateError('');
    if (action === 'pause') onClockOut(row.id, 'IN PROGRESS');
    if (action === 'complete') onClockOut(row.id, 'COMPLETE');
  }

  return (
    <motion.div
      className="relative rounded-sm p-5 flex flex-col gap-3"
      style={{ background: 'hsl(var(--card))', border: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.6)' : 'hsl(var(--primary) / 0.5)'}` }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.25 }}
    >
      <div className="absolute top-0 left-0 right-0 h-px" style={{ background: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--primary))' }} />

      {row.rework && (
        <div className="absolute top-2 right-2 text-[9px] font-mono font-bold tracking-[0.15em] px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)', color: 'hsl(var(--portal-status-amber))' }}>
          REWORK
        </div>
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{row.name}</span>
          <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {row.rework ? 'Rework task' : 'Standard task'}
          </span>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold font-mono tabular-nums" style={{ color: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--primary))' }}>{elapsed}</div>
          <div className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{timesheet.activeSessions.elapsedLabel}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono">
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{timesheet.activeSessions.fields.aircraft}</span>
        <span style={{ color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</span>
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{timesheet.activeSessions.fields.task}</span>
        <span style={{ color: 'hsl(var(--foreground))' }}>{row.taskNumber}</span>
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{timesheet.activeSessions.fields.rework}</span>
        <span style={{ color: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>
          {row.rework
            ? <span>{timesheet.activeSessions.fields.reworkYes}</span>
            : <span>{timesheet.activeSessions.fields.reworkNo}</span>}
        </span>
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{timesheet.activeSessions.fields.timeIn}</span>
        <span style={{ color: 'hsl(var(--foreground))' }}>{formatDateTime(row.dateTimeIn)}</span>
      </div>

      {/* Clock Out buttons — gated by stamp verification */}
      {!isReadOnly && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[10px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Clock Out</span>

          <AnimatePresence mode="wait">
            {gateAction ? (
              <StampGate
                key="clockout-gate"
                label={gateAction === 'pause' ? 'Enter stamp to pause task' : 'Enter stamp to complete task'}
                onConfirm={handleGateConfirm}
                onCancel={() => { setGateAction(null); setGateError(''); }}
                error={gateError}
                loading={clockingOut}
              />
            ) : (
              <motion.div
                key="clockout-buttons"
                className="grid grid-cols-2 gap-0"
                style={{ border: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.4)' : 'hsl(var(--primary) / 0.3)'}`, borderRadius: '2px', overflow: 'hidden' }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.1 }}
              >
                <motion.button
                  type="button"
                  onClick={() => { setGateError(''); setGateAction('pause'); }}
                  disabled={clockingOut}
                  className="py-2.5 text-center text-xs font-mono font-semibold tracking-[0.08em] transition-all duration-150 disabled:opacity-50"
                  style={{
                    background: 'transparent',
                    color: 'hsl(var(--muted-foreground))',
                    borderRight: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.4)' : 'hsl(var(--primary) / 0.3)'}`,
                  }}
                  whileHover={{ background: 'hsl(var(--muted) / 0.5)', color: 'hsl(var(--foreground))' }}
                  whileTap={{ scale: 0.97 }}
                >
                  In Progress
                </motion.button>
                <motion.button
                  type="button"
                  onClick={() => { setGateError(''); setGateAction('complete'); }}
                  disabled={clockingOut}
                  className="py-2.5 text-center text-xs font-mono font-semibold tracking-[0.08em] disabled:opacity-50"
                  style={{ background: 'transparent', color: 'hsl(var(--foreground))' }}
                  whileHover={{ background: 'hsl(var(--primary) / 0.18)', color: 'hsl(var(--primary))' }}
                  whileTap={{ scale: 0.97 }}
                >
                  {clockingOut
                    ? <span>{timesheet.activeSessions.clockingOutLabel}</span>
                    : 'Completed'}
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function TimesheetPage() {
  const navigate = useNavigate();
  const [isReadOnly, setIsReadOnly] = useState(() =>
    ['visitor', 'demo'].includes(sessionStorage.getItem('lst_portal_role') ?? '')
  );
  
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Resolve initial mode from deep-link (?mode=shop-ncr&ncr=NCR-26-0001)
  // or from navigate state (tab: 'indirect')
  const deepLinkMode = searchParams.get('mode') as ClockMode | null;
  const [mode, setMode] = useState<ClockMode>(() => {
    if (deepLinkMode === 'shop-ncr' || deepLinkMode === 'rec-ncr') return deepLinkMode;
    if ((location.state as { tab?: string } | null)?.tab === 'indirect') return 'indirect';
    return 'task';
  });

  // Pre-fill NCR number from deep-link
  const prefillNcr = searchParams.get('ncr') ?? undefined;
  const [activeSessions, setActiveSessions] = useState<TimesheetRow[]>([]);
  const [allRows, setAllRows] = useState<TimesheetRow[]>([]);
  const [clockingOut, setClockingOut] = useState<number | null>(null);
  const [submittingQA, setSubmittingQA] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  const fetchActive = useCallback(async () => {
    try {
      const res = await fetch('/api/timesheet/active');
      if (res.ok) setActiveSessions(await res.json());
    } catch { /* silent */ }
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const res = await fetch('/api/timesheet');
      if (res.ok) setAllRows(await res.json());
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchActive();
    fetchAll();
  }, [fetchActive, fetchAll]);

  // Paused rows and active rows for the currently logged-in user.
  // If a real stamp is present, filter to that stamp only.
  // Admin/owner have no stamp — show all rows (supervisor view).
  const myStamp = sessionStorage.getItem('lst_portal_stamp') ?? '';
  const hasStamp = myStamp.trim() !== '';
  const portalRole = sessionStorage.getItem('lst_portal_role') ?? '';
  const pausedRows = allRows.filter(r =>
    r.status === 'IN PROGRESS' && r.dateTimeOut !== null &&
    (!hasStamp || r.stampNumber === myStamp)
  );
  const myActiveSessions = hasStamp
    ? activeSessions.filter(r => r.stampNumber === myStamp)
    : activeSessions;

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  function handleClockInSuccess(row: TimesheetRow) {
    setActiveSessions(prev => [row, ...prev]);
    setAllRows(prev => [row, ...prev]);
    showToast(`✓ ${row.name} clocked in — ${row.logId}`);
  }

  function handleResumeSuccess(row: TimesheetRow) {
    setActiveSessions(prev => [row, ...prev]);
    setAllRows(prev => [row, ...prev]);
    showToast(`▶ ${row.name} resumed — ${row.logId}`);
  }

  async function handleClockOut(id: number, status: 'IN PROGRESS' | 'COMPLETE') {
    setClockingOut(id);
    try {
      const res = await fetch('/api/timesheet/clock-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('Clock-out failed');
      const updated: TimesheetRow = await res.json();
      setActiveSessions(prev => prev.filter(r => r.id !== id));
      setAllRows(prev => prev.map(r => r.id === id ? updated : r));
      const label = status === 'COMPLETE'
        ? `✓ ${updated.name} completed — ${updated.totalHours}h`
        : `⏸ ${updated.name} paused — ${updated.totalHours}h`;
      showToast(label);
    } catch {
      showToast('Clock-out failed. Try again.');
    } finally {
      setClockingOut(null);
    }
  }

  async function handleSubmitForQA(id: number, name: string) {
    setSubmittingQA(id);
    try {
      const res = await fetch('/api/qa/submit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'TASK', id }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? 'Submit failed');
      }
      setAllRows(prev => prev.map(r => r.id === id ? { ...r, qaStatus: 'PENDING_QA' } : r));
      showToast(`✓ ${name} submitted for QA inspection`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Submit for QA failed');
    } finally {
      setSubmittingQA(null);
    }
  }

  return (
    <ModuleLoginGate module="timesheet" onAuth={(_username, role, stamp) => {
      if (stamp) sessionStorage.setItem('lst_portal_stamp', stamp);
      sessionStorage.setItem('lst_portal_role', role);
      setIsReadOnly(['visitor', 'demo'].includes(role));
    }}>
    <>
      <Helmet>
        <title>Task Timesheet — ShopTrack 360</title>
        <meta name="description" content="Module 1: Tech clock-in and clock-out time tracking for shop floor tasks." />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://shoptrack360.com/timesheet" />
      </Helmet>

      <main
        className="relative min-h-screen w-full"
        style={{ background: 'hsl(var(--background))' }}
      >
        {/* Background grid */}
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(hsl(var(--primary) / 0.04) 1px, transparent 1px),
              linear-gradient(90deg, hsl(var(--primary) / 0.04) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px',
          }}
        />

        {/* Top bar */}
        <div
          className="sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 py-3 border-b"
          style={{
            background: 'hsl(var(--background) / 0.95)',
            borderColor: 'hsl(var(--primary) / 0.2)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-1 px-3 py-1.5 rounded-sm text-[9px] font-mono font-semibold tracking-[0.1em] uppercase transition-all duration-150 whitespace-nowrap"
              style={{ background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', color: 'hsl(var(--foreground))' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--muted))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.4)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'hsl(var(--muted) / 0.5)'; e.currentTarget.style.borderColor = 'hsl(var(--border))'; }}
            >
              <span>← {timesheet.topbar.backLabel}</span>
            </button>
            <span style={{ color: 'hsl(var(--primary) / 0.3)' }}>|</span>
            <span className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
              <span>{timesheet.topbar.moduleLabel}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="inline-block w-1.5 h-1.5 rounded-full"
              style={{ background: 'hsl(var(--portal-status-green))' }}
            />
            <span className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {activeSessions.length} Active
            </span>
          </div>
        </div>

        {/* Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              className="fixed top-14 left-1/2 z-50 -translate-x-1/2 px-5 py-2.5 rounded-sm text-xs font-mono font-semibold"
              style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--portal-btn-text))' }}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-8">

          {/* Page heading + mode toggle */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h1 className="text-lg font-bold font-mono tracking-wide" style={{ color: 'hsl(var(--foreground))' }}>
                <span>{timesheet.heading.title}</span>
              </h1>
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{timesheet.heading.subtitle}</span>
              </p>
            </div>

            {/* Mode toggle */}
            <div
              className="inline-flex rounded-sm overflow-hidden self-start flex-wrap"
              style={{ border: '1px solid hsl(var(--primary) / 0.3)' }}
            >
              <button
                type="button"
                onClick={() => setMode('task')}
                className="px-4 py-2 text-[10px] font-mono font-semibold tracking-[0.12em] uppercase transition-all duration-150"
                style={{
                  background: mode === 'task' ? 'hsl(var(--primary))' : 'transparent',
                  color: mode === 'task' ? 'hsl(var(--portal-btn-text))' : 'hsl(var(--muted-foreground))',
                  borderRight: '1px solid hsl(var(--primary) / 0.3)',
                }}
              >
                Task Work
              </button>
              <button
                type="button"
                onClick={() => setMode('shop-ncr')}
                className="px-4 py-2 text-[10px] font-mono font-semibold tracking-[0.12em] uppercase transition-all duration-150"
                style={{
                  background: mode === 'shop-ncr' ? 'hsl(var(--portal-status-amber))' : 'transparent',
                  color: mode === 'shop-ncr' ? 'hsl(var(--background))' : 'hsl(var(--muted-foreground))',
                  borderRight: '1px solid hsl(var(--primary) / 0.3)',
                }}
              >
                Shop NCR
              </button>
              <button
                type="button"
                onClick={() => setMode('rec-ncr')}
                className="px-4 py-2 text-[10px] font-mono font-semibold tracking-[0.12em] uppercase transition-all duration-150"
                style={{
                  background: mode === 'rec-ncr' ? 'hsl(var(--portal-status-amber))' : 'transparent',
                  color: mode === 'rec-ncr' ? 'hsl(var(--background))' : 'hsl(var(--muted-foreground))',
                  borderRight: '1px solid hsl(var(--primary) / 0.3)',
                }}
              >
                Rec NCR
              </button>
              <button
                type="button"
                onClick={() => setMode('indirect')}
                className="px-4 py-2 text-[10px] font-mono font-semibold tracking-[0.12em] uppercase transition-all duration-150"
                style={{
                  background: mode === 'indirect' ? 'hsl(var(--portal-status-amber))' : 'transparent',
                  color: mode === 'indirect' ? 'hsl(var(--background))' : 'hsl(var(--muted-foreground))',
                }}
              >
                Indirect Hours
              </button>
            </div>
          </div>

          {/* Indirect Hours Panel */}
          <AnimatePresence mode="wait">
            {mode === 'indirect' && (
              <motion.div
                key="indirect"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
              >
                <IndirectHoursPanel isReadOnly={isReadOnly} />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Shop NCR Panel */}
          <AnimatePresence mode="wait">
            {mode === 'shop-ncr' && (
              <motion.div
                key="shop-ncr"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Left — Shop NCR Clock-In Form */}
                  <div
                    className="relative rounded-sm p-6 flex flex-col gap-5"
                    style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--portal-status-amber) / 0.35)' }}
                  >
                    <div className="absolute top-0 left-0 right-0 h-px" style={{ background: 'hsl(var(--portal-status-amber))' }} />
                    <div className="flex flex-col gap-1">
                      <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                        Shop NCR Clock-In
                      </p>
                      <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Select an active NCR — S/N and Task auto-populate
                      </p>
                    </div>
                    <div className="h-px w-full" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)' }} />
                    <NcrClockInForm
                      ncrMode="shop-ncr"
                      onSuccess={handleClockInSuccess}
                      isReadOnly={isReadOnly}
                      prefillNcr={prefillNcr}
                    />
                  </div>

                  {/* Right — Active Sessions */}
                  <div className="flex flex-col gap-4">
                    <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Active Sessions
                    </p>
                    {activeSessions.length === 0 ? (
                      <div
                        className="rounded-sm p-6 flex items-center justify-center"
                        style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--portal-status-amber) / 0.2)' }}
                      >
                        <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                          No active sessions
                        </span>
                      </div>
                    ) : (
                      <AnimatePresence>
                        {activeSessions.map(row => (
                          <ActiveCard
                            key={row.id}
                            row={row}
                            onClockOut={handleClockOut}
                            clockingOut={clockingOut === row.id}
                            isReadOnly={isReadOnly}
                            sessionRole={portalRole}
                          />
                        ))}
                      </AnimatePresence>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Rec NCR Panel */}
          <AnimatePresence mode="wait">
            {mode === 'rec-ncr' && (
              <motion.div
                key="rec-ncr"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Left — Rec NCR Clock-In Form */}
                  <div
                    className="relative rounded-sm p-6 flex flex-col gap-5"
                    style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--portal-status-amber) / 0.35)' }}
                  >
                    <div className="absolute top-0 left-0 right-0 h-px" style={{ background: 'hsl(var(--portal-status-amber))' }} />
                    <div className="flex flex-col gap-1">
                      <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                        Receiving NCR Clock-In
                      </p>
                      <p className="text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                        Select an active RNCR — PO, Kit, and Part auto-populate
                      </p>
                    </div>
                    <div className="h-px w-full" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)' }} />
                    <NcrClockInForm
                      ncrMode="rec-ncr"
                      onSuccess={handleClockInSuccess}
                      isReadOnly={isReadOnly}
                    />
                  </div>

                  {/* Right — Active Sessions */}
                  <div className="flex flex-col gap-4">
                    <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Active Sessions
                    </p>
                    {activeSessions.length === 0 ? (
                      <div
                        className="rounded-sm p-6 flex items-center justify-center"
                        style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--portal-status-amber) / 0.2)' }}
                      >
                        <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                          No active sessions
                        </span>
                      </div>
                    ) : (
                      <AnimatePresence>
                        {activeSessions.map(row => (
                          <ActiveCard
                            key={row.id}
                            row={row}
                            onClockOut={handleClockOut}
                            clockingOut={clockingOut === row.id}
                            isReadOnly={isReadOnly}
                            sessionRole={portalRole}
                          />
                        ))}
                      </AnimatePresence>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Task Timesheet content */}
          {mode === 'task' && (
            <>
              {/* Two-column layout */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* Left — Clock-In Form */}
                <motion.div
                  className="relative rounded-sm p-6 flex flex-col gap-5"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.25)' }}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, ease: 'easeOut' as const }}
                >
                  <Reticle corner="tl" />
                  <Reticle corner="tr" />
                  <Reticle corner="bl" />
                  <Reticle corner="br" />

                  <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{timesheet.form.sectionLabel}</span>
                  </p>
                  <div className="h-px w-full" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
                  <ClockInForm onSuccess={handleClockInSuccess} isReadOnly={isReadOnly} />
                </motion.div>

                {/* Right — Active Sessions */}
                <motion.div
                  className="flex flex-col gap-4"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' as const }}
                >
                  {/* My Paused Tasks */}
                  <AnimatePresence>
                    {pausedRows.length > 0 && (
                      <motion.div
                        className="flex flex-col gap-2"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                      >
                        <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                          My Paused Tasks
                        </p>
                        {pausedRows.map(row => (
                          <PausedCard
                            key={row.id}
                            row={row}
                            onResume={handleResumeSuccess}
                            isReadOnly={isReadOnly}
                            sessionRole={portalRole}
                          />
                        ))}
                        <div className="h-px w-full" style={{ background: 'hsl(var(--primary) / 0.12)' }} />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    My Activity
                  </p>

                  {myActiveSessions.length === 0 ? (
                    <div
                      className="rounded-sm p-6 flex items-center justify-center"
                      style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--primary) / 0.2)' }}
                    >
                      <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                        <span>{timesheet.activeSessions.emptyLabel}</span>
                      </span>
                    </div>
                  ) : (
                    <AnimatePresence>
                      {myActiveSessions.map(row => (
                        <ActiveCard
                          key={row.id}
                          row={row}
                          onClockOut={handleClockOut}
                          clockingOut={clockingOut === row.id}
                          isReadOnly={isReadOnly}
                          sessionRole={portalRole}
                        />
                      ))}
                    </AnimatePresence>
                  )}
                </motion.div>
              </div>

              {/* Log Table */}
              <motion.div
                className="relative rounded-sm overflow-hidden"
                style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--primary) / 0.2)' }}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.2, ease: 'easeOut' as const }}
              >
                {/* Table header bar — desktop only */}
                <div
                  className="hidden md:flex items-center justify-between px-4 py-3 border-b"
                  style={{ borderColor: 'hsl(var(--primary) / 0.15)' }}
                >
                  <span className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--primary))' }}>
                    <span>{timesheet.log.sectionLabel}</span>
                  </span>
                  <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {allRows.length} records
                  </span>
                </div>

                <div className="hidden md:block overflow-x-auto" style={{ maxHeight: '400px', overflowY: 'auto', userSelect: 'none' }}>
                  <table className="w-full text-[11px] font-mono border-collapse min-w-max">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        {timesheet.log.columns.map((col, i) => (
                          <th
                            key={i}
                            className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b"
                            style={{
                              background: 'hsl(var(--card))',
                              borderColor: 'hsl(var(--primary) / 0.15)',
                              color: 'hsl(var(--primary))',
                              minWidth: i === 0 ? '36px' : '100px',
                            }}
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {allRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={11}
                            className="px-4 py-8 text-center"
                            style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
                          >
                            <span>{timesheet.log.emptyLabel}</span>
                          </td>
                        </tr>
                      ) : (
                        allRows.map((row, ri) => (
                          <tr
                            key={row.id}
                            style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}
                          >
                            <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.logId}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.name}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.stampNumber}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.taskNumber}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.4)' }}>{row.rework ? 'Yes' : '—'}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{formatDateTime(row.dateTimeIn)}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{formatDateTime(row.dateTimeOut)}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.totalHours ? `${row.totalHours}h` : '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: statusColor(row.status) }}>{row.status}</td>
                            <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold text-[10px]" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.qaStatus === 'APPROVED' ? 'hsl(var(--portal-status-green))' : row.qaStatus === 'PENDING_QA' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground) / 0.5)' }}>{row.qaStatus ?? '—'}</td>
                            <td className="px-3 py-1.5 border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)' }}>
                              {!isReadOnly && row.status === 'COMPLETE' && row.qaStatus !== 'PENDING_QA' && row.qaStatus !== 'APPROVED' && (
                                <button
                                  type="button"
                                  disabled={submittingQA === row.id}
                                  onClick={() => handleSubmitForQA(row.id, row.name)}
                                  className="px-2 py-1 rounded-sm text-[9px] font-mono font-semibold tracking-[0.08em] uppercase transition-all duration-150 disabled:opacity-50"
                                  style={{ background: 'hsl(var(--primary) / 0.12)', color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
                                >
                                  {submittingQA === row.id ? 'Submitting…' : 'Submit for QA'}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            </>
          )}

          {/* Footer */}
          <p
            className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
            style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}
          >
            <span>{timesheet.footer}</span>
          </p>
        </div>
      </main>
    </>
    </ModuleLoginGate>
  );
}
