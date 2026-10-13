import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';

// ── Types ─────────────────────────────────────────────────────────────────────

interface IndirectRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  category: string;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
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

function onSelectFocus(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary))';
  e.currentTarget.style.boxShadow = '0 0 0 2px hsl(var(--primary) / 0.2)';
}
function onSelectBlur(e: React.FocusEvent<HTMLSelectElement>) {
  e.currentTarget.style.border = '1px solid hsl(var(--primary) / 0.3)';
  e.currentTarget.style.boxShadow = 'none';
}

// ── Active Session Card ────────────────────────────────────────────────────────

function ActiveIndirectCard({
  row,
  onClockOut,
  clockingOut,
  isReadOnly = false,
}: {
  row: IndirectRow;
  onClockOut: (id: number) => void;
  clockingOut: boolean;
  isReadOnly?: boolean;
}) {
  const [elapsed, setElapsed] = useState('');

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

  return (
    <motion.div
      className="relative rounded-sm p-5 flex flex-col gap-3"
      style={{
        background: 'hsl(var(--card))',
        border: '1px solid hsl(var(--portal-status-amber) / 0.5)',
      }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.25 }}
    >
      <div className="absolute top-0 left-0 right-0 h-px" style={{ background: 'hsl(var(--portal-status-amber))' }} />

      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-bold font-mono" style={{ color: 'hsl(var(--foreground))' }}>{row.name.toLowerCase()}</span>
          <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp #{row.stampNumber}</span>
          <span
            className="text-[10px] font-mono font-semibold mt-0.5 px-1.5 py-0.5 rounded-sm self-start"
            style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))' }}
          >
            {row.category}
          </span>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold font-mono tabular-nums" style={{ color: 'hsl(var(--portal-status-amber))' }}>{elapsed}</div>
          <div className="text-[9px] tracking-[0.2em] uppercase font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Elapsed</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono">
        <span style={{ color: 'hsl(var(--muted-foreground))' }}>Time In</span>
        <span style={{ color: 'hsl(var(--foreground))' }}>{formatDateTime(row.dateTimeIn)}</span>
      </div>

      <motion.button
        type="button"
        onClick={() => onClockOut(row.id)}
        disabled={clockingOut || isReadOnly}
        className="w-full py-2.5 rounded-sm text-xs font-mono font-semibold tracking-[0.08em] uppercase transition-all duration-150 disabled:opacity-50"
        style={{
          background: 'hsl(var(--portal-status-amber) / 0.15)',
          border: '1px solid hsl(var(--portal-status-amber) / 0.4)',
          color: 'hsl(var(--portal-status-amber))',
        }}
        whileHover={{ background: 'hsl(var(--portal-status-amber) / 0.25)' }}
        whileTap={{ scale: 0.97 }}
      >
        {clockingOut ? 'Clocking Out…' : 'Clock Out'}
      </motion.button>
    </motion.div>
  );
}

// ── Clock-In Form ─────────────────────────────────────────────────────────────

