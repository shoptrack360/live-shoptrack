/**
 * useGDash
 *
 * Single hook that drives the G-Dash overhead monitor page.
 * Polls all data sources every 60 seconds in parallel.
 *
 * Sources:
 *   /api/metrics/summary        — Pulse-Dash core (productivity, tasks, NCR, hours, inventory)
 *   /api/timesheet/tech-log     — Task timesheet entries (daily)
 *   /api/reports/ncr-log        — Open NCR log by S/N
 *   /api/reports/qa-ncr         — QA-raised NCR reports
 *   /api/reports/qa-activities  — QA task approvals + receiving inspection
 *   /api/reports/rec-ncr        — Receiving NCR log
 *   /api/admin/tooling-certs    — Tooling certification status
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import type { MetricsSummary } from './useMetrics';

// ── Report row types ──────────────────────────────────────────────────────────

export interface TechLogRow {
  id: number;
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string;
  taskNumber: string;
  workOrder: string | null;
  taskRevLevel: string | null;
  rework: boolean | number;
  dateTimeIn: string;
  dateTimeOut: string | null;
  totalHours: string | null;
  status: string;
}

export interface NcrLogRow {
  id: number;
  logId: string;
  ncrNumber: string;
  aircraftNumber: string;
  taskNumber: string | null;
  description: string | null;
  step: string | null;
  status: string | null;
  createdAt: string;
}

export interface QaNcrRow {
  id: number;
  logId: string;
  aircraftNumber: string;
  taskNumber: string | null;
  ncrNumber: string | null;
  status: string | null;
  createdAt: string;
}

export interface QaActivityRow {
  id: number;
  source: 'qa-task' | 'rec-inspection';
  logId: string;
  name: string;
  stampNumber: string;
  aircraftNumber: string | null;
  taskNumber: string | null;
  workOrder: string | null;
  poNumber: string | null;
  ncrNumber: string | null;
  status: string;
  dateTime: string;
}

export interface RecNcrRow {
  id: number;
  logId: string;
  poNumber: string;
  description: string | null;
  status: string | null;
  dateClosed: string | null;
  createdAt: string;
}

export interface TeamTaskStatusRow {
  team:       string;
  planned:    number;
  inProgress: number;
  completed:  number;
}

export interface ToolingCertRow {
  id: number;
  toolId: string;
  description: string | null;
  certStatus: string;
  expiryDate: string | null;
  lastInspection: string | null;
}

export interface GDashData {
  metrics:        MetricsSummary;
  techLog:        TechLogRow[];
  ncrLog:         NcrLogRow[];
  qaNcr:          QaNcrRow[];
  qaActivities:   QaActivityRow[];
  recNcr:         RecNcrRow[];
  toolingCerts:   ToolingCertRow[];
  teamTaskStatus: TeamTaskStatusRow[];
}

// ── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Base poll interval: 60 s.
 * Each cycle adds a random ±10 s jitter so that up to 10 overhead monitors
 * spread their requests across a 20-second window instead of all hitting the
 * API at the same moment.  Net effect: worst-case simultaneous load drops from
 * 10 concurrent requests to ~1 per second on average.
 */
const POLL_BASE_MS  = 60_000;
const POLL_JITTER_MS = 10_000; // ± this value
const TOKEN_KEY = 'lst_portal_token';

/** Returns a poll delay of 60 s ± up to 10 s (never less than 50 s). */
function nextPollMs(): number {
  const jitter = (Math.random() * 2 - 1) * POLL_JITTER_MS; // –10 000 … +10 000
  return Math.round(POLL_BASE_MS + jitter);                 // 50 000 … 70 000
}

function getHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined'
    ? (sessionStorage.getItem(TOKEN_KEY) ?? localStorage.getItem(TOKEN_KEY))
    : null;
  return token ? { 'x-portal-token': token } : {};
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: getHeaders() });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json() as Promise<T>;
}

