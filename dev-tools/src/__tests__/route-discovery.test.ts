/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetForTests,
  discoverRoutes,
  normalizeImport,
  parseRoutesText,
  resolveRouteForModule,
  routesMatch,
} from '../route-discovery';
import { invalidateRoutesSource } from '../routes-source';

describe('parseRoutesText', () => {
  it('extracts paths and module imports from a typical v8 routes.tsx', () => {
    const source = `
      import { lazy } from 'react';
      const About = lazy(() => import('./pages/about'));
      const Contact = lazy(() => import('./pages/contact'));
      export const routes = [
        { path: '/', element: <Home /> },
        { path: '/about', element: <About /> },
        { path: '/contact', element: <Contact /> },
        { path: '*', element: <NotFound /> },
      ];
    `;

    const entries = parseRoutesText(source);
    expect(entries).toHaveLength(4);
    expect(entries[0]).toEqual({ path: '/', modulePath: null });
    // `lazy(() => import('./pages/about'))` lookback resolves the import.
    expect(entries[1]?.path).toBe('/about');
    expect(entries[1]?.modulePath).toBe('src/pages/about.tsx');
    expect(entries[2]?.path).toBe('/contact');
    expect(entries[2]?.modulePath).toBe('src/pages/contact.tsx');
    expect(entries[3]?.path).toBe('*');
  });

  it('handles skill-installed routes mapped to non-filename paths (Catalog → /shop)', () => {
    const source = `
      const Catalog = lazy(() => import('./pages/Catalog'));
      export const routes = [
        { path: '/shop', element: <Catalog /> },
      ];
    `;
    const entries = parseRoutesText(source);
    expect(entries).toEqual([{ path: '/shop', modulePath: 'src/pages/Catalog.tsx' }]);
  });

  it('returns an empty list when no path: literals are present', () => {
    const entries = parseRoutesText('export const routes = [];');
    expect(entries).toEqual([]);
  });

  it('handles dynamic segment paths', () => {
    const source = `
      const Post = lazy(() => import('./pages/blog/[slug]'));
      const routes = [{ path: '/blog/:slug', element: <Post /> }];
    `;
    const entries = parseRoutesText(source);
    expect(entries[0]?.path).toBe('/blog/:slug');
  });

  it('ignores keys that merely end in "path"', () => {
    const source = `
      const cfg = { filepath: '/secret', basepath: '/admin' };
      const routes = [{ path: '/', element: <Home /> }];
    `;
    expect(parseRoutesText(source).map((entry) => entry.path)).toEqual(['/']);
  });

  it('ignores path: literals inside single-line comments', () => {
    const source = `
      // previous path: '/ghost'
      const routes = [
        { path: '/', element: <Home /> },
        // { path: '/removed', element: <Removed /> },
      ];
    `;
    expect(parseRoutesText(source).map((entry) => entry.path)).toEqual(['/']);
  });

  it('reports a nested child path verbatim, leaving the leading-slash policy to callers', () => {
    const source = `
      const Settings = lazy(() => import('./pages/Settings'));
      const routes = [
        { path: '/dashboard', element: <Dashboard />, children: [{ path: 'settings', element: <Settings /> }] },
      ];
    `;
    expect(parseRoutesText(source).map((entry) => entry.path)).toEqual(['/dashboard', 'settings']);
  });

  it('ignores path: inside a block comment', () => {
    const source = `
      /* { path: '/ghost', element: <Ghost /> } */
      const routes = [
        { path: '/', element: <Home /> },
      ];
    `;
    expect(parseRoutesText(source).map((entry) => entry.path)).toEqual(['/']);
  });

  it('ignores path: inside a string literal', () => {
    const source = `
      const label = "path: '/ghost'";
      const routes = [
        { path: '/', element: <Home /> },
      ];
    `;
    expect(parseRoutesText(source).map((entry) => entry.path)).toEqual(['/']);
  });

  it('does not truncate a line containing // inside a string', () => {
    const source = `
      const routes = [
        { path: '/api', element: <Api />, label: 'http://example.com' },
      ];
    `;
    const entries = parseRoutesText(source);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.path).toBe('/api');
  });

  it('returns null path for a variable reference (non-literal)', () => {
    const source = `
      const routes = [
        { path: ROUTES.about, element: <About /> },
      ];
    `;
    const entries = parseRoutesText(source);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.path).toBeNull();
  });

  it('returns null path when a spread is present inside the routes array', () => {
    const source = `
      const routes = [
        { path: '/', element: <Home /> },
        ...extraRoutes,
      ];
    `;
    const entries = parseRoutesText(source);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.path).toBeNull();
  });

  it('ignores spreads outside the routes array (e.g. in JSX props)', () => {
    const source = `
      const routes = [
        { path: '/', element: <Layout {...cfg} /> },
      ];
    `;
    const entries = parseRoutesText(source);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.path).toBe('/');
  });

  it('ignores path: outside the routes array', () => {
    const source = `
      const config = { path: '/secret' };
      const routes = [
        { path: '/', element: <Home /> },
      ];
      const other = { path: '/also-secret' };
    `;
    expect(parseRoutesText(source).map((entry) => entry.path)).toEqual(['/']);
  });
});

