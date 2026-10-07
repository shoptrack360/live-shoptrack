/**
 * Page-hint-to-module mapping for post-checkout iframe routing.
 *
 * NOT the built/unbuilt authority for preview interception. That role belongs
 * to the mounted router contract (router-contract.ts), which uses the route
 * tree React Router actually mounted rather than regex-matching source text.
 *
 * Resolves which route the preview iframe should land on after a git checkout.
 *
 * The agents server picks a `pageHint` by looking at which `src/pages/*.tsx`
 * file received the largest diff in the target commit. That heuristic
 * misses when a skill (or any other code path) registers a page at a
 * non-filename route, e.g. a skill mounts `Catalog.tsx` at
 * `/shop`, not `/Catalog`. Acting on the bare hint would push the iframe to
 * `/Catalog`, which 404s.
 *
 * This module discovers the app's text-based route registry at runtime and
 * resolves a `(url, modulePath)` hint against it. We stay inside dev-tools
 * because changes to the rest of the v8 template are out of scope.
 *
 * Two information sources, both best-effort:
 *
 *   1. The text of `/src/routes.tsx` (fetched via Vite's `?raw` query in dev),
 *      parsed for `path: '...'` literals + nearby `import('...')` targets.
 *      Lets us map source modules → registered route paths.
 *
 *   2. `import.meta.glob('/src/pages/**')` to enumerate page files that exist.
 *      Used to verify a heuristic hint corresponds to a real file before
 *      applying it.
 *
 * Either probe can fail (no `/src/routes.tsx`, glob empty, fetch error). When
 * a tier returns nothing the next tier runs; if everything fails we surface
 * the server hint as-is so we never *block* a working hint just because the
 * registry probe broke.
 */

import { maskCode } from './mask-code';
import { unwrapRawModule } from './raw-module';
import { invalidateRoutesSource, loadRoutesSource, onRoutesSourceInvalidated } from './routes-source';

interface RouteEntry {
  /** Registered route path, or `null` when the value is dynamic/unknowable. */
  path: string | null;
  /**
   * Source file the route maps to (when extractable), normalized to
   * `src/pages/foo.tsx` form. `null` for routes whose element couldn't be
   * traced back to a single file (e.g. inline JSX, complex composition).
   */
  modulePath: string | null;
}

interface RouteManifest {
  /** Registered routes, in order they appear in routes.tsx. May be empty if discovery failed. */
  routes: RouteEntry[];
  /** Module paths under /src/pages that exist on disk, normalized (e.g. `src/pages/about.tsx`). */
  pageFiles: Set<string>;
  builtAt: number;
}

let cached: RouteManifest | null = null;
let inflight: Promise<RouteManifest> | null = null;
/**
 * Bumped on every invalidation. An in-flight discover that started before the
 * bump must not write `cached`: a newer discover may already have populated it
 * with post-HMR routes (e.g. walk A superseded mid-fetch, walk B discovers the
 * new commit, then A's stale resolve would otherwise overwrite B's cache).
 */
let discoveryGeneration: number = 0;

export async function discoverRoutes(): Promise<RouteManifest> {
  if (cached) return cached;
  if (inflight) return inflight;

  const startedGeneration: number = discoveryGeneration;
  const pending: Promise<RouteManifest> = (async (): Promise<RouteManifest> => {
    try {
      const [routes, pageFiles] = await Promise.all([
        fetchRoutesText(),
        enumeratePageFiles(),
      ]);
      const manifest: RouteManifest = { routes, pageFiles, builtAt: Date.now() };
      if (startedGeneration === discoveryGeneration) {
        cached = manifest;
      }
      return manifest;
    } catch (error: unknown) {
      // Reset so the next caller can retry when this generation still owns the
      // slot. A newer discover may already own `cached` / `inflight`.
      if (startedGeneration === discoveryGeneration) {
        cached = null;
      }
      throw error;
    } finally {
      // Same generation gate as the cache write: after invalidate(), a newer
      // discover may own `inflight`. Identity compare against `pending` is
      // rejected by TS (used before assigned in the const initializer).
      if (startedGeneration === discoveryGeneration) {
        inflight = null;
      }
    }
  })();

  inflight = pending;
  return pending;
}

function invalidate(): void {
  discoveryGeneration += 1;
  cached = null;
  inflight = null;
}

onRoutesSourceInvalidated(invalidate);

async function fetchRoutesText(): Promise<RouteEntry[]> {
  const source: string | null = await loadRoutesSource();
  if (source === null) return [];
  // `?raw` serves a JS module whose body is a JSON-escaped string, which the
  // literal regexes below cannot read.
  const unwrapped: string | null = unwrapRawModule(source);
  if (unwrapped === null) return [];
  return parseRoutesText(unwrapped);
}

