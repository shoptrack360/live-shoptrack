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

export interface ToolingCertRow {
  id: number;
  toolId: string;
  description: string | null;
  certStatus: string;
  expiryDate: string | null;
  lastInspection: string | null;
}

export interface GDashData {
  metrics:      MetricsSummary;
  techLog:      TechLogRow[];
  ncrLog:       NcrLogRow[];
  qaNcr:        QaNcrRow[];
  qaActivities: QaActivityRow[];
  recNcr:       RecNcrRow[];
  toolingCerts: ToolingCertRow[];
}

// ── Hook ─────────────────────────────────────────────────────────────────────

const POLL_MS        = 60_000;   // active polling interval (1 min)
const TOKEN_KEY      = 'lst_portal_token';

/**
 * Returns true when the shop floor could have live activity:
 *   - Monday–Friday only (weekends are always idle)
 *   - Between 05:00 and 22:00 local time (covers any shift window)
 * Outside these windows the hook skips polling and re-checks every 5 minutes
 * so it wakes up automatically when a shift begins.
 */
function isShopActive(): boolean {
  const now = new Date();
  const day  = now.getDay();   // 0 = Sun, 6 = Sat
  const hour = now.getHours();
  if (day === 0 || day === 6) return false;          // weekend
  if (hour < 5  || hour >= 22) return false;         // outside shift window
  return true;
}

function getHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? sessionStorage.getItem(TOKEN_KEY) : null;
  return token ? { 'x-portal-token': token } : {};
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: getHeaders() });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json() as Promise<T>;
}

export function useGDash(enabled: boolean) {
  const [data,        setData]        = useState<GDashData | null>(null);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const prevRef  = useRef<string>('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchAll = useCallback(async () => {
    // Skip the network call entirely when the shop is closed
    if (!isShopActive()) return;

    try {
      const [metrics, techLog, ncrLog, qaNcr, qaActivities, recNcr, toolingCerts] =
        await Promise.all([
          fetchJson<MetricsSummary>('/api/metrics/summary'),
          fetchJson<TechLogRow[]>('/api/timesheet/tech-log?period=daily'),
          fetchJson<NcrLogRow[]>('/api/reports/ncr-log'),
          fetchJson<QaNcrRow[]>('/api/reports/qa-ncr'),
          fetchJson<QaActivityRow[]>('/api/reports/qa-activities?period=daily'),
          fetchJson<RecNcrRow[]>('/api/reports/rec-ncr?period=daily'),
          fetchJson<ToolingCertRow[]>('/api/admin/tooling-certs'),
        ]);

      const next: GDashData = { metrics, techLog, ncrLog, qaNcr, qaActivities, recNcr, toolingCerts };
      const serialized = JSON.stringify(next);
      if (serialized !== prevRef.current) {
        prevRef.current = serialized;
        setData(next);
        setLastUpdated(new Date());
        setError(null);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    // Initial fetch (only if shop is active right now)
    if (isShopActive()) {
      setLoading(true);
      fetchAll();
    }

    // Schedule a tick every POLL_MS. Each tick checks isShopActive() before
    // hitting the network, so no requests fire on weekends or outside shift
    // hours. The interval itself keeps running so it wakes up automatically
    // when the shift window opens again — no manual refresh needed.
    timerRef.current = setInterval(() => {
      if (isShopActive()) fetchAll();
    }, POLL_MS);

    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [enabled, fetchAll]);

  // Expose whether the shop is currently active so the UI can show a notice
  const shopActive = isShopActive();

  return { data, loading, error, lastUpdated, shopActive };
}