describe('normalizeImport', () => {
  it.each([
    ['./pages/Catalog', 'src/pages/Catalog.tsx'],
    ['../pages/about.tsx', 'src/pages/about.tsx'],
    ['@/pages/contact', 'src/pages/contact.tsx'],
    ['/src/pages/index', 'src/pages/index.tsx'],
    ['./pages/blog/index.tsx', 'src/pages/blog/index.tsx'],
  ])('normalizes %s → %s', (input, expected) => {
    expect(normalizeImport(input)).toBe(expected);
  });
});

describe('routesMatch', () => {
  it('exact paths match', () => {
    expect(routesMatch('/about', '/about')).toBe(true);
    expect(routesMatch('/', '/')).toBe(true);
  });

  it('non-matching paths do not match', () => {
    expect(routesMatch('/about', '/contact')).toBe(false);
    expect(routesMatch('/', '/about')).toBe(false);
  });

  it('dynamic segments match concrete values', () => {
    expect(routesMatch('/blog/:slug', '/blog/intro')).toBe(true);
    expect(routesMatch('/blog/:slug', '/blog/intro/extra')).toBe(false);
  });

  it('catch-all patterns are not treated as matches', () => {
    expect(routesMatch('*', '/anything')).toBe(false);
    expect(routesMatch('/*', '/anything')).toBe(false);
    expect(routesMatch('/admin/*', '/admin/users')).toBe(false);
  });
});

