import { isBuildablePagePath } from '../../source-mapper/src/page-path';
import { matchesRoutePattern } from '../../source-mapper/src/route-pattern';

export { isBuildablePagePath };

const EXTERNAL_PREFIXES: readonly string[] = [
  'http://',
  'https://',
  '//',
  'mailto:',
  'tel:',
  'data:',
  'javascript:',
];

/** ASCII whitespace per the URL parser: tab, LF, FF, CR, space. */
const SURROUNDING_ASCII_WHITESPACE: RegExp = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;

/**
 * The URL parser drops ASCII whitespace around an href attribute, so ` /menu`,
 * `\t/menu`, and `/menu ` all name `/menu`. Every function here reads the
 * normalized value, which keeps the classification independent of whitespace
 * the browser never sees.
 */
export function normalizeHref(href: string): string {
  return href.replace(SURROUNDING_ASCII_WHITESPACE, '');
}

export interface HrefTarget {
  /** Path with query and fragment stripped. Empty when the href targets the current document. */
  path: string;
  /** Fragment without its leading `#`. Empty when the href carries no fragment. */
  fragment: string;
}

/** Reports whether the current document holds a scroll target for a fragment. */
export type AnchorResolver = (fragment: string) => boolean;
export type RouteMatcher = (path: string) => boolean | null;

export interface MountedRouteAuthority {
  kind: 'mounted';
  routeMatcher: RouteMatcher;
  routePathMatcher: RouteMatcher;
}

export interface LegacyRouteAuthority {
  kind: 'legacy';
  routePaths: readonly string[];
}

export type RouteAuthority = MountedRouteAuthority | LegacyRouteAuthority;

export interface UnbuiltLinkContext {
  routeAuthority: RouteAuthority | null;
  currentPathname: string;
  hasAnchor: AnchorResolver;
  inSiteNavigation: boolean;
}

/**
 * Fragments the HTML fragment-navigation rules already define, so they never
 * name a page: `#top` scrolls to the document top with or without a matching
 * element. Without this a footer "Back to top" link would offer to build `/top`.
 */
const RESERVED_FRAGMENTS: ReadonlySet<string> = new Set(['top']);

/** A scheme is case-insensitive, so `MailTo:` and `JavaScript:` are external too. */
export function isExternalHref(href: string): boolean {
  const normalized: string = normalizeHref(href).toLowerCase();
  return EXTERNAL_PREFIXES.some((prefix: string): boolean => normalized.startsWith(prefix));
}

export function isHashOnlyHref(href: string): boolean {
  const normalized: string = normalizeHref(href);
  return normalized.startsWith('#') || normalized.startsWith('/#');
}

export function routePathFor(href: string): string {
  const withoutHash: string = normalizeHref(href).split('#')[0].split('?')[0];
  return withoutHash === '' ? '/' : withoutHash;
}

/**
 * React Router resolves a relative target against the route the link sits on,
 * so the page it names cannot be derived from the href alone. `href=""` is not
 * relative in this sense: it means the current document, which is `/`.
 */
export function isRelativeHref(href: string): boolean {
  if (isExternalHref(href)) return false;
  return !routePathFor(href).startsWith('/');
}

export function isRegisteredRoutePath(path: string, routePaths: readonly string[]): boolean {
  return routePaths.some((pattern: string): boolean => matchesRoutePattern(path, pattern) !== false);
}

export function isUnbuiltHref(href: string, routePaths: readonly string[]): boolean {
  if (isExternalHref(href) || isHashOnlyHref(href) || isRelativeHref(href)) return false;
  const path: string = routePathFor(href);
  return isBuildablePagePath(path) && !isRegisteredRoutePath(path, routePaths);
}

function matchesRoute(
  path: string,
  context: UnbuiltLinkContext,
  routeRelative: boolean,
): boolean | null {
  const authority: RouteAuthority | null = context.routeAuthority;
  if (authority === null) return null;
  if (authority.kind === 'mounted') {
    return routeRelative
      ? authority.routePathMatcher(path)
      : authority.routeMatcher(path);
  }
  return isRegisteredRoutePath(path, authority.routePaths);
}

export function parseHrefTarget(href: string): HrefTarget {
  const [beforeHash, ...afterHash]: string[] = normalizeHref(href).split('#');
  return {
    path: beforeHash.split('?')[0],
    fragment: afterHash.join('#'),
  };
}

function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/**
 * A fragment only resolves against the document the href lands on. `#menu`
 * (empty path) and `/#menu` viewed from `/` are same-document; `/#menu` viewed
 * from `/about` is a cross-document scroll whose target can't be checked here.
 */
export function isSameDocumentTarget(target: HrefTarget, currentPathname: string): boolean {
  if (target.path === '') return true;
  return normalizePathname(target.path) === normalizePathname(currentPathname);
}

/**
 * The whole rule: the route path to offer building, or null to let the click
 * through. Three ways a link names a page that isn't built:
 *
 * 1. Its path isn't a registered route (`/menu`).
 * 2. It is a same-document fragment with no scroll target at all (a dead `#menu`).
 * 3. It is a fragment in the site's nav/header/footer, where a fragment stands
 *    in for a destination page even when a matching section exists, such as a
 *    "Menu" nav item pointing at the homepage's menu teaser. A root-document
 *    `/#menu` keeps that meaning from every page, so clicking it on `/craft`
 *    opens the build prompt instead of first navigating back to `/`.
 *
 * Case 3 is scoped to the nav chrome on purpose: the identical `#menu` inside
 * body copy is a scroll affordance and keeps scrolling. It is also scoped to
 * the root document: on `/plans`, a nav `#pricing` or `/plans#pricing` with a
 * live section scrolls, since only homepage sections tease other pages.
 */
export function unbuiltPathForHref(href: string, context: UnbuiltLinkContext): string | null {
  if (isExternalHref(href)) return null;
  if (!isHashOnlyHref(href) && !isRelativeHref(href)) {
    const routePath: string = routePathFor(href);
    if (!isBuildablePagePath(routePath)) return null;
    const isRegistered: boolean | null = matchesRoute(routePath, context, false);
    if (isRegistered === null) return null;
    if (!isRegistered) return routePath;
  }

  const target: HrefTarget = parseHrefTarget(href);
  if (target.fragment === '') return null;
  if (RESERVED_FRAGMENTS.has(target.fragment.toLowerCase())) return null;
  const isSameDocument: boolean = isSameDocumentTarget(target, context.currentPathname);
  const isRootNavigationFragment: boolean = context.inSiteNavigation && target.path === '/';
  if (!isSameDocument && !isRootNavigationFragment) return null;
  const isRootDocument: boolean = normalizePathname(context.currentPathname) === '/';
  const standsInForPage: boolean = context.inSiteNavigation && (isRootDocument || !isSameDocument);
  if (!standsInForPage && context.hasAnchor(target.fragment)) return null;
  const fragmentPath: string = `/${target.fragment}`;
  if (!isBuildablePagePath(fragmentPath)) return null;
  const fragmentIsRegistered: boolean | null = matchesRoute(fragmentPath, context, true);
  if (fragmentIsRegistered === null || fragmentIsRegistered) return null;
  return fragmentPath;
}
