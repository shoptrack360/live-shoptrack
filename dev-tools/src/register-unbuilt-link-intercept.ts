import { loadRuntimeRoutePaths } from './runtime-route-registry';
import { canUseLegacyRouteRegistry } from './legacy-route-registry-eligibility';
import * as routerContract from './router-contract';
import type { MountedRouteRegistry } from './router-contract';
import { loadRoutesSource, onRoutesSourceInvalidated } from './routes-source';
import {
  isSameDocumentTarget,
  parseHrefTarget,
  unbuiltPathForHref,
  type HrefTarget,
  type RouteAuthority,
} from './unbuilt-link-rule';
import type { UnbuiltPageClickDetail } from './unbuilt-page-click-detail';
import {
  createFeaturePromptHost,
  featureRouteKey,
  loadFeaturePrompts,
  type FeaturePrompt,
  type FeaturePromptHost,
} from './feature-prompt-links';
import {
  hasManagedDocMarkup,
  isInsideNavSurface,
  isInsideSiteNavigation,
  isManagedPath,
} from './utils/element-detection';
import { extractDevContext } from './utils/element-helpers';
import type { BusDevContext } from './utils/eventBus';
import { isFramedByBuilder } from './utils/postMessage';

const NOOP_CLEANUP = (): void => {};

interface RouteRegistry {
  current(): RouteAuthority | null;
  dispose(): void;
}

function createRouteRegistry(onChange: (authority: RouteAuthority | null) => void): RouteRegistry {
  const state: { authority: RouteAuthority | null; generation: number } = {
    authority: null,
    generation: 0,
  };

  function refresh(): void {
    state.generation += 1;
    const capturedGeneration: number = state.generation;
    const mountedRegistry: MountedRouteRegistry | null = routerContract.getMountedRouteRegistry();
    if (mountedRegistry !== null) {
      state.authority = {
        kind: 'mounted',
        routeMatcher: mountedRegistry.matches,
        routePathMatcher: mountedRegistry.matchesRoutePath,
      };
      onChange(state.authority);
      return;
    }

    state.authority = null;
    onChange(state.authority);
    if (!canUseLegacyRouteRegistry()) return;

    void loadRoutesSource()
      .then((source: string | null): Promise<string[] | null> => loadRuntimeRoutePaths(source))
      .then((routePaths: string[] | null): void => {
        if (capturedGeneration !== state.generation) return;
        if (routePaths === null || routePaths.length === 0) return;

        const latestMountedRegistry: MountedRouteRegistry | null =
          routerContract.getMountedRouteRegistry();
        if (latestMountedRegistry !== null) {
          state.authority = {
            kind: 'mounted',
            routeMatcher: latestMountedRegistry.matches,
            routePathMatcher: latestMountedRegistry.matchesRoutePath,
          };
          onChange(state.authority);
          return;
        }
        if (!canUseLegacyRouteRegistry()) return;

        state.authority = { kind: 'legacy', routePaths };
        onChange(state.authority);
      });
  }

  const unsubscribeMountedRegistry: () => void =
    routerContract.onMountedRouteRegistryInvalidated(refresh);
  const unsubscribeRoutesSource: () => void = onRoutesSourceInvalidated(refresh);

  function current(): RouteAuthority | null {
    return state.authority;
  }

  function dispose(): void {
    state.generation += 1;
    state.authority = null;
    unsubscribeMountedRegistry();
    unsubscribeRoutesSource();
  }

  refresh();

  return { current, dispose };
}

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

function opensInCurrentContext(anchor: HTMLAnchorElement): boolean {
  const target: string = anchor.target.toLowerCase();
  return target === '' || target === '_self';
}

function resolveAnchor(target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLAnchorElement>('a[href]');
}

