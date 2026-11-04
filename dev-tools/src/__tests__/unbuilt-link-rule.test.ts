import { describe, expect, it } from 'vitest';
import {
  isBuildablePagePath,
  isExternalHref,
  isHashOnlyHref,
  isRegisteredRoutePath,
  isRelativeHref,
  isSameDocumentTarget,
  isUnbuiltHref,
  normalizeHref,
  parseHrefTarget,
  routePathFor,
  unbuiltPathForHref,
  type HrefTarget,
  type RouteAuthority,
} from '../unbuilt-link-rule';

const ROUTE_PATHS: string[] = ['/', '/about', '/services'];

function legacyAuthority(paths: readonly string[]): RouteAuthority {
  return { kind: 'legacy', routePaths: paths };
}

/** Spellings of `/menu` a browser's URL parser collapses to the same target. */
const PADDED_MENU_HREFS: readonly string[] = [
  ' /menu',
  '\t/menu',
  '\n/menu',
  '\r/menu',
  '\f/menu',
  '/menu ',
  '/menu\t',
  ' \t/menu \n',
];

describe('isExternalHref', () => {
  it.each([
    ['https://example.com', true],
    ['http://example.com', true],
    ['//cdn.example.com/asset.js', true],
    ['mailto:hello@example.com', true],
    ['tel:+15555555555', true],
    ['data:text/plain;base64,aGk=', true],
    ['javascript:alert(1)', true],
    ['HTTP://example.com', true],
    ['HTTPS://EVIL.com/menu', true],
    ['MailTo:hello@example.com', true],
    ['JavaScript:alert(1)', true],
    ['TEL:+15555555555', true],
    [' https://example.com', true],
    ['mailto:hello@example.com ', true],
    ['/menu', false],
    ['#visit', false],
    ['/javascript:menu', false],
  ])('classifies %s as external=%s', (href, expected) => {
    expect(isExternalHref(href)).toBe(expected);
  });
});

describe('scheme URLs are declined for being external, not for lacking a leading slash', () => {
  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'HTTP://x',
    'HTTPS://EVIL.com/menu',
    'MailTo:hello@example.com',
  ])('declines %s', (href) => {
    expect(isExternalHref(href)).toBe(true);
    expect(isRelativeHref(href)).toBe(false);
    expect(isUnbuiltHref(href, ROUTE_PATHS)).toBe(false);
  });
});

describe('normalizeHref', () => {
  it.each([
    [' /menu', '/menu'],
    ['\t/menu', '/menu'],
    ['/menu ', '/menu'],
    ['\n\r\f /menu \t\n', '/menu'],
    ['   ', ''],
    ['', ''],
    ['/menu', '/menu'],
    ['/my menu', '/my menu'],
  ])('normalizes %s to %s', (href, expected) => {
    expect(normalizeHref(href)).toBe(expected);
  });

  it('leaves a non-breaking space alone: the URL parser keeps it inside the path', () => {
    expect(normalizeHref('\u00a0/menu')).toBe('\u00a0/menu');
  });

  it('is idempotent', () => {
    expect(normalizeHref(normalizeHref(' /menu '))).toBe('/menu');
  });
});

describe('isHashOnlyHref', () => {
  it.each([
    ['#visit', true],
    ['/#services', true],
    [' #visit', true],
    ['\t/#services', true],
    ['#visit ', true],
    ['/menu', false],
    ['/menu#visit', false],
    [' /menu#visit', false],
  ])('classifies %s as hash-only=%s', (href, expected) => {
    expect(isHashOnlyHref(href)).toBe(expected);
  });
});

