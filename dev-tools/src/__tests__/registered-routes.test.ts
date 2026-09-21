/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { __resetForTests, discoverRoutes } from '../route-discovery';
import { __resetRoutePathsCacheForTests, loadRoutePaths, parseRoutePaths } from '../registered-routes';

const ROUTES_SOURCE = `
import { lazy } from 'react';
import HomePage from './pages/index';
const About = lazy(() => import('./pages/about'));

export const routes: RouteObject[] = [
  { path: '/', element: <HomePage /> },
  { path: '/about', element: <About /> },
  { path: '*', element: <NotFoundPage /> },
];
`;

/**
 * A nested child `path` is relative to its parent, so no `path:` regex can tell
 * which page it registers. The publish-time rewrite refuses this shape too.
 */
const NESTED_ROUTES_SOURCE = `
import { lazy } from 'react';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Settings = lazy(() => import('./pages/Settings'));

export const routes: RouteObject[] = [
  { path: '/', element: <HomePage /> },
  {
    path: '/dashboard',
    element: <Dashboard />,
    children: [{ path: 'settings', element: <Settings /> }],
  },
  { path: '*', element: <NotFoundPage /> },
];
`;

/** Shape of the shipped src/routes.tsx: one real route plus the 404 catch-all. */
const TEMPLATE_ROUTES_SOURCE = `import { RouteObject } from 'react-router-dom';
import { lazy } from 'react';
import HomePage from './pages/index';
import ProdNotFoundPage from './pages/_404';

const NotFoundPage = import.meta.env.DEV
  ? lazy(() => import('../dev-tools/src/PageNotFound'))
  : ProdNotFoundPage;

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <HomePage />,
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
];

// Types for type-safe navigation
export type Path = '/';
`;

/** Double quotes JSON-escape, so this only parses once the wrapper is unwrapped. */
const DOUBLE_QUOTED_ROUTES_SOURCE = `
export const routes = [
  { path: "/", element: <HomePage /> },
  { path: "/menu", element: <Menu /> },
  { path: "*", element: <NotFoundPage /> },
];
`;

/** What Vite's ?raw loader actually serves: a module, not file text. */
function asRawModule(source: string): string {
  return `export default ${JSON.stringify(source)}`;
}

describe('parseRoutePaths', () => {
  it('extracts the registered paths from routes.tsx text', () => {
    expect(parseRoutePaths(ROUTES_SOURCE)).toEqual(['/', '/about']);
  });

  it('unwraps the ?raw module wrapper instead of parsing its escape sequences', () => {
    expect(parseRoutePaths(asRawModule(ROUTES_SOURCE))).toEqual(['/', '/about']);
  });

  it('drops the catch-all so the shipped template still yields a usable registry', () => {
    expect(parseRoutePaths(asRawModule(TEMPLATE_ROUTES_SOURCE))).toEqual(['/']);
  });

  it('keeps dynamic segment patterns verbatim', () => {
    const source = `const routes = [{ path: '/', element: <Home /> }, { path: '/blog/:slug', element: <Post /> }];`;
    expect(parseRoutePaths(asRawModule(source))).toEqual(['/', '/blog/:slug']);
  });

  it('parses double-quoted paths inside the JSON-escaped wrapper', () => {
    expect(parseRoutePaths(asRawModule(DOUBLE_QUOTED_ROUTES_SOURCE))).toEqual(['/', '/menu']);
  });

  it('returns null for a malformed ?raw module wrapper', () => {
    expect(parseRoutePaths('export default "bad \\q escape"')).toBeNull();
    expect(parseRoutePaths('export default "unterminated')).toBeNull();
  });

  it('returns null, not an empty array, when no route paths are parseable', () => {
    expect(parseRoutePaths('export const routes = [];')).toBeNull();
    expect(parseRoutePaths(asRawModule('export const routes = [];'))).toBeNull();
  });

  it('returns null when the catch-all is the only registered route', () => {
    expect(parseRoutePaths(`const routes = [{ path: '*', element: <NotFound /> }];`)).toBeNull();
  });

  it('returns null when the file shape is unrecognizable', () => {
    expect(parseRoutePaths('export default 42;')).toBeNull();
  });

  it('returns null when a nested child registers a relative path', () => {
    expect(parseRoutePaths(NESTED_ROUTES_SOURCE)).toBeNull();
    expect(parseRoutePaths(asRawModule(NESTED_ROUTES_SOURCE))).toBeNull();
  });

  it('returns null for an index child route registered as an empty path', () => {
    const source = `const routes = [{ path: '/', element: <Home /> }, { path: '', element: <Index /> }];`;
    expect(parseRoutePaths(source)).toBeNull();
  });

  it('keeps the catch-all exempt from the leading-slash rule', () => {
    const source = `const routes = [{ path: '/', element: <Home /> }, { path: '*', element: <NotFound /> }];`;
    expect(parseRoutePaths(source)).toEqual(['/']);
  });

  it('ignores a non-route key that merely ends in "path"', () => {
    const source = `const cfg = { filepath: '/secret' };
const routes = [{ path: '/', element: <Home /> }];`;
    expect(parseRoutePaths(source)).toEqual(['/']);
  });

  it('does not let a relative non-route key value trigger the bail', () => {
    const source = `const cfg = { filepath: 'src/secret.ts' };
const routes = [{ path: '/', element: <Home /> }];`;
    expect(parseRoutePaths(source)).toEqual(['/']);
  });
});