function decodeFragment(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

// A fragment resolves against an `id` or a legacy `<a name>`.
function hasScrollTarget(fragment: string): boolean {
  const id: string = decodeFragment(fragment);
  return document.getElementById(id) !== null || document.getElementsByName(id).length > 0;
}

/** The feature routes that are still unbuilt, so their links get the icon. */
function unbuiltFeatureRoutes(
  features: ReadonlyMap<string, FeaturePrompt>,
  authority: RouteAuthority | null,
): string[] {
  if (authority === null) return [];
  return [...features.keys()].filter((route: string): boolean =>
    unbuiltPathForHref(route, {
      routeAuthority: authority,
      currentPathname: window.location.pathname,
      hasAnchor: (): boolean => false,
      inSiteNavigation: false,
    }) !== null);
}

/**
 * Builder preview only. A click on a link to a page that is not built yet
 * offers to build it. When `docs/feature-prompts.json` names that route, the
 * click shows the feature's prompt instead, and every link to the route is
 * marked with a small icon.
 */
export function registerUnbuiltLinkInterceptListener(): () => void {
  if (!isFramedByBuilder()) return NOOP_CLEANUP;

  const host: FeaturePromptHost = createFeaturePromptHost();
  const features: {
    current: ReadonlyMap<string, FeaturePrompt>;
    authority: RouteAuthority | null;
    generation: number;
  } = { current: new Map(), authority: null, generation: 0 };
  const refreshBadges = (): void => {
    host.setBadgedRoutes(unbuiltFeatureRoutes(features.current, features.authority));
  };
  // The planner can rewrite the features file at any time, so each route
  // refresh reads it again.
  const reloadFeatures = (): void => {
    features.generation += 1;
    const capturedGeneration: number = features.generation;
    void loadFeaturePrompts().then((loaded: Map<string, FeaturePrompt>): void => {
      if (capturedGeneration !== features.generation) return;
      features.current = loaded;
      refreshBadges();
    });
  };
  const registry: RouteRegistry = createRouteRegistry((authority: RouteAuthority | null): void => {
    features.authority = authority;
    refreshBadges();
    reloadFeatures();
  });

  const handleClick = (event: MouseEvent): void => {
    if (event.button !== 0 || isModifiedClick(event)) return;

    const anchor: HTMLAnchorElement | null = resolveAnchor(event.target);
    if (!anchor) return;
    if (!opensInCurrentContext(anchor)) return;

    // Edit mode owns the click on a body link when the inline editor is
    // mounted: the editor changes the words, and the href stays put. The
    // editor is not mounted on a managed privacy or terms page
    // (DevelopmentMode passes isEditModeActive && !isManagedDoc), so that
    // click still offers to build a missing page. A nav link is not
    // text-editable either, so an unbuilt nav destination still offers to
    // build the page.
    const editorOwnsClick: boolean =
      window.__airoEditModeActive === true &&
      !isInsideNavSurface(anchor) &&
      !(isManagedPath() && hasManagedDocMarkup());
    if (editorOwnsClick) return;

    const routeAuthority: RouteAuthority | null = registry.current();
    if (routeAuthority === null) return;
    if (routeAuthority.kind === 'legacy' && !canUseLegacyRouteRegistry()) return;

    const href: string | null = anchor.getAttribute('href');
    if (href === null) return;

    const path: string | null = unbuiltPathForHref(href, {
      routeAuthority,
      currentPathname: window.location.pathname,
      hasAnchor: hasScrollTarget,
      inSiteNavigation: isInsideSiteNavigation(anchor),
    });
    if (path === null) return;

    // Dismissing the dialog falls back to the scroll the href itself names.
    const target: HrefTarget = parseHrefTarget(href);
    const fragment: string = decodeFragment(target.fragment);
    const scrollToId: string | undefined =
      fragment !== '' && isSameDocumentTarget(target, window.location.pathname) && hasScrollTarget(fragment)
        ? fragment
        : undefined;

    event.preventDefault();
    // stopPropagation needed: react-router <Link> ignores defaultPrevented
    event.stopPropagation();

    const feature: FeaturePrompt | undefined = features.current.get(featureRouteKey(path));
    if (feature !== undefined) {
      host.open(feature);
      return;
    }

    const sourceDevContext: BusDevContext | undefined = extractDevContext(anchor);

    const detail: UnbuiltPageClickDetail = {
      path,
      scrollToId,
      sourceHref: href,
      ...(sourceDevContext !== undefined ? { sourceDevContext } : {}),
    };

    window.dispatchEvent(
      new CustomEvent<UnbuiltPageClickDetail>('unbuilt-page-click', { detail }),
    );
  };

  document.addEventListener('click', handleClick, true);

  return (): void => {
    features.generation += 1;
    registry.dispose();
    host.dispose();
    document.removeEventListener('click', handleClick, true);
  };
}