describe('isRelativeHref', () => {
  it.each([
    ['menu', true],
    ['./about', true],
    ['../', true],
    ['../menu', true],
    ['menu?x=1', true],
    ['menu#deals', true],
    ['blog/my-post', true],
    ['/menu', false],
    ['/', false],
    ['/blog/my-post', false],
    ['', false],
    ['?ref=nav', false],
    ['#menu', false],
    ['/#menu', false],
    ['https://example.com/menu', false],
    ['mailto:hello@example.com', false],
    [' ', false],
    ['\t\n', false],
    [' menu', true],
    ['menu ', true],
  ])('classifies %s as relative=%s', (href, expected) => {
    expect(isRelativeHref(href)).toBe(expected);
  });

  it.each(PADDED_MENU_HREFS)('classifies the padded absolute href %s as not relative', (href) => {
    expect(isRelativeHref(href)).toBe(false);
  });
});

/**
 * Whitespace around an href is invisible to the browser, so it must be
 * invisible to the rule: a padded absolute path is the same page, checked the
 * same way, and never a relative target the rule declines to reason about.
 */
describe('surrounding whitespace', () => {
  it.each(PADDED_MENU_HREFS)('reports the padded unregistered href %s as unbuilt', (href) => {
    expect(isUnbuiltHref(href, ROUTE_PATHS)).toBe(true);
    expect(routePathFor(href)).toBe('/menu');
  });

  it.each([' /about', '/about ', '\t/about\n', ' /about#team ', ' /about?ref=nav '])(
    'reports the padded registered href %s as built',
    (href) => {
      expect(isUnbuiltHref(href, ROUTE_PATHS)).toBe(false);
    },
  );

  it.each([' ', '\t', '\n', '   '])(
    'treats the whitespace-only href %s as the current document, like ""',
    (href) => {
      expect(routePathFor(href)).toBe('/');
      expect(isUnbuiltHref(href, ROUTE_PATHS)).toBe(false);
    },
  );

  it('keeps a padded relative href undecidable', () => {
    expect(isUnbuiltHref(' menu', ROUTE_PATHS)).toBe(false);
    expect(isUnbuiltHref('menu ', ROUTE_PATHS)).toBe(false);
  });

  it('keeps a padded fragment-only href out of the path check', () => {
    expect(isUnbuiltHref(' #menu ', ROUTE_PATHS)).toBe(false);
    expect(isUnbuiltHref(' /#menu ', ROUTE_PATHS)).toBe(false);
  });

  it('preserves whitespace inside a path but declines it as non-buildable', () => {
    expect(routePathFor('/my menu')).toBe('/my menu');
    expect(isUnbuiltHref('/my menu', ROUTE_PATHS)).toBe(false);
  });
});

describe('isUnbuiltHref: validation boundary', () => {
  it('treats a registered path as built', () => {
    expect(isUnbuiltHref('/about', ROUTE_PATHS)).toBe(false);
  });

  it('treats an unregistered path as unbuilt', () => {
    expect(isUnbuiltHref('/menu', ROUTE_PATHS)).toBe(true);
  });

  it('treats a path resolving through a dynamic route as built', () => {
    expect(isUnbuiltHref('/blog/my-post', ['/', '/blog/:slug'])).toBe(false);
  });

  it('passes through a bare hash-only anchor', () => {
    expect(isUnbuiltHref('#visit', ROUTE_PATHS)).toBe(false);
  });

  it('passes through a "/#section" anchor', () => {
    expect(isUnbuiltHref('/#services', ROUTE_PATHS)).toBe(false);
  });

  it.each([
    'https://example.com/menu',
    'http://example.com/menu',
    '//cdn.example.com/menu',
    'mailto:hello@example.com',
    'tel:+15555555555',
    'data:text/plain;base64,aGk=',
  ])('passes through the external URL %s', (href) => {
    expect(isUnbuiltHref(href, ROUTE_PATHS)).toBe(false);
  });

  it('strips a compound path+hash before checking route existence', () => {
    expect(isUnbuiltHref('/about#team', ROUTE_PATHS)).toBe(false);
    expect(isUnbuiltHref('/menu#top', ROUTE_PATHS)).toBe(true);
  });

  it('strips a query string before checking route existence', () => {
    expect(isUnbuiltHref('/about?ref=nav', ROUTE_PATHS)).toBe(false);
    expect(isUnbuiltHref('/menu?ref=nav', ROUTE_PATHS)).toBe(true);
  });

  it.each(['menu', './about', '../', '../menu', 'menu?x=1', 'menu#deals'])(
    'passes through the relative href %s, whose target depends on the current route',
    (href) => {
      expect(isUnbuiltHref(href, ROUTE_PATHS)).toBe(false);
    },
  );

  it('passes through a relative href even when the same path is registered absolutely', () => {
    expect(isUnbuiltHref('about', ROUTE_PATHS)).toBe(false);
    expect(isUnbuiltHref('/about', ROUTE_PATHS)).toBe(false);
  });
});

