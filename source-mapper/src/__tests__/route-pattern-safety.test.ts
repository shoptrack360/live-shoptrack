import { matchPath } from 'react-router';
import { describe, expect, it } from 'vitest';

import { isRegisteredRoutePath } from '../../../dev-tools/src/unbuilt-link-rule';
import { matchesRoutePattern } from '../route-pattern';

describe('safe route-pattern matching', (): void => {
  it.each([
    '/', '', 'about', '/about', '/ABOUT/', '/a.b', '/a+b', '/a(b)',
    '/:id', '/:id?', '/:lang?/about', '/a?/b?', '/a?/a?/end',
    '/:id?suffix', '/:id.txt', '/:id?.txt', '/files/*', '*', '/*',
    '/a//b', '/:first?/:second?', '/K', '/K', '/é', '/É', '/ß', '/SS',
  ])('matches React Router for %s', (pattern: string): void => {
    const paths: readonly string[] = [
      '/', '//', '/about', '/ABOUT/', '/a', '/b', '/a/b', '/a/a/end', '/a/end', '/end',
      '/en/about', '/files', '/files/a/b', '/files//', '/a.b', '/a+b', '/a(b)',
      '/123suffix', '/suffix', '/123.txt', '/.txt', '/a//b', '/a/',
      '/K', '/k', '/K', '/é', '/É', '/ß', '/SS', '/ss',
    ];
    for (const path of paths) {
      expect(matchesRoutePattern(path, pattern), `${pattern} against ${path}`).toBe(matchPath(pattern, path) !== null);
    }
  });

  it('handles long ambiguous optional patterns without backtracking', (): void => {
    const pattern: string = '/:part?'.repeat(100) + '/end';
    const path: string = '/a'.repeat(100) + '/missing';
    expect(matchesRoutePattern(path, pattern)).toBe(false);
    expect(matchesRoutePattern('/a'.repeat(100) + '/end', pattern)).toBe(true);
  });

  it.each(['/a??', '/a?b', '/:id??', '/a*b/*', '/a/*/b/*', '/a(.*)?'])(
    'declines unsupported syntax in %s without interpreting it as regex',
    (pattern: string): void => {
      expect(matchesRoutePattern('/a', pattern)).toBeNull();
      expect(isRegisteredRoutePath('/a', [pattern])).toBe(true);
    },
  );

  it('bounds both inputs before attempting to match', (): void => {
    const limit: string = '/' + 'a'.repeat(4_095);
    expect(matchesRoutePattern(limit, limit)).toBe(true);
    expect(matchesRoutePattern(limit + 'a', '*')).toBeNull();
    expect(matchesRoutePattern('/a', limit + 'a')).toBeNull();
  });

  it('does not accept a pathname without its leading slash', (): void => {
    expect(matchesRoutePattern('about', '/about')).toBe(false);
    expect(matchesRoutePattern('about', '*')).toBe(false);
  });
});