/**
 * Walk the routes.tsx text looking for `path:` entries inside the routes array
 * and try to associate each path with the source module backing its `element`.
 *
 * Uses `maskCode` to neutralize comments and string bodies so that:
 *   - `path:` inside block comments is not matched
 *   - `path:` inside string literals is not matched
 *   - Brackets inside strings do not confuse the array scoping logic
 *
 * The scan is scoped to the routes array via bracket-matching on the masked
 * text. Spreads inside the array produce a `null` path entry signalling
 * "unknown route".
 */
export function parseRoutesText(source: string): RouteEntry[] {
  const nameToModule: Map<string, string> = collectImportBindings(source);
  const masked: string = maskCode(source);
  const arraySpan: { start: number; end: number } | null = findRoutesArraySpan(masked);
  if (arraySpan === null) return [];

  const scopedMasked: string = masked.slice(arraySpan.start, arraySpan.end);
  const scopedSource: string = source.slice(arraySpan.start, arraySpan.end);
  const entries: RouteEntry[] = [];

  if (containsSpread(scopedMasked)) {
    entries.push({ path: null, modulePath: null });
    return entries;
  }

  const pathKeyRegex: RegExp = /(?<![\w$])path\s*:/g;
  let match: RegExpExecArray | null;

  while ((match = pathKeyRegex.exec(scopedMasked)) !== null) {
    const colonEnd: number = match.index + match[0].length;
    const valueOffset: number = skipWhitespace(scopedSource, colonEnd);
    const extracted: { path: string; end: number } | null =
      extractPathValue(scopedSource, valueOffset);
    if (extracted === null) {
      entries.push({ path: null, modulePath: null });
      continue;
    }
    const lookaheadEnd: number = Math.min(scopedSource.length, match.index + 400);
    const lookahead: string = scopedSource.slice(match.index, lookaheadEnd);
    const modulePath: string | null =
      resolveElementModule(lookahead, nameToModule) ??
      extractInlineModulePath(lookahead);
    entries.push({ path: extracted.path, modulePath });
  }

  return entries;
}

