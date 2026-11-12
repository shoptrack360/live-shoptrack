/**
 * useMetrics
 *
 * Polls /api/metrics/summary every 60 seconds.
 * Returns up to 10 aircraft S/Ns with productivity, task status,
 * NCR counts, hours, and delivery date.
 */
import { useState, useEffect, useRef, useCallback } from 'react';

export interface AircraftMetric {
  sn: string;
  productivity: number;
  productivityLabel: string;
  ncrCount: number;
  qaInspector: number;
  mfgEng: number;
  mrbEng: number;
  mfgEngPlan: number;
  correctionBy: number;
  qaApproval: number;
  closedNcrs: number;
  promiseDelivery: string;
  // Inventory — all 8 buckets
  invInStock: number;
  invTempUnavailable: number;
  invRepurchaseNeeded: number;
  invStockRoom: number;
  invShop: number;
  invStaging: number;
  invMovedToShop: number;
  invQuarantine: number;
  // Task status
  tasksCompleted: number;
  tasksInProgress: number;
  tasksNotStarted: number;
  // QA status breakdown keyed by status string (e.g. "Approved", "Rejected", "Pending")
  qaStatusBreakdown: Record<string, number>;
  // Hours
  actualHours: number;
  plannedHours: number;
  reworkHours: number;
  nonReworkHours: number;
  plannedProductivity: number;
  // Per-task productivity vs. target averages (null when no task_planning rows)
  avgTaskProductivity: number | null;
  avgTarget: number | null;
  // Team hours breakdown from team_hours table
  teamHours: Array<{ team: string; actual: number; rework: number; planned: number }>;
}

export interface MetricsSummary {
  aircraft: AircraftMetric[];
}

const POLL_MS = 60_000;
const TOKEN_KEY = 'lst_portal_token';

export function useMetrics(enabled: boolean, line?: string) {
  const [data, setData] = useState<MetricsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [lastPolled,  setLastPolled]  = useState<Date | null>(null);
  const [dataChanged, setDataChanged] = useState(false);
  const prevRef = useRef<string>('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const token = typeof window !== 'undefined'
        ? (sessionStorage.getItem(TOKEN_KEY) ?? localStorage.getItem(TOKEN_KEY))
        : null;
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const url = line ? '/api/metrics/summary?line=' + encodeURIComponent(line) : '/api/metrics/summary';
      const res = await fetch(url, { headers });
      if (!res.ok) {
        setError('Failed to load metrics');
        return;
      }
      const json: MetricsSummary = await res.json();
      const serialized = JSON.stringify(json);
      setLastPolled(new Date());
      if (serialized !== prevRef.current) {
        prevRef.current = serialized;
        setData(json);
        setLastUpdated(new Date());
        setError(null);
        setDataChanged(true);
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
        flashTimerRef.current = setTimeout(() => setDataChanged(false), 2_000);
      }
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  // line is included in the closure via the url variable above
  }, [line]);

  useEffect(() => {
    if (!enabled) return;
    setLoading(true);
    fetchData();
    timerRef.current = setInterval(fetchData, POLL_MS);
    return () => {
      if (timerRef.current)      clearInterval(timerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, [enabled, fetchData]);

  return { data, loading, error, lastUpdated, lastPolled, dataChanged };
}
