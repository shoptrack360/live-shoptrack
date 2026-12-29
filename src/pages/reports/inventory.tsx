/**
 * /reports/inventory — Inventory Snapshot Report (standalone)
 *
 * Reads from stockroom_inventory (the table the Stockroom module manages).
 * Columns: Identifier | Description | Qty on Hand | Reorder Threshold | Location | Updated
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { Package, RefreshCw, Search, X, ChevronDown, Download } from 'lucide-react';
import { inventory_report } from 'virtual:content';

interface InventoryRow {
  id: number;
  tenantId: number;
  partNumber: string | null;
  kitNumber: string | null;
  partDescription: string | null;
  quantityOnHand: number;
  reorderThreshold: number;
  location: string | null;
  updatedAt: string;
  createdAt: string;
}

// ── API response shape from /api/reports/stockroom-inventory ─────────────────
// We reuse the existing /api/stockroom/inventory GET which returns stockroom_inventory rows.

export default function InventoryReportPage() {
  const navigate = useNavigate();
  const [hydrated, setHydrated] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [search, setSearch] = useState('');
  const [showLowOnly, setShowLowOnly] = useState(false);
  const [sortCol, setSortCol] = useState<keyof InventoryRow>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const res = await fetch('/api/reports/inventory', { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as { inventory: InventoryRow[] } | { rows: InventoryRow[] } | InventoryRow[];
      if (Array.isArray(json)) setRows(json);
      else if ('inventory' in json) setRows(json.inventory);
      else setRows((json as { rows: InventoryRow[] }).rows);
      setLastFetched(new Date());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setHydrated(true);
    const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
    if (token) setAuthed(true);
  }, []);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  if (!hydrated) return <div style={{ minHeight: '100vh', background: 'hsl(var(--background))' }} />;
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>Portal session required.</p>
          <button onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  const displayed = [...rows]
    .filter((r) => {
      if (showLowOnly && r.quantityOnHand >= r.reorderThreshold) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      const identifier = r.kitNumber ?? r.partNumber ?? '';
      return (
        identifier.toLowerCase().includes(q) ||
        (r.partDescription ?? '').toLowerCase().includes(q) ||
        (r.location ?? '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      // eslint-disable-next-line security/detect-object-injection
      const av = String(a[sortCol] ?? '');
      // eslint-disable-next-line security/detect-object-injection
      const bv = String(b[sortCol] ?? '');
      const cmp = av.localeCompare(bv, undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });

  function toggleSort(col: keyof InventoryRow) {
    if (sortCol === col) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  }

  function exportCsv() {
    const header = ['Identifier', 'Type', 'Description', 'Qty on Hand', 'Reorder Threshold', 'Location', 'Updated'];
    const csvRows = displayed.map((r) => [
      r.kitNumber ?? r.partNumber ?? '—',
      r.kitNumber ? 'Kit' : 'Part',
      `"${(r.partDescription ?? '').replace(/"/g, '""')}"`,
      r.quantityOnHand,
      r.reorderThreshold,
      r.location ?? '',
      r.updatedAt ? new Date(r.updatedAt).toLocaleString() : '—',
    ].join(','));
    const blob = new Blob([[header.join(','), ...csvRows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-snapshot-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function SortIcon({ col }: { col: keyof InventoryRow }) {
    if (sortCol !== col) return <ChevronDown size={9} className="inline ml-0.5 opacity-25" />;
    return <ChevronDown size={9} className={`inline ml-0.5 transition-transform ${sortDir === 'desc' ? 'rotate-180' : ''}`} />;
  }

  const thClass = 'text-left text-[9px] font-mono uppercase tracking-widest px-3 py-2 cursor-pointer select-none whitespace-nowrap';
  const tdClass = 'px-3 py-2.5 text-[11px] font-mono align-middle';

  const lowCount = rows.filter((r) => r.quantityOnHand < r.reorderThreshold).length;

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>{inventory_report.meta.pageTitle} — {inventory_report.meta.brandLabel}</title>
        <meta name="description" content="Current stockroom inventory snapshot — all parts and kits with quantities and reorder status." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{inventory_report.meta.pageTitle}</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 gap-3 flex-wrap"
        style={{ background: 'hsl(var(--metrics-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div className="flex items-center gap-2">
          <Package size={15} style={{ color: 'hsl(var(--primary))' }} />
          <span className="text-[11px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            <span>{inventory_report.meta.pageTitle}</span>
          </span>
          {lastFetched && (
            <span className="text-[9px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
              {lastFetched.toLocaleTimeString()}
            </span>
          )}
          {lowCount > 0 && (
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm" style={{ background: 'hsl(var(--portal-status-amber) / 0.15)', color: 'hsl(var(--portal-status-amber))', border: '1px solid hsl(var(--portal-status-amber) / 0.4)' }}>
              {lowCount} low stock
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={displayed.length === 0}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-[10px] font-mono transition-colors duration-150"
            style={{ color: 'hsl(var(--primary))', border: '1px solid hsl(var(--primary) / 0.3)' }}
          >
            <Download size={11} />
            CSV
          </button>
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
            onClick={() => navigate('/reports')}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
          >
            <span>{inventory_report.header.backButton}</span>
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
            className="px-4 py-2 text-[10px] font-mono"
            style={{ background: 'hsl(var(--portal-status-red) / 0.10)', borderBottom: '1px solid hsl(var(--portal-status-red) / 0.35)', color: 'hsl(var(--portal-status-red))' }}
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="px-4 py-4 flex flex-col gap-4">

        {/* ── Filter bar ── */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex items-center">
            <Search size={11} className="absolute left-2.5 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
            <input
              type="text"
              placeholder={inventory_report.filters.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-[11px] font-mono rounded-sm pl-7 pr-7 py-1.5 outline-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', width: 280 }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="absolute right-2">
                <X size={10} style={{ color: 'hsl(var(--muted-foreground))' }} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowLowOnly((v) => !v)}
            className="px-2.5 py-1.5 rounded-sm text-[10px] font-mono transition-all duration-150"
            style={{
              background: showLowOnly ? 'hsl(var(--portal-status-amber) / 0.15)' : 'transparent',
              color: showLowOnly ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground))',
              border: `1px solid ${showLowOnly ? 'hsl(var(--portal-status-amber) / 0.5)' : 'hsl(var(--primary) / 0.25)'}`,
            }}
          >
            <span>{inventory_report.filters.lowStockButton}</span>
          </button>
          <span className="text-[9px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {displayed.length} item{displayed.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* ── Table ── */}
        <div className="rounded-sm overflow-x-auto" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full border-collapse" style={{ minWidth: 680 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--metrics-header-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Type</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('kitNumber')}>
                  Identifier <SortIcon col="kitNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('partDescription')}>
                  Description <SortIcon col="partDescription" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('quantityOnHand')}>
                  Qty on Hand <SortIcon col="quantityOnHand" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('reorderThreshold')}>
                  Reorder At <SortIcon col="reorderThreshold" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('location')}>
                  Location <SortIcon col="location" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('updatedAt')}>
                  Updated <SortIcon col="updatedAt" />
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{inventory_report.table.loadingLabel}</span>
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{inventory_report.table.emptyLabel}</span>
                  </td>
                </tr>
              ) : displayed.map((row, i) => {
                const isLow = row.quantityOnHand < row.reorderThreshold;
                const identifier = row.kitNumber ?? row.partNumber ?? '—';
                const isKit = !!row.kitNumber;
                return (
                  <tr
                    key={row.id}
                    style={{
                      background: isLow
                        ? 'hsl(var(--portal-status-amber) / 0.06)'
                        : i % 2 === 0 ? 'transparent' : 'hsl(var(--metrics-row-alt))',
                      borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
                    }}
                  >
                    <td className={tdClass}>
                      <span
                        className="text-[9px] font-mono px-1.5 py-0.5 rounded-sm"
                        style={{
                          background: isKit ? 'hsl(var(--primary) / 0.12)' : 'hsl(var(--portal-status-green) / 0.12)',
                          color: isKit ? 'hsl(var(--primary))' : 'hsl(var(--portal-status-green))',
                          border: `1px solid ${isKit ? 'hsl(var(--primary) / 0.3)' : 'hsl(var(--portal-status-green) / 0.3)'}`,
                        }}
                      >
                        {isKit ? 'Kit' : 'Part'}
                      </span>
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))', fontWeight: 500 }}>{identifier}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.partDescription ?? '—'}</td>
                    <td className={tdClass} style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: isLow ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--foreground))', fontWeight: isLow ? 600 : 400 }}>
                      {row.quantityOnHand}
                      {isLow && <span className="ml-1 text-[9px]">⚠</span>}
                    </td>
                    <td className={tdClass} style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'hsl(var(--muted-foreground))' }}>
                      {row.reorderThreshold}
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.location ?? '—'}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', whiteSpace: 'nowrap' }}>
                      {row.updatedAt ? new Date(row.updatedAt).toLocaleString() : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