describe('isUnbuiltHref: edge cases', () => {
  it('treats "/" as built when registered', () => {
    expect(isUnbuiltHref('/', ROUTE_PATHS)).toBe(false);
  });

  it('treats an empty string as "/"', () => {
    expect(isUnbuiltHref('', ROUTE_PATHS)).toBe(false);
  });

  it('treats a single-segment unregistered path as unbuilt', () => {
    expect(isUnbuiltHref('/menu', ROUTE_PATHS)).toBe(true);
  });

  it('treats a nested unregistered path as unbuilt', () => {
    expect(isUnbuiltHref('/services/detailing', ROUTE_PATHS)).toBe(true);
  });
});

describe('isRegisteredRoutePath', () => {
  const DYNAMIC_ROUTE_PATHS: string[] = ['/', '/blog', '/blog/:slug'];

  it('matches a concrete path through a :param pattern', () => {
    expect(isRegisteredRoutePath('/blog/my-post', DYNAMIC_ROUTE_PATHS)).toBe(true);
  });

  it('requires a matching segment count', () => {
    expect(isRegisteredRoutePath('/blog/my-post/comments', DYNAMIC_ROUTE_PATHS)).toBe(false);
    expect(isRegisteredRoutePath('/blog', ['/blog/:slug'])).toBe(false);
  });

  it('requires static segments to match exactly', () => {
    expect(isRegisteredRoutePath('/news/my-post', DYNAMIC_ROUTE_PATHS)).toBe(false);
  });

  it('ignores a trailing slash', () => {
    expect(isRegisteredRoutePath('/blog/my-post/', DYNAMIC_ROUTE_PATHS)).toBe(true);
  });

  it('matches "/" only against a root pattern', () => {
    expect(isRegisteredRoutePath('/', DYNAMIC_ROUTE_PATHS)).toBe(true);
    expect(isRegisteredRoutePath('/', ['/about'])).toBe(false);
  });

  it('matches nothing against an empty registry', () => {
    expect(isRegisteredRoutePath('/', [])).toBe(false);
    expect(isRegisteredRoutePath('/menu', [])).toBe(false);
  });
});

describe('routePathFor', () => {
  it.each([
    ['/menu', '/menu'],
    ['/menu#section', '/menu'],
    ['/menu?ref=nav', '/menu'],
    ['/menu?ref=nav#top', '/menu'],
    ['', '/'],
    ['/', '/'],
    ['/services/detailing#info', '/services/detailing'],
    [' /menu', '/menu'],
    ['/menu ', '/menu'],
    ['\t/menu?ref=nav#top\n', '/menu'],
    [' ', '/'],
  ])('strips hash/query from %s to %s', (input, expected) => {
    expect(routePathFor(input)).toBe(expected);
  });
});

