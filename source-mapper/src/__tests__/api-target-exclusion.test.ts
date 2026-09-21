import { describe, expect, it } from 'vitest';

import { publishedHrefFor } from '../../../dev-tools/src/published-link-fallback';
import type { MountedRouteRegistry } from '../../../dev-tools/src/router-contract';
import { unbuiltPathForHref, type UnbuiltLinkContext } from '../../../dev-tools/src/unbuilt-link-rule';
import { rewriteTargetFor } from '../link-rewrite';
import { isBuildablePagePath } from '../page-path';

const ROUTE_PATHS: readonly string[] = ['/'];
const matches: (path: string) => boolean = (path: string): boolean => ROUTE_PATHS.includes(path);
const REGISTRY: MountedRouteRegistry = { matches, matchesRoutePath: matches };
const CONTEXT: UnbuiltLinkContext = {
  routeAuthority: { kind: 'mounted', routeMatcher: matches, routePathMatcher: matches },
  currentPathname: '/',
  hasAnchor: (): boolean => false,
  inSiteNavigation: true,
};

describe('API target exclusion', (): void => {
  it.each(['/api', '/api/', '/api/users'])('does not classify %s as a buildable page', (path: string): void => {
    expect(isBuildablePagePath(path)).toBe(false);
  });

  it.each([
    '/api',
    '/api/',
    '/api/users',
    '/api?format=json',
    '/api#status',
    '/api/?format=json#status',
    ' /api ',
  ])('preserves endpoint navigation for %s in preview and publish', (href: string): void => {
    expect.soft(unbuiltPathForHref(href, CONTEXT)).toBeNull();
    expect.soft(rewriteTargetFor(href, ROUTE_PATHS)).toBeNull();
    expect.soft(publishedHrefFor(href, REGISTRY)).toBeNull();
  });

  it.each(['/apiary', '/api-docs', '/api_v2'])('keeps the page %s eligible for building and fallback', (path: string): void => {
    expect(isBuildablePagePath(path)).toBe(true);
    expect(unbuiltPathForHref(path, CONTEXT)).toBe(path);
    expect(rewriteTargetFor(path, ROUTE_PATHS)).not.toBeNull();
    expect(publishedHrefFor(path, REGISTRY)).toBe(`/#${path.slice(1)}`);
  });
});
