/**
 * /reports/stockroom-movement — Stockroom Movement Report
 *
 * Gated: portal session (admin / receiving / helpdesk).
 * Reads from stockroom_movements (the table the Stockroom module writes to).
 * Columns: ID | Identifier | Description | Type | Qty | Qty After | Ref WO | Ref Task | Ref PO | Ref S/N | Performed By | Date/Time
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
  identifier: string;
  partNumber: string | null;
  kitNumber: string | null;
  description: string;
  movementType: string;
  quantity: number;
  quantityAfter: number;
  referencePo: string | null;
  referenceRiId: string | null;
  referenceWo: string | null;
  referenceTask: string | null;
  referenceAcSn: string | null;
  performedBy: string;
  notes: string | null;
  createdAt: string;
}

// ── Movement type color / label ───────────────────────────────────────────────

const TYPE_META: Record<string, { color: string; label: string }> = {
  'RECEIVE':    { color: 'hsl(var(--portal-status-green))', label: 'Receive'    },
  'ISSUE':      { color: 'hsl(var(--primary))',             label: 'Issue'      },
  'ADJUSTMENT': { color: 'hsl(var(--portal-status-amber))', label: 'Adjustment' },
  'COUNT':      { color: 'hsl(var(--muted-foreground))',    label: 'Count'      },
  'RETURN':     { color: 'hsl(var(--portal-status-blue))',  label: 'Return'     },
};

function typeMeta(t: string) {
  return TYPE_META[t.toUpperCase()] ?? { color: 'hsl(var(--muted-foreground))', label: t };
}

function TypeDot({ color }: { color: string }) {
  return <span className="inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />;
}

// ── Portal session ────────────────────────────────────────────────────────────

function getPortalToken(): string | null {
  return sessionStorage.getItem('lst_portal_token');
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function StockroomMovementReportPage() {
  const navigate = useNavigate();
  const [hydrated, setHydrated] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [rows, setRows] = useState<MovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

  const [period, setPeriod] = useState('all');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<keyof MovementRow>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = getPortalToken();
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const params = new URLSearchParams({ period });
      if (typeFilter) params.set('type', typeFilter);
      if (search)     params.set('q', search);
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
  }, [period, typeFilter, search]);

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
          <button onClick={() => navigate('/?returnTo=/reports/stockroom-movement')}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  // Sorted display
  const displayed = [...rows].sort((a, b) => {
    // eslint-disable-next-line security/detect-object-injection
    const av = String(a[sortCol] ?? '');
    // eslint-disable-next-line security/detect-object-injection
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
    const header = ['ID', 'Identifier', 'Description', 'Type', 'Qty', 'Qty After', 'Ref WO', 'Ref Task', 'Ref PO', 'Ref S/N', 'Performed By', 'Notes', 'Date/Time'];
    const csvRows = displayed.map((r) => [
      r.id,
      `"${r.identifier}"`,
      `"${r.description}"`,
      typeMeta(r.movementType).label,
      r.quantity,
      r.quantityAfter,
      r.referenceWo ?? '',
      r.referenceTask ?? '',
      r.referencePo ?? '',
      r.referenceAcSn ?? '',
      `"${r.performedBy}"`,
      `"${r.notes ?? ''}"`,
      r.createdAt ? new Date(r.createdAt).toLocaleString() : '—',
    ].join(','));
    const blob = new Blob([[header.join(','), ...csvRows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stockroom-movements-${period}-${Date.now()}.csv`;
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

  const TYPE_OPTIONS = [
    { value: '',           label: 'All Types'  },
    { value: 'RECEIVE',    label: 'Receive'    },
    { value: 'ISSUE',      label: 'Issue'      },
    { value: 'ADJUSTMENT', label: 'Adjustment' },
    { value: 'COUNT',      label: 'Count'      },
    { value: 'RETURN',     label: 'Return'     },
  ];

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>{stockroom_report.meta.pageTitle} — {stockroom_report.meta.brandLabel}</title>
        <meta name="description" content="Stockroom movement audit log — all RECEIVE, ISSUE, ADJUSTMENT, COUNT, and RETURN transactions." />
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
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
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

          {/* Type filter */}
          <div className="relative">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="text-[11px] font-mono rounded-sm px-2.5 py-1.5 pr-7 outline-none cursor-pointer appearance-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            >
              {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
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
          <table className="w-full border-collapse" style={{ minWidth: 900 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--metrics-header-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('id')}>
                  ID <SortIcon col="id" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('identifier')}>
                  Identifier <SortIcon col="identifier" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('description')}>
                  Description <SortIcon col="description" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('movementType')}>
                  Type <SortIcon col="movementType" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('quantity')}>
                  Qty <SortIcon col="quantity" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('quantityAfter')}>
                  Qty After <SortIcon col="quantityAfter" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('referenceAcSn')}>
                  Ref S/N <SortIcon col="referenceAcSn" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('referenceWo')}>
                  Ref WO <SortIcon col="referenceWo" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('referencePo')}>
                  Ref PO <SortIcon col="referencePo" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('performedBy')}>
                  Performed By <SortIcon col="performedBy" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('createdAt')}>
                  Date/Time <SortIcon col="createdAt" />
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{stockroom_report.table.loadingLabel}</span>
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{stockroom_report.table.emptyLabel}</span>
                  </td>
                </tr>
              ) : displayed.map((row, i) => {
                const meta = typeMeta(row.movementType);
                return (
                  <tr
                    key={row.id}
                    style={{
                      background: i % 2 === 0 ? 'transparent' : 'hsl(var(--metrics-row-alt))',
                      borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
                    }}
                  >
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>#{row.id}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))', fontWeight: 500 }}>{row.identifier}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.description}</td>
                    <td className={tdClass}>
                      <div className="flex items-center gap-1.5">
                        <TypeDot color={meta.color} />
                        <span style={{ color: meta.color }}>{meta.label}</span>
                      </div>
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {row.quantity > 0 ? `+${row.quantity}` : row.quantity}
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {row.quantityAfter}
                    </td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.referenceAcSn ?? '—'}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.referenceWo ?? '—'}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.referencePo ?? '—'}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.performedBy}</td>
                    <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', whiteSpace: 'nowrap' }}>
                      {row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}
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