function findRoutesArraySpan(masked: string): { start: number; end: number } | null {
  const declarationPattern: RegExp =
    /(?:export\s+)?(?:const|let|var)\s+routes\b[^=]*=\s*\[|:\s*RouteObject\s*\[\s*\]\s*=\s*\[/g;
  const match: RegExpExecArray | null = declarationPattern.exec(masked);
  if (match === null) return null;

  const bracketStart: number = match.index + match[0].length - 1;
  let depth: number = 1;
  let i: number = bracketStart + 1;
  while (i < masked.length && depth > 0) {
    const ch: string = masked[i]!;
    if (ch === '[') depth += 1;
    else if (ch === ']') depth -= 1;
    i += 1;
  }
  if (depth !== 0) return null;
  return { start: bracketStart, end: i };
}

function containsSpread(scopedMasked: string): boolean {
  const spreadRegex: RegExp = /\.\.\.\s*[A-Za-z_$]/g;
  let m: RegExpExecArray | null;
  while ((m = spreadRegex.exec(scopedMasked)) !== null) {
    const before: string = scopedMasked.slice(Math.max(0, m.index - 1), m.index);
    if (before === '{') continue;
    return true;
  }
  return false;
}

function skipWhitespace(source: string, offset: number): number {
  let i: number = offset;
  while (i < source.length && (source[i] === ' ' || source[i] === '\t' || source[i] === '\n' || source[i] === '\r')) {
    i += 1;
  }
  return i;
}

/**
 * Read the path value from the original source starting at `offset`.
 * Returns the string content if a quote-delimited literal is found,
 * or `null` if the value is a variable/expression (unknowable statically).
 */
function extractPathValue(
  source: string,
  offset: number,
): { path: string; end: number } | null {
  const ch: string | undefined = source[offset];
  if (ch === "'" || ch === '"' || ch === '`') {
    const quote: string = ch;
    let i: number = offset + 1;
    let value: string = '';
    while (i < source.length) {
      const c: string = source[i]!;
      if (c === '\\') {
        value += source[i + 1] ?? '';
        i += 2;
      } else if (c === quote) {
        return { path: value, end: i + 1 };
      } else {
        value += c;
        i += 1;
      }
    }
    return { path: value, end: i };
  }
  return null;
}

/**
 * Scan top-level `const Foo = ... import('./pages/Foo')` patterns and return
 * a map of identifier → normalized module path. Both `lazy(() => import(...))`
 * and bare `() => import(...)` shapes are accepted.
 */
function collectImportBindings(source: string): Map<string, string> {
  const map = new Map<string, string>();
  const bindingRegex =
    /(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*[^;]*?import\s*\(\s*(['"`])([^'"`]+)\2/g;
  let m: RegExpExecArray | null;
  while ((m = bindingRegex.exec(source)) !== null) {
    const name = m[1];
    const spec = m[3];
    if (name && spec) map.set(name, normalizeImport(spec));
  }
  return map;
}

function resolveElementModule(
  snippet: string,
  nameToModule: Map<string, string>,
): string | null {
  const elementRegex = /element\s*:\s*<\s*([A-Za-z_$][A-Za-z0-9_$]*)/;
  const m = elementRegex.exec(snippet);
  if (!m || !m[1]) return null;
  return nameToModule.get(m[1]) ?? null;
}

function extractInlineModulePath(snippet: string): string | null {
  const importRegex = /import\s*\(\s*(['"`])([^'"`]+)\1/;
  const m = importRegex.exec(snippet);
  return m && m[2] ? normalizeImport(m[2]) : null;
}

/**
 * Normalize an import specifier from routes.tsx into a `src/pages/...` path
 * we can compare against the server's `modulePath`. Handles:
 *   './pages/Catalog'      → src/pages/Catalog.tsx
 *   '../pages/Catalog.tsx' → src/pages/Catalog.tsx
 *   '@/pages/Catalog'      → src/pages/Catalog.tsx  (v8 alias)
 *   '/src/pages/Catalog'   → src/pages/Catalog.tsx
 */
export function normalizeImport(importSpec: string): string {
  let p = importSpec.trim();
  p = p.replace(/^\//, '');
  p = p.replace(/^\.\//, '');
  p = p.replace(/^@\//, 'src/');
  p = p.replace(/^\.\.\//, '');
  if (p.startsWith('pages/')) p = 'src/' + p;
  if (!/\.(tsx|ts|jsx|js)$/.test(p)) p = p + '.tsx';
  return p;
}

async function enumeratePageFiles(): Promise<Set<string>> {
  try {
    // `import.meta.glob` is resolved at build time by Vite. The argument
    // must be a literal string; the glob is rooted at the Vite project root,
    // which (for dev-tools loaded via the app's Vite dev server) is the v8
    // template root, so this matches the *consuming app's* pages.
    const modules = (import.meta as unknown as {
      glob?: (pattern: string) => Record<string, unknown>;
    }).glob?.('/src/pages/**/*.{tsx,ts,jsx,js}') ?? {};
    const set = new Set<string>();
    for (const key of Object.keys(modules)) {
      set.add(key.replace(/^\//, ''));
    }
    return set;
  } catch {
    return new Set();
  }
}

/**
 * Resolve the final URL the iframe should navigate to after a git checkout.
 *
 * Strategy (each tier falls back if it returns null):
 *   1. Registry hit by module path — catches skill-installed pages mounted
 *      at non-filename routes.
 *   2. Registry-verified server URL — if the heuristic hint matches a
 *      registered route (or registry probe failed and we have no choice
 *      but to trust it), use it.
 *   3. Null — return null rather than reroute to a fake `/` that may not
 *      exist; caller leaves the iframe at its current path.
 *
 * Never returns the current path (no-op handled by caller).
 */
export async function resolveRouteForModule(
  hint: { url: string | null; modulePath: string | null },
  currentPath: string,
): Promise<string | null> {
  if (!hint.modulePath && !hint.url) return null;

  let manifest: RouteManifest;
  try {
    manifest = await discoverRoutes();
  } catch {
    return hint.url && hint.url !== currentPath ? hint.url : null;
  }

  // Tier 1: registry hit by module path. Wins over the filename heuristic
  // because it reflects how the app is actually wired up at this commit.
  if (hint.modulePath) {
    const norm: string = hint.modulePath.replace(/^\//, '');
    const registryHit: RouteEntry | undefined = manifest.routes.find(
      (r: RouteEntry): boolean => r.modulePath === norm,
    );
    if (registryHit?.path && registryHit.path !== currentPath) {
      return registryHit.path;
    }
  }

  // Tier 2: trust the server's filename hint if the registry confirms it,
  // OR if the registry probe came back empty (we'd rather try the hint than
  // strand the user on the 404).
  if (hint.url) {
    const probeFailed: boolean = manifest.routes.length === 0;
    const urlPathOnly: string = (hint.url.split('?')[0] ?? '').split('#')[0] ?? '';
    const registered: boolean = manifest.routes.some(
      (r: RouteEntry): boolean => r.path !== null && routesMatch(r.path, urlPathOnly),
    );
    if ((probeFailed || registered) && hint.url !== currentPath) {
      return hint.url;
    }
  }

  return null;
}

/**
 * Match a registered route pattern (`/blog/:slug`) against a candidate path
 * (`/blog/intro`). Catch-all (`*`, `/*`) is intentionally treated as a
 * non-match so we don't claim a path is "registered" when it would only hit
 * the 404 fallback.
 */
export function routesMatch(pattern: string, candidate: string): boolean {
  if (pattern === candidate) return true;
  if (pattern === '*' || pattern === '/*' || pattern.endsWith('/*')) return false;
  const regex = pattern.replace(/:[^/]+/g, '[^/]+');
  try {
    return new RegExp(`^${regex}$`).test(candidate);
  } catch {
    return false;
  }
}

/** Test-only — clears module-level state between cases. */
export function __resetForTests(): void {
  invalidateRoutesSource();
}
