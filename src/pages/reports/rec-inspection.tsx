/**
 * /reports/rec-inspection — All-Time Receiving Inspection Report
 *
 * Gated: portal session (admin / receiving / helpdesk).
 * Shows all receiving_inspection log entries with period filters.
 * Columns: Log ID | Name | Stamp # | PO # | Kit # | Rec NCR # | Status | Date/Time
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion, AnimatePresence } from 'motion/react';
import { ClipboardList, RefreshCw, Search, X, ChevronDown } from 'lucide-react';
import { rec_inspection_report } from 'virtual:content';

// ── Types ─────────────────────────────────────────────────────────────────────

interface RecInspRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  poNumber: string;
  kitNumber: string | null;
  recNcrNumber: string | null;
  status: string;
  dateTime: string;
}

// ── Status color ──────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, { color: string }> = {
  'Approved - move to Stockroom':  { color: 'hsl(var(--portal-status-green))' },
  'Rejected - need NCR':           { color: 'hsl(var(--portal-status-red))'   },
  'Rejected - return to Vendor':   { color: 'hsl(var(--portal-status-amber))' },
  'Rejected - move to Quarantine': { color: 'hsl(var(--portal-status-red))'   },
};

function statusColor(status: string) {
  return STATUS_COLORS[status]?.color ?? 'hsl(var(--muted-foreground))';
}

// ── Period options ────────────────────────────────────────────────────────────

const PERIODS = [
  { value: '',        label: 'All Time'     },
  { value: 'daily',   label: 'Daily'        },
  { value: 'weekly',  label: 'Weekly'       },
  { value: 'monthly', label: 'Cum Monthly'  },
  { value: 'yearly',  label: 'Cum Yearly'   },
];

// ── Main page ─────────────────────────────────────────────────────────────────

export default function RecInspectionReportPage() {
  const navigate = useNavigate();
  const [hydrated, setHydrated] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [rows, setRows] = useState<RecInspRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);

  const [period, setPeriod] = useState('');
  const [search, setSearch] = useState('');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = sessionStorage.getItem('lst_portal_token') ?? localStorage.getItem('lst_portal_token');
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const params = new URLSearchParams();
      if (period) params.set('period', period);
      const res = await fetch(`/api/reports/rec-inspection?${params}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as RecInspRow[];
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

  if (!hydrated) return null;
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--background))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}>
          <p className="text-sm font-mono mb-4" style={{ color: 'hsl(var(--foreground))' }}>Portal session required.</p>
          <button onClick={() => navigate('/?returnTo=/reports/rec-inspection')}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  const displayed = rows.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.logId.toLowerCase().includes(q) ||
      r.name.toLowerCase().includes(q) ||
      r.stampNumber.toLowerCase().includes(q) ||
      r.poNumber.toLowerCase().includes(q) ||
      (r.kitNumber ?? '').toLowerCase().includes(q) ||
      (r.recNcrNumber ?? '').toLowerCase().includes(q) ||
      r.status.toLowerCase().includes(q)
    );
  });

  const thClass = 'text-left text-[9px] font-mono uppercase tracking-widest px-3 py-2 whitespace-nowrap select-none';
  const tdClass = 'px-3 py-2.5 text-[11px] font-mono align-middle';

  function formatDateTime(dt: string) {
    try {
      return new Date(dt).toLocaleString('en-US', {
        month: 'numeric', day: 'numeric', year: 'numeric',
        hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
      });
    } catch { return dt; }
  }

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: 'hsl(var(--foreground))' }}>
      <Helmet>
        <title>{rec_inspection_report.meta.pageTitle} — {rec_inspection_report.meta.brandLabel}</title>
        <meta name="description" content="All-time receiving inspection log showing every kit inspection result." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">{rec_inspection_report.meta.pageTitle}</h1>

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 gap-3 flex-wrap"
        style={{ background: 'hsl(var(--metrics-bg))', borderBottom: '1px solid hsl(var(--metrics-border))' }}
      >
        <div className="flex flex-col gap-0.5">
          <p className="text-[10px] font-mono uppercase tracking-widest mb-0.5" style={{ color: 'hsl(var(--muted-foreground))' }}>
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
          </p>
          <div className="flex items-center gap-2">
            <ClipboardList size={15} style={{ color: 'hsl(var(--primary))' }} />
            <span className="text-[11px] font-mono font-bold tracking-widest uppercase" style={{ color: 'hsl(var(--primary))' }}>
              <span>{rec_inspection_report.meta.pageTitle}</span>
            </span>
            {lastFetched && (
              <span className="text-[9px] font-mono hidden sm:block" style={{ color: 'hsl(var(--muted-foreground))' }}>
                {lastFetched.toLocaleTimeString()}
              </span>
            )}
          </div>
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
            onClick={() => navigate('/')}
            className="px-3 py-1.5 rounded-sm text-xs font-mono transition-all duration-150"
            style={{ color: 'hsl(var(--muted-foreground))', border: '1px solid hsl(var(--primary) / 0.2)' }}
          >
            <span>{rec_inspection_report.header.backButton}</span>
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

        {/* ── Filter bar ── */}
        <div className="flex flex-wrap gap-2 items-center">
          {/* Period selector */}
          <div className="relative">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="text-[11px] font-mono rounded-sm px-2.5 py-1.5 pr-7 outline-none cursor-pointer appearance-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))' }}
            >
              {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
            <ChevronDown size={10} className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
          </div>

          {/* Search */}
          <div className="relative flex items-center">
            <Search size={11} className="absolute left-2.5 pointer-events-none" style={{ color: 'hsl(var(--muted-foreground))' }} />
            <input
              type="text"
              placeholder={rec_inspection_report.filters.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-[11px] font-mono rounded-sm pl-7 pr-7 py-1.5 outline-none"
              style={{ background: 'hsl(var(--metrics-select-bg))', border: '1px solid hsl(var(--primary) / 0.25)', color: 'hsl(var(--foreground))', width: 240 }}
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
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Log ID</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Name</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Stamp #</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>PO #</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Kit #</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Rec NCR #</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Status</th>
                <th className={thClass} style={{ color: 'hsl(var(--muted-foreground))' }}>Date/Time</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{rec_inspection_report.table.loadingLabel}</span>
                  </td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[11px] font-mono" style={{ color: 'hsl(var(--muted-foreground))' }}>
                    <span>{rec_inspection_report.table.emptyLabel}</span>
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
                  <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', fontFamily: 'monospace' }}>
                    {row.logId}
                  </td>
                  <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.name}</td>
                  <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))' }}>{row.stampNumber}</td>
                  <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.poNumber}</td>
                  <td className={tdClass} style={{ color: 'hsl(var(--foreground))' }}>{row.kitNumber ?? '—'}</td>
                  <td className={tdClass} style={{ color: row.recNcrNumber ? 'hsl(var(--portal-status-amber))' : 'hsl(var(--muted-foreground) / 0.4)' }}>
                    {row.recNcrNumber ?? '—'}
                  </td>
                  <td className={tdClass}>
                    <span style={{ color: statusColor(row.status) }}>{row.status}</span>
                  </td>
                  <td className={tdClass} style={{ color: 'hsl(var(--muted-foreground))', whiteSpace: 'nowrap' }}>
                    {formatDateTime(row.dateTime)}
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
