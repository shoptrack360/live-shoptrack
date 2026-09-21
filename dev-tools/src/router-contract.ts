/// <reference types="vite/client" />

import { createBrowserRouter, matchRoutes, type RouteObject } from 'react-router';

import { installLegacyRouteRegistryEligibilityResolver } from './legacy-route-registry-eligibility';
import { installPublishedLinkFallback } from './published-link-fallback';
import type { AiroBrowserRouter, AiroBrowserRouterOptions } from './router-contract-types';

export type { AiroBrowserRouter, AiroBrowserRouterOptions } from './router-contract-types';
export { AIRO_NOT_FOUND_ROUTE_ID } from './router-contract-types';

type BrowserRouter = ReturnType<typeof createBrowserRouter>;
type InvalidationListener = () => void;

export interface MountedRouteRegistry {
  matches(pathname: string): boolean | null;
  matchesRoutePath(pathname: string): boolean | null;
}

interface RouterContract {
  invalid: boolean;
  legacyFallbackAllowed: boolean;
  matchableRoutes: RouteObject[];
  publishedRegistry: MountedRouteRegistry | null;
  registry: MountedRouteRegistry;
  topology: string;
}

interface RouteTopology {
  caseSensitive: boolean | null;
  children: RouteTopology[] | null;
  id: string | null;
  index: boolean | null;
  path: string | null;
}

const contracts: WeakMap<BrowserRouter, RouterContract> = new WeakMap();
const mountedRouters: Map<BrowserRouter, number> = new Map();
const invalidationListeners: Set<InvalidationListener> = new Set();
const publishedFallbackState: { uninstall: (() => void) | null } = { uninstall: null };

function routeTopologyFor(routes: readonly RouteObject[]): RouteTopology[] {
  return routes.map(
    (route: RouteObject): RouteTopology => ({
      caseSensitive: route.caseSensitive ?? null,
      children: route.children ? routeTopologyFor(route.children) : null,
      id: route.id ?? null,
      index: route.index ?? null,
      path: route.path ?? null,
    }),
  );
}

function routeTopology(routes: readonly RouteObject[]): string {
  return JSON.stringify(routeTopologyFor(routes));
}

function isCatchAllRoute(route: RouteObject): boolean {
  return route.path === '*' || route.path === '/*';
}

function collectRoutes(routes: readonly RouteObject[]): RouteObject[] {
  return routes.flatMap((route: RouteObject): RouteObject[] => [
    route,
    ...(route.children ? collectRoutes(route.children) : []),
  ]);
}

function routesWithoutId(routes: readonly RouteObject[], excludedId: string | null): RouteObject[] {
  return routes.flatMap((route: RouteObject): RouteObject[] => {
    if (excludedId !== null && route.id === excludedId) return [];
    if (!route.children) return [route];
    return [{ ...route, children: routesWithoutId(route.children, excludedId) }];
  });
}

function routesWithoutCatchAll(routes: readonly RouteObject[]): RouteObject[] {
  return routes.flatMap((route: RouteObject): RouteObject[] => {
    if (isCatchAllRoute(route)) return [];
    if (!route.children) return [route];
    return [{ ...route, children: routesWithoutCatchAll(route.children) }];
  });
}

function allowsLegacyRouteFallback(
  routes: readonly RouteObject[],
  notFoundRouteId: string | null,
): boolean {
  if (notFoundRouteId === null) return false;

  const allRoutes: RouteObject[] = collectRoutes(routes);
  const catchAllRoutes: RouteObject[] = allRoutes.filter(isCatchAllRoute);
  const identifiedRoutes: RouteObject[] = allRoutes.filter(
    (route: RouteObject): boolean => route.id === notFoundRouteId,
  );
  return catchAllRoutes.length === 1 && identifiedRoutes.length === 0;
}

export function buildMatchableRoutes(
  routes: readonly RouteObject[],
  notFoundRouteId: string | null,
): RouteObject[] | null {
  const allRoutes: RouteObject[] = collectRoutes(routes);
  const catchAllRoutes: RouteObject[] = allRoutes.filter(isCatchAllRoute);

  if (notFoundRouteId === null) {
    return catchAllRoutes.length === 0 ? routesWithoutId(routes, null) : null;
  }

  const identifiedRoutes: RouteObject[] = allRoutes.filter(
    (route: RouteObject): boolean => route.id === notFoundRouteId,
  );
  if (
    identifiedRoutes.length !== 1 ||
    !isCatchAllRoute(identifiedRoutes[0]) ||
    catchAllRoutes.length !== 1
  ) {
    return null;
  }

  return routesWithoutId(routes, notFoundRouteId);
}

function markInvalid(contract: RouterContract): null {
  if (!contract.invalid || contract.legacyFallbackAllowed) {
    contract.invalid = true;
    contract.legacyFallbackAllowed = false;
    notifyRegistryInvalidated();
  }
  return null;
}

function createRouteRegistry(
  router: BrowserRouter,
  topology: string,
  matchableRoutes: RouteObject[],
  isAvailable: () => boolean,
  onInvalid: () => null,
): MountedRouteRegistry {
  function matches(pathname: string, basename: string): boolean | null {
    if (!isAvailable() || routeTopology(router.routes) !== topology) return onInvalid();
    return matchRoutes(matchableRoutes, pathname, basename) !== null;
  }

  return {
    matches(pathname: string): boolean | null {
      return matches(pathname, router.basename ?? '/');
    },
    matchesRoutePath(pathname: string): boolean | null {
      return matches(pathname, '/');
    },
  };
}

