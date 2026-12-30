/**
 * useTenantFeatures.ts
 * Fetches tenant feature flags once per session and caches in sessionStorage.
 * Returns { aiEnabled, loading }.
 */
import { useState, useEffect } from 'react';

interface TenantFeatures {
  aiEnabled: boolean;
}

const CACHE_KEY = 'lst_tenant_features';

export function useTenantFeatures(): TenantFeatures & { loading: boolean } {
  const [features, setFeatures] = useState<TenantFeatures>({ aiEnabled: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Serve from session cache to avoid a round-trip on every page mount
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) {
      try {
        setFeatures(JSON.parse(cached) as TenantFeatures);
        setLoading(false);
        return;
      } catch {
        sessionStorage.removeItem(CACHE_KEY);
      }
    }

    fetch('/api/tenant/features')
      .then(r => r.json())
      .then((data: TenantFeatures) => {
        setFeatures(data);
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(data));
      })
      .catch(() => {
        setFeatures({ aiEnabled: false });
      })
      .finally(() => setLoading(false));
  }, []);

  const isAiDomain = typeof window !== 'undefined' && window.location.hostname.endsWith('.ai');
  return { aiEnabled: features.aiEnabled && isAiDomain, loading };
}
