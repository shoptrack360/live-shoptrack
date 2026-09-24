/**
 * useRedTaggedTools
 * Polls /api/tooling/red-tagged every 60 seconds.
 * Returns the list of tools whose certification has expired.
 */
import { useState, useEffect, useRef } from 'react';

export interface RedTaggedTool {
  id: number;
  toolId: string;
  toolName: string;
  expiryDate: string | null;
}

const POLL_INTERVAL = 60_000;

export function useRedTaggedTools(enabled = true) {
  const [tools, setTools] = useState<RedTaggedTool[]>([]);
  const [loading, setLoading] = useState(true);
  const prevJson = useRef('');

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    async function fetch_() {
      try {
        const res = await fetch('/api/tooling/red-tagged');
        if (!res.ok || cancelled) return;
        const data: RedTaggedTool[] = await res.json();
        const json = JSON.stringify(data);
        if (json !== prevJson.current) {
          prevJson.current = json;
          setTools(data);
        }
      } catch {
        // silent — network blip
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetch_();
    const id = setInterval(() => { void fetch_(); }, POLL_INTERVAL);
    return () => { cancelled = true; clearInterval(id); };
  }, [enabled]);

  return { tools, loading };
}
