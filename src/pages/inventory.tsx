/**
 * /inventory — Inventory Tracker
 *
 * Gated: receiving/stockroom role.
 * Columns: WO # · Aircraft S/N · Item Name · Imports · Quarantine · On Shelf · Staging · In Shop
 * Populated via bulk import or API sync from client MRP.
 * Stockroom personnel use the inline row-end popover to move parts between locations.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { RefreshCw, Search, X, ChevronDown, ChevronUp, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import ModuleLoginGate, { clearModuleSession } from '@/components/ModuleLoginGate';
import { inventory } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────

interface InvRow {
  id: number;
  partNumber: string | null;
  aircraftNumber: string;
  woNumber: string | null;
  itemName: string;
  itemDescription: string | null;
  status: string;
  qtyImported: number;
  qtyStockRoom: number;
  qtyShop: number;
  qtyStaging: number;
  qtyQuarantine: number;
  createdAt: string | null;
}

// ── Move locations ────────────────────────────────────────────────────────────

const LOCATIONS = [
  { key: 'stockRoom',  label: 'On Shelf',   color: 'hsl(var(--portal-status-green))' },
  { key: 'shop',       label: 'In Shop',    color: 'hsl(var(--portal-status-blue))'  },
  { key: 'staging',    label: 'Staging',    color: 'hsl(var(--primary))'             },
  { key: 'quarantine', label: 'Quarantine', color: 'hsl(var(--portal-status-red))'   },
] as const;

type LocationKey = typeof LOCATIONS[number]['key'];

function qtyForLocation(row: InvRow, key: LocationKey): number {
  if (key === 'stockRoom')  return row.qtyStockRoom  ?? 0;
  if (key === 'shop')       return row.qtyShop       ?? 0;
  if (key === 'staging')    return row.qtyStaging    ?? 0;
  if (key === 'quarantine') return row.qtyQuarantine ?? 0;
  return 0;
}

// ── Status dot ────────────────────────────────────────────────────────────────

function StatusDot({ color }: { color: string }) {
  return (
    <span
      className="inline-block w-2 h-2 rounded-full flex-shrink-0"
      style={{ background: color }}
    />
  );
}

// ── Summary counter ───────────────────────────────────────────────────────────

interface CounterProps {
  label: string;
  value: number;
  color: string;
  active?: boolean;
  onClick?: () => void;
}

function Counter({ label, value, color, active, onClick }: CounterProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-0.5 px-3 py-2 rounded-sm transition-all duration-150 cursor-pointer"
      style={{
        background: active ? 'hsl(var(--metrics-surface))' : 'transparent',
        border: active ? '1px solid ' + color : '1px solid transparent',
      }}
    >
      <span className="text-[18px] font-mono font-bold leading-none" style={{ color }}>{value}</span>
      <span className="text-[8px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>{label}</span>
    </button>
  );
}

// ── Sort icon ─────────────────────────────────────────────────────────────────

function SortIcon({ col, sortCol, sortDir }: { col: string; sortCol: string; sortDir: 'asc' | 'desc' }) {
  if (col !== sortCol) return <ChevronDown size={9} className="inline ml-0.5 opacity-30" />;
  return sortDir === 'asc'
    ? <ChevronUp size={9} className="inline ml-0.5" style={{ color: 'hsl(var(--primary))' }} />
    : <ChevronDown size={9} className="inline ml-0.5" style={{ color: 'hsl(var(--primary))' }} />;
}

// ── Inline Move Popover ───────────────────────────────────────────────────────

interface MovePopoverProps {
  row: InvRow;
  onClose: () => void;
  onMove: (data: { from: LocationKey; to: LocationKey; quantity: number; movedBy: string; stampNumber: string; notes: string }) => Promise<void>;
  anchorRef: React.RefObject<HTMLTableRowElement | null>;
}

function MovePopover({ row, onClose, onMove, anchorRef }: MovePopoverProps) {
  const [from, setFrom]           = useState<LocationKey>('stockRoom');
  const [to, setTo]               = useState<LocationKey>('shop');
  const [quantity, setQuantity]   = useState('1');
  const [movedBy, setMovedBy]     = useState(sessionStorage.getItem('lst_portal_user') ?? '');
  const [stampNumber, setStampNumber] = useState(sessionStorage.getItem('lst_portal_stamp') ?? '');
  const [notes, setNotes]         = useState('');
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const isAdminRole = ['admin', 'system', 'owner'].includes(
    (sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase()
  );

  const availableFrom = qtyForLocation(row, from);
  const fromLoc = LOCATIONS.find(l => l.key === from)!;
  const toLoc   = LOCATIONS.find(l => l.key === to)!;

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        popRef.current && !popRef.current.contains(e.target as Node) &&
        anchorRef.current && !anchorRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose, anchorRef]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const qty = parseInt(quantity, 10);
    if (!qty || qty < 1) { setError('Enter a valid quantity'); return; }
    if (qty > availableFrom) { setError('Not enough units in ' + fromLoc.label); return; }
    if (!movedBy.trim()) { setError('Moved By is required'); return; }
    if (!isAdminRole && !stampNumber.trim()) { setError('Stamp # is required'); return; }
    setSaving(true);
    try {
      await onMove({ from, to, quantity: qty, movedBy: movedBy.trim(), stampNumber: stampNumber.trim(), notes: notes.trim() });
    } catch (err) {
      setError(String(err));
      setSaving(false);
    }
  }

  const inputClass = 'w-full rounded-sm px-2 py-1.5 text-[11px] font-mono outline-none transition-colors duration-150';

  return (
    <div
      ref={popRef}
      className="absolute right-0 z-50 w-72 rounded-sm shadow-2xl flex flex-col"
      style={{
        top: '100%',
        background: 'hsl(var(--metrics-bg))',
        border: '1px solid hsl(var(--metrics-border))',
        marginTop: '2px',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2 shrink-0"
        style={{ borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div>
          <p className="text-[10px] font-mono font-bold uppercase tracking-widest" style={{ color: 'hsl(var(--primary))' }}>Move Parts</p>
          <p className="text-[9px] font-mono mt-0.5 truncate max-w-[180px]" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.itemName}</p>
        </div>
        <button type="button" onClick={onClose} className="p-1 rounded-sm" style={{ color: 'hsl(var(--muted-foreground))' }}>
          <X size={11} />
        </button>
      </div>

      {/* Qty strip */}
      <div
        className="px-3 py-2 grid grid-cols-4 gap-1 shrink-0"
        style={{ background: 'hsl(var(--metrics-surface))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        {LOCATIONS.map(loc => (
          <div key={loc.key} className="flex flex-col items-center gap-0.5">
            <span className="text-[14px] font-mono font-bold" style={{ color: loc.color }}>{qtyForLocation(row, loc.key)}</span>
            <span className="text-[7px] font-mono uppercase tracking-widest text-center leading-tight" style={{ color: 'hsl(var(--muted-foreground))' }}>{loc.label}</span>
          </div>
        ))}
      </div>

      {/* Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2.5 px-3 py-3">

        {/* From → To */}
        <div className="flex items-center gap-1.5">
          <div className="flex flex-col gap-0.5 flex-1">
            <label className="text-[8px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>From</label>
            <div className="relative">
              <select
                value={from}
                onChange={(e) => {
                  const v = e.target.value as LocationKey;
                  setFrom(v);
                  if (v === to) setTo(LOCATIONS.find(l => l.key !== v)!.key);
                }}
                className={inputClass + ' pr-5 appearance-none cursor-pointer'}
                style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid ' + fromLoc.color, color: fromLoc.color }}
                disabled={saving}
              >
                {LOCATIONS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
              </select>
              <ChevronDown size={9} className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: fromLoc.color }} />
            </div>
            <span className="text-[8px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>Avail: <span style={{ color: fromLoc.color }}>{availableFrom}</span></span>
          </div>

          <ArrowRight size={12} className="mt-3 shrink-0" style={{ color: 'hsl(var(--muted-foreground))' }} />

          <div className="flex flex-col gap-0.5 flex-1">
            <label className="text-[8px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>To</label>
            <div className="relative">
              <select
                value={to}
                onChange={(e) => {
                  const v = e.target.value as LocationKey;
                  setTo(v);
                  if (v === from) setFrom(LOCATIONS.find(l => l.key !== v)!.key);
                }}
                className={inputClass + ' pr-5 appearance-none cursor-pointer'}
                style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid ' + toLoc.color, color: toLoc.color }}
                disabled={saving}
              >
                {LOCATIONS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
              </select>
              <ChevronDown size={9} className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: toLoc.color }} />
            </div>
          </div>
        </div>

        {/* Qty */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[8px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>Qty <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
          <input
            type="number" min="1" max={availableFrom}
            value={quantity} onChange={(e) => setQuantity(e.target.value)}
            className={inputClass} disabled={saving}
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
          />
        </div>

        {/* Moved By */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[8px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>Moved By <span style={{ color: 'hsl(var(--portal-status-red))' }}>*</span></label>
          <input
            type="text" value={movedBy} onChange={(e) => setMovedBy(e.target.value)}
            placeholder="Full name" className={inputClass} disabled={saving}
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
          />
        </div>

        {/* Stamp # */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[8px] font-mono uppercase tracking-widest" style={{ color: 'hsl(var(--muted-foreground))' }}>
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

        {/* Error */}
        <AnimatePresence>
          {error && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex items-center gap-1.5 px-2 py-1.5 rounded-sm text-[9px] font-mono"
              style={{ background: 'hsl(var(--portal-status-red) / 0.10)', border: '1px solid hsl(var(--portal-status-red) / 0.3)', color: 'hsl(var(--portal-status-red))' }}
            >
              <AlertTriangle size={10} />{error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Submit */}
        <button
          type="submit"
          disabled={saving || availableFrom === 0}
          className="w-full py-2 rounded-sm text-[10px] font-mono font-bold uppercase tracking-widest transition-all duration-150"
          style={{
            background: saving || availableFrom === 0 ? 'hsl(var(--muted))' : 'hsl(var(--primary))',
            color: saving || availableFrom === 0 ? 'hsl(var(--muted-foreground))' : 'hsl(var(--primary-foreground))',
            cursor: saving || availableFrom === 0 ? 'not-allowed' : 'pointer',
          }}
        >
          {saving ? 'Moving…' : availableFrom === 0 ? 'No units available' : 'Confirm Move'}
        </button>
      </form>
    </div>
  );
}

// ── Main content ──────────────────────────────────────────────────────────────

function InventoryContent() {
  const navigate = useNavigate();
  const [rows, setRows]               = useState<InvRow[]>([]);
  const [snList, setSnList]           = useState<string[]>([]);
  const [woList, setWoList]           = useState<string[]>([]);
  const [loading, setLoading]         = useState(true);
  const [snFilter, setSnFilter]       = useState('');
  const [woFilter, setWoFilter]       = useState('');
  const [search, setSearch]           = useState('');
  const [sortCol, setSortCol]         = useState<keyof InvRow>('aircraftNumber');
  const [sortDir, setSortDir]         = useState<'asc' | 'desc'>('asc');
  const [selectedId, setSelectedId]   = useState<number | null>(null);
  const [successMsg, setSuccessMsg]   = useState<string | null>(null);
  const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());

  const isAdminRole = ['admin', 'system', 'owner'].includes(
    (sessionStorage.getItem('lst_portal_role') ?? '').toLowerCase()
  );

  const fetchRows = useCallback(async () => {
    setLoading(true);
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
    const headers: Record<string, string> = {};
    if (token) headers['x-portal-token'] = token;
    try {
      const res = await fetch('/api/inventory', { headers });
      if (!res.ok) return;
      const data = await res.json() as { rows: InvRow[]; snList: string[]; woList: string[] };
      setRows(data.rows);
      setSnList(data.snList ?? []);
      setWoList(data.woList ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  async function moveParts(data: { from: LocationKey; to: LocationKey; quantity: number; movedBy: string; stampNumber: string; notes: string }) {
    const row = rows.find(r => r.id === selectedId);
    if (!row) return;
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['x-portal-token'] = token;

    const res = await fetch('/api/inventory/' + String(row.id) + '/move', {
      method: 'PATCH',
      headers,
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const json = await res.json() as { error?: string };
      throw new Error(json.error ?? 'HTTP ' + String(res.status));
    }

    const result = await res.json() as { status: string; qtyStockRoom: number; qtyShop: number; qtyStaging: number; qtyQuarantine: number };

    setRows(prev => prev.map(r =>
      r.id === row.id
        ? { ...r, status: result.status, qtyStockRoom: result.qtyStockRoom, qtyShop: result.qtyShop, qtyStaging: result.qtyStaging, qtyQuarantine: result.qtyQuarantine }
        : r
    ));
    setSelectedId(null);
    setSuccessMsg('Moved ' + String(data.quantity) + ' unit(s) of ' + row.itemName);
    setTimeout(() => setSuccessMsg(null), 3500);
  }

  // Counters
  const countImported   = rows.reduce((s, r) => s + (r.qtyImported  ?? 0), 0);
  const countQuarantine = rows.reduce((s, r) => s + (r.qtyQuarantine ?? 0), 0);
  const countOnShelf    = rows.reduce((s, r) => s + (r.qtyStockRoom  ?? 0), 0);
  const countStaging    = rows.reduce((s, r) => s + (r.qtyStaging    ?? 0), 0);
  const countInShop     = rows.reduce((s, r) => s + (r.qtyShop       ?? 0), 0);

  // Filter + sort
  const q = search.toLowerCase();
  const displayed = rows
    .filter(r => {
      if (snFilter && r.aircraftNumber.trim() !== snFilter) return false;
      if (woFilter && (r.woNumber ?? '').trim() !== woFilter) return false;
      if (!q) return true;
      return (
        r.aircraftNumber.toLowerCase().includes(q) ||
        (r.woNumber ?? '').toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        (r.itemDescription ?? '').toLowerCase().includes(q) ||
        (r.partNumber ?? '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const av = a[sortCol] ?? '';
      const bv = b[sortCol] ?? '';
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });

  function toggleSort(col: keyof InvRow) {
    if (col === sortCol) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  }

  const thClass = 'px-3 py-2 text-left text-[9px] font-mono uppercase tracking-widest cursor-pointer select-none whitespace-nowrap';

  const selectedRow = rows.find(r => r.id === selectedId) ?? null;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'hsl(var(--metrics-bg))' }}>
      <Helmet>
        <title>Inventory Tracker — ShopTrack 360</title>
        <meta name="description" content="Live inventory tracker showing parts by Aircraft S/N and WO number across all locations." />
      </Helmet>

      {/* Module header */}
      <div className="flex items-center justify-between px-4 sm:px-6 pt-8 pb-4">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-widest mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
          </p>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'hsl(var(--foreground))' }}>
            {inventory.header.title}
          </h1>
          <p className="text-[11px] font-mono mt-0.5" style={{ color: 'hsl(var(--primary))' }}>
            {sessionStorage.getItem('lst_portal_user') ?? ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchRows()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[10px] font-mono transition-colors duration-150"
            style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))', color: 'hsl(var(--muted-foreground))' }}
          >
            <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => { clearModuleSession('inventory'); navigate('/'); }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[10px] font-mono transition-colors duration-150"
            style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))', color: 'hsl(var(--muted-foreground))' }}
          >
            ← Workspace
          </button>
        </div>
      </div>

      {/* Counter bar — order: Imports · Quarantine · On Shelf · Staging · In Shop */}
      <div
        className="mx-4 sm:mx-6 mb-3 flex items-center gap-1 rounded-sm px-2 py-1"
        style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}
      >
        <Counter label="Imports"    value={countImported}   color="hsl(var(--portal-status-blue))"  />
        <Counter label="Quarantine" value={countQuarantine} color="hsl(var(--portal-status-red))"   />
        <Counter label="On Shelf"   value={countOnShelf}    color="hsl(var(--portal-status-green))" />
        <Counter label="Staging"    value={countStaging}    color="hsl(var(--primary))"             />
        <Counter label="In Shop"    value={countInShop}     color="hsl(var(--portal-status-amber))" />
        <span className="text-[9px] font-mono ml-auto pr-1" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {rows.length} row{rows.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Success toast */}
      <AnimatePresence>
        {successMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="mx-4 sm:mx-6 mb-2 flex items-center gap-2 px-3 py-2 rounded-sm text-[10px] font-mono"
            style={{ background: 'hsl(var(--portal-status-green) / 0.10)', border: '1px solid hsl(var(--portal-status-green) / 0.3)', color: 'hsl(var(--portal-status-green))' }}
          >
            <CheckCircle2 size={12} />{successMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Filter bar */}
      <div
        className="mx-4 sm:mx-6 mb-2 flex flex-wrap items-center gap-2 px-3 py-2 rounded-sm"
        style={{ background: 'hsl(var(--metrics-surface))', border: '1px solid hsl(var(--metrics-border))' }}
      >
        {/* All S/N dropdown */}
        <div className="relative">
          <select
            value={snFilter}
            onChange={(e) => setSnFilter(e.target.value)}
            className="pl-2 pr-6 py-1.5 rounded-sm text-[10px] font-mono appearance-none cursor-pointer outline-none"
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--metrics-border))', color: 'hsl(var(--foreground))' }}
          >
            <option value="">All S/N</option>
            {snList.map(sn => <option key={sn} value={sn}>{sn}</option>)}
          </select>
          <ChevronDown size={9} className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
        </div>

        {/* All WOs dropdown */}
        <div className="relative">
          <select
            value={woFilter}
            onChange={(e) => setWoFilter(e.target.value)}
            className="pl-2 pr-6 py-1.5 rounded-sm text-[10px] font-mono appearance-none cursor-pointer outline-none"
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--metrics-border))', color: 'hsl(var(--foreground))' }}
          >
            <option value="">All WOs</option>
            {woList.map(wo => <option key={wo} value={wo}>{wo}</option>)}
          </select>
          <ChevronDown size={9} className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
        </div>

        {/* Search */}
        <div className="relative flex-1 min-w-[160px]">
          <Search size={10} className="absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={inventory.filters.searchPlaceholder}
            className="w-full pl-6 pr-2 py-1.5 rounded-sm text-[10px] font-mono outline-none"
            style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--metrics-border))', color: 'hsl(var(--foreground))' }}
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} className="absolute right-1.5 top-1/2 -translate-y-1/2">
              <X size={9} style={{ color: 'hsl(var(--muted-foreground))' }} />
            </button>
          )}
        </div>

        {/* Active filter chips */}
        {snFilter && (
          <button type="button" onClick={() => setSnFilter('')}
            className="flex items-center gap-1 px-2 py-1 rounded-sm text-[9px] font-mono"
            style={{ background: 'hsl(var(--primary) / 0.1)', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))' }}
          >
            S/N: {snFilter} <X size={8} />
          </button>
        )}
        {woFilter && (
          <button type="button" onClick={() => setWoFilter('')}
            className="flex items-center gap-1 px-2 py-1 rounded-sm text-[9px] font-mono"
            style={{ background: 'hsl(var(--primary) / 0.1)', border: '1px solid hsl(var(--primary) / 0.3)', color: 'hsl(var(--primary))' }}
          >
            WO: {woFilter} <X size={8} />
          </button>
        )}

        <span className="text-[9px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {displayed.length} row{displayed.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Table */}
      <div className="mx-4 sm:mx-6 mb-6 rounded-sm overflow-x-auto" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
        <table className="w-full border-collapse" style={{ minWidth: 'max-content' }}>
          <thead>
            <tr style={{ background: 'hsl(var(--metrics-header-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
              <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('woNumber')}>
                WO # <SortIcon col="woNumber" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('aircraftNumber')}>
                Aircraft S/N <SortIcon col="aircraftNumber" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('itemName')}>
                Item Name <SortIcon col="itemName" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              <th className={thClass} style={{ color: 'hsl(var(--portal-status-blue))' }} onClick={() => toggleSort('qtyImported')}>
                Imports <SortIcon col="qtyImported" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              <th className={thClass} style={{ color: 'hsl(var(--portal-status-red))' }} onClick={() => toggleSort('qtyQuarantine')}>
                Quarantine <SortIcon col="qtyQuarantine" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              <th className={thClass} style={{ color: 'hsl(var(--portal-status-green))' }} onClick={() => toggleSort('qtyStockRoom')}>
                On Shelf <SortIcon col="qtyStockRoom" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              <th className={thClass} style={{ color: 'hsl(var(--primary))' }} onClick={() => toggleSort('qtyStaging')}>
                Staging <SortIcon col="qtyStaging" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              <th className={thClass} style={{ color: 'hsl(var(--portal-status-amber))' }} onClick={() => toggleSort('qtyShop')}>
                In Shop <SortIcon col="qtyShop" sortCol={String(sortCol)} sortDir={sortDir} />
              </th>
              {/* Action column */}
              <th className="px-3 py-2 w-10" />
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {inventory.table.loadingLabel}
                </td>
              </tr>
            ) : displayed.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                  {inventory.table.emptyFiltered}
                </td>
              </tr>
            ) : displayed.map((row) => {
              const isSelected = selectedId === row.id;
              return (
                <tr
                  key={row.id}
                  ref={(el) => { if (el) rowRefs.current.set(row.id, el); else rowRefs.current.delete(row.id); }}
                  className="transition-colors duration-100 relative"
                  style={{
                    background: isSelected ? 'hsl(var(--primary) / 0.08)' : 'transparent',
                    borderBottom: '1px solid hsl(var(--metrics-border))',
                  }}
                >
                  {/* WO # */}
                  <td className="px-3 py-2 text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {row.woNumber ?? <span style={{ opacity: 0.35 }}>—</span>}
                  </td>
                  {/* Aircraft S/N */}
                  <td className="px-3 py-2 text-[11px] font-mono font-semibold" style={{ color: 'hsl(var(--foreground))' }}>
                    {row.aircraftNumber || <span style={{ opacity: 0.35 }}>—</span>}
                  </td>
                  {/* Item Name */}
                  <td className="px-3 py-2 text-[11px] font-mono max-w-[180px]" style={{ color: 'hsl(var(--foreground))' }}>
                    <span className="truncate block">{row.itemName}</span>
                    {row.itemDescription && (
                      <span className="text-[9px] truncate block" style={{ color: 'hsl(var(--muted-foreground))' }}>{row.itemDescription}</span>
                    )}
                  </td>
                  {/* Imports */}
                  <td className="px-3 py-2 text-[12px] font-mono font-bold text-center" style={{ color: 'hsl(var(--portal-status-blue))' }}>
                    {row.qtyImported ?? 0}
                  </td>
                  {/* Quarantine */}
                  <td className="px-3 py-2 text-[12px] font-mono font-bold text-center" style={{ color: row.qtyQuarantine > 0 ? 'hsl(var(--portal-status-red))' : 'hsl(var(--muted-foreground))' }}>
                    {row.qtyQuarantine ?? 0}
                  </td>
                  {/* On Shelf */}
                  <td className="px-3 py-2 text-[12px] font-mono font-bold text-center" style={{ color: row.qtyStockRoom > 0 ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>
                    {row.qtyStockRoom ?? 0}
                  </td>
                  {/* Staging */}
                  <td className="px-3 py-2 text-[12px] font-mono font-bold text-center" style={{ color: row.qtyStaging > 0 ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}>
                    {row.qtyStaging ?? 0}
                  </td>
                  {/* In Shop */}
                  <td className="px-3 py-2 text-[12px] font-mono font-bold text-center" style={{ color: row.qtyShop > 0 ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))' }}>
                    {row.qtyShop ?? 0}
                  </td>
                  {/* Action — inline popover anchor */}
                  <td className="px-2 py-2 relative">
                    <button
                      type="button"
                      onClick={() => setSelectedId(isSelected ? null : row.id)}
                      className="p-1.5 rounded-sm transition-colors duration-150"
                      style={{
                        background: isSelected ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--metrics-surface))',
                        border: '1px solid ' + (isSelected ? 'hsl(var(--primary) / 0.4)' : 'hsl(var(--metrics-border))'),
                        color: isSelected ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))',
                      }}
                      title="Move parts"
                    >
                      <ArrowRight size={11} />
                    </button>

                    {/* Inline popover */}
                    {isSelected && selectedRow && (
                      <MovePopover
                        row={selectedRow}
                        onClose={() => setSelectedId(null)}
                        onMove={moveParts}
                        anchorRef={{ current: rowRefs.current.get(row.id) ?? null }}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Admin note */}
      {isAdminRole && (
        <p className="mx-4 sm:mx-6 mb-4 text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
          Admin view — all tenant rows visible. Populate via Admin → Import (inventory mode) or API sync.
        </p>
      )}
    </div>
  );
}

// ── Page export ───────────────────────────────────────────────────────────────

export default function InventoryPage() {
  return (
    <ModuleLoginGate module="inventory" onAuth={(_username, role) => {
      sessionStorage.setItem('lst_portal_role', role);
    }}>
      <InventoryContent />
    </ModuleLoginGate>
  );
}
