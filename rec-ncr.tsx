/**
 * /reports/rec-ncr — Receiving NCR Log (standalone)
 *
 * Columns: Rec NCR # | PO # | Kit # | Discrepancy | QA Closing Sign | Date Closed | Created
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { FileWarning, RefreshCw, Search, X, ChevronDown, Download } from 'lucide-react';
import { rec_ncr_report } from 'virtual:content';

interface RecNcrRow {
  id: number;
  tenantId: number;
  recNcrNumber: string;
  poNumber: string;
  kitNumber: string | null;
  discrepancy: string | null;
  qaClosingSign: string | null;
  dateClosed: string | null;
  createdAt: string;
}

const PERIOD_OPTIONS = [
  { value: '',        label: 'All Time'    },
  { value: 'daily',   label: 'Daily'       },
  { value: 'weekly',  label: 'Weekly'      },
  { value: 'monthly', label: 'Cum Monthly' },
  { value: 'yearly',  label: 'Cum Yearly'  },
];

export default function RecNcrReportPage() {
  const navigate = useNavigate();
  const [hydrated, setHydrated] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [rows, setRows] = useState<RecNcrRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [period, setPeriod] = useState('');
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<keyof RecNcrRow>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const params = new URLSearchParams();
      if (period) params.set('period', period);
      const res = await fetch(`/api/reports/rec-ncr?${params}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as RecNcrRow[];
      setRows(json);
      setLastFetched(new Date());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [period]);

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
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        r.recNcrNumber.toLowerCase().includes(q) ||
        r.poNumber.toLowerCase().includes(q) ||
        (r.kitNumber ?? '').toLowerCase().includes(q) ||
        (r.discrepancy ?? '').toLowerCase().includes(q) ||
        (r.qaClosingSign ?? '').toLowerCase().includes(q)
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

  function toggleSort(col: keyof RecNcrRow) {
    if (sortCol === col) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  }

  function exportCsv() {
    const header = ['Rec NCR #', 'PO #', 'Kit #', 'Discrepancy', 'QA Closing Sign', 'Date Closed', 'Created'];
    const csvRows = displayed.map((r) => [
      r.recNcrNumber,
      r.poNumber,
      r.kitNumber ?? '',
      `"${(r.discrepancy ?? '').replace(/"/g, '""')}"`,
      r.qaClosingSign ?? '',
      r.dateClosed ? new Date(r.dateClosed).toLocaleDateString() : 'Open',
      r.createdAt ? new Date(r.createdAt).toLocaleString() : '—',
    ].join(','));
    const blob = new Blob([[header.join(','), ...csvRows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rec-ncr-log-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function SortIcon({ col }: { col: keyof RecNcrRow }) {
    if (sortCol !== col) return <ChevronDown size={9} className="inline ml-0.5 opacity-25" />;
    return <ChevronDown size={9} className={`inline ml-0.5 transition-transform ${sortDir === 'desc' ? 'rotate-180' : ''}`} />;
  }

  const thClass = 'text-left text-[9px] font-mono uppercase tracking-widest px-3 py-2 cursor-pointer select-none whitespace-nowrap';
  const tdClass = 'px-3 py-2.5 text-[11px] font-mono align-middle';

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>{rec_ncr_report.meta.pageTitle} — {rec_ncr_report.meta.brandLabel}</title>
        <meta name="description" content="Receiving non-conformance log — all Rec NCR records." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{rec_ncr_report.meta.pageTitle}</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 gap-3 flex-wrap"
        style={{ background: 'hsl(var(--metrics-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div className="flex items-center gap-2">
          <FileWarning size={15} style={{ color: 'hsl(var(--portal-status-amber))' }} />
          <span className="text-[11px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--portal-status-amber))' }}>
            <span>{rec_ncr_report.meta.pageTitle}</span>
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
            onClick={() => navigate('/reports')}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
          >
            <span>{rec_ncr_report.header.backButton}</span>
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
          <div className="relative">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="text-[11px] font-mono rounded-sm px-2.5 py-1.5 pr-7 outline-none cursor-pointer appearance-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            >
              {PERIOD_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
            <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
          </div>
          <div className="relative flex items-center">
            <Search size={11} className="absolute left-2.5 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
            <input
              type="text"
              placeholder={rec_ncr_report.filters.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-[11px] font-mono rounded-sm pl-7 pr-7 py-1.5 outline-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', width: 260 }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="absolute right-2">
                <X size={10} style={{ color: 'hsl(var(--muted-foreground))' }} />
              </button>
            )}
          </div>
          <span className="text-[9px] font-mono ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
            {displayed.length} record{displayed.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* ── Table ── */}
        <div className="rounded-sm overflow-x-auto" style={{ border: '1px solid hsl(var(--metrics-border))' }}>
          <table className="w-full border-collapse" style={{ minWidth: 760 }}>
            <thead>
              <tr style={{ background: 'hsl(var(--metrics-header-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('recNcrNumber')}>
                  Rec NCR # <SortIcon col="recNcrNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('poNumber')}>
                  PO # <SortIcon col="poNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('kitNumber')}>
                  Kit # <SortIcon col="kitNumber" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Discrepancy</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('qaClosingSign')}>
                  QA Closing Sign <SortIcon col="qaClosingSign" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('dateClosed')}>
                  Date Closed <SortIcon col="dateClosed" />
                </th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }} onClick={() => toggleSort('createdAt')}>
                  Created <SortIcon col="createdAt" />
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{rec_ncr_report.table.loadingLabel}</span>
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{rec_ncr_report.table.emptyLabel}</span>
                  </td>
                </tr>
              ) : displayed.map((row, i) => (
                <tr
                  key={row.id}
                  style={{
                    background: i % 2 === 0 ? 'transparent' : 'hsl(var(--metrics-row-alt))',
                    borderBottom: '1px solid hsl(var(--metrics-border) / 0.5)',
                  }}
                >
                  <td className={tdClass} style={{ color: 'hsl(var(--portal-status-amber))', fontWeight: 500 }}>{row.recNcrNumber}</td>
                  <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.poNumber}</td>
                  <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.kitNumber ?? '—'}</td>
                  <td className={tdClass} style={{ color: 'hsl(var(--foreground))', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {row.discrepancy ?? '—'}
                  </td>
                  <td className={tdClass} style={{ color: row.qaClosingSign ? 'hsl(var(--portal-status-green))' : 'hsl(var(--muted-foreground))' }}>
                    {row.qaClosingSign ?? '—'}
                  </td>
                  <td className={tdClass} style={{ color: row.dateClosed ? 'hsl(var(--portal-status-green))' : 'hsl(var(--portal-status-amber))' }}>
                    {row.dateClosed ? new Date(row.dateClosed).toLocaleDateString() : 'Open'}
                  </td>
                  <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', whiteSpace: 'nowrap' }}>
                    {row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