describe('parseHrefTarget', () => {
  it.each<[string, HrefTarget]>([
    ['#visit', { path: '', fragment: 'visit' }],
    ['/#visit', { path: '/', fragment: 'visit' }],
    ['/about#team', { path: '/about', fragment: 'team' }],
    ['/menu?ref=nav#top', { path: '/menu', fragment: 'top' }],
    ['/about', { path: '/about', fragment: '' }],
    ['/', { path: '/', fragment: '' }],
    ['', { path: '', fragment: '' }],
    ['#', { path: '', fragment: '' }],
    ['?ref=nav', { path: '', fragment: '' }],
    ['#a#b', { path: '', fragment: 'a#b' }],
    [' #visit', { path: '', fragment: 'visit' }],
    ['#visit ', { path: '', fragment: 'visit' }],
    ['\t/#visit\n', { path: '/', fragment: 'visit' }],
    [' /about#team ', { path: '/about', fragment: 'team' }],
    [' /menu ', { path: '/menu', fragment: '' }],
    ['   ', { path: '', fragment: '' }],
  ])('splits %s into path and fragment', (href, expected) => {
    expect(parseHrefTarget(href)).toEqual(expected);
  });
});

describe('isSameDocumentTarget', () => {
  it('treats an empty path as the current document', () => {
    expect(isSameDocumentTarget({ path: '', fragment: 'menu' }, '/about')).toBe(true);
  });

  it('treats a matching path as the current document', () => {
    expect(isSameDocumentTarget({ path: '/', fragment: 'menu' }, '/')).toBe(true);
  });

  it('treats a differing path as another document', () => {
    expect(isSameDocumentTarget({ path: '/', fragment: 'menu' }, '/about')).toBe(false);
  });

  it('ignores a trailing slash difference', () => {
    expect(isSameDocumentTarget({ path: '/about/', fragment: 'team' }, '/about')).toBe(true);
    expect(isSameDocumentTarget({ path: '/about', fragment: 'team' }, '/about/')).toBe(true);
  });
});

