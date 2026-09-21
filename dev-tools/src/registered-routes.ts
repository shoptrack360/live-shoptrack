// Legacy routes.tsx parser retained for compatibility helpers and focused
// parser tests. Built/unbuilt decisions use the mounted router contract.

import { unwrapRawModule } from './raw-module';
import { parseRoutesText } from './route-discovery';
import { invalidateRoutesSource, loadRoutesSource } from './routes-source';

type RegisteredRoute = ReturnType<typeof parseRoutesText>[number];

/**
 * Registered paths from routes.tsx text. Catch-alls are the 404 fallback rather
 * than a built route, so keeping one would mark every link as registered.
 */
export function parseRoutePaths(source: string): string[] | null {
  const unwrapped: string | null = unwrapRawModule(source);
  if (unwrapped === null) return null;

  const routes: RegisteredRoute[] = parseRoutesText(unwrapped);
  const paths: string[] = [];
  for (const route of routes) {
    if (route.path === null) return null;
    if (route.path.includes('*')) continue;
    // A relative child path means nested route joining, which the regex cannot
    // resolve — refuse to guess, exactly as the publish-time rewrite does.
    if (!route.path.startsWith('/')) return null;
    // An interpolated template literal names no single static path.
    if (route.path.includes('${')) continue;
    paths.push(route.path);
  }
  return paths.length > 0 ? paths : null;
}

// The shared source is cached, so repeated calls cost one regex pass rather than
// a second round-trip.
export async function loadRoutePaths(): Promise<string[] | null> {
  const source: string | null = await loadRoutesSource();
  return source === null ? null : parseRoutePaths(source);
}

export function __resetRoutePathsCacheForTests(): void {
  invalidateRoutesSource();
}
