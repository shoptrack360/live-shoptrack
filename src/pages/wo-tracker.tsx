import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { wo_tracker } from 'virtual:content';
import ModuleLoginGate from '../components/ModuleLoginGate';

// ── Types ─────────────────────────────────────────────────────────────────────

interface WoRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  workOrderNumber: string;
  aircraftSN: string | null;
  stepNumber: string;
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

function statusColor(s: string | null | undefined): string {
  const u = (s ?? '').toUpperCase();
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

// ── Start Form ────────────────────────────────────────────────────────────────

interface StartFormProps {
  onSuccess: (row: WoRow) => void;
  isReadOnly?: boolean;
  sessionRole?: string;
}

function StartForm({ onSuccess, isReadOnly = false, sessionRole = '' }: StartFormProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole);
  const [woMode, setWoMode] = useState<'task' | 'mro'>('task');
  const [name, setName] = useState('');
  const [stampNumber, setStampNumber] = useState('');
  const [workOrderNumber, setWorkOrderNumber] = useState('');
  const [aircraftSN, setAircraftSN] = useState('');
  const [stepNumber, setStepNumber] = useState('');
  const [rework, setRework] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [woOptions, setWoOptions] = useState<string[]>([]);

  const [stepOptions, setStepOptions] = useState<{ value: string; label: string }[]>([]);
  const [allStepOptions, setAllStepOptions] = useState<{ value: string; label: string; approved: boolean; available: boolean }[]>([]);
  const [dropdownsLoading, setDropdownsLoading] = useState(true);
  const [stepsLoading, setStepsLoading] = useState(false);
  // MFG WOs (MFG-XXXX) show all steps as a stamp grid instead of a dropdown
  const isMfgWo = workOrderNumber.toUpperCase().startsWith('MFG-');

  // Read the user's assigned product lines from session — same logic as Task Timesheet.
  // Single assigned line → pass ?line= to filter aircraft. Admins always see all.
  const sessionProductLines = typeof window !== 'undefined'
    ? (sessionStorage.getItem('lst_portal_product_lines') ?? '')
    : '';
  const assignedLines = sessionProductLines
    ? sessionProductLines.split(',').map((s: string) => s.trim()).filter(Boolean)
    : [];
  const lineParam = !isAdminRole && assignedLines.length === 1
    ? encodeURIComponent(assignedLines[0])
    : '';

  // Reload WO list when mode changes — clear all mode-specific state immediately
  useEffect(() => {
    setDropdownsLoading(true);
    setWorkOrderNumber('');
    setAircraftSN('');
    setStepOptions([]);
    setStepNumber('');
    const url = lineParam
      ? '/api/wo-tracker/dropdowns?type=' + woMode + '&line=' + lineParam
      : '/api/wo-tracker/dropdowns?type=' + woMode;
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { workOrders: string[]; aircraft?: string[] }) => {
        setWoOptions(data.workOrders);
      })
      .catch(() => { /* keep empty */ })
      .finally(() => setDropdownsLoading(false));
  // lineParam is stable for the component lifetime (session-derived)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [woMode]);

  // When WO changes, fetch that WO's available planned steps
  useEffect(() => {
    if (!workOrderNumber) {
      setStepOptions([]);
      setAllStepOptions([]);
      setStepNumber('');
      return;
    }
    setStepsLoading(true);
    setStepNumber('');
    const isMfg = workOrderNumber.toUpperCase().startsWith('MFG-');
    // For MFG WOs: fetch only the single next available step (sequential gate enforced server-side)
    const url = isMfg
      ? `/api/wo-tracker/wo-steps?workOrder=${encodeURIComponent(workOrderNumber)}&mode=next`
      : `/api/wo-tracker/wo-steps?workOrder=${encodeURIComponent(workOrderNumber)}`;
    fetch(url)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { steps: ({ value: string; label: string } | { value: string; label: string; approved: boolean; available: boolean })[] }) => {
        if (isMfg) {
          // mode=next returns at most one step — the next available one
          setAllStepOptions((data.steps as { value: string; label: string; approved?: boolean; available?: boolean }[]).map(s => ({
            ...s,
            approved: s.approved ?? false,
            available: s.available ?? true,
          })));
          setStepOptions([]);
        } else {
          setStepOptions(data.steps as { value: string; label: string }[]);
          setAllStepOptions([]);
        }
      })
      .catch(() => { setStepOptions([]); setAllStepOptions([]); })
      .finally(() => setStepsLoading(false));
  }, [workOrderNumber]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!name || !stampNumber || !workOrderNumber) {
      setError('Name, Stamp #, and Work Order # are required.');
      return;
    }
    setLoading(true);
    try {
      const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/wo-tracker/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(portalToken ? { 'X-Portal-Token': portalToken } : {}) },
        body: JSON.stringify({ name, stampNumber, workOrderNumber, aircraftSN: aircraftSN || null, stepNumber, rework }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Start failed');
      }
      const row: WoRow = await res.json();
      onSuccess(row);
      setName('');
      setStampNumber('');
      setWorkOrderNumber(''); setAircraftSN(''); setStepNumber(''); setRework(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Start failed');
    } finally {
      setLoading(false);
    }
  }

  const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
  const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">

      {/* WO Type toggle */}
      <div className="flex items-center gap-1 p-1 rounded-sm self-start" style={{ background: 'hsl(var(--muted))' }}>
        {(['task', 'mro'] as const).map(mode => (
          <button
            key={mode}
            type="button"
            onClick={() => setWoMode(mode)}
            className="px-4 py-1.5 rounded-sm text-[11px] font-mono font-semibold tracking-[0.12em] uppercase transition-all duration-150"
            style={{
              background: woMode === mode ? 'hsl(var(--primary))' : 'transparent',
              color: woMode === mode ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
            }}
          >
            {mode === 'task' ? 'MFG WO' : 'MRO WO'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Tech Name */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{wo_tracker.form.fields.nameLabel}</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={wo_tracker.form.fields.namePlaceholder}
            className={fieldClass}
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            disabled={isReadOnly}
          />
        </div>

        {/* Stamp # — required for all roles including admin/system/owner */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{wo_tracker.form.fields.stampLabel}</span>
          </label>
          <input
            type="text"
            value={stampNumber}
            onChange={e => setStampNumber(e.target.value)}
            placeholder={wo_tracker.form.fields.stampPlaceholder}
            autoComplete="off"
            className={fieldClass}
            style={{
              background: 'hsl(var(--background))',
              border: '1px solid hsl(var(--primary) / 0.3)',
              color: 'hsl(var(--foreground))',
            }}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            disabled={isReadOnly}
          />
        </div>

        {/* Work Order # — dropdown; source depends on woMode */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{woMode === 'mro' ? 'MRO Work Order' : wo_tracker.form.fields.woLabel}</span>
          </label>
          <select
            value={workOrderNumber}
            onChange={e => setWorkOrderNumber(e.target.value)}
            className={fieldClass}
            style={selectStyle()}
            onFocus={onSelectFocus}
            onBlur={onSelectBlur}
            disabled={dropdownsLoading}
          >
            <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>
              {dropdownsLoading ? 'Loading…' : woMode === 'mro' ? 'Select MRO Work Order' : wo_tracker.form.fields.woPlaceholder}
            </option>
            {woOptions.map(opt => (
              <option key={opt} value={opt} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* A/C N Number (MRO) / Aircraft S/N (Task) — optional */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{woMode === 'mro' ? 'A/C N Number' : wo_tracker.form.fields.aircraftLabel}</span>
          </label>
          <input
            type="text"
            value={aircraftSN}
            onChange={e => setAircraftSN(e.target.value)}
            className={fieldClass}
            placeholder={woMode === 'mro' ? 'Enter A/C N Number (or N/A)' : wo_tracker.form.fields.aircraftPlaceholder}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>

        {/* Step — full width; MFG WOs show a stamp grid; others show a dropdown */}
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label className={labelClass} style={{ color: 'hsl(var(--primary))' }}>
            <span>{wo_tracker.form.fields.stepLabel}</span>
            {!isMfgWo && stepOptions.length === 0 && workOrderNumber && !stepsLoading && (
              <span className="ml-2 text-[9px] italic" style={{ color: 'hsl(var(--muted-foreground))' }}>
                (optional — no steps defined for this WO)
              </span>
            )}
          </label>
          {isMfgWo ? (
            stepsLoading ? (
              <p className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Loading steps…</p>
            ) : allStepOptions.length === 0 ? (
              /* No next step — either all steps are QA-approved (WO complete) or no steps defined */
              <div className="flex flex-col gap-1 p-3 rounded" style={{ background: 'hsl(var(--success) / 0.08)', border: '1px solid hsl(var(--success) / 0.25)' }}>
                <p className="text-xs font-mono font-semibold" style={{ color: 'hsl(var(--success))' }}>
                  ✓ All steps QA-approved — WO ready for final approval
                </p>
                <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  No further stamps required on this work order.
                </p>
              </div>
            ) : (
              /* Show only the single next available step */
              <div className="flex flex-col gap-1.5">
                <p className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  Next step in sequence:
                </p>
                {allStepOptions.slice(0, 1).map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStepNumber(opt.value === stepNumber ? '' : opt.value)}
                    className="w-full text-left px-4 py-3 rounded font-mono font-semibold text-sm transition-all duration-150"
                    style={{
                      background: stepNumber === opt.value ? 'hsl(var(--primary))' : 'hsl(var(--muted) / 0.5)',
                      color: stepNumber === opt.value ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
                      border: stepNumber === opt.value ? '1px solid hsl(var(--primary))' : '1px solid hsl(var(--border) / 0.3)',
                      cursor: 'pointer',
                    }}
                  >
                    Step {opt.value}{opt.label.includes('—') ? opt.label.substring(opt.label.indexOf('—')) : ''}
                  </button>
                ))}
              </div>
            )
          ) : (
            <select
              value={stepNumber}
              onChange={e => setStepNumber(e.target.value)}
              className={fieldClass}
              style={selectStyle()}
              onFocus={onSelectFocus}
              onBlur={onSelectBlur}
              disabled={!workOrderNumber || stepsLoading}
            >
              <option value="" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {stepsLoading
                  ? 'Loading steps…'
                  : !workOrderNumber
                    ? 'Select a Work Order first'
                    : stepOptions.length === 0
                      ? 'N/A — no steps defined'
                      : wo_tracker.form.fields.stepPlaceholder}
              </option>
              {stepOptions.map(opt => (
                <option key={opt.value} value={opt.value} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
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
          {rework ? <span>{wo_tracker.form.reworkOn}</span> : <span>{wo_tracker.form.reworkOff}</span>}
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
        {loading ? <span>{wo_tracker.form.submittingLabel}</span> : <span>{isReadOnly ? 'View Only' : wo_tracker.form.submitLabel}</span>}
      </motion.button>
    </form>
  );
}

// ── Active Session Card ────────────────────────────────────────────────────────

interface ActiveCardProps {
  row: WoRow;
  onStop: (id: number, status: 'IN PROGRESS' | 'COMPLETE') => void;
  stopping: boolean;
  isReadOnly?: boolean;
}

function ActiveCard({ row, onStop, stopping, isReadOnly = false }: ActiveCardProps) {
  const [elapsed, setElapsed] = useState('');

  useEffect(() => {
    function tick() {
      const diff = Date.now() - (/[Zz]$|[+-]d{2}:d{2}$/.test(row.dateTimeIn) ? new Date(row.dateTimeIn) : new Date(row.dateTimeIn.replace(' ', 'T') + 'Z')).getTime();
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setElapsed(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [row.dateTimeIn]);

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
          <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp #{row.stampNumber}</span>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold font-mono tabular-nums" style={{ color: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--primary))' }}>{elapsed}</div>
          <div className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{wo_tracker.activeSessions.elapsedLabel}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono">
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{wo_tracker.activeSessions.fields.workOrder}</span>
        <span style={{ color: 'hsl(var(--foreground))' }}>{row.workOrderNumber}</span>
        {row.aircraftSN && (
          <>
            <span style={{ color: 'hsl(var(--muted-foreground))' }}>{wo_tracker.activeSessions.fields.aircraft}</span>
            <span style={{ color: 'hsl(var(--foreground))' }}>{row.aircraftSN}</span>
          </>
        )}
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{wo_tracker.activeSessions.fields.step}</span>
        <span style={{ color: 'hsl(var(--foreground))' }}>{row.stepNumber}</span>
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{wo_tracker.activeSessions.fields.rework}</span>
        <span style={{ color: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.5)' }}>
          {row.rework
            ? <span>{wo_tracker.activeSessions.fields.reworkYes}</span>
            : <span>{wo_tracker.activeSessions.fields.reworkNo}</span>}
        </span>
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>{wo_tracker.activeSessions.fields.timeIn}</span>
        <span style={{ color: 'hsl(var(--foreground))' }}>{formatDateTime(row.dateTimeIn)}</span>
      </div>

      {/* Status buttons */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Clock Out</span>
        <div className="grid grid-cols-2 gap-0" style={{ border: '1px solid hsl(var(--primary) / 0.3)', borderRadius: '2px', overflow: 'hidden' }}>
          {/* In Progress — pause, clock out but keep status as IN PROGRESS */}
          <motion.button
            type="button"
            onClick={() => onStop(row.id, 'IN PROGRESS')}
            disabled={stopping || isReadOnly}
            className="py-2.5 text-center text-xs font-mono font-semibold tracking-[0.08em] transition-all duration-150 disabled:opacity-50"
            style={{
              background: 'transparent',
              color: 'hsl(var(--muted-foreground))',
              borderRight: '1px solid hsl(var(--primary) / 0.3)',
            }}
            whileHover={{ background: 'hsl(var(--muted) / 0.5)', color: 'hsl(var(--foreground))' }}
            whileTap={{ scale: 0.97 }}
          >
            In Progress
          </motion.button>
          {/* Completed — clock out and mark COMPLETE */}
          <motion.button
            type="button"
            onClick={() => onStop(row.id, 'COMPLETE')}
            disabled={stopping || isReadOnly}
            className="py-2.5 text-center text-xs font-mono font-semibold tracking-[0.08em] transition-all duration-150 disabled:opacity-50"
            style={{
              background: 'transparent',
              color: stopping ? 'hsl(var(--muted-foreground))' : 'hsl(var(--foreground))',
            }}
            whileHover={{ background: 'hsl(var(--primary) / 0.18)', color: 'hsl(var(--primary))' }}
            whileTap={{ scale: 0.97 }}
          >
            {stopping ? <span>{wo_tracker.activeSessions.clockingOutLabel}</span> : 'Completed'}
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function WoTrackerPage() {
  const navigate = useNavigate();
  const [isReadOnly, setIsReadOnly] = useState(() =>
    ['visitor'].includes((sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase())
  );
  const [sessionRole, setSessionRole] = useState('');

  
  const [activeSessions, setActiveSessions] = useState<WoRow[]>([]);
  const [allRows, setAllRows] = useState<WoRow[]>([]);
  const [stopping, setStopping] = useState<number | null>(null);
  const [submittingQA, setSubmittingQA] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  const fetchActive = useCallback(async () => {
    try {
      const res = await fetch('/api/wo-tracker/active');
      if (res.ok) setActiveSessions(await res.json());
    } catch { /* silent */ }
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const res = await fetch('/api/wo-tracker');
      if (res.ok) setAllRows(await res.json());
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchActive();
    fetchAll();
  }, [fetchActive, fetchAll]);

  // Re-fetch active sessions when the tab regains focus or visibility,
  // so paused (IN PROGRESS) sessions reappear after navigating away and back.
  useEffect(() => {
    function onFocus() { fetchActive(); }
    function onVisible() { if (document.visibilityState === 'visible') fetchActive(); }
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fetchActive]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  function handleStartSuccess(row: WoRow) {
    setActiveSessions(prev => [row, ...prev]);
    setAllRows(prev => [row, ...prev]);
    showToast(`✓ ${row.name} started — ${row.logId}`);
  }

  async function handleStop(id: number, status: 'IN PROGRESS' | 'COMPLETE') {
    setStopping(id);
    try {
      const res = await fetch('/api/wo-tracker/stop', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-portal-token': sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '',
        },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? 'Stop failed');
      }
      const updated: WoRow = await res.json();
      // Remove from active sessions regardless — worker must clock back in for a new session
      setActiveSessions(prev => prev.filter(r => r.id !== id));
      setAllRows(prev => prev.map(r => r.id === id ? updated : r));
      const label = status === 'COMPLETE' ? `✓ ${updated.name} completed — ${updated.totalHours}h` : `⏸ ${updated.name} paused — ${updated.totalHours}h`;
      showToast(label);
    } catch (err) {
      showToast((err as Error).message || 'Stop failed. Try again.');
    } finally {
      setStopping(null);
    }
  }

  async function handleSubmitForQA(id: number, name: string) {
    setSubmittingQA(id);
    try {
      const res = await fetch('/api/qa/submit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'WO_STEP', id }),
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
    <ModuleLoginGate module="wo-tracker" onAuth={(_username, role, stamp) => {
      sessionStorage.setItem('lst_portal_role', role);
      setSessionRole(role);
      setIsReadOnly(['visitor'].includes(role));
      // Re-fetch active sessions immediately after auth resolves so paused
      // IN PROGRESS sessions are visible without requiring a manual refresh.
      fetchActive();
    }}>
    <>
      <Helmet>
        <title>WO Tracker — ShopTrack 360</title>
        <meta name="description" content="Module 2: Work order step time tracking for shop floor operations." />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://shoptrack360.com/wo-tracker" />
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
              <span>{wo_tracker.heading.title}</span>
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

          {/* Two-column layout */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* Left — Start Form (pushed below active sessions on mobile) */}
            <motion.div
              className="relative rounded-sm p-6 flex flex-col gap-5 order-2 lg:order-1"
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
                <span>{wo_tracker.form.sectionLabel}</span>
              </p>
              <div className="h-px w-full" style={{ background: 'hsl(var(--primary) / 0.2)' }} />
              <StartForm onSuccess={handleStartSuccess} isReadOnly={isReadOnly} sessionRole={sessionRole} />
            </motion.div>

            {/* Right — Active Sessions (shown first on mobile) */}
            <motion.div
              className="flex flex-col gap-4 order-1 lg:order-2"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' as const }}
            >
              <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{wo_tracker.activeSessions.sectionLabel}</span>
              </p>

              {activeSessions.length === 0 ? (
                <div
                  className="rounded-sm p-6 flex items-center justify-center"
                  style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--primary) / 0.2)' }}
                >
                  <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                    <span>{wo_tracker.activeSessions.emptyLabel}</span>
                  </span>
                </div>
              ) : (
                <AnimatePresence>
                  {activeSessions.map(row => (
                    <ActiveCard
                      key={row.id}
                      row={row}
                      onStop={handleStop}
                      stopping={stopping === row.id}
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
                <span>{wo_tracker.log.sectionLabel}</span>
              </span>
              <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {allRows.length} records
              </span>
            </div>

            <div className="hidden md:block overflow-x-auto" style={{ maxHeight: '400px', overflowY: 'auto', userSelect: 'none' }}>
              <table className="text-[11px] font-mono border-collapse" style={{ minWidth: "max-content" }}>
                <thead className="sticky top-0 z-10">
                  <tr>
                    {wo_tracker.log.columns.map((col, i) => (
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
                        <span>{wo_tracker.log.emptyLabel}</span>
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
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.workOrderNumber}</td>
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.aircraftSN ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground) / 0.4)' }}>{row.aircraftSN || '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.stepNumber}</td>
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: row.rework ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.4)' }}>{row.rework ? 'Yes' : '—'}</td>
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{formatDateTime(row.dateTimeIn)}</td>
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{formatDateTime(row.dateTimeOut)}</td>
                        <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.totalHours ? `${parseFloat(row.totalHours).toFixed(2)}h` : '—'}</td>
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

          {/* Footer */}
          <p
            className="text-[10px] tracking-[0.15em] uppercase font-mono text-center"
            style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}
          >
            <span>{wo_tracker.footer}</span>
          </p>
        </div>
      </main>
    </>
    </ModuleLoginGate>
  );
}