function IndirectClockInForm({ onSuccess, isReadOnly = false, sessionRole = '' }: { onSuccess: (row: IndirectRow) => void; isReadOnly?: boolean; sessionRole?: string }) {
  const isAdminRole = ['admin', 'system', 'owner'].includes(sessionRole.toLowerCase());
  const [name, setName] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_user') ?? '').toLowerCase() : ''
  );
  const [stampNumber, setStampNumber] = useState(() => {
    if (typeof window === 'undefined') return '';
    return sessionStorage.getItem('lst_portal_stamp') ?? '';
  });
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/indirect-hours/categories')
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: { categories: string[] }) => setCategories(data.categories))
      .catch(() => {});
  }, []);

  const labelClass = 'text-[10px] tracking-[0.25em] uppercase font-mono';
  const fieldClass = 'rounded-sm px-3 py-2.5 text-sm font-mono outline-none transition-all duration-150 w-full';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!name || (!stampNumber && !isAdminRole) || !category) {
      setError('Name, stamp, and category are required.');
      return;
    }
    setLoading(true);
    try {
      const portalToken = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token') ?? '';
      const res = await fetch('/api/indirect-hours/clock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(portalToken ? { 'x-portal-token': portalToken } : {}) },
        body: JSON.stringify({ name, stampNumber, category }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? 'Clock-in failed');
      }
      const row = await res.json() as IndirectRow;
      onSuccess(row);
      setCategory('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clock-in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Name — pre-filled, read-only */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--portal-status-amber))' }}>Name</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Employee name"
            className={fieldClass}
            style={{ background: 'hsl(var(--background))', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--foreground))' }}
          />
        </div>

        {/* Stamp — pre-filled from session; bypassed for admin roles */}
        <div className="flex flex-col gap-1.5">
          <label className={labelClass} style={{ color: 'hsl(var(--portal-status-amber))' }}>Stamp #</label>
          <input
            type="text"
            value={isAdminRole ? 'N/A — admin role' : stampNumber}
            onChange={isAdminRole ? undefined : e => setStampNumber(e.target.value)}
            readOnly={isAdminRole}
            placeholder="Stamp number"
            className={fieldClass}
            style={{
              background: isAdminRole ? 'hsl(var(--muted) / 0.4)' : 'hsl(var(--background))',
              border: '1px solid hsl(var(--primary) / 0.3)',
              color: isAdminRole ? 'hsl(var(--muted-foreground))' : 'hsl(var(--foreground))',
              fontStyle: isAdminRole ? 'italic' : 'normal',
              cursor: isAdminRole ? 'default' : 'text',
            }}
          />
        </div>

        {/* Category dropdown */}
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label className={labelClass} style={{ color: 'hsl(var(--portal-status-amber))' }}>Activity Category</label>
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            className={fieldClass}
            style={selectStyle()}
            onFocus={onSelectFocus}
            onBlur={onSelectBlur}
          >
            <option value="" disabled style={{ color: 'hsl(var(--muted-foreground))' }}>Select category…</option>
            {categories.map(c => (
              <option key={c} value={c} style={{ background: 'hsl(var(--background))', color: 'hsl(var(--foreground))' }}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <p className="text-xs font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{error}</p>
      )}

      <motion.button
        type="submit"
        disabled={loading || isReadOnly}
        className="w-full py-3 rounded-sm text-sm font-bold tracking-[0.15em] uppercase font-mono transition-all duration-150 disabled:opacity-50"
        style={{ background: 'hsl(var(--portal-status-amber))', color: 'hsl(var(--background))' }}
        whileHover={{ filter: 'brightness(1.1)' }}
        whileTap={{ scale: 0.98 }}
      >
        {loading ? 'Clocking In…' : isReadOnly ? 'View Only' : 'Clock In — Indirect Hours'}
      </motion.button>
    </form>
  );
}

// ── Main Panel ────────────────────────────────────────────────────────────────

