import { createBrowserRouter, type DOMRouterOpts } from 'react-router';

type BrowserRouter = ReturnType<typeof createBrowserRouter>;
declare const airoRouterBrand: unique symbol;

export type AiroBrowserRouter = BrowserRouter & {
  readonly [airoRouterBrand]: true;
};

export interface AiroBrowserRouterOptions extends Omit<DOMRouterOpts, 'patchRoutesOnNavigation'> {
  notFoundRouteId: string | null;
  patchRoutesOnNavigation?: never;
}

export const AIRO_NOT_FOUND_ROUTE_ID = 'airo-not-found' as const;
