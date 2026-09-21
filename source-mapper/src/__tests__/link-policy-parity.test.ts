import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isBuildablePagePath,
  isRegisteredRoutePath,
  isUnbuiltHref,
  unbuiltPathForHref,
  type RouteAuthority,
  type UnbuiltLinkContext,
} from '../../../dev-tools/src/unbuilt-link-rule';
import { loadRoutePaths, rewriteTargetFor } from '../link-rewrite.js';
import { isBuildablePagePath as sharedIsBuildablePagePath } from '../page-path.js';

/**
 * The link-policy rule is implemented twice inside this template: the
 * preview-time click intercept (dev-tools/src/unbuilt-link-rule.ts) and the
 * publish-time Babel rewrite (source-mapper/src/link-rewrite.ts). The decision
 * was to keep them separate, so this file is the only guard against them
 * drifting apart.
 *
 * Preview takes its registry from the mounted router, so the text parser that
 * turns src/routes.tsx into route paths exists only on the publish side. Parity
 * is asserted on the matcher, which classifies an href against a registry.
 *
 * The entry points do not share a signature: the rewrite answers with a
 * replacement string or null, the intercept with a boolean. Parity is asserted
 * on the predicate both encode — does this target name a page that is not a
 * registered route — never on identical return values. Cases where the two
 * differ by design are pinned separately below.
 */

const ROUTE_PATHS: readonly string[] = ['/', '/about', '/services', '/blog/:slug'];

/** The rewrite acts only on targets it considers unbuilt, so a replacement means "unbuilt". */
function publishTreatsAsUnbuilt(target: string, routePaths: readonly string[]): boolean {
  return rewriteTargetFor(target, routePaths) !== null;
}

/**
 * The rewrite keeps its segment matcher private and consults it per pattern.
 * For an absolute, extensionless, non-`/api/` path every earlier guard passes,
 * so a null result isolates the registry match through the public API.
 */
function publishTreatsPathAsRegistered(path: string, routePaths: readonly string[]): boolean {
  return rewriteTargetFor(path, routePaths) === null;
}

function navContext(routePaths: readonly string[]): UnbuiltLinkContext {
  const routeAuthority: RouteAuthority = { kind: 'legacy', routePaths };
  return {
    routeAuthority,
    currentPathname: '/',
    hasAnchor: (): boolean => false,
    inSiteNavigation: true,
  };
}

interface ParityCase {
  label: string;
  href: string;
  routePaths: readonly string[];
  unbuilt: boolean;
}

const PARITY_CASES: readonly ParityCase[] = [
  { label: 'external http', href: 'http://example.com/menu', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'external https', href: 'https://example.com/menu', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'uppercase scheme', href: 'HTTP://x', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'protocol-relative', href: '//cdn.example.com/menu', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'mailto', href: 'mailto:hello@example.com', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'tel', href: 'tel:+15555555555', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'data URI', href: 'data:text/plain;base64,aGk=', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'javascript scheme', href: 'javascript:alert(1)', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'bare fragment', href: '#menu', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'root-prefixed fragment', href: '/#menu', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'empty fragment', href: '#', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'registered static route', href: '/about', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'registered root', href: '/', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'empty href resolving to root', href: '', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'unregistered single segment', href: '/menu', routePaths: ROUTE_PATHS, unbuilt: true },
  { label: 'unregistered nested path', href: '/services/detailing', routePaths: ROUTE_PATHS, unbuilt: true },
  { label: 'leading space before an unregistered path', href: ' /menu', routePaths: ROUTE_PATHS, unbuilt: true },
  { label: 'trailing space after an unregistered path', href: '/menu ', routePaths: ROUTE_PATHS, unbuilt: true },
  { label: 'leading tab before an unregistered path', href: '\t/menu', routePaths: ROUTE_PATHS, unbuilt: true },
  { label: 'surrounding space around a registered path', href: ' /about ', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'path through a :param route', href: '/blog/my-post', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'trailing slash through a :param route', href: '/blog/my-post/', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'fewer segments than the :param route', href: '/blog', routePaths: ROUTE_PATHS, unbuilt: true },
  {
    label: 'more segments than the :param route',
    href: '/blog/my-post/comments',
    routePaths: ROUTE_PATHS,
    unbuilt: true,
  },
  { label: 'static segment differing from the :param route', href: '/news/my-post', routePaths: ROUTE_PATHS, unbuilt: true },
  { label: 'query suffix on a registered path', href: '/about?x=1', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'fragment suffix on a registered path', href: '/about#top', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'query suffix on an unregistered path', href: '/menu?ref=nav', routePaths: ROUTE_PATHS, unbuilt: true },
  { label: 'fragment suffix on an unregistered path', href: '/menu#top', routePaths: ROUTE_PATHS, unbuilt: true },
  {
    label: 'query and fragment suffix through a :param route',
    href: '/blog/my-post?x=1#top',
    routePaths: ROUTE_PATHS,
    unbuilt: false,
  },
  { label: 'bare relative segment', href: 'menu', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'explicitly relative path', href: './about', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'parent-relative path', href: '../', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'parent-relative path with a segment', href: '../menu', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'relative path with a query', href: 'menu?x=1', routePaths: ROUTE_PATHS, unbuilt: false },
  { label: 'relative path with a fragment', href: 'menu#deals', routePaths: ROUTE_PATHS, unbuilt: false },
  {
    label: 'relative path spelling a registered route',
    href: 'about',
    routePaths: ROUTE_PATHS,
    unbuilt: false,
  },
  { label: 'root against an empty registry', href: '/', routePaths: [], unbuilt: true },
  { label: 'any path against a root-only registry', href: '/anything', routePaths: ['/'], unbuilt: true },
];

