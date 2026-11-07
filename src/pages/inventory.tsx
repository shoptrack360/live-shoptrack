/**
 * /inventory — Inventory Tracker
 *
 * Gated: receiving role.
 * Live tracker — Rec Insp clicks a row to log an inspection result.
 * Each submission writes to receiving_inspection and updates the kit's
 * status + kit_state in inventory_tracker.
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { RefreshCw, Search, X, ChevronDown, ChevronRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import ModuleLoginGate, { clearModuleSession } from '@/components/ModuleLoginGate';
import { inventory } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────

interface InvRow {
  id: number;
  partNumber: string | null;
  aircraftNumber: string;
  itemName: string;
  poNumber: string | null;
  itemDescription: string | null;
  status: string;
  stock: number;
  kitState: string | null;
  qtyStockRoom: number;
  qtyShop: number;
  qtyStaging: number;
  qtyQuarantine: number;
  createdAt: string | null;
}

// ── Move Parts locations ─────────────────────────────────────────────────────



// ── Status dot config ─────────────────────────────────────────────────────────

const STATUS_DOT: Record<string, string> = {
  'In Stock':                  'hsl(var(--portal-status-green))',
  'Temporarily Unavailable':   'hsl(var(--portal-status-amber))',
  'Re-purchase Needed':        'hsl(var(--metrics-chart-purple))',
};

const KIT_STATE_DOT: Record<string, string> = {
  'Stock Room':    'hsl(var(--portal-status-green))',
  'Quarantine':    'hsl(var(--portal-status-red))',
  'Moved to Shop': 'hsl(var(--portal-status-blue))',
  'Staging':       'hsl(var(--primary))',
};

function StatusDot({ color }: { color: string }) {
  return (
    <span
      className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
      style={{ background: color }}
    />
  );
}

// ── Summary counter ───────────────────────────────────────────────────────────

interface CounterProps {
  label: string;
  value: number;
  color: string;
  active: boolean;
  onClick: () => void;
}

function Counter({ label, value, color, active, onClick }: CounterProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-0.5 px-3 py-2 rounded-sm transition-all duration-150 cursor-pointer"
      style={{
        background: active ? `${color.replace(')', ' / 0.15)')}` : 'transparent',
        border: `1px solid ${active ? color : 'hsl(var(--primary) / 0.2)'}`,
        minWidth: 72,
      }}
    >
      <span className="text-[18px] font-mono font-bold leading-none" style={{ color }}>{value}</span>
      <span className="text-[9px] font-mono uppercase tracking-widest text-center leading-tight" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
    </button>
  );
}

// ── Move Parts panel (slide-in) ──────────────────────────────────────────────

const LOCATIONS: { key: string; label: string; color: string }[] = [
  { key: 'stockRoom',  label: 'On Shelf',   color: 'hsl(var(--portal-status-green))' },
  { key: 'shop',       label: 'In Shop',    color: 'hsl(var(--portal-status-blue))'  },
  { key: 'staging',    label: 'Staging',    color: 'hsl(var(--primary))'             },
  { key: 'quarantine', label: 'Quarantine', color: 'hsl(var(--portal-status-red))'   },
];

function qtyForLocation(row: InvRow, key: string): number {
  if (key === 'stockRoom')  return row.qtyStockRoom  ?? 0;
  if (key === 'shop')       return row.qtyShop       ?? 0;
  if (key === 'staging')    return row.qtyStaging    ?? 0;
  if (key === 'quarantine') return row.qtyQuarantine ?? 0;
  return 0;
}

interface MovePartsPanelProps {
  row: InvRow;
  onClose: () => void;
  onMove: (data: { from: string; to: string; quantity: number; movedBy: string; stampNumber: string; notes: string }) => Promise<void>;
}

function MovePartsPanel({ row, onClose, onMove }: MovePartsPanelProps) {
  const isAdminRole = ['admin', 'system', 'owner'].includes((sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase());
  const [movedBy, setMovedBy] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_user') ?? '') : ''
  );
  const [stampNumber, setStampNumber] = useState(() =>
    typeof window !== 'undefined' ? (sessionStorage.getItem('lst_portal_stamp') ?? '') : ''
  );
  const [from, setFrom] = useState('stockRoom');
  const [to, setTo]     = useState('shop');
  const [quantity, setQuantity] = useState<string>('1');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!movedBy.trim()) { setError('Name is required.'); return; }
    if (!isAdminRole && !stampNumber.trim()) { setError('Stamp # is required.'); return; }
    if (from === to) { setError('From and To locations must be different.'); return; }
    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty < 1) { setError('Quantity must be at least 1.'); return; }
    const available = qtyForLocation(row, from);
    if (qty > available) { setError(`Only ${available} unit(s) available in ${LOCATIONS.find(l => l.key === from)?.label ?? from}.`); return; }
    setSaving(true);
    setError(null);
    try {
      await onMove({ from, to, quantity: qty, movedBy: movedBy.trim(), stampNumber: stampNumber.trim(), notes: notes.trim() });
    } catch (err) {
      setError(String(err));
      setSaving(false);
    }
  }

  const inputClass = 'w-full rounded-sm px-2.5 py-1.5 text-[11px] font-mono outline-none transition-colors duration-150';

  const fromLoc = LOCATIONS.find(l => l.key === from)!;
  const toLoc   = LOCATIONS.find(l => l.key === to)!;
  const availableFrom = qtyForLocation(row, from);

  return (
    <motion.div
      initial={{ opacity: 0, x: 32 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 32 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-y-0 right-0 z-50 w-full max-w-sm flex flex-col shadow-2xl"
      style={{ background: 'hsl(var(--metrics-bg))', borderLeft: '1px solid hsl(var(--metrics-border))' }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-3 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div>
          <p className="text-[11px] font-mono font-bold uppercase tracking-widest" style={{ color: 'hsl(var(--primary))' }}>
            Move Parts
          </p>
          <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {row.itemName}{row.poNumber ? ' — PO ' + row.poNumber : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-sm transition-colors duration-150"
          style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
        >
          <X size={13} />
        </button>
      </div>

      {/* Current qty strip */}
      <div
        className="px-4 py-2.5 shrink-0 grid grid-cols-4 gap-2"
        style={{ background: 'hsl(var(--metrics-surface))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        {LOCATIONS.map(loc => (
          <div key={loc.key} className="flex flex-col items-center gap-0.5">
            <span className="text-[16px] font-mono font-bold" style={{ color: loc.color }}>{qtyForLocation(row, loc.key)}</span>
            <span className="text-[8px] font-mono uppercase tracking-widest text-center leading-tight" style={{ color: 'hsl(var(--muted-foreground))' }}>{loc.label}</span>
          </div>
        ))}
      </div>

      {/* Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3 px-4 py-4 flex-1 overflow-y-auto">

        {/* From → To selectors */}
        <div className="flex items-center gap-2">
          {/* From */}
          <div className="flex flex-col gap-1 flex-1">
            <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>From</label>
            <div className="relative">
              <select
                value={from}
                onChange={(e) => { setFrom(e.target.value); if (e.target.value === to) setTo(LOCATIONS.find(l => l.key !== e.target.value)!.key); }}
                className={inputClass + ' pr-7 appearance-none cursor-pointer'}
                style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid ' + fromLoc.color, color: fromLoc.color }}
                disabled={saving}
              >
                {LOCATIONS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
              </select>
              <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: fromLoc.color }} />
            </div>
            <span className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
              Available: <span style={{ color: fromLoc.color }}>{availableFrom}</span>
            </span>
          </div>

          {/* Arrow */}
          <ChevronRight size={16} className="mt-4 shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }} />

          {/* To */}
          <div className="flex flex-col gap-1 flex-1">
            <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>To</label>
            <div className="relative">
              <select
                value={to}
                onChange={(e) => { setTo(e.target.value); if (e.target.value === from) setFrom(LOCATIONS.find(l => l.key !== e.target.value)!.key); }}
                className={inputClass + ' pr-7 appearance-none cursor-pointer'}
                style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid ' + toLoc.color, color: toLoc.color }}
                disabled={saving}
              >
                {LOCATIONS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
              </select>
              <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: toLoc.color }} />
            </div>
          </div>
        </div>

        {/* Quantity */}
        <div className="flex flex-col gap-1">
          <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Quantity <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
          </label>
          <input
            type="number"
            min="1"
            max={availableFrom}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={inputClass}
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            disabled={saving}
          />
        </div>

        {/* Moved By */}
        <div className="flex flex-col gap-1">
          <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Moved By <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
          </label>
          <input
            type="text"
            value={movedBy}
            onChange={(e) => setMovedBy(e.target.value)}
            placeholder="Full name"
            className={inputClass}
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            disabled={saving}
          />
        </div>

        {/* Stamp # */}
        <div className="flex flex-col gap-1">
          <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Stamp #{!isAdminRole && <span style={{ color: 'hsl(var(--portal-status-red))' }}> *</span>}
          </label>
          {isAdminRole ? (
            <input type="text" readOnly placeholder="N/A — admin role" className={inputClass}
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--muted-foreground))', fontStyle: 'italic' }} />
          ) : (
            <input type="text" value={stampNumber} onChange={(e) => setStampNumber(e.target.value)}
              placeholder="e.g. RC1" className={inputClass} disabled={saving}
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }} />
          )}
        </div>

        {/* Notes (optional) */}
        <div className="flex flex-col gap-1">
          <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>Notes (optional)</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Reason for move, work order, etc."
            rows={2}
            className={inputClass}
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', resize: 'none' }}
            disabled={saving}
          />
        </div>

        {/* Error */}
        <AnimatePresence>
          {error && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex items-center gap-2 px-3 py-2 rounded-sm text-[10px] font-mono"
              style={{ background: 'hsl(var(--portal-status-red) / 0.10)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}
            >
              <AlertTriangle size={11} />
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Submit */}
        <button
          type="submit"
          disabled={saving || availableFrom === 0}
          className="mt-auto w-full py-2.5 rounded-sm text-[11px] font-mono font-bold uppercase tracking-widest transition-all duration-150"
          style={{
            background: saving || availableFrom === 0 ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
            color: saving || availableFrom === 0 ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary-foreground))',
            cursor: saving || availableFrom === 0 ? 'not-allowed' : 'pointer',
          }}
        >
          {saving ? 'Moving…' : availableFrom === 0 ? 'No units to move' : 'Confirm Move'}
        </button>
      </form>
    </motion.div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function InventoryContent() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [poFilter, setPoFilter] = useState('');
  const [poList, setPoList] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  // Column sort
  const [sortCol, setSortCol] = useState<keyof InvRow>('aircraftNumber');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Inspection panel
  const [selectedRow, setSelectedRow] = useState<InvRow | null>(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('lst_portal_token');
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const params = new URLSearchParams();
      if (poFilter) params.set('po', poFilter);
      if (statusFilter) params.set('status', statusFilter);
      const res = await fetch(`/api/inventory?${params}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as { rows: InvRow[]; poList?: string[] };
      setRows(json.rows);
      if (json.poList) setPoList(json.poList);
      setLastFetched(new Date());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [poFilter, statusFilter]);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  async function moveParts(data: { from: string; to: string; quantity: number; movedBy: string; stampNumber: string; notes: string }) {
    if (!selectedRow) return;
    const token = sessionStorage.getItem('lst_portal_token');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['x-portal-token'] = token;

    const res = await fetch('/api/inventory/' + String(selectedRow.id) + '/move', {
      method: 'PATCH',
      headers,
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const json = await res.json() as { error?: string };
      throw new Error(json.error ?? 'HTTP ' + String(res.status));
    }

    const result = await res.json() as { status: string; qtyStockRoom: number; qtyShop: number; qtyStaging: number; qtyQuarantine: number };

    // Update the row in state with new qty values
    setRows((prev) => prev.map((r) =>
      r.id === selectedRow.id
        ? { ...r, status: result.status, qtyStockRoom: result.qtyStockRoom, qtyShop: result.qtyShop, qtyStaging: result.qtyStaging, qtyQuarantine: result.qtyQuarantine }
        : r
    ));

    setSelectedRow(null);
    setSuccessMsg('Moved ' + String(data.quantity) + ' unit(s) of ' + selectedRow.itemName);
    setTimeout(() => setSuccessMsg(null), 3500);
  }

  // PO list for filter dropdown — sourced from receiving_log via API (inventory_tracker rows may have null poNumber)
  const poOptions = poList;

  // Summary counters — summed from qty fields
  const countOnShelf     = rows.reduce((s, r) => s + (r.qtyStockRoom  ?? 0), 0);
  const countInShop      = rows.reduce((s, r) => s + (r.qtyShop       ?? 0), 0);
  const countInStaging   = rows.reduce((s, r) => s + (r.qtyStaging    ?? 0), 0);
  const countQuarantine  = rows.reduce((s, r) => s + (r.qtyQuarantine ?? 0), 0);
  const countTempUnavail = rows.filter((r) => r.status === 'Temporarily Unavailable').length;
  const countRepurchase  = rows.filter((r) => r.status === 'Re-purchase Needed').length;

  // Client-side search + sort
  const displayed = rows
    .filter((r) => {
      if (poFilter && (r.poNumber ?? '') !== poFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        r.aircraftNumber.toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        (r.poNumber ?? '').toLowerCase().includes(q) ||
        (r.itemDescription ?? '').toLowerCase().includes(q) ||
        (r.partNumber ?? '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const av = String(a[sortCol] ?? '');
      const bv = String(b[sortCol] ?? '');
      const cmp = av.localeCompare(bv, undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });

  function toggleSort(col: keyof InvRow) {
    if (sortCol === col) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  }

  const thClass = 'text-left text-[9px] font-mono uppercase tracking-widest px-3 py-2 cursor-pointer select-none whitespace-nowrap';
  const tdClass = 'px-3 py-2.5 text-[11px] font-mono align-middle';

  function SortIcon({ col }: { col: keyof InvRow }) {
    if (sortCol !== col) return <ChevronDown size={9} className="inline ml-0.5 opacity-25" />;
    return <ChevronDown size={9} className={`inline ml-0.5 transition-transform ${sortDir === 'desc' ? 'rotate-180' : ''}`} />;
  }

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>{inventory.meta.pageTitle} — {inventory.meta.brandLabel}</title>
        <meta name="description" content="Inventory tracker for kit status, stock levels, and part numbers across all active aircraft serial numbers." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{inventory.meta.pageTitle}</h1>

      {/* Page header */}
      <div className="flex items-center justify-between px-4 sm:px-6 pt-8 pb-4">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono mb-1">
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
          </p>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
            {inventory.meta.pageTitle}
          </h1>
          <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>
            {sessionStorage.getItem('lst_portal_user') ?? ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {lastFetched && (
            <span className="text-[9px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {lastFetched.toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchRows()}
            disabled={loading}
            className="p-1.5 rounded-sm transition-colors duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => { clearModuleSession('inventory'); navigate('/'); }}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
            onMouseEnter={e => { e.currentTarget.style.color = 'hsl(var(--foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.5)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = 'hsl(var(--muted-foreground))'; e.currentTarget.style.borderColor = 'hsl(var(--primary) / 0.2)'; }}
          >
            ← Workspace
          </button>
        </div>
      </div>

      {/* ── Success toast ── */}
      <AnimatePresence>
        {successMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="px-4 py-2 flex items-center gap-2"
            style={{ background: 'hsl(var(--portal-status-green) / 0.10)', borderBottom: '1px solid hsl(var(--portal-status-green) / 0.35)' }}
          >
            <CheckCircle2 size={13} style={{ color: 'hsl(var(--portal-status-green))' }} />
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-green))' }}>{successMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Error banner ── */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="px-4 py-2 flex items-center gap-2"
            style={{ background: 'hsl(var(--portal-status-red) / 0.10)', borderBottom: '1px solid hsl(var(--portal-status-red) / 0.35)' }}
          >
            <span className="text-[10px] font-mono" style={{ color: 'hsl(var(--portal-status-red))' }}>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="px-4 py-4 flex flex-col gap-4">

        {/* ── Summary counters ── */}
        <div className="flex flex-wrap gap-2">
          <Counter label="On Shelf"     value={countOnShelf}     color="hsl(var(--portal-status-green))"   active={statusFilter === 'In Stock'}                   onClick={() => setStatusFilter((s) => s === 'In Stock' ? '' : 'In Stock')} />
          <Counter label="In Shop"      value={countInShop}      color="hsl(var(--portal-status-blue))"    active={false} onClick={() => {}} />
          <Counter label="Staging"      value={countInStaging}   color="hsl(var(--portal-status-teal, var(--primary)))"  active={false} onClick={() => {}} />
          <Counter label="Quarantine"   value={countQuarantine}  color="hsl(var(--portal-status-red))"     active={false} onClick={() => {}} />
          <Counter label="Temp Unavail" value={countTempUnavail} color="hsl(var(--portal-status-amber))"   active={statusFilter === 'Temporarily Unavailable'}     onClick={() => setStatusFilter((s) => s === 'Temporarily Unavailable' ? '' : 'Temporarily Unavailable')} />
          <Counter label="Repurchase"   value={countRepurchase}  color="hsl(var(--metrics-chart-purple))"  active={statusFilter === 'Re-purchase Needed'}          onClick={() => setStatusFilter((s) => s === 'Re-purchase Needed' ? '' : 'Re-purchase Needed')} />
        </div>

        {/* ── Filter bar ── */}
        <div className="flex flex-wrap gap-2 items-center">
          {/* PO dropdown */}
          <div className="relative">
            <select
              value={poFilter}
              onChange={(e) => setPoFilter(e.target.value)}
              className="text-[11px] font-mono rounded-sm px-2.5 py-1.5 pr-7 outline-none cursor-pointer appearance-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            >
              <option value="">{inventory.filters.allSns}</option>
              {poOptions.map((po) => <option key={po} value={po}>{po}</option>)}
            </select>
            <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
          </div>

          {/* Search */}
          <div className="relative flex items-center">
            <Search size={11} className="absolute left-2.5 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
            <input
              type="text"
              placeholder={inventory.filters.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-[11px] font-mono rounded-sm pl-7 pr-7 py-1.5 outline-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', width: 220 }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="absolute right-2">
                <X size={10} style={{ color: 'hsl(var(--muted-foreground))' }} />
              </button>
            )}
          </div>

          {/* Active filter chip */}
          {statusFilter && (
            <button
              type="button"
              onClick={() => setStatusFilter('')}
              className="flex items-center gap-1 px-2 py-1 rounded-sm text-[10px] font-mono"
              style={{ background: 'hsl(var(--primary) / 0.1)', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))' }}
            >
              {statusFilter} <X size={9} />
            </button>
          )}

          <span className="text-[9px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {displayed.length} row{displayed.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* ── Table ── */}
        <div className="rounded-sm overflow-x-auto" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full border-collapse" style={{ minWidth: 'max-content' }}>
            <thead>
              <tr style={{ background: 'hsl(var(--metrics-header-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('aircraftNumber')}>
                  Aircraft S/N # <SortIcon col="aircraftNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('itemName')}>
                  Item Name <SortIcon col="itemName" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('poNumber')}>
                  PO Number <SortIcon col="poNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('status')}>
                  Status <SortIcon col="status" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qtyStockRoom')}>
                  On Shelf <SortIcon col="qtyStockRoom" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qtyShop')}>
                  In Shop <SortIcon col="qtyShop" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qtyStaging')}>
                  Staging <SortIcon col="qtyStaging" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qtyQuarantine')}>
                  Quarantine <SortIcon col="qtyQuarantine" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('kitState')}>
                  Kit State <SortIcon col="kitState" />
                </th>
                {/* Arrow column */}
                <th className="px-3 py-2 w-8" />
              </tr>
            </thead>
            <tbody>
                  {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {inventory.table.loadingLabel}
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {inventory.table.emptyFiltered}
                  </td>
                </tr>
              ) : displayed.map((row, i) => {
                const statusColor = STATUS_DOT[row.status] ?? 'hsl(var(--muted-foreground))';
                const kitStateColor = row.kitState ? (KIT_STATE_DOT[row.kitState] ?? 'hsl(var(--muted-foreground))') : null;
                const isSelected = selectedRow?.id === row.id;

                return (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedRow(isSelected ? null : row)}
                    className="cursor-pointer transition-colors duration-100"
                    style={{
                      background: isSelected
                        ? 'hsl(var(--primary) / 0.08)'
                        : i % 2 === 0 ? 'transparent' : 'hsl(var(--metrics-row-alt))',
                      borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
                      outline: isSelected ? '1px solid hsl(var(--primary) / 0.3)' : 'none',
                    }}
                  >
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.itemName}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.poNumber ?? '—'}</td>
                    {/* Status — colored dot + label */}
                    <td className={tdClass}>
                      <div className="flex items-center gap-1.5">
                        <StatusDot color={statusColor} />
                        <span style={{ color: statusColor }}>{row.status}</span>
                      </div>
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--portal-status-green))', textAlign: 'right', fontWeight: (row.qtyStockRoom ?? 0) > 0 ? 700 : 400 }}>{row.qtyStockRoom ?? 0}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--portal-status-blue))', textAlign: 'right' }}>{row.qtyShop ?? 0}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--primary))', textAlign: 'right' }}>{row.qtyStaging ?? 0}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--portal-status-red))', textAlign: 'right' }}>{row.qtyQuarantine ?? 0}</td>
                    {/* Kit State — colored dot + label */}
                    <td className={tdClass}>
                      {kitStateColor ? (
                        <div className="flex items-center gap-1.5">
                          <StatusDot color={kitStateColor} />
                          <span style={{ color: kitStateColor }}>{row.kitState}</span>
                        </div>
                      ) : (
                        <span style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>—</span>
                      )}
                    </td>
                    {/* Arrow */}
                    <td className={`${tdClass} text-right`}>
                      <ChevronRight
                        size={14}
                        className="transition-transform duration-150"
                        style={{
                          color: isSelected ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                          transform: isSelected ? 'rotate(90deg)' : 'none',
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Hint */}
        <p className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
          Click any row to log an inspection result. Results are recorded in the Receiving Inspection log.
        </p>
      </div>

      {/* ── Inspection panel overlay ── */}
      <AnimatePresence>
        {selectedRow && (
          <>
            {/* Backdrop */}
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40"
              style={{ background: 'hsl(var(--background) / 0.5)' }}
              onClick={() => setSelectedRow(null)}
            />
            <MovePartsPanel
              key="panel"
              row={selectedRow}
              onClose={() => setSelectedRow(null)}
              onMove={moveParts}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function InventoryPage() {
  return (
    <ModuleLoginGate module="inventory" onAuth={(_username, role) => {
      sessionStorage.setItem('lst_portal_role', role);
    }}>
      <InventoryContent />
    </ModuleLoginGate>
  );
}