export default function IndirectHoursPanel({ isReadOnly = false, sessionRole = '' }: { isReadOnly?: boolean; sessionRole?: string }) {
  const [activeSessions, setActiveSessions] = useState<IndirectRow[]>([]);
  const [allRows, setAllRows] = useState<IndirectRow[]>([]);
  const [clockingOut, setClockingOut] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  const fetchActive = useCallback(async () => {
    try {
      const res = await fetch('/api/indirect-hours/active');
      if (res.ok) setActiveSessions(await res.json() as IndirectRow[]);
    } catch { /* silent */ }
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const res = await fetch('/api/indirect-hours');
      if (res.ok) setAllRows(await res.json() as IndirectRow[]);
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchActive();
    fetchAll();
  }, [fetchActive, fetchAll]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  function handleClockInSuccess(row: IndirectRow) {
    setActiveSessions(prev => [row, ...prev]);
    setAllRows(prev => [row, ...prev]);
    showToast(`✓ ${row.name} clocked in — ${row.logId}`);
  }

  async function handleClockOut(id: number) {
    setClockingOut(id);
    try {
      const res = await fetch('/api/indirect-hours/clock-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error('Clock-out failed');
      const updated = await res.json() as IndirectRow;
      setActiveSessions(prev => prev.filter(r => r.id !== id));
      setAllRows(prev => prev.map(r => r.id === id ? updated : r));
      showToast(`✓ ${updated.name} clocked out — ${updated.totalHours ?? '0'}h`);
    } catch {
      showToast('Clock-out failed. Try again.');
    } finally {
      setClockingOut(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className="fixed top-14 left-1/2 z-50 -translate-x-1/2 px-5 py-2.5 rounded-sm text-xs font-mono font-semibold"
            style={{ background: 'hsl(var(--portal-status-amber))', color: 'hsl(var(--background))' }}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* Left — Clock-In Form */}
        <motion.div
          className="relative rounded-sm p-6 flex flex-col gap-5"
          style={{
            background: 'hsl(var(--card))',
            border: '1px solid hsl(var(--portal-status-amber) / 0.3)',
          }}
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' as const }}
        >
          <div className="absolute top-0 left-0 right-0 h-px" style={{ background: 'hsl(var(--portal-status-amber) / 0.5)' }} />
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
            Clock In — Indirect Hours
          </p>
          <div className="h-px w-full" style={{ background: 'hsl(var(--portal-status-amber) / 0.2)' }} />
          <IndirectClockInForm onSuccess={handleClockInSuccess} isReadOnly={isReadOnly} sessionRole={sessionRole} />
        </motion.div>

        {/* Right — Active Sessions */}
        <motion.div
          className="flex flex-col gap-4"
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' as const }}
        >
          <p className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
            Active Sessions
          </p>

          {activeSessions.length === 0 ? (
            <div
              className="rounded-sm p-6 flex items-center justify-center"
              style={{ background: 'hsl(var(--card))', border: '1px dashed hsl(var(--portal-status-amber) / 0.2)' }}
            >
              <span className="text-xs font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}>
                No active indirect sessions
              </span>
            </div>
          ) : (
            <AnimatePresence>
              {activeSessions.map(row => (
                <ActiveIndirectCard
                  key={row.id}
                  row={row}
                  onClockOut={handleClockOut}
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
        style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--portal-status-amber) / 0.2)' }}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.2, ease: 'easeOut' as const }}
      >
        <div
          className="hidden md:flex items-center justify-between px-4 py-3 border-b"
          style={{ borderColor: 'hsl(var(--portal-status-amber) / 0.15)' }}
        >
          <span className="text-[10px] tracking-[0.25em] uppercase font-mono" style={{ color: 'hsl(var(--portal-status-amber))' }}>
            Indirect Hours Log
          </span>
          <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {allRows.length} records
          </span>
        </div>

        <div className="hidden md:block overflow-x-auto" style={{ maxHeight: '400px', overflowY: 'auto', userSelect: 'none' }}>
          <table className="w-full text-[11px] font-mono border-collapse min-w-max">
            <thead className="sticky top-0 z-10">
              <tr>
                {['#', 'Log ID', 'Name', 'Stamp #', 'Category', 'Date', 'Time In', 'Time Out', 'Hours', 'Status'].map((col, i) => (
                  <th
                    key={i}
                    className="px-3 py-2 text-left font-semibold tracking-[0.08em] uppercase whitespace-nowrap border-r border-b"
                    style={{
                      background: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--portal-status-amber) / 0.15)',
                      color: 'hsl(var(--portal-status-amber))',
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
                    colSpan={10}
                    className="px-4 py-8 text-center"
                    style={{ color: 'hsl(var(--muted-foreground) / 0.5)' }}
                  >
                    No indirect hours logged yet
                  </td>
                </tr>
              ) : (
                allRows.map((row, ri) => {
                  const dateIn = row.dateTimeIn ? new Date(row.dateTimeIn) : null;
                  const dateStr = dateIn
                    ? dateIn.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' })
                    : '—';
                  const timeInStr = dateIn
                    ? dateIn.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
                    : '—';
                  const dateOut = row.dateTimeOut ? new Date(row.dateTimeOut) : null;
                  const timeOutStr = dateOut
                    ? dateOut.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
                    : '—';
                  const hoursVal = row.totalHours ? parseFloat(row.totalHours) : 0;
                  const hoursDisplay = hoursVal > 0 ? `${hoursVal.toFixed(2)}h` : '—';

                  return (
                    <tr
                      key={row.id}
                      style={{ background: ri % 2 === 0 ? 'hsl(var(--background))' : 'hsl(var(--card) / 0.5)' }}
                    >
                      <td className="px-3 py-1.5 border-r border-b text-center" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground) / 0.4)' }}>{ri + 1}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--muted-foreground))' }}>{row.logId}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.name.toLowerCase()}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{row.stampNumber}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--portal-status-amber))' }}>{row.category}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{dateStr}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{timeInStr}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{timeOutStr}</td>
                      <td className="px-3 py-1.5 border-r border-b whitespace-nowrap text-right" style={{ borderColor: 'hsl(var(--primary) / 0.1)', color: 'hsl(var(--foreground))' }}>{hoursDisplay}</td>
                      <td
                        className="px-3 py-1.5 border-r border-b whitespace-nowrap font-semibold"
                        style={{
                          borderColor: 'hsl(var(--primary) / 0.1)',
                          color: row.status === 'COMPLETE'
                            ? 'hsl(var(--portal-status-green))'
                            : 'hsl(var(--primary))',
                        }}
                      >
                        {row.status}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </motion.div>
    </div>
  );
}
