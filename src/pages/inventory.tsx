/**
 * /inventory — Inventory Tracker
 *
 * Gated: receiving role (same as Receiving Inspection).
 * Read-only view of inventory_tracker rows with summary counters.
 * Part # column is present; input is available when needed.
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { Package, RefreshCw, Search, X, ChevronDown } from 'lucide-react';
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
  createdAt: string | null;
}

// ── Status config ─────────────────────────────────────────────────────────────

const STATUS_OPTIONS = [
  'In stock',
  'Temporarily unavailable',
  'Re-purchase needed',
] as const;

type StatusOption = typeof STATUS_OPTIONS[number];

const STATUS_COLORS: Record<StatusOption, { bg: string; text: string; border: string }> = {
  'In stock':               { bg: 'hsl(var(--portal-status-green) / 0.12)', text: 'hsl(var(--portal-status-green))', border: 'hsl(var(--portal-status-green) / 0.35)' },
  'Temporarily unavailable':{ bg: 'hsl(var(--portal-status-amber) / 0.12)', text: 'hsl(var(--portal-status-amber))', border: 'hsl(var(--portal-status-amber) / 0.35)' },
  'Re-purchase needed':     { bg: 'hsl(var(--portal-status-red)   / 0.12)', text: 'hsl(var(--portal-status-red))',   border: 'hsl(var(--portal-status-red)   / 0.35)' },
};

function statusStyle(status: string) {
  return STATUS_COLORS[status as StatusOption] ?? {
    bg: 'hsl(var(--muted) / 0.4)',
    text: 'hsl(var(--muted-foreground))',
    border: 'hsl(var(--border))',
  };
}

// ── Kit State badge ───────────────────────────────────────────────────────────

const KIT_STATE_COLORS: Record<string, { bg: string; text: string }> = {
  'Moved to Shop': { bg: 'hsl(var(--portal-status-blue)   / 0.12)', text: 'hsl(var(--portal-status-blue))'   },
  'Quarantine':    { bg: 'hsl(var(--portal-status-red)    / 0.10)', text: 'hsl(var(--portal-status-red))'    },
};

function kitStateStyle(ks: string | null) {
  if (!ks) return null;
  return KIT_STATE_COLORS[ks] ?? { bg: 'hsl(var(--muted) / 0.3)', text: 'hsl(var(--muted-foreground))' };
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

// ── Part # inline edit cell ───────────────────────────────────────────────────

interface PartCellProps {
  rowId: number;
  value: string | null;
  onSave: (id: number, val: string) => Promise<void>;
}

function PartCell({ rowId, value, onSave }: PartCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const [saving, setSaving] = useState(false);

  async function commit() {
    if (draft.trim() === (value ?? '').trim()) { setEditing(false); return; }
    setSaving(true);
    await onSave(rowId, draft.trim());
    setSaving(false);
    setEditing(false);
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
        disabled={saving}
        className="w-full rounded-sm px-1.5 py-0.5 text-[11px] font-mono outline-none"
        style={{
          background: 'hsl(var(--background))',
          border: '1px solid hsl(var(--primary))',
          color: 'hsl(var(--foreground))',
          minWidth: 80,
        }}
      />
    );
  }

  return (
    <button
      type="button"
      title="Click to set Part #"
      onClick={() => { setDraft(value ?? ''); setEditing(true); }}
      className="text-left w-full rounded-sm px-1 py-0.5 transition-colors duration-100"
      style={{ color: value ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground) / 0.5)' }}
    >
      {value || <span className="italic text-[10px]">—</span>}
    </button>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function InventoryContent() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

  // Filters
  const [snFilter, setSnFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  // Column sort
  const [sortCol, setSortCol] = useState<keyof InvRow>('aircraftNumber');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('lst_portal_token');
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const params = new URLSearchParams();
      if (snFilter) params.set('sn', snFilter);
      if (statusFilter) params.set('status', statusFilter);
      const res = await fetch(`/api/inventory?${params}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as { rows: InvRow[] };
      setRows(json.rows);
      setLastFetched(new Date());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [snFilter, statusFilter]);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  // Save part number via PATCH
  async function savePartNumber(id: number, val: string) {
    try {
      const token = sessionStorage.getItem('lst_portal_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['x-portal-token'] = token;
      await fetch(`/api/inventory/${id}/part-number`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ partNumber: val }),
      });
      setRows((prev) => prev.map((r) => r.id === id ? { ...r, partNumber: val || null } : r));
    } catch { /* silent — row will refresh on next fetch */ }
  }

  // Unique S/N list for filter dropdown
  const snOptions = Array.from(new Set(rows.map((r) => r.aircraftNumber))).sort();

  // Summary counters (from all rows, not filtered)
  const allRows = rows;
  const countInStock    = allRows.filter((r) => r.status === 'In stock').length;
  const countTempUnavail= allRows.filter((r) => r.status === 'Temporarily unavailable').length;
  const countRepurchase = allRows.filter((r) => r.status === 'Re-purchase needed').length;
  const countToShop     = allRows.filter((r) => r.kitState === 'Moved to Shop').length;
  const countQuarantine = allRows.filter((r) => r.kitState === 'Quarantine').length;

  // Client-side search + sort
  const displayed = rows
    .filter((r) => {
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
  const tdClass = 'px-3 py-2 text-[11px] font-mono align-middle';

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

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 gap-3 flex-wrap"
        style={{ background: 'hsl(var(--metrics-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div className="flex items-center gap-2">
          <Package size={15} style={{ color: 'hsl(var(--primary))' }} />
          <span className="text-[11px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            {inventory.meta.pageTitle}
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
            onClick={() => { clearModuleSession('inventory'); navigate('/'); }}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
          >
            {inventory.header.backButton}
          </button>
        </div>
      </div>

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
          <Counter
            label="In Stock"
            value={countInStock}
            color="hsl(var(--portal-status-green))"
            active={statusFilter === 'In stock'}
            onClick={() => setStatusFilter((s) => s === 'In stock' ? '' : 'In stock')}
          />
          <Counter
            label="Temp Unavail"
            value={countTempUnavail}
            color="hsl(var(--portal-status-amber))"
            active={statusFilter === 'Temporarily unavailable'}
            onClick={() => setStatusFilter((s) => s === 'Temporarily unavailable' ? '' : 'Temporarily unavailable')}
          />
          <Counter
            label="Repurchase"
            value={countRepurchase}
            color="hsl(var(--portal-status-red))"
            active={statusFilter === 'Re-purchase needed'}
            onClick={() => setStatusFilter((s) => s === 'Re-purchase needed' ? '' : 'Re-purchase needed')}
          />
          <Counter
            label="To Shop"
            value={countToShop}
            color="hsl(var(--portal-status-blue))"
            active={false}
            onClick={() => {}}
          />
          <Counter
            label="Quarantine"
            value={countQuarantine}
            color="hsl(var(--metrics-chart-purple))"
            active={false}
            onClick={() => {}}
          />
        </div>

        {/* ── Filter bar ── */}
        <div className="flex flex-wrap gap-2 items-center">
          {/* S/N dropdown */}
          <div className="relative">
            <select
              value={snFilter}
              onChange={(e) => setSnFilter(e.target.value)}
              className="text-[11px] font-mono rounded-sm px-2.5 py-1.5 pr-7 outline-none cursor-pointer appearance-none"
              style={{
                background: 'hsl(var(--metrics-select-bg))',
                border: '1px solid hsl(var(--primary) / 0.25)',
                color: 'hsl(var(--foreground))',
              }}
            >
              <option value="">{inventory.filters.allSns}</option>
              {snOptions.map((sn) => <option key={sn} value={sn}>{sn}</option>)}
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
              style={{
                background: 'hsl(var(--metrics-select-bg))',
                border: '1px solid hsl(var(--primary) / 0.25)',
                color: 'hsl(var(--foreground))',
                width: 220,
              }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="absolute right-2">
                <X size={10} style={{ color: 'hsl(var(--muted-foreground))' }} />
              </button>
            )}
          </div>

          {/* Active filter chips */}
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
        <div
          className="rounded-sm overflow-x-auto"
          style={{ border: '1px solid hsl(var(--metrics-border))' }}
        >
          <table className="w-full border-collapse" style={{ minWidth: 700 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--metrics-header-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('partNumber')}>
                  Part # <SortIcon col="partNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('aircraftNumber')}>
                  S/N <SortIcon col="aircraftNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('itemName')}>
                  Kit # <SortIcon col="itemName" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('poNumber')}>
                  PO # <SortIcon col="poNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('itemDescription')}>
                  Description <SortIcon col="itemDescription" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('status')}>
                  Status <SortIcon col="status" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('stock')}>
                  Stock <SortIcon col="stock" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('kitState')}>
                  Kit State <SortIcon col="kitState" />
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {inventory.table.loadingLabel}
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    {inventory.table.emptyFiltered}
                  </td>
                </tr>
              ) : displayed.map((row, i) => {
                const ss = statusStyle(row.status);
                const ks = kitStateStyle(row.kitState);
                return (
                  <tr
                    key={row.id}
                    style={{
                      background: i % 2 === 0 ? 'transparent' : 'hsl(var(--metrics-row-alt))',
                      borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
                    }}
                  >
                    {/* Part # — inline editable */}
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))', minWidth: 90 }}>
                      <PartCell rowId={row.id} value={row.partNumber} onSave={savePartNumber} />
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.itemName}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.poNumber ?? '—'}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', maxWidth: 200 }}>
                      <span className="block truncate" title={row.itemDescription ?? ''}>{row.itemDescription ?? '—'}</span>
                    </td>
                    <td className={tdClass}>
                      <span
                        className="inline-block px-2 py-0.5 rounded-sm text-[10px] font-mono font-semibold whitespace-nowrap"
                        style={{ background: ss.bg, color: ss.text, border: `1px solid ${ss.border}` }}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))', textAlign: 'right' }}>{row.stock}</td>
                    <td className={tdClass}>
                      {ks ? (
                        <span
                          className="inline-block px-2 py-0.5 rounded-sm text-[10px] font-mono whitespace-nowrap"
                          style={{ background: ks.bg, color: ks.text }}
                        >
                          {row.kitState}
                        </span>
                      ) : (
                        <span style={{ color: 'hsl(var(--muted-foreground) / 0.4)' }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Part # hint */}
        <p className="text-[9px] font-mono" style={{ color: 'hsl(var(--muted-foreground) / 0.6)' }}>
          {inventory.table.partHint}
        </p>
      </div>
    </div>
  );
}

export default function InventoryPage() {
  return (
    <ModuleLoginGate module="inventory" onAuth={() => {}}>
      <InventoryContent />
    </ModuleLoginGate>
  );
}