function currentPublishedRouteRegistry(): MountedRouteRegistry | null {
  if (mountedRouters.size !== 1) return null;

  const iterator: MapIterator<BrowserRouter> = mountedRouters.keys();
  const next: IteratorResult<BrowserRouter> = iterator.next();
  if (next.done) return null;

  const contract: RouterContract | undefined = contracts.get(next.value);
  if (!contract || routeTopology(next.value.routes) !== contract.topology) {
    return contract ? markInvalid(contract) : null;
  }
  return contract.publishedRegistry;
}

function currentMountedRouteRegistry(): MountedRouteRegistry | null {
  if (mountedRouters.size !== 1) return null;

  const iterator: MapIterator<BrowserRouter> = mountedRouters.keys();
  const next: IteratorResult<BrowserRouter> = iterator.next();
  if (next.done) return null;

  const contract: RouterContract | undefined = contracts.get(next.value);
  if (!contract || contract.invalid) return null;
  return contract.registry;
}

function currentLegacyRouteFallbackEligibility(): boolean {
  if (mountedRouters.size === 0) return true;
  if (mountedRouters.size !== 1) return false;

  const iterator: MapIterator<BrowserRouter> = mountedRouters.keys();
  const next: IteratorResult<BrowserRouter> = iterator.next();
  if (next.done) return false;

  const contract: RouterContract | undefined = contracts.get(next.value);
  if (contract && routeTopology(next.value.routes) !== contract.topology) return false;
  return contract?.invalid === true && contract.legacyFallbackAllowed;
}

function syncPublishedFallback(): void {
  publishedFallbackState.uninstall?.();
  publishedFallbackState.uninstall = null;
  if (!import.meta.env.PROD || typeof document === 'undefined') return;

  const registry: MountedRouteRegistry | null = currentPublishedRouteRegistry();
  if (registry !== null) {
    publishedFallbackState.uninstall = installPublishedLinkFallback(registry);
  }
}

function notifyRegistryInvalidated(): void {
  invalidationListeners.forEach((listener: InvalidationListener): void => listener());
  syncPublishedFallback();
}

installLegacyRouteRegistryEligibilityResolver(currentLegacyRouteFallbackEligibility);

export function createAiroBrowserRouter(
  routes: RouteObject[],
  options: AiroBrowserRouterOptions,
): AiroBrowserRouter {
  const { notFoundRouteId, patchRoutesOnNavigation, ...routerOptions } = options;
  if (patchRoutesOnNavigation !== undefined) {
    throw new Error('createAiroBrowserRouter does not support patchRoutesOnNavigation');
  }

  const router: BrowserRouter = createBrowserRouter(routes, routerOptions);
  const topology: string = routeTopology(router.routes);
  const matchableRoutes: RouteObject[] | null = buildMatchableRoutes(
    router.routes,
    notFoundRouteId,
  );
  const legacyFallbackAllowed: boolean =
    matchableRoutes === null && allowsLegacyRouteFallback(router.routes, notFoundRouteId);
  const publishedMatchableRoutes: RouteObject[] | null = matchableRoutes ?? (
    legacyFallbackAllowed ? routesWithoutCatchAll(router.routes) : null
  );
  const contract: RouterContract = {
    invalid: matchableRoutes === null,
    legacyFallbackAllowed,
    matchableRoutes: matchableRoutes ?? [],
    publishedRegistry: publishedMatchableRoutes === null
      ? null
      : createRouteRegistry(
        router,
        topology,
        publishedMatchableRoutes,
        (): boolean => !contract.invalid || contract.legacyFallbackAllowed,
        (): null => markInvalid(contract),
      ),
    registry: createRouteRegistry(
      router,
      topology,
      matchableRoutes ?? [],
      (): boolean => !contract.invalid,
      (): null => markInvalid(contract),
    ),
    topology,
  };

  contracts.set(router, contract);
  return router as AiroBrowserRouter;
}

export function registerMountedAiroRouter(router: AiroBrowserRouter): () => void {
  if (!contracts.has(router)) return (): void => {};

  mountedRouters.set(router, (mountedRouters.get(router) ?? 0) + 1);
  notifyRegistryInvalidated();
  return (): void => {
    const remainingMounts: number = (mountedRouters.get(router) ?? 1) - 1;
    if (remainingMounts === 0) mountedRouters.delete(router);
    else mountedRouters.set(router, remainingMounts);
    notifyRegistryInvalidated();
  };
}

export function getMountedRouteRegistry(): MountedRouteRegistry | null {
  return currentMountedRouteRegistry();
}

export function onMountedRouteRegistryInvalidated(listener: InvalidationListener): () => void {
  invalidationListeners.add(listener);
  return (): void => {
    invalidationListeners.delete(listener);
  };
}

export function __resetRouterContractForTests(): void {
  publishedFallbackState.uninstall?.();
  publishedFallbackState.uninstall = null;
  mountedRouters.clear();
  invalidationListeners.clear();
}
