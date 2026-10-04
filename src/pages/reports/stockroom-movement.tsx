/**
 * TREAT AS IMMUTABLE
 * /reports/stockroom-movement — Stockroom Movement Report
 *
 * Gated: portal session (admin / receiving / helpdesk).
 * Columns: Log ID | Item Name | Aircraft S/N | PO # | Action | Qty | Moved By | Date/Time
 * Period filters: Daily | Weekly | Cum Monthly | Cum Yearly | All Time
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { Warehouse, RefreshCw, Search, X, ChevronDown, Download } from 'lucide-react';
import { stockroom_report } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────

interface MovementRow {
  id: number;
  inventoryId: number;
  itemName: string;
  aircraftNumber: string;
  poNumber: string;
  action: string;
  quantity: number;
  movedBy: string;
  dateTime: string;
  createdAt: string;
}

// ── Action color / label ──────────────────────────────────────────────────────

const ACTION_META: Record<string, { color: string; label: string }> = {
  'confirm-shelf':  { color: 'hsl(var(--portal-status-green))', label: 'Confirm on Shelf' },
  'move-to-shop':   { color: 'hsl(var(--portal-status-blue))',  label: 'Move to Shop'     },
  'move-to-staging':{ color: 'hsl(var(--primary))',             label: 'Move to Staging'  },
};

function actionMeta(action: string) {
  return ACTION_META[action] ?? { color: 'hsl(var(--muted-foreground))', label: action };
}

function StatusDot({ color }: { color: string }) {
  return <span className="inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />;
}

// ── Portal session check ──────────────────────────────────────────────────────

function getPortalToken(): string | null {
  return sessionStorage.getItem('lst_portal_token');
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function StockroomMovementReportPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<MovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

  const [period, setPeriod] = useState('all');
  const [snFilter, setSnFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<keyof MovementRow>('dateTime');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = getPortalToken();
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const params = new URLSearchParams({ period });
      if (snFilter) params.set('sn', snFilter);
      if (search)   params.set('q', search);
      const res = await fetch(`/api/reports/stockroom-movement?${params.toString()}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as { rows: MovementRow[] };
      setRows(json.rows);
      setLastFetched(new Date());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [period, snFilter, search]);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  // S/N options from loaded rows
  const snOptions = Array.from(new Set(rows.map((r) => r.aircraftNumber))).sort();

  // Sorted display
  const displayed = [...rows].sort((a, b) => {
    const av = String(a[sortCol] ?? '');
    const bv = String(b[sortCol] ?? '');
    const cmp = av.localeCompare(bv, undefined, { numeric: true });
    return sortDir === 'asc' ? cmp : -cmp;
  });

  function toggleSort(col: keyof MovementRow) {
    if (sortCol === col) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  }

  // CSV export
  function exportCsv() {
    const header = ['Log ID', 'Item Name', 'Aircraft S/N', 'PO #', 'Action', 'Qty', 'Moved By', 'Date/Time'];
    const csvRows = displayed.map((r) => [
      r.id,
      `"${r.itemName}"`,
      r.aircraftNumber,
      r.poNumber,
      actionMeta(r.action).label,
      r.quantity,
      `"${r.movedBy}"`,
      r.dateTime ? new Date(r.dateTime).toLocaleString() : '—',
    ].join(','));
    const blob = new Blob([[header.join(','), ...csvRows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stockroom-movement-${period}-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const thClass = 'text-left text-[9px] font-mono uppercase tracking-widest px-3 py-2 cursor-pointer select-none whitespace-nowrap';
  const tdClass = 'px-3 py-2.5 text-[11px] font-mono align-middle';

  function SortIcon({ col }: { col: keyof MovementRow }) {
    if (sortCol !== col) return <ChevronDown size={9} className="inline ml-0.5 opacity-25" />;
    return <ChevronDown size={9} className={`inline ml-0.5 transition-transform ${sortDir === 'desc' ? 'rotate-180' : ''}`} />;
  }

  const PERIOD_OPTIONS = [
    { value: 'daily',       label: 'Daily'       },
    { value: 'weekly',      label: 'Weekly'       },
    { value: 'cum-monthly', label: 'Cum Monthly'  },
    { value: 'cum-yearly',  label: 'Cum Yearly'   },
    { value: 'all',         label: 'All Time'     },
  ];

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>{stockroom_report.meta.pageTitle} — {stockroom_report.meta.brandLabel}</title>
        <meta name="description" content="Stockroom movement audit log — all kit and part movements from shelf to shop or staging." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{stockroom_report.meta.pageTitle}</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 gap-3 flex-wrap"
        style={{ background: 'hsl(var(--metrics-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div className="flex items-center gap-2">
          <Warehouse size={15} style={{ color: 'hsl(var(--primary))' }} />
          <span className="text-[11px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
            <span>{stockroom_report.meta.pageTitle}</span>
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
            onClick={() => navigate('/')}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
          >
            <span>{stockroom_report.header.backButton}</span>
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

          {/* Period tabs */}
          <div className="flex gap-1 flex-wrap">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPeriod(opt.value)}
                className="px-2.5 py-1 rounded-sm text-[10px] font-mono transition-all duration-150"
                style={{
                  background: period === opt.value ? 'hsl(var(--primary))' : 'transparent',
                  color: period === opt.value ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                  border: `1px solid ${period === opt.value ? 'hsl(var(--primary))' : 'hsl(var(--primary) / 0.25)'}`,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* S/N filter */}
          <div className="relative">
            <select
              value={snFilter}
              onChange={(e) => setSnFilter(e.target.value)}
              className="text-[11px] font-mono rounded-sm px-2.5 py-1.5 pr-7 outline-none cursor-pointer appearance-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            >
              <option value="">{stockroom_report.filters.allSns}</option>
              {snOptions.map((sn) => <option key={sn} value={sn}>{sn}</option>)}
            </select>
            <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
          </div>

          {/* Search */}
          <div className="relative flex items-center">
            <Search size={11} className="absolute left-2.5 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
            <input
              type="text"
              placeholder={stockroom_report.filters.searchPlaceholder}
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
          <table className="w-full border-collapse" style={{ minWidth: 720 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--metrics-header-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('id')}>
                  <span>{stockroom_report.table.columns.logId}</span> <SortIcon col="id" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('itemName')}>
                  <span>{stockroom_report.table.columns.itemName}</span> <SortIcon col="itemName" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('aircraftNumber')}>
                  <span>{stockroom_report.table.columns.aircraftSn}</span> <SortIcon col="aircraftNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('poNumber')}>
                  <span>{stockroom_report.table.columns.poNumber}</span> <SortIcon col="poNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('action')}>
                  <span>{stockroom_report.table.columns.action}</span> <SortIcon col="action" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('quantity')}>
                  <span>{stockroom_report.table.columns.quantity}</span> <SortIcon col="quantity" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('movedBy')}>
                  <span>{stockroom_report.table.columns.movedBy}</span> <SortIcon col="movedBy" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('dateTime')}>
                  <span>{stockroom_report.table.columns.dateTime}</span> <SortIcon col="dateTime" />
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{stockroom_report.table.loadingLabel}</span>
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{stockroom_report.table.emptyLabel}</span>
                  </td>
                </tr>
              ) : displayed.map((row, i) => {
                const meta = actionMeta(row.action);
                return (
                  <tr
                    key={row.id}
                    style={{
                      background: i % 2 === 0 ? 'transparent' : 'hsl(var(--metrics-row-alt))',
                      borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
                    }}
                  >
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>#{row.id}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.itemName}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.aircraftNumber}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.poNumber || '—'}</td>
                    <td className={tdClass}>
                      <div className="flex items-center gap-1.5">
                        <StatusDot color={meta.color} />
                        <span style={{ color: meta.color }}>{meta.label}</span>
                      </div>
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {row.action === 'confirm-shelf' ? '—' : row.quantity}
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.movedBy}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', whiteSpace: 'nowrap' }}>
                      {row.dateTime ? new Date(row.dateTime).toLocaleString() : '—'}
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