describe('unbuiltPathForHref', () => {
  const live: string[] = ['services'];

  function resolve(href: string, currentPathname = '/', anchors: string[] = live): string | null {
    return unbuiltPathForHref(href, {
      routeAuthority: legacyAuthority(ROUTE_PATHS),
      currentPathname,
      hasAnchor: (fragment: string): boolean => anchors.includes(fragment),
      inSiteNavigation: false,
    });
  }

  function resolveInNav(href: string, currentPathname = '/', anchors: string[] = live): string | null {
    return unbuiltPathForHref(href, {
      routeAuthority: legacyAuthority(ROUTE_PATHS),
      currentPathname,
      hasAnchor: (fragment: string): boolean => anchors.includes(fragment),
      inSiteNavigation: true,
    });
  }

  it('returns the route path for an unregistered path', () => {
    expect(resolve('/menu')).toBe('/menu');
  });

  it.each([
    '/menu.pdf',
    '/sitemap.xml',
    '/Our%20Menu',
    '/_menu',
    '/-menu',
    '/api/data',
    '#_services',
    '#our%20menu',
  ])('returns null for the non-buildable target %s', (href: string) => {
    expect(resolveInNav(href, '/', [])).toBeNull();
  });

  it('returns the stripped route path for an unregistered path with a hash', () => {
    expect(resolve('/menu#top')).toBe('/menu');
  });

  it('prefers the unbuilt path over a fragment that resolves on the current page', () => {
    expect(resolve('/menu#services')).toBe('/menu');
  });

  it('returns null for a registered path', () => {
    expect(resolve('/about')).toBeNull();
  });

  it('returns null for a bare fragment with a live target', () => {
    expect(resolve('#services')).toBeNull();
  });

  it('returns the slug path for a bare fragment with no target', () => {
    expect(resolve('#menu')).toBe('/menu');
  });

  it('returns null for a /#fragment with a live target on the current page', () => {
    expect(resolve('/#services')).toBeNull();
  });

  it.each(['#menu', '/#menu'])(
    'returns the slug path for the live site-navigation fragment %s',
    (href: string) => {
      expect(resolveInNav(href, '/', ['menu'])).toBe('/menu');
    },
  );

  it('returns null for a live site-navigation fragment whose route is already built', () => {
    expect(resolveInNav('#services')).toBeNull();
  });

  it('returns the slug path for a /#fragment with no target on the current page', () => {
    expect(resolve('/#menu')).toBe('/menu');
  });

  it('returns the slug path for a /#fragment in site navigation viewed from another page', () => {
    expect(resolveInNav('/#menu', '/about', [])).toBe('/menu');
  });

  it('returns null for a registered path plus fragment viewed from another page', () => {
    expect(resolve('/about#team', '/')).toBeNull();
  });

  it('keeps a non-root cross-document section link in site navigation', () => {
    expect(resolveInNav('/about#team', '/craft', [])).toBeNull();
  });

  describe('root-document fragment in site navigation viewed from another page', () => {
    it('returns null when the fragment names a route that is already built', () => {
      expect(resolveInNav('/#services', '/about', [])).toBeNull();
    });

    it('returns null for the same href in body copy', () => {
      expect(resolve('/#menu', '/about', [])).toBeNull();
    });

    it('returns null for the reserved fragment', () => {
      expect(resolveInNav('/#top', '/about', [])).toBeNull();
    });

    it('returns the slug path for a padded href', () => {
      expect(resolveInNav(' /#menu ', '/about', [])).toBe('/menu');
    });

    it('returns the slug path when the current path has a trailing slash', () => {
      expect(resolveInNav('/#menu', '/about/', [])).toBe('/menu');
    });

    it('returns the slug path when a query precedes the fragment', () => {
      expect(resolveInNav('/?ref=nav#menu', '/about', [])).toBe('/menu');
    });

    it('returns null when the mounted authority cannot decide', () => {
      expect(
        unbuiltPathForHref('/#menu', {
          routeAuthority: {
            kind: 'mounted',
            routeMatcher: (path: string): boolean => isRegisteredRoutePath(path, ROUTE_PATHS),
            routePathMatcher: (): null => null,
          },
          currentPathname: '/about',
          hasAnchor: (): boolean => false,
          inSiteNavigation: true,
        }),
      ).toBeNull();
    });

    it('does not consult the anchor resolver, since the target document is not loaded', () => {
      const calls: string[] = [];
      const result: string | null = unbuiltPathForHref('/#menu', {
        routeAuthority: legacyAuthority(ROUTE_PATHS),
        currentPathname: '/about',
        hasAnchor: (fragment: string): boolean => {
          calls.push(fragment);
          return false;
        },
        inSiteNavigation: true,
      });
      expect(result).toBe('/menu');
      expect(calls).toEqual([]);
    });
  });

  it('returns the slug path for a dead fragment on a registered non-home page', () => {
    expect(resolve('/about#team', '/about')).toBe('/team');
  });

  describe('same-document fragment in site navigation on a non-home page', () => {
    it.each(['/about#team', '#team'])('returns null for the live fragment %s', (href: string) => {
      expect(resolveInNav(href, '/about', ['team'])).toBeNull();
    });

    it('returns the slug path for a dead fragment', () => {
      expect(resolveInNav('/about#team', '/about', [])).toBe('/team');
    });
  });

  it.each(['#', '', '/', '?ref=nav'])('returns null for the no-fragment href %s', (href) => {
    expect(resolve(href)).toBeNull();
  });

  it.each([
    'https://example.com/menu',
    'http://example.com/menu',
    '//cdn.example.com/menu',
    'mailto:hello@example.com',
    'tel:+15555555555',
    'data:text/plain;base64,aGk=',
  ])('returns null for the external href %s', (href) => {
    expect(resolve(href)).toBeNull();
  });

  it.each(['menu', './about', '../', '../menu', 'menu?x=1', 'menu#deals', './#menu'])(
    'returns null for the relative href %s',
    (href) => {
      expect(resolve(href, '/', [])).toBeNull();
    },
  );

  it('returns null for a relative href viewed from the page its path spells', () => {
    expect(resolve('menu#deals', '/menu', [])).toBeNull();
  });

  it('does not consult the anchor resolver for an unbuilt path', () => {
    const calls: string[] = [];
    const result: string | null = unbuiltPathForHref('/menu#services', {
      routeAuthority: legacyAuthority(ROUTE_PATHS),
      currentPathname: '/',
      hasAnchor: (fragment: string): boolean => {
        calls.push(fragment);
        return true;
      },
      inSiteNavigation: false,
    });
    expect(result).toBe('/menu');
    expect(calls).toEqual([]);
  });

  it('treats every fragment as dead when the document has no anchors', () => {
    expect(resolve('#menu', '/', [])).toBe('/menu');
  });

  it('returns null for a dead fragment naming a route that is already built', () => {
    expect(resolve('#services', '/', [])).toBeNull();
  });

  it('returns null for a path resolving through a dynamic route', () => {
    expect(
      unbuiltPathForHref('/blog/my-post', {
        routeAuthority: legacyAuthority(['/', '/blog/:slug']),
        currentPathname: '/',
        hasAnchor: (): boolean => false,
        inSiteNavigation: false,
      }),
    ).toBeNull();
  });

  describe('surrounding whitespace', () => {
    it.each(PADDED_MENU_HREFS)('offers /menu for the padded href %s', (href) => {
      expect(resolve(href)).toBe('/menu');
    });

    it('offers the trimmed slug for a padded dead fragment', () => {
      expect(resolve(' #menu ', '/', [])).toBe('/menu');
    });

    it('returns null for the padded reserved fragment', () => {
      expect(resolve(' #top ', '/', [])).toBeNull();
    });

    it('returns null for a padded registered path', () => {
      expect(resolve(' /about ')).toBeNull();
      expect(resolve('\t/about\n')).toBeNull();
    });

    it('returns null for a whitespace-only href', () => {
      expect(resolve('   ')).toBeNull();
    });

    it('returns null for a padded relative href', () => {
      expect(resolve(' menu ', '/', [])).toBeNull();
      expect(resolve(' ./about ', '/', [])).toBeNull();
    });

    it('keeps a padded live fragment scrolling', () => {
      expect(resolve(' #services ')).toBeNull();
    });
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:void(0)',
    'HTTPS://EVIL.com/menu',
    'MailTo:hello@example.com',
  ])('returns null for the scheme URL %s', (href) => {
    expect(resolve(href)).toBeNull();
  });
});

