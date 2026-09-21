import { beforeEach, describe, it, expect, vi } from 'vitest';
import { walkRouteObjects } from '../runtime-route-walker';

const { importRoutesModuleMock } = vi.hoisted(() => ({ importRoutesModuleMock: vi.fn() }));

vi.mock('../route-module-loader', () => ({
  importRoutesModule: importRoutesModuleMock,
}));

describe('walkRouteObjects — structural route extraction', () => {
  it('extracts paths from a flat array of route objects', () => {
    const routes: unknown[] = [
      { path: '/', element: {} },
      { path: '/about', element: {} },
      { path: '/menu', element: {} },
    ];
    expect(walkRouteObjects(routes)).toEqual(['/', '/about', '/menu']);
  });

  it('resolves nested children with parent joining', () => {
    const routes: unknown[] = [
      {
        path: '/',
        children: [
          { path: 'about', element: {} },
          { path: 'menu', element: {} },
        ],
      },
    ];
    expect(walkRouteObjects(routes)).toEqual(['/', '/about', '/menu']);
  });

  it('preserves absolute child paths without joining', () => {
    const routes: unknown[] = [
      {
        path: '/parent',
        children: [{ path: '/absolute', element: {} }],
      },
    ];
    expect(walkRouteObjects(routes)).toEqual(['/parent', '/absolute']);
  });

  it('preserves parameter patterns', () => {
    const routes: unknown[] = [
      { path: '/', element: {} },
      { path: '/blog/:slug', element: {} },
    ];
    expect(walkRouteObjects(routes)).toEqual(['/', '/blog/:slug']);
  });

  it('excludes catch-all routes', () => {
    const routes: unknown[] = [
      { path: '/', element: {} },
      { path: '*', element: {} },
    ];
    expect(walkRouteObjects(routes)).toEqual(['/']);
  });
});

describe('walkRouteObjects — fail-closed behavior', () => {
  // Guard: the stub returns null for ALL input, so every toBeNull() assertion
  // passes vacuously. This guard fails until the walker processes valid input,
  // proving the rejection tests below exercise real validation logic.
  function guardWalkerImplemented(): void {
    expect(
      walkRouteObjects([{ path: '/', element: {} }]),
      'walker stub returns null for all input; fail-closed tests are vacuous until the structural walker is implemented',
    ).not.toBeNull();
  }

  it('returns null for a non-array input', () => {
    guardWalkerImplemented();
    expect(walkRouteObjects('not an array')).toBeNull();
    expect(walkRouteObjects(42)).toBeNull();
    expect(walkRouteObjects(null)).toBeNull();
    expect(walkRouteObjects(undefined)).toBeNull();
  });

  it('returns null when a route object contains a non-string path', () => {
    guardWalkerImplemented();
    const routes: unknown[] = [
      { path: '/', element: {} },
      { path: 123, element: {} },
    ];
    expect(walkRouteObjects(routes)).toBeNull();
  });

  it('returns null when a route element is not a plain object', () => {
    guardWalkerImplemented();
    const routes: unknown[] = [
      { path: '/', element: {} },
      'not an object',
    ];
    expect(walkRouteObjects(routes)).toBeNull();
  });

  it('returns null when children is present but not an array', () => {
    guardWalkerImplemented();
    const routes: unknown[] = [
      { path: '/', children: 'invalid' },
    ];
    expect(walkRouteObjects(routes)).toBeNull();
  });

  it('detects cycles and returns null', () => {
    guardWalkerImplemented();
    const child: Record<string, unknown> = { path: '/a', element: {} };
    const parent: Record<string, unknown> = { path: '/', children: [child] };
    child.children = [parent];
    expect(walkRouteObjects([parent])).toBeNull();
  });
});

describe('walkRouteObjects — false-positive rejection', () => {
  it('ignores nested metadata path fields', () => {
    const routes: unknown[] = [
      {
        path: '/',
        handle: { path: '/ghost', title: 'Ghost' },
        element: {},
      },
    ];
    const result: string[] | null = walkRouteObjects(routes);
    expect(result).toEqual(['/']);
  });

  it('ignores component prop path fields', () => {
    const routes: unknown[] = [
      {
        path: '/',
        element: { props: { config: { path: '/ghost' } } },
      },
    ];
    const result: string[] | null = walkRouteObjects(routes);
    expect(result).toEqual(['/']);
  });
});

describe('walkRouteObjects — HMR generation safety', () => {
  it('returns a fresh result each call (no stale cache)', () => {
    const routesV1: unknown[] = [{ path: '/', element: {} }];
    const routesV2: unknown[] = [
      { path: '/', element: {} },
      { path: '/menu', element: {} },
    ];
    expect(walkRouteObjects(routesV1)).toEqual(['/']);
    expect(walkRouteObjects(routesV2)).toEqual(['/', '/menu']);
  });
});

