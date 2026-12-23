/**
 * /team-hours-report — Team Hours Rollup Report
 *
 * Displays total hours logged per team by joining task_timesheets with
 * task_planning. Matches the G-Dash / KPIs-Dash dark aesthetic.
 * Auth: same portal token as other overhead monitors.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Helmet } from '@dr.pogodin/react-helmet';
import { ArrowLeft, RefreshCw, Users } from 'lucide-react';
import { team_hours_report } from 'virtual:content';

const SESSION_TOKEN_KEY = 'lst_portal_token';
const POLL_MS = 60_000;

// ── Colour tokens ──────────────────────────────────────────────────────────────
const CG_green        = 'hsl(var(--portal-status-green))';
const CG_amber        = 'hsl(var(--portal-status-amber))';
const CG_red          = 'hsl(var(--portal-status-red))';
const CG_blue         = 'hsl(var(--portal-status-blue))';
const CG_purple       = 'hsl(var(--metrics-chart-purple))';
const CG_teal         = 'hsl(var(--metrics-chart-teal))';
const CG_sky          = 'hsl(var(--metrics-chart-sky))';
const CG_fg           = 'hsl(var(--foreground))';
const CG_muted        = 'hsl(var(--muted-foreground))';
const CG_surf         = 'hsl(var(--metrics-surface))';
const CG_border       = 'hsl(var(--metrics-border))';
const CG_raised       = 'hsl(var(--metrics-surface-raised))';
const CG_raisedBorder = 'hsl(var(--metrics-border-raised))';
const CG_mid          = 'hsl(var(--metrics-text-mid))';

const CG = {
  green: CG_green, amber: CG_amber, red: CG_red, blue: CG_blue,
  purple: CG_purple, teal: CG_teal, sky: CG_sky,
  fg: CG_fg, muted: CG_muted, surf: CG_surf, border: CG_border,
  raised: CG_raised, raisedBorder: CG_raisedBorder, mid: CG_mid,
};

const TEAM_COLORS = [CG.blue, CG.green, CG.purple, CG.teal, CG.sky, CG.amber, CG.red];

interface TeamRow {
  team:        string;
  totalHours:  number;
  reworkHours: number;
  taskCount:   number;
  techCount:   number;
}

interface RollupData {
  teams:      TeamRow[];
  grandTotal: number;
  asOf:       string;
}

function LiveClock() {
  const [time, setTime] = useState(() => new Date());
  const rafRef = useRef<number | null>(null);
  useEffect(() => {
    let last = -1;
    function tick() {
      const now = new Date();
      if (now.getSeconds() !== last) { last = now.getSeconds(); setTime(new Date(now)); }
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current !== null) cancelAnimationFrame(rafRef.current); };
  }, []);
  const hh = String(time.getHours()).padStart(2, '0');
  const mm = String(time.getMinutes()).padStart(2, '0');
  const ss = String(time.getSeconds()).padStart(2, '0');
  return (
    <div className="flex items-center gap-1 shrink-0 select-none">
      <span className="text-[18px] font-mono font-bold tabular-nums tracking-tight" style={{ color: CG.fg }}>{hh}:{mm}</span>
      <span className="text-[13px] font-mono tabular-nums" style={{ color: CG.mid }}>:{ss}</span>
    </div>
  );
}

export default function TeamHoursReportPage() {
  const navigate = useNavigate();
  const [authed,    setAuthed]    = useState(false);
  const [hydrated,  setHydrated]  = useState(false);
  const [data,      setData]      = useState<RollupData | null>(null);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState('');
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchData = useCallback(async () => {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/reports/team-hours-rollup', {
        headers: { 'X-Portal-Token': token },
      });
      if (!res.ok) throw new Error(await res.text());
      const json: RollupData = await res.json();
      setData(json);
      setLastRefreshed(new Date());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setHydrated(true);
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? localStorage.getItem(SESSION_TOKEN_KEY);
    if (token) setAuthed(true);
  }, []);

  useEffect(() => {
    if (!authed) return;
    fetchData();
    pollRef.current = setInterval(fetchData, POLL_MS);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [authed, fetchData]);

  if (!hydrated) return <div style={{ minHeight: '100vh', background: 'hsl(var(--background))' }} />;

  // ── Auth gate ──────────────────────────────────────────────────────────────
  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(var(--metrics-bg))' }}>
        <div className="rounded-xl p-8 text-center max-w-sm w-full mx-4"
          style={{ background: CG.surf, border: `1px solid ${CG.border}` }}>
          <Users size={36} className="mx-auto mb-4" style={{ color: 'hsl(var(--primary))' }} />
          <p className="text-sm font-mono mb-4" style={{ color: CG.fg }}>Portal session required to view this report.</p>
          <button onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/?returnTo=/team-hours-report'); }}
            className="w-full py-2 rounded-md text-sm font-mono transition-colors"
            style={{ background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))' }}>
            ← Sign In
          </button>
        </div>
      </div>
    );
  }

  const teams   = data?.teams ?? [];
  const maxHrs  = Math.max(...teams.map(t => t.totalHours), 1);

  return (
    <div className="min-h-screen" style={{ background: 'hsl(var(--metrics-bg))', color: CG.fg }}>
      <Helmet>
        <title>Team Hours Report — ShopTrack 360</title>
        <meta name="description" content="Team hours rollup report — total hours logged per team from task timesheets joined with task planning." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <h1 className="sr-only">Team Hours Rollup Report</h1>

      {/* ── Header ── */}
      <div className="sticky top-0 z-20 flex items-center justify-between px-6 py-3 gap-4"
        style={{ background: 'hsl(var(--metrics-header))', borderBottom: `1px solid ${CG.border}` }}>

        <div className="flex items-center gap-3 min-w-0">
          <p className="text-[10px] tracking-[0.3em] uppercase font-mono shrink-0">
            <span style={{ color: 'hsl(var(--primary))' }}>ShopTrack</span>{' '}
            <span style={{ color: 'hsl(var(--accent))' }}>360</span>
          </p>
          <Users size={16} style={{ color: CG.blue }} className="shrink-0" />
          <div>
            <p className="text-[14px] font-mono font-bold" style={{ color: CG.fg }}>{team_hours_report.pageTitle}</p>
            <p className="text-[10px] font-mono" style={{ color: CG.muted }}>
              {team_hours_report.pageSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[10px] font-mono px-2.5 py-1 rounded-full flex items-center gap-1.5"
            style={{ background: `${CG.green}22`, color: CG.green, border: `1px solid ${CG.green}55` }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: CG.green }} />
            {data ? 'Live Data' : 'Loading…'}
          </span>
          <button
            onClick={() => fetchData()}
            className="flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full transition-colors"
            style={{ background: CG.surf, border: `1px solid ${CG.border}`, color: CG.muted }}
            onMouseEnter={(e) => (e.currentTarget.style.color = CG.fg)}
            onMouseLeave={(e) => (e.currentTarget.style.color = CG.muted)}>
            <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <LiveClock />
          <button
            onClick={() => { sessionStorage.setItem('lst_returning_from_module', '1'); navigate('/'); }}
            className="flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full transition-colors"
            style={{ background: CG.surf, border: `1px solid ${CG.border}`, color: CG.muted }}
            onMouseEnter={(e) => (e.currentTarget.style.color = CG.fg)}
            onMouseLeave={(e) => (e.currentTarget.style.color = CG.muted)}>
            <ArrowLeft size={11} />
            Workspace
          </button>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="px-6 py-5 max-w-[1400px] mx-auto flex flex-col gap-5">

        {/* Last refreshed + error */}
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-mono" style={{ color: CG.muted }}>
            {lastRefreshed ? `Last refreshed: ${lastRefreshed.toLocaleTimeString()}` : 'Fetching data…'}
          </p>
          {error && <p className="text-[11px] font-mono" style={{ color: CG.red }}>{error}</p>}
        </div>

        {/* Grand total hero */}
        {data && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg px-4 py-3 flex items-center gap-4 relative overflow-hidden"
              style={{ background: CG.surf, border: `1px solid ${CG.border}` }}>
              <div className="absolute top-0 left-0 bottom-0 w-[3px] rounded-l-lg" style={{ background: CG.blue }} />
              <p className="text-[10px] font-mono tracking-[0.18em] uppercase leading-tight w-24 shrink-0" style={{ color: CG.muted }}>TOTAL HOURS</p>
              <p className="text-[32px] font-mono font-bold tabular-nums leading-none flex-1" style={{ color: CG.blue }}>
                {data.grandTotal.toFixed(1)}
              </p>
              <p className="text-[11px] font-mono shrink-0" style={{ color: CG.mid }}>hrs logged</p>
            </div>
            <div className="rounded-lg px-4 py-3 flex items-center gap-4 relative overflow-hidden"
              style={{ background: CG.surf, border: `1px solid ${CG.border}` }}>
              <div className="absolute top-0 left-0 bottom-0 w-[3px] rounded-l-lg" style={{ background: CG.purple }} />
              <p className="text-[10px] font-mono tracking-[0.18em] uppercase leading-tight w-24 shrink-0" style={{ color: CG.muted }}>TEAMS</p>
              <p className="text-[32px] font-mono font-bold tabular-nums leading-none flex-1" style={{ color: CG.purple }}>
                {teams.length}
              </p>
              <p className="text-[11px] font-mono shrink-0" style={{ color: CG.mid }}>active teams</p>
            </div>
            <div className="rounded-lg px-4 py-3 flex items-center gap-4 relative overflow-hidden"
              style={{ background: CG.surf, border: `1px solid ${CG.border}` }}>
              <div className="absolute top-0 left-0 bottom-0 w-[3px] rounded-l-lg" style={{ background: CG.teal }} />
              <p className="text-[10px] font-mono tracking-[0.18em] uppercase leading-tight w-24 shrink-0" style={{ color: CG.muted }}>TASKS LOGGED</p>
              <p className="text-[32px] font-mono font-bold tabular-nums leading-none flex-1" style={{ color: CG.teal }}>
                {teams.reduce((s, t) => s + t.taskCount, 0)}
              </p>
              <p className="text-[11px] font-mono shrink-0" style={{ color: CG.mid }}>completed</p>
            </div>
          </div>
        )}

        {/* Bar chart + table side by side on wide screens */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

          {/* Bar chart */}
          <div className="rounded-lg p-5 flex flex-col gap-4"
            style={{ background: CG.raised, border: `1px solid ${CG.raisedBorder}` }}>
            <div>
              <p className="text-[13px] font-semibold" style={{ color: CG.fg }}>📊 Hours by Team</p>
              <p className="text-[11px] font-mono mt-0.5" style={{ color: CG.muted }}>Sorted by total hours descending</p>
            </div>
            {!data && <p className="text-[12px] font-mono" style={{ color: CG.muted }}>Loading…</p>}
            <div className="flex flex-col gap-3">
              {teams.map((t, i) => {
                const color = TEAM_COLORS[i % TEAM_COLORS.length];
                const pct   = maxHrs > 0 ? (t.totalHours / maxHrs) * 100 : 0;
                const rwPct = t.totalHours > 0 ? (t.reworkHours / t.totalHours) * 100 : 0;
                return (
                  <div key={t.team} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-mono font-semibold" style={{ color: CG.fg }}>{t.team}</span>
                      <span className="text-[12px] font-mono tabular-nums font-bold" style={{ color }}>{t.totalHours.toFixed(1)} hrs</span>
                    </div>
                    {/* Total bar */}
                    <div className="h-3 rounded-full" style={{ background: `${color}22` }}>
                      <div className="h-3 rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, background: color }} />
                    </div>
                    {/* Rework sub-bar */}
                    {t.reworkHours > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full" style={{ background: `${CG.amber}22` }}>
                          <div className="h-1.5 rounded-full" style={{ width: `${rwPct}%`, background: CG.amber }} />
                        </div>
                        <span className="text-[10px] font-mono tabular-nums" style={{ color: CG.amber }}>
                          {t.reworkHours.toFixed(1)} rework
                        </span>
                      </div>
                    )}
                    <p className="text-[10px] font-mono" style={{ color: CG.muted }}>
                      {t.taskCount} task{t.taskCount !== 1 ? 's' : ''} · {t.techCount} tech{t.techCount !== 1 ? 's' : ''}
                    </p>
                  </div>
                );
              })}
              {teams.length === 0 && !loading && (
                <p className="text-[12px] font-mono" style={{ color: CG.muted }}>No completed timesheet data yet.</p>
              )}
            </div>
          </div>

          {/* Detail table */}
          <div className="rounded-lg p-5 flex flex-col gap-4"
            style={{ background: CG.raised, border: `1px solid ${CG.raisedBorder}` }}>
            <div>
              <p className="text-[13px] font-semibold" style={{ color: CG.fg }}>📋 Team Breakdown</p>
              <p className="text-[11px] font-mono mt-0.5" style={{ color: CG.muted }}>
                {data ? `As of ${new Date(data.asOf).toLocaleTimeString()}` : '—'}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table style={{ minWidth: 'max-content' }} className="w-full text-[12px] font-mono border-collapse">
                <thead>
                  <tr style={{ borderBottom: `1px solid ${CG.border}` }}>
                    {['TEAM', 'TOTAL HRS', 'REWORK HRS', 'REWORK %', 'TASKS', 'TECHS', 'SHARE'].map(col => (
                      <th key={col} className="text-left pb-2 pr-4 font-normal tracking-[0.12em] text-[10px]"
                        style={{ color: CG.muted }}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {teams.map((t, i) => {
                    const color   = TEAM_COLORS[i % TEAM_COLORS.length];
                    const rwPct   = t.totalHours > 0 ? ((t.reworkHours / t.totalHours) * 100).toFixed(1) : '0.0';
                    const share   = data && data.grandTotal > 0
                      ? ((t.totalHours / data.grandTotal) * 100).toFixed(1)
                      : '0.0';
                    return (
                      <tr key={t.team} style={{ borderBottom: `1px solid ${CG.border}44` }}>
                        <td className="py-2.5 pr-4 font-semibold" style={{ color }}>
                          <span className="inline-block w-2 h-2 rounded-full mr-2" style={{ background: color }} />
                          {t.team}
                        </td>
                        <td className="py-2.5 pr-4 font-bold tabular-nums" style={{ color: CG.fg }}>{t.totalHours.toFixed(1)}</td>
                        <td className="py-2.5 pr-4 tabular-nums" style={{ color: t.reworkHours > 0 ? CG.amber : CG.muted }}>
                          {t.reworkHours.toFixed(1)}
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums" style={{ color: parseFloat(rwPct) > 5 ? CG.amber : CG.muted }}>
                          {rwPct}%
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums" style={{ color: CG.fg }}>{t.taskCount}</td>
                        <td className="py-2.5 pr-4 tabular-nums" style={{ color: CG.fg }}>{t.techCount}</td>
                        <td className="py-2.5 pr-4">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 rounded-full" style={{ background: `${color}22` }}>
                              <div className="h-1.5 rounded-full" style={{ width: `${share}%`, background: color }} />
                            </div>
                            <span className="tabular-nums text-[11px]" style={{ color }}>{share}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {teams.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center" style={{ color: CG.muted }}>
                        No completed timesheet data yet.
                      </td>
                    </tr>
                  )}
                  {/* Grand total row */}
                  {teams.length > 0 && data && (
                    <tr style={{ borderTop: `1px solid ${CG.border}` }}>
                      <td className="py-2.5 pr-4 font-bold" style={{ color: CG.fg }}>TOTAL</td>
                      <td className="py-2.5 pr-4 font-bold tabular-nums" style={{ color: CG.blue }}>{data.grandTotal.toFixed(1)}</td>
                      <td className="py-2.5 pr-4 font-bold tabular-nums" style={{ color: CG.amber }}>
                        {teams.reduce((s, t) => s + t.reworkHours, 0).toFixed(1)}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums" style={{ color: CG.muted }}>
                        {data.grandTotal > 0
                          ? ((teams.reduce((s, t) => s + t.reworkHours, 0) / data.grandTotal) * 100).toFixed(1)
                          : '0.0'}%
                      </td>
                      <td className="py-2.5 pr-4 font-bold tabular-nums" style={{ color: CG.fg }}>
                        {teams.reduce((s, t) => s + t.taskCount, 0)}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums" style={{ color: CG.muted }}>—</td>
                      <td className="py-2.5 pr-4 tabular-nums font-bold" style={{ color: CG.blue }}>100%</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
