import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback, useRef } from 'react';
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
  priorSeconds?: number | null;
  totalHours: string | null;
  status: string;
  qaStatus: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  // Force UTC interpretation — MySQL returns datetimes without timezone suffix
  const d = /[Zz]$|[+-]\d{2}:\d{2}$/.test(iso) ? new Date(iso) : new Date(iso.replace(' ', 'T') + 'Z');
  return d.toLocaleString('en-US', {
    month: '2-digit', day: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

function ncrStatusColor(s: string): string {
  const u = (s ?? '').toUpperCase();
  if (u === 'CLOSED') return 'hsl(var(--portal-status-green))';
  if (u === 'OPEN') return 'hsl(var(--portal-status-amber))';
  if (u === 'VOID' || u === 'CANCELLED') return 'hsl(var(--muted-foreground) / 0.5)';
  return 'hsl(var(--foreground))';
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
      // eslint-disable-next-line security/detect-object-injection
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
  const sessionRole  = typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_role') ?? '') : '';
  const isAdminRole  = ['admin', 'system', 'owner'].includes(sessionRole.toLowerCase());
  const [name, setName] = useState('');
  const [stampNumber, setStampNumber] = useState('');
  const [aircraftNumber, setAircraftNumber] = useState('');
  const [taskNumber, setTaskNumber] = useState('');
  const [rework, setRework] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [aircraftOptions, setAircraftOptions] = useState<string[]>([]);
  const [taskOptions, setTaskOptions] = useState<string[]>([]);
  const [dropdownsLoading, setDropdownsLoading] = useState(true);
  const [tasksLoading, setTasksLoading] = useState(false);
  // Ref-based submission lock — prevents mobile double-tap from firing two
  // concurrent clock-in requests before the first setLoading(true) re-render
  // propagates. Ref mutations are synchronous and do not trigger re-renders,
  // so the second tap is rejected before any fetch is initiated.
  const submittingRef = useRef(false);

  // ── Model state ───────────────────────────────────────────────────────────
  // All users (including multi-model techs) must pick a model first.
  // Admin/system/owner bypass: no selector shown, all aircraft loaded immediately.
  const [models, setModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(''); // '' = not yet chosen
  const [modelsLoading, setModelsLoading] = useState(!isAdminRole);

  // Stamp for task qualification filter — used by all roles
  const stampForFilter = stampNumber;

  // Fetch models on mount (non-admin only)
  useEffect(() => {
    if (isAdminRole) return;
    const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    fetch('/api/portal/aircraft-models', {
      headers: { 'x-portal-token': portalToken },
    })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { model: string; productLine: string }[] | string[]) =>
        setModels(data.map((r) => (typeof r === 'string' ? r : r.model)))
      )
      .catch(() => { /* keep empty */ })
      .finally(() => setModelsLoading(false));
  // isAdminRole is stable for the component lifetime
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build URL params helper
  function buildDropdownUrl(base: string, extra: Record<string, string> = {}): string {
    const params = new URLSearchParams();
    // Model filter: use selectedModel for non-admins (always set before aircraft loads)
    if (!isAdminRole && selectedModel) params.set('model', selectedModel);
    // Stamp filter: filter tasks to qualified only
    if (stampForFilter) params.set('stamp', stampForFilter);
    Object.entries(extra).forEach(([k, v]) => params.set(k, v));
    const qs = params.toString();
    return qs ? base + '?' + qs : base;
  }

  // Initial load — fetch aircraft + tasks once a model is selected (or immediately for admins)
  useEffect(() => {
    if (!isAdminRole && !selectedModel) return; // wait for model selection
    setDropdownsLoading(true);
    fetch(buildDropdownUrl('/api/timesheet/dropdowns'))
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { aircraft: string[]; tasks: string[] }) => {
        setAircraftOptions(data.aircraft);
        setTaskOptions(data.tasks);
        setAircraftNumber('');
        setTaskNumber('');
      })
      .catch(() => { /* keep empty */ })
      .finally(() => setDropdownsLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedModel, isAdminRole]);

  // Re-fetch task list with S/N-resolved rev levels whenever aircraft selection changes
  function handleAircraftChange(sn: string) {
    setAircraftNumber(sn);
    setTaskNumber(''); // clear stale task selection
    if (!sn) return;
    setTasksLoading(true);
    fetch(buildDropdownUrl('/api/timesheet/dropdowns', { aircraftSN: sn }))
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { tasks: string[] }) => setTaskOptions(data.tasks))
      .catch(() => { /* keep existing options on error */ })
      .finally(() => setTasksLoading(false));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // ── Submission lock: reject double-tap before any state update fires ──
    if (submittingRef.current) return;
    submittingRef.current = true;
    // Set loading synchronously so the button disables on the same tick as
    // the lock, before the first await yields control back to the event loop.
    setLoading(true);
    setError('');
    if (!name || !stampNumber || !aircraftNumber || !taskNumber) {
      setError('All fields are required.');
      setLoading(false);
      submittingRef.current = false;
      return;
    }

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
      setName(''); setStampNumber(''); setAircraftNumber(''); setTaskNumber(''); setRework(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clock-in failed');
    } finally {
      setLoading(false);
      submittingRef.current = false;
    }
  }

  const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
  const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

  return (
    <form onSubmit={handleSubmit} autoComplete="off" className="flex flex-col gap-5">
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
            autoComplete="off"
            className={fieldClass}
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            disabled={isReadOnly}
          />
        </div>

        {/* Stamp # — entered by user; required for all roles */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{timesheet.form.fields.stampLabel}</span>
          </label>
          <input
            type="text"
            value={stampNumber}
            onChange={e => setStampNumber(e.target.value)}
            placeholder={timesheet.form.fields.stampPlaceholder}
            autoComplete="off"
            className={fieldClass}
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            disabled={isReadOnly}
          />
        </div>

        {/* Model selector — non-admin only; must pick before S/N loads */}
        {!isAdminRole && (
          <div className="flex flex-col gap-1.5">
            <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
              <span>Model</span>
            </label>
            {modelsLoading ? (
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading…</p>
            ) : models.length === 0 ? (
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>No models configured</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {models.map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedModel(m)}
                    disabled={isReadOnly}
                    className="px-3 py-1.5 rounded-sm text-xs font-mono font-semibold tracking-wide transition-all duration-150"
                    style={{
                      background: selectedModel === m
                        ? 'hsl(var(--primary))'
                        : 'hsl(var(--muted) / 0.4)',
                      color: selectedModel === m
                        ? 'hsl(var(--portal-btn-text))'
                        : 'hsl(var(--muted-foreground))',
                      border: selectedModel === m
                        ? '1px solid hsl(var(--primary))'
                        : '1px solid hsl(var(--primary) / 0.15)',
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Aircraft S/N — dropdown; non-admin waits for line selection */}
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
            disabled={dropdownsLoading || isReadOnly || (!isAdminRole && !selectedModel)}
          >
            <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
              {dropdownsLoading
                ? 'Loading…'
                : (!isAdminRole && !selectedModel)
                  ? 'Select a model first'
                  : timesheet.form.fields.aircraftPlaceholder}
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
            disabled={dropdownsLoading || tasksLoading || isReadOnly || (!isAdminRole && !selectedModel)}
          >
            <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
              {dropdownsLoading || tasksLoading
                ? 'Loading…'
                : (!isAdminRole && !selectedModel)
                  ? 'Select a model first'
                  : timesheet.form.fields.taskPlaceholder}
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

// ── Paused Task Card ───────────────────────────────────────────────────────────


// ── Active Session Card ────────────────────────────────────────────────────────

interface ActiveCardProps {
  row: TimesheetRow;
  onClockOut: (id: number, status: 'IN PROGRESS' | 'COMPLETE') => void;
  onResume: (row: TimesheetRow, resumedFromId: number) => void;
  clockingOut: boolean;
  isReadOnly?: boolean;
  hidePauseResume?: boolean;
}

function ActiveCard({ row, onClockOut, onResume, clockingOut, isReadOnly = false, hidePauseResume = false }: ActiveCardProps) {
  const [elapsed, setElapsed] = useState('');
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState('');

  const isPaused = row.dateTimeOut !== null;

  async function handleResume() {
    setResumeError('');
    setResuming(true);
    const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
    try {
      // Resume endpoint checks for an active conflicting session before inserting
      // the new active row — a 409 is returned if the user is already clocked in elsewhere.
      const res = await fetch('/api/timesheet/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(portalToken ? { 'X-Portal-Token': portalToken } : {}) },
        body: JSON.stringify({ pausedRowId: row.id }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Resume failed');
      }
      const newRow: TimesheetRow = await res.json();
      onResume(newRow, row.id);
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : 'Resume failed');
      setResuming(false);
    }
  }

  useEffect(() => {
    const priorMs = (row.priorSeconds ?? 0) * 1000;
    if (isPaused) {
      // Show frozen elapsed time: prior segments + current paused segment
      const parseUtc = (s: string) => new Date(/[Zz]$|[+-]\d{2}:\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
      const segMs = parseUtc(row.dateTimeOut!).getTime() - parseUtc(row.dateTimeIn).getTime();
      const total = priorMs + segMs;
      const h = Math.floor(total / 3600000);
      const m = Math.floor((total % 3600000) / 60000);
      const s = Math.floor((total % 60000) / 1000);
      setElapsed(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
      return;
    }
    function tick() {
      const parseUtc2 = (s: string) => new Date(/[Zz]$|[+-]\d{2}:\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
      const segMs = Date.now() - parseUtc2(row.dateTimeIn).getTime();
      const total = priorMs + segMs;
      const h = Math.floor(total / 3600000);
      const m = Math.floor((total % 3600000) / 60000);
      const s = Math.floor((total % 60000) / 1000);
      setElapsed(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [row.dateTimeIn, row.dateTimeOut, row.priorSeconds, isPaused]);

  return (
    <motion.div
      className="relative rounded-sm p-5 flex flex-col gap-3"
      style={{ background: 'hsl(var(--card))', border: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.6)' : isPaused ? 'hsl(var(--muted-foreground) / 0.4)' : 'hsl(var(--primary) / 0.5)'}` }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.25 }}
    >
      <div className="absolute top-0 left-0 right-0 h-px" style={{ background: row.rework ? 'hsl(var(--portal-status-amber))' : isPaused ? 'hsl(var(--muted-foreground) / 0.6)' : 'hsl(var(--primary))' }} />

      {row.rework && (
        <div className="absolute top-2 right-2 text-[9px] font-mono font-bold tracking-[0.15em] px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)', color: 'hsl(var(--portal-status-amber))' }}>
          REWORK
        </div>
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{row.name}</span>
          <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp #{row.stampNumber}</span>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold font-mono tabular-nums" style={{ color: row.rework ? 'hsl(var(--portal-status-amber))' : isPaused ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary))' }}>{elapsed}</div>
          <div className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{isPaused ? 'PAUSED' : timesheet.activeSessions.elapsedLabel}</span>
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

      {/* Clock Out buttons */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Clock Out</span>
        <div className={`grid gap-0 ${hidePauseResume ? 'grid-cols-1' : 'grid-cols-3'}`} style={{ border: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.4)' : 'hsl(var(--primary) / 0.3)'}`, borderRadius: '2px', overflow: 'hidden' }}>
          {/* Pause — stops the clock; hidden for rec-ncr mode */}
          {!hidePauseResume && (
            <motion.button
              type="button"
              onClick={() => { setConfirmComplete(false); onClockOut(row.id, 'IN PROGRESS'); }}
              disabled={clockingOut || isReadOnly || isPaused}
              className="py-2.5 text-center text-xs font-mono font-semibold tracking-[0.08em] transition-all duration-150 disabled:opacity-40"
              style={{
                background: 'transparent',
                color: 'hsl(var(--muted-foreground))',
                borderRight: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.4)' : 'hsl(var(--primary) / 0.3)'}`,
              }}
              whileHover={!isPaused ? { background: 'hsl(var(--muted) / 0.5)', color: 'hsl(var(--foreground))' } : {}}
              whileTap={!isPaused ? { scale: 0.97 } : {}}
            >
              Pause
            </motion.button>
          )}
          {/* Resume — restarts the clock; hidden for rec-ncr mode */}
          {!hidePauseResume && (
            <motion.button
              type="button"
              onClick={handleResume}
              disabled={clockingOut || isReadOnly || !isPaused || resuming}
              className="py-2.5 text-center text-xs font-mono font-semibold tracking-[0.08em] transition-all duration-150 disabled:opacity-40"
              style={{
                background: isPaused ? 'hsl(var(--primary) / 0.12)' : 'transparent',
                color: isPaused ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                borderRight: `1px solid ${row.rework ? 'hsl(var(--portal-status-amber) / 0.4)' : 'hsl(var(--primary) / 0.3)'}`,
              }}
              whileHover={isPaused ? { background: 'hsl(var(--primary) / 0.22)', color: 'hsl(var(--primary))' } : {}}
              whileTap={isPaused ? { scale: 0.97 } : {}}
            >
              {resuming ? '...' : 'Resume'}
            </motion.button>
          )}
          {/* Completed — two-step confirm: first click → "Confirm?", second click → clock out */}
          <motion.button
            type="button"
            onClick={() => {
              if (confirmComplete) {
                setConfirmComplete(false);
                onClockOut(row.id, 'COMPLETE');
              } else {
                setConfirmComplete(true);
              }
            }}
            onBlur={() => setConfirmComplete(false)}
            disabled={clockingOut || isReadOnly}
            className="py-2.5 text-center text-xs font-mono font-semibold tracking-[0.08em] disabled:opacity-50"
            animate={confirmComplete ? {
              background: ['hsl(var(--primary))', 'hsl(var(--primary) / 0.82)', 'hsl(var(--primary))'],
              transition: { duration: 1.1, repeat: Infinity, ease: 'easeInOut' as const },
            } : {
              background: 'transparent',
              transition: { duration: 0.15 },
            }}
            style={{
              color: confirmComplete ? 'hsl(var(--primary-foreground))' : (clockingOut ? 'hsl(var(--muted-foreground))' : 'hsl(var(--foreground))'),
              letterSpacing: confirmComplete ? '0.12em' : '0.08em',
            }}
            whileHover={!confirmComplete ? { background: 'hsl(var(--primary) / 0.18)', color: 'hsl(var(--primary))' } : {}}
            whileTap={{ scale: 0.97 }}
          >
            {clockingOut
              ? <span>{timesheet.activeSessions.clockingOutLabel}</span>
              : confirmComplete
                ? 'CONFIRM?'
                : 'Completed'}
          </motion.button>
        </div>
        {resumeError && <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--destructive))' }}>{resumeError}</span>}
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function TimesheetPage() {
  const navigate = useNavigate();
  const [isReadOnly, setIsReadOnly] = useState(() =>
    ['visitor'].includes((sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase())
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
  const [activeLoading, setActiveLoading] = useState(true);
  const [allRows, setAllRows] = useState<TimesheetRow[]>([]);
  const [clockingOut, setClockingOut] = useState<number | null>(null);

  // NCR log tables for Shop NCR and Rec NCR panels
  interface ShopNcrRow {
    id: number; ncrNumber: string; aircraftSN: string; taskNumber: string;
    workOrder?: string | null; ncType?: string | null; ncrStatus: string;
    currentStep: number; initiatedBy: string; createdAt?: string | null;
  }
  interface RecNcrRow {
    id: number; recNcrNumber: string; poNumber: string; kitNumber: string;
    partNumber?: string | null; ncDescription?: string | null; ncrStatus: string;
    currentStep: number; initiatedBy: string; createdAt?: string | null;
  }
  const [shopNcrRows, setShopNcrRows] = useState<ShopNcrRow[]>([]);
  const [recNcrRows, setRecNcrRows] = useState<RecNcrRow[]>([]);

  const fetchShopNcrs = useCallback(async () => {
    try {
      const res = await fetch('/api/ncr/workflow?type=shop');
      if (res.ok) setShopNcrRows(await res.json());
    } catch { /* silent */ }
  }, []);

  const fetchRecNcrs = useCallback(async () => {
    try {
      const res = await fetch('/api/ncr/workflow?type=rec');
      if (res.ok) setRecNcrRows(await res.json());
    } catch { /* silent */ }
  }, []);
  const [submittingQA, setSubmittingQA] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const [sessionRole, setSessionRole] = useState(() => sessionStorage.getItem('lst_portal_role') ?? '');

  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole.toLowerCase());

  const fetchActive = useCallback(async () => {
    try {
      const res = await fetch('/api/timesheet/active');
      if (res.ok) {
        const data: TimesheetRow[] = await res.json();
        setActiveSessions(data);
      }
    } catch { /* silent */ } finally {
      setActiveLoading(false);
    }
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
    fetchShopNcrs();
    fetchRecNcrs();
    // Poll active sessions every 30s so sessions from other tabs/devices appear
    const poll = setInterval(fetchActive, 30_000);
    return () => clearInterval(poll);
  }, [fetchActive, fetchAll, fetchShopNcrs, fetchRecNcrs]);

  // Paused rows: always scoped to the current user only.
  // Techs match by stampNumber; admin/system/owner match by name (their login
  // username is what gets written to the `name` column at clock-in time).
  const myStamp = sessionStorage.getItem('lst_portal_stamp') ?? '';
  const myName = (sessionStorage.getItem('lst_portal_user') ?? '').toLowerCase();
  const pausedRows = (() => {
    const rows = allRows.filter(r => {
      if (r.status !== 'IN PROGRESS' || r.dateTimeOut === null) return false;
      if (isAdminRole) return r.name.toLowerCase() === myName;
      return r.stampNumber === myStamp;
    });
    // Multiple paused rows are allowed — show all of them.
    return rows;
  })();

  // Active sessions shown in the task panel: scoped to the current user only.
  // The raw activeSessions state holds ALL active rows (used for the badge count
  // and the NCR/Rec panels). The task panel uses this filtered view so an admin
  // does not see every tech's active card alongside their own.
  // Task Work tab: exclude NCR sessions — show all task sessions for all users.
  // Stamp-scoping was removed because myStamp reads from sessionStorage at render
  // time and can be empty, hiding the current user's own active card.
  // Active sessions: exclude NCR rows and exclude paused rows (dateTimeOut !== null
  // with status IN PROGRESS). Paused rows are shown in the MY PAUSED TASKS panel
  // above — showing them here too would produce duplicate cards.
  const myActiveSessions = activeSessions.filter(r =>
    r.ncrNumber == null &&
    r.aircraftNumber !== 'REC-NCR' &&
    r.dateTimeOut === null
  );

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  function handleClockInSuccess(row: TimesheetRow & { autoPausedRow?: { id: number } | null }) {
    const { autoPausedRow, ...newRow } = row;
    // If the server auto-paused an active row, update it in local state so the
    // paused card appears immediately without waiting for the next poll.
    if (autoPausedRow) {
      setActiveSessions(prev => prev.map(r =>
        r.id === autoPausedRow.id ? { ...r, dateTimeOut: new Date().toISOString() } : r
      ));
      setAllRows(prev => prev.map(r =>
        r.id === autoPausedRow.id ? { ...r, dateTimeOut: new Date().toISOString() } : r
      ));
    }
    setActiveSessions(prev => [newRow as TimesheetRow, ...prev]);
    setAllRows(prev => [newRow as TimesheetRow, ...prev]);
    showToast(`✓ ${newRow.name} clocked in — ${newRow.logId}`);
  }

  function handleResumeSuccess(newRow: TimesheetRow, resumedFromId: number) {
    // Remove only the specific paused row that was resumed (by id), not all paused rows.
    // Other paused cards for the same user must remain visible.
    setActiveSessions(prev => {
      const filtered = prev.filter(r => r.id !== resumedFromId);
      return [newRow, ...filtered];
    });
    setAllRows(prev => {
      const filtered = prev.filter(r => r.id !== resumedFromId);
      return [newRow, ...filtered];
    });
    showToast(`▶ ${newRow.name} resumed — ${newRow.logId}`);
  }

  async function handleClockOut(id: number, status: 'IN PROGRESS' | 'COMPLETE') {
    setClockingOut(id);
    try {
      const res = await fetch('/api/timesheet/clock-out', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-portal-token': localStorage.getItem('lst_portal_token') ?? '',
        },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? 'Clock-out failed');
      }
      const payload = await res.json() as TimesheetRow & { autoClosedCount?: number };
      const updated: TimesheetRow = payload;
      setActiveSessions(prev => prev.filter(r => r.id !== id));
      // Also remove any auto-closed peers from the active sessions list
      if (status === 'COMPLETE' && (payload.autoClosedCount ?? 0) > 0) {
        // Refresh all rows so auto-closed entries reflect their new state
        const refreshRes = await fetch('/api/timesheet', {
          headers: { 'x-portal-token': localStorage.getItem('lst_portal_token') ?? '' },
        });
        if (refreshRes.ok) {
          const refreshed: TimesheetRow[] = await refreshRes.json();
          setAllRows(refreshed);
          setActiveSessions(refreshed.filter(r => !r.dateTimeOut));
        } else {
          setAllRows(prev => prev.map(r => r.id === id ? updated : r));
        }
      } else {
        setAllRows(prev => prev.map(r => r.id === id ? updated : r));
      }
      const label = status === 'COMPLETE'
        ? `✓ ${updated.name} completed — ${updated.totalHours}h`
        : `⏸ ${updated.name} paused — ${updated.totalHours}h`;
      showToast(label);
      // Show auto-close notice if other techs were clocked out
      if (status === 'COMPLETE' && (payload.autoClosedCount ?? 0) > 0) {
        const n = payload.autoClosedCount!;
        showToast(`${n} other tech${n === 1 ? '' : 's'} were clocked out of this task`);
      }
    } catch (err) {
      showToast((err as Error).message || 'Clock-out failed. Try again.');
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
      sessionStorage.setItem('lst_portal_role', role);
      setSessionRole(role);
      setIsReadOnly(['visitor'].includes(role));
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

        {/* Page header */}
        <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 pt-8 pb-4">
          <div>
            <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1">
              <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
              <span style={{ color: 'hsl(var(--accent))' }}>360</span>
            </p>
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
              <span>{timesheet.heading.title}</span>
            </h1>
            <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>
              {sessionStorage.getItem('lst_portal_user') ?? ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-[9px] font-mono tracking-[0.15em] uppercase hidden sm:inline-flex" style={{ color: 'hsl(var(--muted-foreground))' }}>
              <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--portal-status-green))' }} />
              {activeSessions.length} Active
            </span>
            <button
              type="button"
              onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
              className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
              style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
              onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
              onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}
            >
              ← Workspace
            </button>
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

          {/* Mode toggle */}
          <div className="flex flex-col gap-3">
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
                <IndirectHoursPanel isReadOnly={isReadOnly} sessionRole={sessionRole} />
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
                      sessionRole={sessionRole}
                      prefillNcr={prefillNcr}
                    />
                  </div>

                  {/* Right — Active Sessions (Shop NCR only) */}
                  <div className="flex flex-col gap-4">
                    <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Active Sessions
                    </p>
                    {activeLoading ? (
                      <div className="rounded-sm p-6 flex items-center justify-center animate-pulse" style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--portal-status-amber) / 0.2)' }}>
                        <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.3)' }}>Loading…</span>
                      </div>
                    ) : activeSessions.filter(r => r.ncrNumber != null && r.aircraftNumber !== 'REC-NCR').length === 0 ? (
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
                        {activeSessions.filter(r => r.ncrNumber != null && r.aircraftNumber !== 'REC-NCR').map(row => (
                          <ActiveCard
                            key={row.id}
                            row={row}
                            onClockOut={handleClockOut}
                            onResume={handleResumeSuccess}
                            clockingOut={clockingOut === row.id}
                            isReadOnly={isReadOnly}
                          />
                        ))}
                      </AnimatePresence>
                    )}
                  </div>
                </div>

                {/* Shop NCR Log Table */}
                <div
                  className="relative rounded-sm overflow-hidden mt-6"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--portal-status-amber) / 0.2)' }}
                >
                  <div
                    className="flex items-center justify-between px-4 py-3 border-b"
                    style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.15)' }}
                  >
                    <span className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                      Shop NCR Log
                    </span>
                    <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      {shopNcrRows.length} records
                    </span>
                  </div>
                  <div className="overflow-x-auto" style={{ maxHeight: "360px", overflowY: "auto", userSelect: "none" }}>
                    <table className="text-[11px] font-mono border-collapse" style={{ minWidth: "max-content" }}>
                      <thead className="sticky top-0 z-10">
                        <tr>
                          {['#', 'NCR #', 'Aircraft S/N', 'Task #', 'WO', 'Type', 'Status', 'Step', 'Initiated By'].map((col, i) => (
                            <th
                              key={i}
                              className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b"
                              style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', minWidth: i === 0 ? '36px' : '100px' }}
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {shopNcrRows.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                              No NCR records
                            </td>
                          </tr>
                        ) : (
                          shopNcrRows.map((row, ri) => (
                            <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                              <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--portal-status-amber))' }}>{row.ncrNumber}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.aircraftSN}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.taskNumber}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.workOrder ?? '—'}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.ncType ?? '—'}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: ncrStatusColor(row.ncrStatus) }}>{row.ncrStatus}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-center" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.currentStep}</td>
                              <td className="px-3 py-1.5 border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.initiatedBy}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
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
                        Select an active RNCR — PO, Kit, and Part will auto-populate below
                      </p>
                    </div>
                    <div className="h-px w-full" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)' }} />
                    <NcrClockInForm
                      ncrMode="rec-ncr"
                      onSuccess={handleClockInSuccess}
                      isReadOnly={isReadOnly}
                      sessionRole={sessionRole}
                    />
                  </div>

                  {/* Right — Active Sessions (Rec NCR only) */}
                  <div className="flex flex-col gap-4">
                    <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      Active Sessions
                    </p>
                    {activeLoading ? (
                      <div className="rounded-sm p-6 flex items-center justify-center animate-pulse" style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--portal-status-amber) / 0.2)' }}>
                        <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.3)' }}>Loading…</span>
                      </div>
                    ) : activeSessions.filter(r => r.aircraftNumber === 'REC-NCR').length === 0 ? (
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
                        {activeSessions.filter(r => r.aircraftNumber === 'REC-NCR').map(row => (
                          <ActiveCard
                            key={row.id}
                            row={row}
                            onClockOut={handleClockOut}
                            onResume={handleResumeSuccess}
                            clockingOut={clockingOut === row.id}
                            isReadOnly={isReadOnly}
                            hidePauseResume
                          />
                        ))}
                      </AnimatePresence>
                    )}
                  </div>
                </div>

                {/* Rec NCR Log Table */}
                <div
                  className="relative rounded-sm overflow-hidden mt-6"
                  style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--portal-status-amber) / 0.2)' }}
                >
                  <div
                    className="flex items-center justify-between px-4 py-3 border-b"
                    style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.15)' }}
                  >
                    <span className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
                      Receiving NCR Log
                    </span>
                    <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      {recNcrRows.length} records
                    </span>
                  </div>
                  <div className="overflow-x-auto" style={{ maxHeight: "360px", overflowY: "auto", userSelect: "none" }}>
                    <table className="text-[11px] font-mono border-collapse" style={{ minWidth: "max-content" }}>
                      <thead className="sticky top-0 z-10">
                        <tr>
                          {['#', 'RNCR #', 'PO #', 'Kit #', 'Part #', 'Description', 'Status', 'Step', 'Initiated By'].map((col, i) => (
                            <th
                              key={i}
                              className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b"
                              style={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', minWidth: i === 0 ? '36px' : '100px' }}
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {recNcrRows.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-4 py-8 text-center" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                              No receiving NCR records
                            </td>
                          </tr>
                        ) : (
                          recNcrRows.map((row, ri) => (
                            <tr key={row.id} style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}>
                              <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--portal-status-amber))' }}>{row.recNcrNumber}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.poNumber}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.kitNumber}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.partNumber ?? '—'}</td>
                              <td className="px-3 py-1.5 border-r border-b" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.ncDescription ?? '—'}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: ncrStatusColor(row.ncrStatus) }}>{row.ncrStatus}</td>
                              <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-center" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.currentStep}</td>
                              <td className="px-3 py-1.5 border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.initiatedBy}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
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
                          <ActiveCard
                            key={row.id}
                            row={row}
                            onClockOut={handleClockOut}
                            onResume={handleResumeSuccess}
                            clockingOut={clockingOut === row.id}
                            isReadOnly={isReadOnly}
                          />
                        ))}
                        <div className="h-px w-full" style={{ background: 'hsl(var(--primary) / 0.12)' }} />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{timesheet.activeSessions.sectionLabel}</span>
                  </p>

                  {activeLoading ? (
                    <div className="rounded-sm p-6 flex items-center justify-center animate-pulse" style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--primary) / 0.2)' }}>
                      <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.3)' }}>Loading…</span>
                    </div>
                  ) : myActiveSessions.length === 0 ? (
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
                          onResume={handleResumeSuccess}
                          clockingOut={clockingOut === row.id}
                          isReadOnly={isReadOnly}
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
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                      {allRows.length} records
                    </span>
                    <button
                      type="button"
                      onClick={() => { fetchAll(); fetchActive(); }}
                      className="flex items-center gap-1 text-[10px] font-mono tracking-[0.12em] uppercase transition-all duration-150 px-2 py-1 rounded-sm"
                      style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)', background: 'transparent' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--primary) / 0.08)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
                        <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
                      </svg>
                      Refresh
                    </button>
                  </div>
                </div>

                <div className="hidden md:block overflow-x-auto" style={{ maxHeight: "400px", overflowY: "auto", userSelect: "none" }}>
                  <table className="text-[11px] font-mono border-collapse" style={{ minWidth: "max-content" }}>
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
                            colSpan={12}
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