describe('loadRuntimeRoutePaths — content-keyed memoization', () => {
  const SOURCE_A = 'export const routes = [{ path: "/" }];';
  const SOURCE_B = 'export const routes = [{ path: "/" }, { path: "/menu" }];';

  beforeEach(async () => {
    importRoutesModuleMock.mockReset();
    const { __resetRuntimeRouteMemoForTests } = await import('../runtime-route-registry');
    __resetRuntimeRouteMemoForTests();
  });

  it('returns null and imports nothing for a null source', async () => {
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');
    await expect(loadRuntimeRoutePaths(null)).resolves.toBeNull();
    expect(importRoutesModuleMock).not.toHaveBeenCalled();
  });

  it('imports exactly once across N loads of identical content', async () => {
    importRoutesModuleMock.mockResolvedValue({ routes: [{ path: '/' }] });
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await loadRuntimeRoutePaths(SOURCE_A);
    await loadRuntimeRoutePaths(SOURCE_A);
    await loadRuntimeRoutePaths(SOURCE_A);

    expect(importRoutesModuleMock).toHaveBeenCalledTimes(1);
  });

  it('imports a second time when the content changes', async () => {
    importRoutesModuleMock.mockResolvedValueOnce({ routes: [{ path: '/' }] });
    importRoutesModuleMock.mockResolvedValueOnce({ routes: [{ path: '/' }, { path: '/menu' }] });
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await expect(loadRuntimeRoutePaths(SOURCE_A)).resolves.toEqual(['/']);
    await expect(loadRuntimeRoutePaths(SOURCE_B)).resolves.toEqual(['/', '/menu']);

    expect(importRoutesModuleMock).toHaveBeenCalledTimes(2);
  });

  it('reuses the earlier import when content changes then reverts (no third import)', async () => {
    importRoutesModuleMock.mockResolvedValueOnce({ routes: [{ path: '/' }] });
    importRoutesModuleMock.mockResolvedValueOnce({ routes: [{ path: '/' }, { path: '/menu' }] });
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await loadRuntimeRoutePaths(SOURCE_A);
    await loadRuntimeRoutePaths(SOURCE_B);
    await expect(loadRuntimeRoutePaths(SOURCE_A)).resolves.toEqual(['/']);

    expect(importRoutesModuleMock).toHaveBeenCalledTimes(2);
  });

  it('issues no independent fetch of routes.tsx text; it only consumes the source it was given', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    importRoutesModuleMock.mockResolvedValue({ routes: [{ path: '/' }] });
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await loadRuntimeRoutePaths(SOURCE_A);

    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('loadRuntimeRoutePaths — error paths', () => {
  const SOURCE_A = 'export const routes = [{ path: "/" }];';

  beforeEach(async () => {
    importRoutesModuleMock.mockReset();
    const { __resetRuntimeRouteMemoForTests } = await import('../runtime-route-registry');
    __resetRuntimeRouteMemoForTests();
  });

  it('yields null when the dynamic import rejects', async () => {
    importRoutesModuleMock.mockRejectedValue(new Error('module not found'));
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await expect(loadRuntimeRoutePaths(SOURCE_A)).resolves.toBeNull();
  });

  it('yields null when walkRouteObjects rejects the exported routes shape', async () => {
    importRoutesModuleMock.mockResolvedValue({ routes: 'not-an-array' });
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await expect(loadRuntimeRoutePaths(SOURCE_A)).resolves.toBeNull();
  });

  it('does not poison the memo: a later load of the same content can still succeed', async () => {
    importRoutesModuleMock.mockRejectedValueOnce(new Error('transient'));
    importRoutesModuleMock.mockResolvedValueOnce({ routes: [{ path: '/' }] });
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await expect(loadRuntimeRoutePaths(SOURCE_A)).resolves.toBeNull();
    await expect(loadRuntimeRoutePaths(SOURCE_A)).resolves.toEqual(['/']);
    expect(importRoutesModuleMock).toHaveBeenCalledTimes(2);
  });

  it('a failed load for one content key does not block a later different key from succeeding', async () => {
    const SOURCE_B = 'export const routes = [{ path: "/" }, { path: "/menu" }];';
    importRoutesModuleMock.mockRejectedValueOnce(new Error('transient'));
    importRoutesModuleMock.mockResolvedValueOnce({ routes: [{ path: '/' }, { path: '/menu' }] });
    const { loadRuntimeRoutePaths } = await import('../runtime-route-registry');

    await expect(loadRuntimeRoutePaths(SOURCE_A)).resolves.toBeNull();
    await expect(loadRuntimeRoutePaths(SOURCE_B)).resolves.toEqual(['/', '/menu']);
  });
});
