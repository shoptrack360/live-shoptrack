/**
 * useLiveKpis
 *
 * Polls /api/portal/kpis every 60 seconds.
 * Only updates state when the returned values actually change —
 * no flicker or re-render when data is identical to the previous fetch.
 */
import { useState, useEffect, useRef, useCallback } from 'react';

export interface KpiData {
  reworkHours: string;         // e.g. "12.5"
  openNcrs: number;
  productivity: string;        // legacy — raw hours string, kept for compat
  productivityPct: number | null;     // e.g. 94.2
  productivityActual: number | null;  // actual hours clocked
  productivityPlanned: number | null; // planned hours from task_planning
  firstPassPct: number | null;
  firstPassApproved: number;
  firstPassTotal: number;
}

const POLL_INTERVAL_MS = 60_000;
const SESSION_TOKEN_KEY = 'lst_portal_token';

function serialize(d: KpiData | null): string {
  return JSON.stringify(d);
}

export function useLiveKpis(enabled: boolean) {
  const [data, setData] = useState<KpiData | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const prevRef = useRef<string>('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchKpis = useCallback(async () => {
    try {
      const token = typeof window !== 'undefined' ? sessionStorage.getItem(SESSION_TOKEN_KEY) : null;
      const headers: Record<string, string> = {};
      if (token) headers['x-portal-token'] = token;
      const res = await fetch('/api/portal/kpis', { headers });
      if (!res.ok) return;
      const json: KpiData = await res.json();
      const serialized = serialize(json);
      // Only update state if values actually changed
      if (serialized !== prevRef.current) {
        prevRef.current = serialized;
        setData(json);
        setLastUpdated(new Date());
      }
    } catch {
      // Silently ignore network errors — keep showing last known values
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    // Initial fetch immediately on mount
    setLoading(true);
    fetchKpis();

    // Poll every 60 seconds
    timerRef.current = setInterval(fetchKpis, POLL_INTERVAL_MS);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [enabled, fetchKpis]);

  return { data, loading, lastUpdated };
}
