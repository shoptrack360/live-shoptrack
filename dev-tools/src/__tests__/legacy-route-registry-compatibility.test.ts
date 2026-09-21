/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MountedRouteRegistry } from '../router-contract';

const {
  compatibilityState,
  loadRoutesSourceMock,
  loadRuntimeRoutePathsMock,
  mountedInvalidationListeners,
  mountedRegistryState,
  routesInvalidationListeners,
} = vi.hoisted(() => ({
  compatibilityState: { allowed: true },
  loadRoutesSourceMock: vi.fn(),
  loadRuntimeRoutePathsMock: vi.fn(),
  mountedInvalidationListeners: new Set<() => void>(),
  mountedRegistryState: { registry: null as MountedRouteRegistry | null },
  routesInvalidationListeners: new Set<() => void>(),
}));

vi.mock('../router-contract', () => ({
  getMountedRouteRegistry: (): MountedRouteRegistry | null => mountedRegistryState.registry,
  onMountedRouteRegistryInvalidated: (listener: () => void): (() => void) => {
    mountedInvalidationListeners.add(listener);
    return (): void => {
      mountedInvalidationListeners.delete(listener);
    };
  },
}));

vi.mock('../legacy-route-registry-eligibility', () => ({
  canUseLegacyRouteRegistry: (): boolean => compatibilityState.allowed,
}));

vi.mock('../routes-source', () => ({
  loadRoutesSource: loadRoutesSourceMock,
  onRoutesSourceInvalidated: (listener: () => void): (() => void) => {
    routesInvalidationListeners.add(listener);
    return (): void => {
      routesInvalidationListeners.delete(listener);
    };
  },
}));

vi.mock('../runtime-route-registry', () => ({
  loadRuntimeRoutePaths: loadRuntimeRoutePathsMock,
}));

async function flushMicrotasks(): Promise<void> {
  for (let tick: number = 0; tick < 5; tick += 1) {
    await Promise.resolve();
  }
}

function stubFramedByBuilder(): void {
  Object.defineProperty(window, 'parent', {
    configurable: true,
    value: { postMessage: vi.fn() } as unknown as typeof window,
  });
}

function routeRegistryFor(paths: readonly string[]): MountedRouteRegistry {
  const matches = (path: string): boolean => paths.includes(path);
  return { matches, matchesRoutePath: matches };
}

describe('legacy route registry compatibility', (): void => {
  let unregister: (() => void) | null = null;

  beforeEach((): void => {
    stubFramedByBuilder();
    compatibilityState.allowed = true;
    mountedRegistryState.registry = null;
    loadRoutesSourceMock.mockResolvedValue('routes-source');
    loadRuntimeRoutePathsMock.mockResolvedValue(['/', '/menu', '/story']);
  });

  afterEach((): void => {
    unregister?.();
    unregister = null;
    document.body.innerHTML = '';
    mountedInvalidationListeners.clear();
    routesInvalidationListeners.clear();
    vi.clearAllMocks();
  });

  it('offers an unbuilt nav fragment when App.tsx has no mounted Airo router', async (): Promise<void> => {
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<nav><a href="#visit">Visit us</a></nav><section id="visit"></section>';
    const dispatchListener: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    document.querySelector('a')?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(dispatchListener).toHaveBeenCalledTimes(1);
    expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail.path)
      .toBe('/visit');
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('does not guess routes when the mounted router topology is not legacy-compatible', async (): Promise<void> => {
    compatibilityState.allowed = false;
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<nav><a href="/visit">Visit us</a></nav>';
    const dispatchListener: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    document.querySelector('a')?.dispatchEvent(event);

    expect(loadRoutesSourceMock).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('does not intercept when legacy route discovery is unavailable', async (): Promise<void> => {
    loadRuntimeRoutePathsMock.mockResolvedValue(null);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<nav><a href="/visit">Visit us</a></nav>';
    const dispatchListener: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);
    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    document.querySelector('a')?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('does not let a stale legacy load replace a newly mounted registry', async (): Promise<void> => {
    let resolveRoutePaths: (paths: string[] | null) => void = (): void => {};
    loadRuntimeRoutePathsMock.mockReturnValue(
      new Promise<string[] | null>((resolve: (paths: string[] | null) => void): void => {
        resolveRoutePaths = resolve;
      }),
    );
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    mountedRegistryState.registry = routeRegistryFor(['/', '/visit']);
    mountedInvalidationListeners.forEach((listener: () => void): void => listener());
    resolveRoutePaths(['/']);
    await flushMicrotasks();

    document.body.innerHTML = '<nav><a href="/visit">Visit us</a></nav>';
    const dispatchListener: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);
    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    document.querySelector('a')?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });
});