describe('discoverRoutes', () => {
  beforeEach(() => {
    __resetForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    __resetForTests();
  });

  it("unwraps Vite's ?raw module so double-quoted paths still parse", async () => {
    const source = `
      const Menu = lazy(() => import("./pages/Menu"));
      export const routes = [
        { path: "/menu", element: <Menu /> },
      ];
    `;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        text: async () => `export default ${JSON.stringify(source)}`,
      })),
    );

    await expect(discoverRoutes()).resolves.toMatchObject({
      routes: [{ path: '/menu', modulePath: 'src/pages/Menu.tsx' }],
    });
  });

  it('returns no routes for a malformed ?raw module wrapper instead of throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, text: async () => 'export default "unterminated' })),
    );

    await expect(discoverRoutes()).resolves.toMatchObject({ routes: [] });
  });

  it('discards a stale in-flight discover so it cannot overwrite a post-invalidation cache', async () => {
    const oldRoutes: string = `
      export const routes = [
        { path: '/old', element: <Old /> },
      ];
    `;
    const newRoutes: string = `
      export const routes = [
        { path: '/new', element: <New /> },
      ];
    `;

    let releaseOldFetch: ((value: { ok: boolean; text: () => Promise<string> }) => void) | undefined;
    const oldFetchGate: Promise<{ ok: boolean; text: () => Promise<string> }> = new Promise(
      (resolve) => {
        releaseOldFetch = resolve;
      },
    );

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => oldFetchGate)
      .mockImplementationOnce(async () => ({
        ok: true,
        text: async () => `export default ${JSON.stringify(newRoutes)}`,
      }));
    vi.stubGlobal('fetch', fetchMock);

    // Walk A starts discovery (pre-commit routes) and is still awaiting fetch.
    const staleDiscover: Promise<Awaited<ReturnType<typeof discoverRoutes>>> = discoverRoutes();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // HMR / checkout invalidation mid-fetch — clears cache and bumps generation.
    // Walk B then discovers the post-commit registry and finishes first.
    invalidateRoutesSource();
    const freshManifest: Awaited<ReturnType<typeof discoverRoutes>> = await discoverRoutes();
    expect(freshManifest.routes.map((route) => route.path)).toEqual(['/new']);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Stale A resolves with pre-commit routes. It must not poison the shared cache.
    releaseOldFetch!({
      ok: true,
      text: async () => `export default ${JSON.stringify(oldRoutes)}`,
    });
    await expect(staleDiscover).resolves.toMatchObject({
      routes: [{ path: '/old' }],
    });

    const cachedAfterStale: Awaited<ReturnType<typeof discoverRoutes>> = await discoverRoutes();
    expect(cachedAfterStale.routes.map((route) => route.path)).toEqual(['/new']);
    // Still the post-invalidation fetch — no third request and no /old cache write.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('resolveRouteForModule', () => {
  const ROUTES_BASE = `
    const About = lazy(() => import('./pages/about'));
    const Catalog = lazy(() => import('./pages/Catalog'));
    const routes = [
      { path: '/', element: <Home /> },
      { path: '/about', element: <About /> },
      { path: '/shop', element: <Catalog /> },
      { path: '*', element: <NotFound /> },
    ];
  `;

  beforeEach(() => {
    __resetForTests();
    // Mock global fetch so discoverRoutes can pull the routes text.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        text: async () => ROUTES_BASE,
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    __resetForTests();
  });

  it('returns the registered path when modulePath matches a non-filename route (skill page)', async () => {
    const target = await resolveRouteForModule(
      { url: '/Catalog', modulePath: 'src/pages/Catalog.tsx' },
      '/some-other-page',
    );
    // Registry win: Catalog.tsx is mounted at /shop, not /Catalog.
    expect(target).toBe('/shop');
  });

  it('returns the URL when the registry confirms it (filename heuristic worked)', async () => {
    const target = await resolveRouteForModule(
      { url: '/about', modulePath: 'src/pages/about.tsx' },
      '/contact',
    );
    expect(target).toBe('/about');
  });

  it('returns null when the URL is not registered and no modulePath registry hit exists', async () => {
    // /unknown has no route entry; modulePath also missing.
    const target = await resolveRouteForModule(
      { url: '/unknown', modulePath: null },
      '/somewhere',
    );
    expect(target).toBeNull();
  });

  it('returns null when target equals current path (no-op)', async () => {
    const target = await resolveRouteForModule(
      { url: '/about', modulePath: 'src/pages/about.tsx' },
      '/about',
    );
    expect(target).toBeNull();
  });

  it('returns null for empty hint', async () => {
    const target = await resolveRouteForModule(
      { url: null, modulePath: null },
      '/anywhere',
    );
    expect(target).toBeNull();
  });

  it('falls back to the URL when discovery fails (fetch rejects)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network');
      }),
    );

    const target = await resolveRouteForModule(
      { url: '/about', modulePath: 'src/pages/about.tsx' },
      '/contact',
    );
    // Registry probe failed; trust the server hint rather than block the user.
    expect(target).toBe('/about');
  });

  it('falls back to the URL when /src/routes.tsx is missing (404)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, text: async () => '' })),
    );

    const target = await resolveRouteForModule(
      { url: '/about', modulePath: 'src/pages/about.tsx' },
      '/contact',
    );
    expect(target).toBe('/about');
  });

  it('prefers registry modulePath hit over a wrong-looking URL', async () => {
    // Server's filename-derived hint says /Catalog (which would 404), but
    // modulePath registry resolves to /shop.
    const target = await resolveRouteForModule(
      { url: '/Catalog', modulePath: 'src/pages/Catalog.tsx' },
      '/',
    );
    expect(target).toBe('/shop');
  });
});