/** Publish reads src/routes.tsx in production, so the fixture is that file, not a copy of it. */
const SHIPPED_ROUTES_PATH: string = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../src/routes.tsx',
);
const SHIPPED_ROUTES_SOURCE: string = readFileSync(SHIPPED_ROUTES_PATH, 'utf8');

const BACKTICK_ROUTES: string = "export const routes = [{ path: '/' }, { path: `/menu` }];\n";
const DOUBLE_QUOTED_ROUTES: string = 'export const routes = [{ path: "/" }, { path: "/menu" }];\n';
const PARAM_ROUTES: string = "export const routes = [{ path: '/' }, { path: '/blog/:slug' }];\n";
const CATCH_ALL_ONLY_ROUTES: string = "export const routes = [{ path: '*' }];\n";
const NESTED_CHILD_ROUTES: string = "export const routes = [{ path: '/', children: [{ path: 'about' }] }];\n";
const FILEPATH_KEY_ROUTES: string = "export const routes = [{ path: '/about', filepath: '/src/pages/About.tsx' }];\n";
const INTERPOLATED_ROUTES: string = "export const routes = [{ path: '/' }, { path: `/menu/${id}` }];\n";
const INTERPOLATED_ONLY_ROUTES: string = "export const routes = [{ path: `/menu/${id}` }, { path: '*' }];\n";

const UNDETERMINED = 'cannot determine' as const;
type NormalizedRegistry = readonly string[] | typeof UNDETERMINED;

/** Publish returns [] for "cannot determine" because its caller reads an empty registry as "disable the rewrite". */
function normalizeUndeterminedRegistry(paths: readonly string[] | null): NormalizedRegistry {
  return paths === null || paths.length === 0 ? UNDETERMINED : paths;
}

interface RegistryParityCase {
  label: string;
  source: string;
  registry: NormalizedRegistry;
}

const REGISTRY_PARITY_CASES: readonly RegistryParityCase[] = [
  { label: 'shipped template drops the catch-all', source: SHIPPED_ROUTES_SOURCE, registry: ['/'] },
  { label: 'backtick path literal', source: BACKTICK_ROUTES, registry: ['/', '/menu'] },
  { label: 'double-quoted path literal', source: DOUBLE_QUOTED_ROUTES, registry: ['/', '/menu'] },
  { label: 'dynamic :param pattern', source: PARAM_ROUTES, registry: ['/', '/blog/:slug'] },
  { label: 'catch-all as the only route', source: CATCH_ALL_ONLY_ROUTES, registry: UNDETERMINED },
  { label: 'nested relative child route', source: NESTED_CHILD_ROUTES, registry: ['/', '/about'] },
  { label: 'lowercase key ending in "path"', source: FILEPATH_KEY_ROUTES, registry: ['/about'] },
  {
    label: 'interpolated template literal beside a static route',
    source: INTERPOLATED_ROUTES,
    registry: UNDETERMINED,
  },
  {
    label: 'interpolated template literal as the only route',
    source: INTERPOLATED_ONLY_ROUTES,
    registry: UNDETERMINED,
  },
];

