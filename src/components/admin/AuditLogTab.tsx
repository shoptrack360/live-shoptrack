/**
 * AuditLogTab — Admin panel tab showing the tenant audit log.
 *
 * Features:
 *  - Paginated table (50 rows/page)
 *  - Filter by username, action prefix, date range
 *  - Auto-refresh every 60 s
 *  - Expandable row to show old/new value JSON diff
 *  - Color-coded action badges via CSS variables
 */
import { useState, useEffect, useCallback } from 'react';

interface AuditRow {
  id:          number;
  tenant_id:   number;
  user_id:     number | null;
  username:    string;
  action:      string;
  entity_type: string | null;
  entity_id:   string | null;
  old_value:   string | null;
  new_value:   string | null;
  ip_address:  string | null;
  user_agent:  string | null;
  created_at:  string;
}

interface AuditResponse {
  total: number;
  page:  number;
  limit: number;
  rows:  AuditRow[];
}

function actionVar(action: string): string {
  if (action.startsWith('LOGIN_SUCCESS'))                                    return '--audit-success';
  if (action.startsWith('LOGIN_FAIL'))                                       return '--audit-danger';
  if (action.startsWith('ACCOUNT_LOCK'))                                     return '--audit-warning';
  if (action.includes('CREATE'))                                             return '--audit-info';
  if (action.includes('DELETE') || action.includes('DEACTIVATE'))           return '--audit-danger';
  if (action.includes('UPDATE') || action.includes('CHANGE') || action.includes('ACTIVATE')) return '--audit-change';
  if (action.includes('SIGN') || action.includes('APPROVE') || action.includes('REJECT'))    return '--audit-purple';
  if (action.includes('EMAIL') || action.includes('REPORT'))                return '--audit-teal';
  return '--muted-foreground';
}

function prettyJson(raw: string | null): string {
  if (!raw) return '—';
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}

function formatTs(ts: string): string {
  try {
    return new Date(ts).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    });
  } catch { return ts; }
}

const cellSx: React.CSSProperties = {
  padding: '6px 8px',
  borderBottom: '1px solid hsl(var(--border))',
  verticalAlign: 'top',
  fontSize: '11px',
  fontFamily: 'monospace',
};

const thSx: React.CSSProperties = {
  ...cellSx,
  fontWeight: 700,
  fontSize: 10,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: 'hsl(var(--muted-foreground))',
};

