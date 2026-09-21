/**
 * @vitest-environment jsdom
 */
import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { type RouteObject } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { AiroRouterProvider } from '../AiroRouterProvider';
import { canUseLegacyRouteRegistry } from '../legacy-route-registry-eligibility';
import {
  __resetRouterContractForTests,
  createAiroBrowserRouter,
  type AiroBrowserRouter,
} from '../router-contract';

const routers: AiroBrowserRouter[] = [];

function page(name: string): ReactElement {
  return <div>{name}</div>;
}

function mountRouter(routes: RouteObject[]): AiroBrowserRouter {
  const router: AiroBrowserRouter = createAiroBrowserRouter(routes, {
    notFoundRouteId: 'airo-not-found',
  });
  routers.push(router);
  render(<AiroRouterProvider router={router} />);
  return router;
}

afterEach((): void => {
  cleanup();
  routers.splice(0).forEach((router: AiroBrowserRouter): void => router.dispose());
  __resetRouterContractForTests();
});

describe('legacy route registry eligibility', (): void => {
  it('allows fallback when App.tsx has not mounted an Airo router', (): void => {
    expect(canUseLegacyRouteRegistry()).toBe(true);
  });

  it('allows fallback for the old routes.tsx shape with one unlabelled catch-all', (): void => {
    mountRouter([
      { path: '/', element: page('home') },
      { path: '*', element: page('not found') },
    ]);

    expect(canUseLegacyRouteRegistry()).toBe(true);
  });

  it('fails closed for multiple catch-alls', (): void => {
    mountRouter([
      { path: '/', element: page('home') },
      { path: '*', element: page('not found') },
      { path: '/*', element: page('second not found') },
    ]);

    expect(canUseLegacyRouteRegistry()).toBe(false);
  });

  it('fails closed when more than one Airo router is mounted', (): void => {
    const routes: RouteObject[] = [
      { path: '/', element: page('home') },
      { id: 'airo-not-found', path: '*', element: page('not found') },
    ];
    mountRouter(routes);
    mountRouter(routes);

    expect(canUseLegacyRouteRegistry()).toBe(false);
  });

  it('fails closed when a null not-found identity leaves a catch-all ambiguous', (): void => {
    const router: AiroBrowserRouter = createAiroBrowserRouter(
      [
        { path: '/', element: page('home') },
        { path: '*', element: page('not found') },
      ],
      { notFoundRouteId: null },
    );
    routers.push(router);
    render(<AiroRouterProvider router={router} />);

    expect(canUseLegacyRouteRegistry()).toBe(false);
  });

  it('fails closed when the expected not-found id belongs to a non-catch-all route', (): void => {
    mountRouter([
      { id: 'airo-not-found', path: '/wrong', element: page('wrong') },
      { path: '*', element: page('not found') },
    ]);

    expect(canUseLegacyRouteRegistry()).toBe(false);
  });

  it('fails closed after an eligible legacy router mutates its topology', (): void => {
    const router: AiroBrowserRouter = mountRouter([
      { path: '/', element: page('home') },
      { path: '*', element: page('not found') },
    ]);
    expect(canUseLegacyRouteRegistry()).toBe(true);

    router.patchRoutes(null, [{ path: '/late', element: page('late') }]);

    expect(canUseLegacyRouteRegistry()).toBe(false);
  });
});
