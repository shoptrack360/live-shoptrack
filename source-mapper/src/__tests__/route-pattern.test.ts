import { describe, expect, it } from 'vitest';
import { matchesRoutePattern } from '../route-pattern.js';

describe('matchesRoutePattern', () => {
  describe('mid-pattern splat guard', () => {
    it.each<string>(['/a*b', '*/x', '/files*extra', '/a/*/b'])(
      'returns null for mid-pattern splat "%s"',
      (pattern: string): void => {
        expect(matchesRoutePattern('/any', pattern)).toBeNull();
      },
    );

    it('does not treat bare * as a mid-pattern splat', () => {
      expect(matchesRoutePattern('/any', '*')).not.toBeNull();
    });

    it('does not treat /* as a mid-pattern splat', () => {
      expect(matchesRoutePattern('/any', '/*')).not.toBeNull();
    });

    it('does not treat /files/* as a mid-pattern splat', () => {
      expect(matchesRoutePattern('/files/a', '/files/*')).not.toBeNull();
    });
  });

  describe('trailing splat — bare * and /*', () => {
    it.each<[string, string]>([
      ['/any/path', '*'],
      ['/', '*'],
      ['/any/path', '/*'],
      ['/', '/*'],
    ])('"%s" is matched by "%s"', (path: string, pattern: string): void => {
      expect(matchesRoutePattern(path, pattern)).toBe(true);
    });
  });

  describe('trailing splat — /prefix/*', () => {
    it('matches a nested path under the prefix', () => {
      expect(matchesRoutePattern('/files/a/b', '/files/*')).toBe(true);
    });

    it('matches the prefix itself via the trailing-slash fallback', () => {
      expect(matchesRoutePattern('/files', '/files/*')).toBe(true);
    });

    it('does not match a sibling path', () => {
      expect(matchesRoutePattern('/other/path', '/files/*')).toBe(false);
    });
  });

  describe('optional param :param?', () => {
    it('matches the path with the segment present', () => {
      expect(matchesRoutePattern('/blog/my-post', '/blog/:slug?')).toBe(true);
    });

    it('matches the path with the segment absent', () => {
      expect(matchesRoutePattern('/blog', '/blog/:slug?')).toBe(true);
    });

    it('does not match when extra segments follow', () => {
      expect(matchesRoutePattern('/blog/my-post/comments', '/blog/:slug?')).toBe(false);
    });

    // mid-segment optional: nextCharacter !== '' && nextCharacter !== '/' branch
    it('mid-segment optional param matches when the literal suffix is present', () => {
      expect(matchesRoutePattern('/item/123suffix', '/item/:id?suffix')).toBe(true);
    });

    it('mid-segment optional param matches when param is empty and only suffix is present', () => {
      expect(matchesRoutePattern('/item/suffix', '/item/:id?suffix')).toBe(true);
    });

    it('mid-segment optional param does not match when the literal suffix is absent', () => {
      expect(matchesRoutePattern('/item/123', '/item/:id?suffix')).toBe(false);
    });
  });
});