export default function AuditLogTab() {
  const [rows,     setRows]     = useState<AuditRow[]>([]);
  const [total,    setTotal]    = useState(0);
  const [page,     setPage]     = useState(1);
  const [loading,  setLoading]  = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const [filterUser,   setFilterUser]   = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [filterFrom,   setFilterFrom]   = useState('');
  const [filterTo,     setFilterTo]     = useState('');

  const LIMIT = 50;

  const load = useCallback(async (p: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: String(LIMIT) });
      if (filterUser)   params.set('username', filterUser.trim());
      if (filterAction) params.set('action',   filterAction.trim());
      if (filterFrom)   params.set('from',     filterFrom);
      if (filterTo)     params.set('to',       filterTo);

      const res = await fetch(`/api/admin/audit-log?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: AuditResponse = await res.json();
      setRows(data.rows);
      setTotal(data.total);
    } catch (err) {
      console.error('[AuditLogTab]', err);
    } finally {
      setLoading(false);
    }
  }, [filterUser, filterAction, filterFrom, filterTo]);

  useEffect(() => {
    load(page);
    const id = setInterval(() => load(page), 60_000);
    return () => clearInterval(id);
  }, [load, page]);

  function applyFilters() { setPage(1); load(1); }

  function clearFilters() {
    setFilterUser(''); setFilterAction(''); setFilterFrom(''); setFilterTo('');
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  const inputSx: React.CSSProperties = {
    background: 'hsl(var(--background))',
    borderColor: 'hsl(var(--border))',
    color: 'hsl(var(--foreground))',
  };

  return (
    <div>
      {/* ── Filters ─────────────────────────────────────────────────────────── */}
      <div
        className="flex flex-wrap gap-2 mb-4 p-3 rounded"
        style={{ background: 'hsl(var(--muted) / 0.4)', border: '1px solid hsl(var(--border))' }}
      >
        <input
          value={filterUser}
          onChange={e => setFilterUser(e.target.value)}
          placeholder="Username"
          className="px-2 py-1 rounded text-xs border"
          style={{ ...inputSx, width: 140 }}
        />
        <input
          value={filterAction}
          onChange={e => setFilterAction(e.target.value)}
          placeholder="Action prefix (e.g. USER_)"
          className="px-2 py-1 rounded text-xs border"
          style={{ ...inputSx, width: 200 }}
        />
        <input
          type="date"
          value={filterFrom}
          onChange={e => setFilterFrom(e.target.value)}
          className="px-2 py-1 rounded text-xs border"
          style={inputSx}
        />
        <span className="text-xs self-center" style={{ color: 'hsl(var(--muted-foreground))' }}>to</span>
        <input
          type="date"
          value={filterTo}
          onChange={e => setFilterTo(e.target.value)}
          className="px-2 py-1 rounded text-xs border"
          style={inputSx}
        />
        <button
          onClick={applyFilters}
          className="px-3 py-1 rounded text-xs font-bold"
          style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}
        >
          Filter
        </button>
        <button
          onClick={clearFilters}
          className="px-3 py-1 rounded text-xs"
          style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}
        >
          Clear
        </button>
        <span className="text-xs self-center ml-auto" style={{ color: 'hsl(var(--muted-foreground))' }}>
          {loading ? 'Loading…' : `${total.toLocaleString()} event${total !== 1 ? 's' : ''}`}
        </span>
      </div>

      {/* ── Table ───────────────────────────────────────────────────────────── */}
      <div className="overflow-x-auto rounded" style={{ border: '1px solid hsl(var(--border))' }}>
        <table className="w-full border-collapse" style={{ minWidth: 820 }}>
          <thead>
            <tr style={{ background: 'hsl(var(--muted) / 0.6)', borderBottom: '1px solid hsl(var(--border))' }}>
              {['Timestamp', 'User', 'Action', 'Entity', 'IP', ''].map(h => (
                <th key={h} style={thSx}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading && (
              <tr>
                <td colSpan={6} style={{ ...cellSx, textAlign: 'center', color: 'hsl(var(--muted-foreground))', padding: '24px' }}>
                  No audit events found.
                </td>
              </tr>
            )}
            {rows.map(row => {
              const colorVar = actionVar(row.action);
              const isOpen   = expanded === row.id;
              const hasDetail = !!(row.old_value || row.new_value);
              return (
                <>
                  <tr
                    key={row.id}
                    style={{ background: isOpen ? 'hsl(var(--muted) / 0.3)' : 'transparent', cursor: hasDetail ? 'pointer' : 'default' }}
                    onClick={() => hasDetail && setExpanded(isOpen ? null : row.id)}
                  >
                    <td style={{ ...cellSx, whiteSpace: 'nowrap', color: 'hsl(var(--muted-foreground))' }}>
                      {formatTs(row.created_at)}
                    </td>
                    <td style={{ ...cellSx, fontWeight: 600, color: 'hsl(var(--foreground))' }}>
                      {row.username}
                    </td>
                    <td style={cellSx}>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{
                          background: `hsl(var(${colorVar}) / 0.13)`,
                          color:      `hsl(var(${colorVar}))`,
                          border:     `1px solid hsl(var(${colorVar}) / 0.3)`,
                        }}
                      >
                        {row.action}
                      </span>
                    </td>
                    <td style={{ ...cellSx, color: 'hsl(var(--muted-foreground))' }}>
                      {row.entity_type ? `${row.entity_type}${row.entity_id ? ` #${row.entity_id}` : ''}` : '—'}
                    </td>
                    <td style={{ ...cellSx, color: 'hsl(var(--muted-foreground))' }}>
                      {row.ip_address ?? '—'}
                    </td>
                    <td style={{ ...cellSx, textAlign: 'center', color: 'hsl(var(--muted-foreground))' }}>
                      {hasDetail ? (isOpen ? '▲' : '▼') : ''}
                    </td>
                  </tr>
                  {isOpen && hasDetail && (
                    <tr key={`${row.id}-detail`} style={{ background: 'hsl(var(--muted) / 0.2)' }}>
                      <td colSpan={6} style={{ padding: '8px 12px', borderBottom: '1px solid hsl(var(--border))' }}>
                        <div className="flex gap-4 flex-wrap">
                          {row.old_value && (
                            <div style={{ flex: 1, minWidth: 200 }}>
                              <div className="text-[10px] font-bold mb-1" style={{ color: `hsl(var(--audit-danger))` }}>BEFORE</div>
                              <pre className="text-[10px] rounded p-2 overflow-auto" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', maxHeight: 160 }}>
                                {prettyJson(row.old_value)}
                              </pre>
                            </div>
                          )}
                          {row.new_value && (
                            <div style={{ flex: 1, minWidth: 200 }}>
                              <div className="text-[10px] font-bold mb-1" style={{ color: `hsl(var(--audit-success))` }}>AFTER</div>
                              <pre className="text-[10px] rounded p-2 overflow-auto" style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', maxHeight: 160 }}>
                                {prettyJson(row.new_value)}
                              </pre>
                            </div>
                          )}
                          {row.user_agent && (
                            <div style={{ flex: 2, minWidth: 200 }}>
                              <div className="text-[10px] font-bold mb-1" style={{ color: 'hsl(var(--muted-foreground))' }}>USER AGENT</div>
                              <p className="text-[10px]" style={{ color: 'hsl(var(--muted-foreground))', wordBreak: 'break-all' }}>{row.user_agent}</p>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Pagination ──────────────────────────────────────────────────────── */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-3">
          <button
            disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            className="px-3 py-1 rounded text-xs font-bold disabled:opacity-40"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}
          >
            ← Prev
          </button>
          <span className="text-xs" style={{ color: 'hsl(var(--muted-foreground))' }}>
            Page {page} of {totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            className="px-3 py-1 rounded text-xs font-bold disabled:opacity-40"
            style={{ background: 'hsl(var(--muted))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))' }}
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