describe('link-policy: publish registry parser', () => {
  const appRoots: string[] = [];

  beforeEach(() => {
    vi.spyOn(process, 'emitWarning').mockImplementation((): void => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const root of appRoots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  /** loadRoutePaths caches per app root, so a shared directory would serve a stale registry. */
  function seedAppRoot(source: string): string {
    const root: string = mkdtempSync(join(tmpdir(), 'link-policy-parity-'));
    appRoots.push(root);
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'routes.tsx'), source, 'utf8');
    return root;
  }

  it.each(REGISTRY_PARITY_CASES)(
    '$label — publish collects $registry',
    ({ source, registry }: RegistryParityCase): void => {
      expect(normalizeUndeterminedRegistry(loadRoutePaths(seedAppRoot(source)))).toEqual(registry);
    },
  );
});

describe('link-policy parity: preview intercept vs publish rewrite', () => {
  it.each(PARITY_CASES)(
    '$label — both classify "$href" as unbuilt=$unbuilt',
    ({ href, routePaths, unbuilt }: ParityCase): void => {
      expect(isUnbuiltHref(href, routePaths)).toBe(unbuilt);
      expect(publishTreatsAsUnbuilt(href, routePaths)).toBe(unbuilt);
    },
  );
});

describe('link-policy parity: registry segment matching', () => {
  const DYNAMIC_ROUTE_PATHS: readonly string[] = ['/', '/blog/:slug'];

  it.each<[string, readonly string[], boolean]>([
    ['/blog/my-post', DYNAMIC_ROUTE_PATHS, true],
    ['/blog/my-post/', DYNAMIC_ROUTE_PATHS, true],
    ['/blog', DYNAMIC_ROUTE_PATHS, false],
    ['/blog/my-post/comments', DYNAMIC_ROUTE_PATHS, false],
    ['/news/my-post', DYNAMIC_ROUTE_PATHS, false],
    ['/', DYNAMIC_ROUTE_PATHS, true],
    ['/', ['/about'], false],
    ['/', [], false],
    ['/menu', [], false],
    ['/about', ROUTE_PATHS, true],
    ['/any/path', ['*'], true],
    ['/files/a/b', ['/files/*'], true],
    ['/files', ['/files/*'], true],
    ['/blog', ['/blog/:slug?'], true],
  ])('both treat "%s" as registered=%s', (path: string, routePaths: readonly string[], registered: boolean): void => {
    expect(isRegisteredRoutePath(path, routePaths)).toBe(registered);
    expect(publishTreatsPathAsRegistered(path, routePaths)).toBe(registered);
  });
});

/** One target per class the build-page grammar rejects. */
const NON_PAGE_TARGETS: readonly string[] = [
  '/menu.pdf',
  '/sitemap.xml',
  '/files/brochure.PDF',
  '/files.v1/menu',
  '/api/data',
  '/Our%20Menu',
  '/_menu',
  '/-menu',
  '/menu//details',
  '/menu/./details',
  '/café',
  `/${'a'.repeat(256)}`,
];

describe('link-policy parity: Builder build-page validation', () => {
  it.each(NON_PAGE_TARGETS)(
    'preview and publish both leave the non-page target %s alone',
    (target: string): void => {
      expect(rewriteTargetFor(target, ROUTE_PATHS)).toBeNull();
      expect(unbuiltPathForHref(target, navContext(ROUTE_PATHS))).toBeNull();
    },
  );

  it('treats the reserved API path /api/data as non-buildable', () => {
    expect(isBuildablePagePath('/api/data')).toBe(false);
  });

  it('preview re-exports the grammar the publish rewrite consumes', () => {
    expect(isBuildablePagePath).toBe(sharedIsBuildablePagePath);
  });
});

describe('link-policy asymmetry: the fragment rule exists only in the preview intercept', () => {
  it('publish leaves a nav fragment alone while the intercept offers the page it names', () => {
    expect(rewriteTargetFor('#menu', ROUTE_PATHS)).toBeNull();
    expect(unbuiltPathForHref('#menu', navContext(ROUTE_PATHS))).toBe('/menu');
  });

  it('publish leaves a root-prefixed nav fragment alone while the intercept offers the page it names', () => {
    expect(rewriteTargetFor('/#menu', ROUTE_PATHS)).toBeNull();
    expect(unbuiltPathForHref('/#menu', navContext(ROUTE_PATHS))).toBe('/menu');
  });
});

describe('reserved fragments (owned by the preview intercept)', () => {
  it.each(['#top', '/#top', '#TOP'])(
    'the intercept declines the reserved fragment %s',
    (href: string): void => {
      expect(unbuiltPathForHref(href, navContext(ROUTE_PATHS))).toBeNull();
    },
  );

  it('an unreserved fragment in the same context still resolves to a page', () => {
    expect(unbuiltPathForHref('#menu', navContext(ROUTE_PATHS))).toBe('/menu');
  });

  it('publish needs no reserved list because it never acts on a fragment-only target', () => {
    expect(rewriteTargetFor('#top', ROUTE_PATHS)).toBeNull();
    expect(rewriteTargetFor('/#top', ROUTE_PATHS)).toBeNull();
  });
});
