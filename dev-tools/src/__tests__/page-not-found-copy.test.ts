import { describe, expect, it } from 'vitest';

import {
  PAGE_NOT_FOUND_TITLE,
  formatPageNameFromPathname,
  getPageNotFoundMessage,
} from '../page-not-found-copy';

describe('page-not-found-copy', function packageTests() {
  describe('#formatPageNameFromPathname', function formatPageNameTests() {
    it('title-cases a single segment', function singleSegment() {
      expect(formatPageNameFromPathname('/about')).toBe('About');
    });

    it('title-cases kebab-case segments', function kebabCase() {
      expect(formatPageNameFromPathname('/visit-us')).toBe('Visit Us');
    });

    it('uses the last path segment', function lastSegment() {
      expect(formatPageNameFromPathname('/shop/visit-us')).toBe('Visit Us');
    });

    it('falls back when pathname has no segments', function emptyPath() {
      expect(formatPageNameFromPathname('/')).toBe('This page');
    });
  });

  describe('#getPageNotFoundMessage', function messageTests() {
    it('offers the build when nothing is in flight', function readyCopy() {
      expect(getPageNotFoundMessage('Visit Us', 'ready')).toBe(
        'Visit Us is planned for your project. Ready to build it now?',
      );
    });

    it('tells the user to wait when the agent is mid-turn on something else', function agentBusyCopy() {
      expect(getPageNotFoundMessage('Visit Us', 'agent-busy')).toBe(
        "Airo's finishing another task. Check back when it's done to build Visit Us.",
      );
    });

    it('points the user at chat once the build request is sent', function submittedCopy() {
      expect(getPageNotFoundMessage('Visit Us', 'submitted')).toBe(
        "Airo is on it. Check the chat — it'll confirm a few details before building Visit Us.",
      );
    });

    it('lowercases the fallback page label in every non-ready state', function fallbackLabel() {
      expect(getPageNotFoundMessage('This page', 'agent-busy')).toContain('to build this page.');
      expect(getPageNotFoundMessage('This page', 'submitted')).toContain('before building this page.');
    });
  });

  describe('PAGE_NOT_FOUND_TITLE', function titleTests() {
    it('uses the shared headline for both states', function sharedTitle() {
      expect(PAGE_NOT_FOUND_TITLE).toBe("This page isn't built yet");
    });
  });
});
