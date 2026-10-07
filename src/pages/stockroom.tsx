/**
 * /stockroom — Stock Room Tracker
 *
 * Gated: stockroom role.
 * Stage 2 of the inventory flow — stockroom personnel log movements
 * for kits/parts that have passed Rec Inspection and are on the shelf.
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { Warehouse, RefreshCw, Search, X, ChevronDown, ChevronRight, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import ModuleLoginGate, { clearModuleSession } from '@/components/ModuleLoginGate';
import { stockroom } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────

interface InvRow {
  id: number;
  partNumber: string | null;
  aircraftNumber: string;
  itemName: string;
  poNumber: string | null;
  itemDescription: string | null;
  status: string;
  kitState: string | null;
  qtyStockRoom: number;
  qtyShop: number;
  qtyStaging: number;
  qtyQuarantine: number;
}

// ── Kit state dot config ──────────────────────────────────────────────────────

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
}

function Counter({ label, value, color }: CounterProps) {
  return (
    <div
      className="flex flex-col items-center gap-0.5 px-3 py-2 rounded-sm"
      style={{
        background: `${color.replace(')', ' / 0.08)')}`,
        border: `1px solid ${color.replace(')', ' / 0.25)')}`,
        minWidth: 72,
      }}
    >
      <span className="text-[18px] font-mono font-bold leading-none" style={{ color }}>{value}</span>
      <span className="text-[9px] font-mono uppercase tracking-widest text-center leading-tight" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
    </div>
  );
}

// ── Movement panel (slide-in) ─────────────────────────────────────────────────

interface MovementPanelProps {
  row: InvRow;
  onClose: () => void;
  onSubmit: (data: { action: string; quantity: number; movedBy: string }) => Promise<void>;
}

function MovementPanel({ row, onClose, onSubmit }: MovementPanelProps) {
  const [action, setAction] = useState<string>('confirm-shelf');
  const [quantity, setQuantity] = useState<string>('1');
  const [movedBy, setMovedBy] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsQty = action !== 'confirm-shelf';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!movedBy.trim()) {
      setError('Your name is required.');
      return;
    }
    const qty = needsQty ? parseInt(quantity, 10) : 0;
    if (needsQty && (isNaN(qty) || qty < 1)) {
      setError('Quantity must be at least 1.');
      return;
    }
    if (needsQty && qty > row.qtyStockRoom) {
      setError(`Cannot move ${qty} units — only ${row.qtyStockRoom} on shelf.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ action, quantity: qty, movedBy: movedBy.trim() });
    } catch (err) {
      setError(String(err));
      setSaving(false);
    }
  }

  const inputClass = 'w-full rounded-sm px-2.5 py-1.5 text-[11px] font-mono outline-none transition-colors duration-150';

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
            <span>{stockroom.panel.title}</span>
          </p>
          <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {row.aircraftNumber} — {row.itemName}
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

      {/* Kit info strip */}
      <div
        className="px-4 py-2.5 shrink-0 grid grid-cols-2 gap-x-4 gap-y-1"
        style={{ background: 'hsl(var(--metrics-surface))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        {[
          ['PO #',      row.poNumber ?? '—'],
          ['Kit #',     row.itemName],
          ['On Shelf',  String(row.qtyStockRoom)],
          ['In Shop',   String(row.qtyShop)],
          ['Staging',   String(row.qtyStaging)],
          ['Quarantine',String(row.qtyQuarantine)],
        ].map(([label, val]) => (
          <div key={label}>
            <p className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</p>
            <p className="text-[11px] font-mono truncate" style={{ color: 'hsl(var(--foreground))' }}>{val}</p>
          </div>
        ))}
      </div>

      {/* Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3 px-4 py-4 flex-1 overflow-y-auto">

        {/* Name */}
        <div className="flex flex-col gap-1">
          <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span>{stockroom.panel.nameLabel}</span> <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
          </label>
          <input
            type="text"
            value={movedBy}
            onChange={(e) => setMovedBy(e.target.value)}
            placeholder={stockroom.panel.namePlaceholder}
            className={inputClass}
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            disabled={saving}
          />
        </div>

        {/* Action selection */}
        <div className="flex flex-col gap-1.5">
          <p className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>Movement Action</p>

          {/* Confirm on Shelf */}
          <button
            type="button"
            onClick={() => setAction('confirm-shelf')}
            className="w-full text-left px-3 py-2.5 rounded-sm transition-all duration-150 flex items-start gap-2.5"
            style={{
              background: action === 'confirm-shelf' ? 'hsl(var(--portal-status-green) / 0.12)' : 'hsl(var(--metrics-surface))',
              border: `1px solid ${action === 'confirm-shelf' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--metrics-border))'}`,
            }}
          >
            <CheckCircle2 size={13} className="mt-0.5 shrink-0" style={{ color: 'hsl(var(--portal-status-green))' }} />
            <div>
              <p className="text-[11px] font-mono font-bold" style={{ color: action === 'confirm-shelf' ? 'hsl(var(--portal-status-green))' : 'hsl(var(--foreground))' }}>
                <span>{stockroom.panel.actions.confirmShelf}</span>
              </p>
              <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{stockroom.panel.actions.confirmShelfDesc}</span>
              </p>
            </div>
          </button>

          {/* Move to Shop */}
          <button
            type="button"
            onClick={() => setAction('move-to-shop')}
            className="w-full text-left px-3 py-2.5 rounded-sm transition-all duration-150 flex items-start gap-2.5"
            style={{
              background: action === 'move-to-shop' ? 'hsl(var(--portal-status-blue) / 0.12)' : 'hsl(var(--metrics-surface))',
              border: `1px solid ${action === 'move-to-shop' ? 'hsl(var(--portal-status-blue))' : 'hsl(var(--metrics-border))'}`,
            }}
          >
            <ArrowRight size={13} className="mt-0.5 shrink-0" style={{ color: 'hsl(var(--portal-status-blue))' }} />
            <div>
              <p className="text-[11px] font-mono font-bold" style={{ color: action === 'move-to-shop' ? 'hsl(var(--portal-status-blue))' : 'hsl(var(--foreground))' }}>
                <span>{stockroom.panel.actions.moveToShop}</span>
              </p>
              <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{stockroom.panel.actions.moveToShopDesc}</span>
              </p>
            </div>
          </button>

          {/* Move to Staging */}
          <button
            type="button"
            onClick={() => setAction('move-to-staging')}
            className="w-full text-left px-3 py-2.5 rounded-sm transition-all duration-150 flex items-start gap-2.5"
            style={{
              background: action === 'move-to-staging' ? 'hsl(var(--primary) / 0.12)' : 'hsl(var(--metrics-surface))',
              border: `1px solid ${action === 'move-to-staging' ? 'hsl(var(--primary))' : 'hsl(var(--metrics-border))'}`,
            }}
          >
            <ArrowRight size={13} className="mt-0.5 shrink-0" style={{ color: 'hsl(var(--primary))' }} />
            <div>
              <p className="text-[11px] font-mono font-bold" style={{ color: action === 'move-to-staging' ? 'hsl(var(--primary))' : 'hsl(var(--foreground))' }}>
                <span>{stockroom.panel.actions.moveToStaging}</span>
              </p>
              <p className="text-[10px] font-mono mt-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{stockroom.panel.actions.moveToStagingDesc}</span>
              </p>
            </div>
          </button>
        </div>

        {/* Quantity — only shown for movement actions */}
        <AnimatePresence>
          {needsQty && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="flex flex-col gap-1 overflow-hidden"
            >
              <label className="text-[9px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>
                <span>{stockroom.panel.qtyLabel}</span> <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span>
                <span className="ml-1 normal-case" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  (max {row.qtyStockRoom})
                </span>
              </label>
              <input
                type="number"
                min="1"
                max={row.qtyStockRoom}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className={inputClass}
                style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
                disabled={saving}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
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
          disabled={saving || isReadOnly}
          className="mt-auto w-full py-2.5 rounded-sm text-[11px] font-mono font-bold uppercase tracking-widest transition-all duration-150"
          style={{
            background: saving || isReadOnly ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
            color: saving || isReadOnly ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary-foreground))',
            cursor: saving || isReadOnly ? 'not-allowed' : 'pointer',
          }}
        >
          {isReadOnly ? 'View Only' : saving ? stockroom.panel.submittingButton : stockroom.panel.submitButton}
        </button>
      </form>
    </motion.div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function StockroomContent() {
  const [isReadOnly] = useState(() =>
    ['visitor', 'demo'].includes(sessionStorage.getItem('lst_portal_role') ?? '')
  );
  const navigate = useNavigate();
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [snFilter, setSnFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<keyof InvRow>('aircraftNumber');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedRow, setSelectedRow] = useState<InvRow | null>(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('lst_portal_token');
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const res = await fetch('/api/inventory', { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as { rows: InvRow[] };
      // Only show rows that have stock on the shelf
      setRows(json.rows.filter((r) => (r.qtyStockRoom ?? 0) > 0));
      setLastFetched(new Date());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [snFilter]);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  async function submitMovement(data: { action: string; quantity: number; movedBy: string }) {
    if (!selectedRow) return;
    const token = sessionStorage.getItem('lst_portal_token');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['x-portal-token'] = token;

    const res = await fetch('/api/stockroom/move', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        inventoryId: selectedRow.id,
        action:      data.action,
        quantity:    data.quantity,
        movedBy:     data.movedBy,
      }),
    });

    if (!res.ok) {
      const json = await res.json() as { error?: string };
      throw new Error(json.error ?? `HTTP ${res.status}`);
    }

    const result = await res.json() as { status: string; kitState: string; qtyStockRoom: number; qtyShop: number; qtyStaging: number; qtyQuarantine: number };

    // Update row in state; remove from list if shelf qty hits 0
    setRows((prev) => prev
      .map((r) => r.id === selectedRow.id
        ? { ...r, ...result }
        : r
      )
      .filter((r) => (r.qtyStockRoom ?? 0) > 0)
    );

    setSelectedRow(null);
    setSuccessMsg(`Movement logged for ${selectedRow.itemName}`);
    setTimeout(() => setSuccessMsg(null), 3500);
  }

  const snOptions = Array.from(new Set(rows.map((r) => r.aircraftNumber))).sort();

  // Totals
  const totalOnShelf   = rows.reduce((s, r) => s + (r.qtyStockRoom  ?? 0), 0);
  const totalInShop    = rows.reduce((s, r) => s + (r.qtyShop       ?? 0), 0);
  const totalInStaging = rows.reduce((s, r) => s + (r.qtyStaging    ?? 0), 0);
  const totalQuarantine= rows.reduce((s, r) => s + (r.qtyQuarantine ?? 0), 0);

  const displayed = rows
    .filter((r) => {
      if (snFilter && r.aircraftNumber !== snFilter) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        r.aircraftNumber.toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        (r.poNumber ?? '').toLowerCase().includes(q) ||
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
        <title>{stockroom.meta.pageTitle} — {stockroom.meta.brandLabel}</title>
        <meta name="description" content="Stock room movement tracker for kits and parts." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{stockroom.meta.pageTitle}</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 gap-3 flex-wrap"
        style={{ background: 'hsl(var(--metrics-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div className="flex items-center gap-2">
          <Warehouse size={15} style={{ color: 'hsl(var(--primary))' }} />
          <span className="text-[11px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            <span>{stockroom.meta.pageTitle}</span>
          </span>
          {lastFetched && (
            <span className="text-[9px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {lastFetched.toLocaleTimeString()}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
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
            onClick={() => { clearModuleSession('stockroom'); navigate('/'); }}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
          >
            <span>{stockroom.header.backButton}</span>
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
          <Counter label="On Shelf"   value={totalOnShelf}    color="hsl(var(--portal-status-green))" />
          <Counter label="In Shop"    value={totalInShop}     color="hsl(var(--portal-status-blue))" />
          <Counter label="Staging"    value={totalInStaging}  color="hsl(var(--primary))" />
          <Counter label="Quarantine" value={totalQuarantine} color="hsl(var(--portal-status-red))" />
        </div>

        {/* ── Filter bar ── */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative">
            <select
              value={snFilter}
              onChange={(e) => setSnFilter(e.target.value)}
              className="text-[11px] font-mono rounded-sm px-2.5 py-1.5 pr-7 outline-none cursor-pointer appearance-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            >
              <option value="">{stockroom.filters.allSns}</option>
              {snOptions.map((sn) => <option key={sn} value={sn}>{sn}</option>)}
            </select>
            <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
          </div>

          <div className="relative flex items-center">
            <Search size={11} className="absolute left-2.5 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
            <input
              type="text"
              placeholder={stockroom.filters.searchPlaceholder}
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

          <span className="text-[9px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {displayed.length} row{displayed.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* ── Table ── */}
        <div className="rounded-sm overflow-x-auto" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full border-collapse" style={{ minWidth: 640 }}>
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
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qtyStockRoom')}>
                  On Shelf <SortIcon col="qtyStockRoom" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qtyShop')}>
                  In Shop <SortIcon col="qtyShop" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qtyStaging')}>
                  Staging <SortIcon col="qtyStaging" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('kitState')}>
                  Kit State <SortIcon col="kitState" />
                </th>
                <th className="px-3 py-2 w-8" />
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{stockroom.table.loadingLabel}</span>
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{stockroom.table.emptyLabel}</span>
                  </td>
                </tr>
              ) : displayed.map((row, i) => {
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
                    <td className={tdClass} style={{ color: 'hsl(var(--portal-status-green))', textAlign: 'right', fontWeight: 700 }}>{row.qtyStockRoom ?? 0}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--portal-status-blue))', textAlign: 'right' }}>{row.qtyShop ?? 0}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--primary))', textAlign: 'right' }}>{row.qtyStaging ?? 0}</td>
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

        <p className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
          <span>{stockroom.table.hint}</span>
        </p>
      </div>

      {/* ── Movement panel overlay ── */}
      <AnimatePresence>
        {selectedRow && (
          <>
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40"
              style={{ background: 'hsl(var(--background) / 0.5)' }}
              onClick={() => setSelectedRow(null)}
            />
            <MovementPanel
              key="panel"
              row={selectedRow}
              onClose={() => setSelectedRow(null)}
              onSubmit={submitMovement}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function StockroomPage() {
  return (
    <ModuleLoginGate module="stockroom" onAuth={(_username, role) => {
      sessionStorage.setItem('lst_portal_role', role);
    }}>
      <StockroomContent />
    </ModuleLoginGate>
  );
}
