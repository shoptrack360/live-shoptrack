/**
 * @vitest-environment jsdom
 */
import { act, cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiroRouterProvider } from '../AiroRouterProvider';
import { registerUnbuiltLinkInterceptListener } from '../register-unbuilt-link-intercept';
import {
  __resetRouterContractForTests,
  createAiroBrowserRouter,
  getMountedRouteRegistry,
  type AiroBrowserRouter,
  type MountedRouteRegistry,
} from '../router-contract';

const routers: Array<ReturnType<typeof createBrowserRouter>> = [];

function page(name: string): ReactElement {
  return <div>{name}</div>;
}

function track<T extends ReturnType<typeof createBrowserRouter>>(router: T): T {
  routers.push(router);
  return router;
}

function fixtureRouter(routes: RouteObject[]): AiroBrowserRouter {
  return track(createAiroBrowserRouter(routes, { notFoundRouteId: 'airo-not-found' }));
}

function mountedRegistry(): MountedRouteRegistry {
  const registry: MountedRouteRegistry | null = getMountedRouteRegistry();
  expect(registry).not.toBeNull();
  return registry as MountedRouteRegistry;
}

beforeEach((): void => {
  window.history.replaceState(null, '', '/');
});

afterEach((): void => {
  cleanup();
  routers.splice(0).forEach((router: ReturnType<typeof createBrowserRouter>): void => router.dispose());
  __resetRouterContractForTests();
  Object.defineProperty(window, 'parent', { configurable: true, value: window });
});

describe('mounted router authority', (): void => {
  it('matches the actual mounted tree regardless of collection names', (): void => {
    const computedPath: string = `/${'computed'}`;
    const baseRoute: RouteObject = { path: '/spread-base', element: page('spread base') };
    const routeOverride: RouteObject = {
      path: '/spread-result',
      element: page('spread result'),
    };
    const routes: RouteObject[] = [
      {
        path: '/',
        element: page('home'),
        handle: { path: '/handle-ghost' },
      },
      { path: computedPath, element: page('computed') },
      { ...baseRoute, ...routeOverride },
      { id: 'airo-not-found', path: '*', element: page('not found') },
    ];
    const protectedPages: RouteObject[] = [
      {
        element: page('admin layout'),
        children: [{ path: '/admin/bookings/:id', element: page('booking') }],
      },
    ];
    const unusedRoutes: RouteObject[] = [{ path: '/legacy', element: page('legacy') }];
    expect(unusedRoutes).toHaveLength(1);

    const router: AiroBrowserRouter = fixtureRouter([
      { element: page('root'), children: routes },
      ...protectedPages,
    ]);
    render(<AiroRouterProvider router={router} />);
    const registry: MountedRouteRegistry = mountedRegistry();

    expect(registry.matches('/')).toBe(true);
    expect(registry.matches('/computed')).toBe(true);
    expect(registry.matches('/spread-result')).toBe(true);
    expect(registry.matches('/spread-base')).toBe(false);
    expect(registry.matches('/admin/bookings/42')).toBe(true);
    expect(registry.matches('/legacy')).toBe(false);
    expect(registry.matches('/handle-ghost')).toBe(false);
    expect(registry.matches('/missing')).toBe(false);
  });

  it('ignores contracted routers that are not mounted', (): void => {
    fixtureRouter([
      { path: '/', element: page('home') },
      { id: 'airo-not-found', path: '*', element: page('not found') },
    ]);

    expect(getMountedRouteRegistry()).toBeNull();
  });

  it('ignores a legacy router mounted without the contract', (): void => {
    const router: ReturnType<typeof createBrowserRouter> = track(
      createBrowserRouter([{ path: '/', element: page('home') }]),
    );
    render(<RouterProvider router={router} />);

    expect(getMountedRouteRegistry()).toBeNull();
  });

  it('fails closed when more than one contracted router is mounted', (): void => {
    const routes: RouteObject[] = [
      { path: '/', element: page('home') },
      { id: 'airo-not-found', path: '*', element: page('not found') },
    ];
    const first: AiroBrowserRouter = fixtureRouter(routes);
    const second: AiroBrowserRouter = fixtureRouter(routes);

    render(
      <>
        <AiroRouterProvider router={first} />
        <AiroRouterProvider router={second} />
      </>,
    );

    expect(getMountedRouteRegistry()).toBeNull();
  });

  it('fails closed when the configured not-found identity is ambiguous', (): void => {
    const router: AiroBrowserRouter = fixtureRouter([
      { path: '/', element: page('home') },
      { path: '*', element: page('not found') },
    ]);
    render(<AiroRouterProvider router={router} />);

    expect(getMountedRouteRegistry()).toBeNull();
  });

  it('invalidates the registry if route topology changes after creation', (): void => {
    const router: AiroBrowserRouter = fixtureRouter([
      { path: '/', element: page('home') },
      { id: 'airo-not-found', path: '*', element: page('not found') },
    ]);
    render(<AiroRouterProvider router={router} />);
    const registry: MountedRouteRegistry = mountedRegistry();

    act((): void => {
      router.patchRoutes(null, [{ path: '/late', element: page('late') }]);
    });

    expect(registry.matches('/late')).toBeNull();
    expect(getMountedRouteRegistry()).toBeNull();
  });

  it('uses the mounted tree for preview interception', (): void => {
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: vi.fn() } as unknown as typeof window,
    });
    const routes: RouteObject[] = [
      { path: '/', element: page('home') },
      { id: 'airo-not-found', path: '*', element: page('not found') },
    ];
    const protectedPages: RouteObject[] = [{ path: '/admin/bookings', element: page('bookings') }];
    const router: AiroBrowserRouter = fixtureRouter([...routes, ...protectedPages]);
    render(<AiroRouterProvider router={router} />);
    const unregister: () => void = registerUnbuiltLinkInterceptListener();
    const dispatchListener: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);
    const adminAnchor: HTMLAnchorElement = document.createElement('a');
    adminAnchor.id = 'admin';
    adminAnchor.href = '/admin/bookings';
    adminAnchor.textContent = 'Admin';
    document.body.appendChild(adminAnchor);

    const menuAnchor: HTMLAnchorElement = document.createElement('a');
    menuAnchor.id = 'menu';
    menuAnchor.href = '/menu';
    menuAnchor.textContent = 'Menu';
    document.body.appendChild(menuAnchor);
    adminAnchor.addEventListener('click', (event: MouseEvent): void => event.preventDefault());

    const adminClick: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    adminAnchor.dispatchEvent(adminClick);
    expect(dispatchListener).not.toHaveBeenCalled();

    const menuClick: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    document.querySelector('#menu')?.dispatchEvent(menuClick);

    expect(menuClick.defaultPrevented).toBe(true);
    expect(dispatchListener).toHaveBeenCalledTimes(1);
    unregister();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });
});
