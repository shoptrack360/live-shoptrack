// Runtime route registry: dynamically imports routes.tsx as a live module and
// walks the exported route objects.
//
// Keyed by a hash of the source text routes-source.ts owns, so unrelated HMR
// updates (which invalidate that cache unconditionally) reuse the existing
// import instead of minting a new module URL. Vite's dev server ignores the
// query parameter for resolution and serves the current module, so a fresh
// URL is only needed when the content actually changed.

import { importRoutesModule } from './route-module-loader';
import { walkRouteObjects } from './runtime-route-walker';

const memo: Map<string, Promise<string[] | null>> = new Map();

function hashSource(source: string): string {
  let hash = 5381;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 33) ^ source.charCodeAt(index);
  }
  return (hash >>> 0).toString(36);
}

async function importAndWalk(key: string): Promise<string[] | null> {
  try {
    const mod: Record<string, unknown> = await importRoutesModule(key);
    return walkRouteObjects(mod.routes);
  } catch {
    return null;
  }
}

export async function loadRuntimeRoutePaths(source: string | null): Promise<string[] | null> {
  if (source === null) return null;

  const key: string = hashSource(source);
  const cached: Promise<string[] | null> | undefined = memo.get(key);
  if (cached) return cached;

  const pending: Promise<string[] | null> = importAndWalk(key);
  memo.set(key, pending);

  const result: string[] | null = await pending;
  // A failure is not cached: it does not poison a later load, whether that
  // load is for this same content (a transient failure may clear) or for
  // different content entirely (a different key was never touched).
  if (result === null) memo.delete(key);
  return result;
}

export function __resetRuntimeRouteMemoForTests(): void {
  memo.clear();
}
