// Sole owner of the src/routes.tsx request: one fetch, one cache, one HMR
// invalidation. Registries derived from this text subscribe so a single
// invalidation clears all of them and they cannot drift within a session.
// null means "unavailable" (fetch failed), never "no routes".

const ROUTES_SOURCE_URL: string = '/src/routes.tsx?raw';

type InvalidationListener = () => void;

const listeners: Set<InvalidationListener> = new Set();

let cached: Promise<string | null> | null = null;

async function fetchRoutesSource(): Promise<string | null> {
  try {
    const res: Response = await fetch(ROUTES_SOURCE_URL, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

/** Raw response body of routes.tsx, still inside Vite's `?raw` module wrapper. */
export function loadRoutesSource(): Promise<string | null> {
  if (!cached) cached = fetchRoutesSource();
  return cached;
}

export function onRoutesSourceInvalidated(listener: InvalidationListener): () => void {
  listeners.add(listener);
  return (): void => { listeners.delete(listener); };
}

export function invalidateRoutesSource(): void {
  cached = null;
  listeners.forEach((listener: InvalidationListener): void => listener());
}

/** Structural shape of Vite's HMR handle, so this module also compiles under tsconfigs that omit vite/client. */
export interface ViteHotContext {
  on(event: string, listener: (payload: unknown) => void): void;
}

/**
 * Flushes the cache on every HMR update. Vite's update payloads name the
 * accepting HMR boundary (App.tsx under React Fast Refresh), never the edited
 * routes.tsx, so no payload field can single out a routes.tsx edit. The
 * content hash in runtime-route-registry.ts absorbs the redundant re-reads.
 */
export function wireHmrInvalidation(hot: ViteHotContext | undefined): void {
  if (!hot) return;
  hot.on('vite:beforeUpdate', invalidateRoutesSource);
  hot.on('vite:beforeFullReload', invalidateRoutesSource);
}

// Wrapping in a try/catch lets non-Vite environments (tests) import this module
// without exploding on the missing `import.meta.hot`.
try {
  wireHmrInvalidation((import.meta as unknown as { hot?: ViteHotContext }).hot);
} catch {
  // Non-Vite environment; nothing to wire up.
}
