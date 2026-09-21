/**
 * @vitest-environment jsdom
 */
import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { RouteObject } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiroRouterProvider } from '../AiroRouterProvider';
import {
  __resetRouterContractForTests,
  createAiroBrowserRouter,
  type AiroBrowserRouter,
} from '../router-contract';

const routers: AiroBrowserRouter[] = [];

function page(name: string): ReactElement {
  return <div>{name}</div>;
}

beforeEach((): void => {
  vi.stubEnv('PROD', true);
  window.history.replaceState(null, '', '/');
});

afterEach((): void => {
  cleanup();
  routers.splice(0).forEach((router: AiroBrowserRouter): void => router.dispose());
  __resetRouterContractForTests();
  vi.unstubAllEnvs();
  document.body.innerHTML = '';
});

describe('published router-contract compatibility', (): void => {
  it('uses the mounted legacy route tree when its sole catch-all lacks the new identity', (): void => {
    const hoursLink: HTMLAnchorElement = document.createElement('a');
    hoursLink.id = 'hours';
    hoursLink.href = '/hours';
    hoursLink.textContent = 'Hours';
    document.body.appendChild(hoursLink);

    const menuLink: HTMLAnchorElement = document.createElement('a');
    menuLink.id = 'menu';
    menuLink.href = '/menu';
    menuLink.textContent = 'Menu';
    document.body.appendChild(menuLink);
    const routes: RouteObject[] = [
      { path: '/', element: page('home') },
      { path: '/hours', element: page('hours') },
      { path: '*', element: page('not found') },
    ];
    const router: AiroBrowserRouter = createAiroBrowserRouter(routes, {
      notFoundRouteId: 'airo-not-found',
    });
    routers.push(router);

    render(<AiroRouterProvider router={router} />);

    expect(document.querySelector<HTMLAnchorElement>('#hours')?.getAttribute('href')).toBe('/hours');
    expect(document.querySelector<HTMLAnchorElement>('#menu')?.getAttribute('href')).toBe('/#menu');
  });

  it('fails closed when more than one unlabelled catch-all makes the legacy topology ambiguous', (): void => {
    const menuLink: HTMLAnchorElement = document.createElement('a');
    menuLink.id = 'menu';
    menuLink.href = '/menu';
    menuLink.textContent = 'Menu';
    document.body.appendChild(menuLink);
    const routes: RouteObject[] = [
      { path: '/', element: page('home') },
      { path: '*', element: page('not found') },
      { path: '/*', element: page('second not found') },
    ];
    const router: AiroBrowserRouter = createAiroBrowserRouter(routes, {
      notFoundRouteId: 'airo-not-found',
    });
    routers.push(router);

    render(<AiroRouterProvider router={router} />);

    expect(document.querySelector<HTMLAnchorElement>('#menu')?.getAttribute('href')).toBe('/menu');
  });
});