export function useGDash(enabled: boolean, line?: string) {
  const [data,        setData]        = useState<GDashData | null>(null);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null); // only when data changes
  const [lastPolled,  setLastPolled]  = useState<Date | null>(null); // every 60 s
  const [dataChanged, setDataChanged] = useState(false);             // true for 2 s on new data
  const prevRef       = useRef<string>('');
  const timerRef      = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchAll = useCallback(async () => {
    try {
      // Build optional ?line= suffix for endpoints that support product line filtering
      const lq = line ? '&line=' + encodeURIComponent(line) : '';
      // Use allSettled so a single failing endpoint shows stale data + error banner
      // instead of blanking the entire overhead monitor
      const [
        metricsResult,
        techLogResult,
        ncrLogResult,
        qaNcrResult,
        qaActivitiesResult,
        recNcrResult,
        toolingCertsResult,
        teamTaskStatusResult,
      ] = await Promise.allSettled([
        fetchJson<MetricsSummary>('/api/metrics/summary' + (lq ? '?' + lq.slice(1) : '')),
        fetchJson<TechLogRow[]>('/api/timesheet/tech-log?period=daily' + lq),
        fetchJson<NcrLogRow[]>('/api/reports/ncr-log' + (lq ? '?' + lq.slice(1) : '')),
        fetchJson<QaNcrRow[]>('/api/reports/qa-ncr' + (lq ? '?' + lq.slice(1) : '')),
        fetchJson<QaActivityRow[]>('/api/reports/qa-activities?period=daily' + lq),
        fetchJson<RecNcrRow[]>('/api/reports/rec-ncr?period=daily' + lq),
        fetchJson<ToolingCertRow[]>('/api/admin/tooling-certs'),
        fetchJson<{ teams: TeamTaskStatusRow[] }>('/api/reports/team-task-status' + (lq ? '?' + lq.slice(1) : '')),
      ]);

      setLastPolled(new Date());

      // Collect any endpoint errors for the error banner
      const endpointErrors: string[] = [];
      const label = (url: string, r: PromiseSettledResult<unknown>) => {
        if (r.status === 'rejected') endpointErrors.push(`Error: ${r.reason} ${url} — showing last known data`);
      };
      label('/api/metrics/summary',              metricsResult);
      label('/api/timesheet/tech-log',           techLogResult);
      label('/api/reports/ncr-log',              ncrLogResult);
      label('/api/reports/qa-ncr',               qaNcrResult);
      label('/api/reports/qa-activities',        qaActivitiesResult);
      label('/api/reports/rec-ncr',              recNcrResult);
      label('/api/admin/tooling-certs',          toolingCertsResult);
      label('/api/reports/team-task-status',     teamTaskStatusResult);

      // Only update state for endpoints that succeeded; keep previous values for failed ones
      setData((prev) => {
        const base = prev ?? {} as GDashData;
        const next: GDashData = {
          metrics:      metricsResult.status      === 'fulfilled' ? metricsResult.value      : (base.metrics ?? { aircraft: [] }),
          techLog:      techLogResult.status      === 'fulfilled' ? techLogResult.value      : (base.techLog      ?? []),
          ncrLog:       ncrLogResult.status       === 'fulfilled' ? ncrLogResult.value       : (base.ncrLog       ?? []),
          qaNcr:        qaNcrResult.status        === 'fulfilled' ? qaNcrResult.value        : (base.qaNcr        ?? []),
          qaActivities: qaActivitiesResult.status === 'fulfilled' ? qaActivitiesResult.value : (base.qaActivities ?? []),
          recNcr:       recNcrResult.status       === 'fulfilled' ? recNcrResult.value       : (base.recNcr       ?? []),
          toolingCerts:   toolingCertsResult.status   === 'fulfilled' ? toolingCertsResult.value                       : (base.toolingCerts   ?? []),
          teamTaskStatus: teamTaskStatusResult.status === 'fulfilled' ? (teamTaskStatusResult.value as { teams: TeamTaskStatusRow[] }).teams : (base.teamTaskStatus ?? []),
        };

        // Only trigger re-render + flash when data actually changed
        const serialized = JSON.stringify(next);
        if (serialized !== prevRef.current) {
          prevRef.current = serialized;
          setLastUpdated(new Date());
          setDataChanged(true);
          if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
          flashTimerRef.current = setTimeout(() => setDataChanged(false), 2_000);
        }

        return next;
      });

      setError(endpointErrors.length > 0 ? endpointErrors.join('\n') : null);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [line]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    /** Fetch once, then schedule the next fetch with fresh jitter. */
    async function tick() {
      await fetchAll();
      if (!cancelled) {
        timerRef.current = setTimeout(tick, nextPollMs());
      }
    }

    setLoading(true);
    tick();

    return () => {
      cancelled = true;
      if (timerRef.current)      clearTimeout(timerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, [enabled, fetchAll]);

  return { data, loading, error, lastUpdated, lastPolled, dataChanged };
}