describe('loadRoutePaths', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    __resetRoutePathsCacheForTests();
  });

  it('reads src/routes.tsx, the same source the publish-time rewrite reads', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, text: async () => ROUTES_SOURCE }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(loadRoutePaths()).resolves.toEqual(['/', '/about']);
    expect(fetchMock).toHaveBeenCalledWith('/src/routes.tsx?raw', { cache: 'no-store' });
  });

  it('resolves the parsed paths from the real ?raw module response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, text: async () => asRawModule(ROUTES_SOURCE) })),
    );

    await expect(loadRoutePaths()).resolves.toEqual(['/', '/about']);
  });

  it('resolves ["/"] for an untouched app, keeping interception active', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, text: async () => asRawModule(TEMPLATE_ROUTES_SOURCE) })),
    );

    await expect(loadRoutePaths()).resolves.toEqual(['/']);
  });

  it('degrades to null when the fetch rejects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network');
      }),
    );

    await expect(loadRoutePaths()).resolves.toBeNull();
  });

  it('degrades to null when routes.tsx is missing (404)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, text: async () => '' })),
    );

    await expect(loadRoutePaths()).resolves.toBeNull();
  });

  it('degrades to null when routes.tsx nests a relative child path', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, text: async () => asRawModule(NESTED_ROUTES_SOURCE) })),
    );

    await expect(loadRoutePaths()).resolves.toBeNull();
  });

  it('degrades to null when the fetched file is malformed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, text: async () => 'export default 42;' })),
    );

    await expect(loadRoutePaths()).resolves.toBeNull();
  });

  it('caches the result: only one fetch per module lifetime', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, text: async () => ROUTES_SOURCE }));
    vi.stubGlobal('fetch', fetchMock);

    await loadRoutePaths();
    await loadRoutePaths();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Same code path the vite:beforeUpdate / vite:beforeFullReload hooks call;
  // vitest exposes no live `import.meta.hot`, so the wiring itself is untested.
  it('refetches after the cache is invalidated so HMR-added routes are seen', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, text: async () => ROUTES_SOURCE }));
    vi.stubGlobal('fetch', fetchMock);

    await loadRoutePaths();
    __resetRoutePathsCacheForTests();
    await loadRoutePaths();

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('shared routes.tsx source', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    __resetRoutePathsCacheForTests();
    __resetForTests();
  });

  it('serves both route registries from a single request per preview load', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, text: async () => ROUTES_SOURCE }));
    vi.stubGlobal('fetch', fetchMock);

    const [paths, manifest] = await Promise.all([loadRoutePaths(), discoverRoutes()]);

    expect(paths).toEqual(['/', '/about']);
    expect(manifest.routes.map((route) => route.path)).toEqual(['/', '/about', '*']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('makes one invalidation refetch for both registries', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, text: async () => ROUTES_SOURCE }));
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([loadRoutePaths(), discoverRoutes()]);
    __resetRoutePathsCacheForTests();
    await Promise.all([loadRoutePaths(), discoverRoutes()]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