describe('isBuildablePagePath', () => {
  it.each([
    '/',
    '/menu',
    '/menu/',
    '/services/detailing',
    '/Our-Menu',
    '/our_menu',
    `/${'a'.repeat(255)}`,
  ])(
    'accepts the Builder-compatible page path %s',
    (path: string) => {
      expect(isBuildablePagePath(path)).toBe(true);
    },
  );

  it.each([
    '',
    'menu',
    '/menu.pdf',
    '/sitemap.xml',
    '/Our%20Menu',
    '/_menu',
    '/-menu',
    '/menu?ref=nav',
    '/menu#details',
    '/menu//details',
    '/menu/./details',
    '/files.v1/menu',
    '/café',
    '/api/data',
    `/${'a'.repeat(256)}`,
  ])('rejects the non-buildable page path %s', (path: string) => {
    expect(isBuildablePagePath(path)).toBe(false);
  });
});

describe('isUnbuiltHref: error path', () => {
  it('treats every non-home path as unbuilt when routePaths only contains "/"', () => {
    expect(isUnbuiltHref('/anything', ['/'])).toBe(true);
  });

  it('does not throw on an empty routePaths list', () => {
    expect(() => isUnbuiltHref('/menu', [])).not.toThrow();
    expect(isUnbuiltHref('/menu', [])).toBe(true);
  });
});
