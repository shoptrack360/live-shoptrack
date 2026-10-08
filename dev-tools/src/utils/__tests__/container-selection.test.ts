import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import {
  findSelectableContainerAncestor,
  getSectionName,
  isContainerSelectEnabled,
  isSelectableContainer,
  setContainerSelectEnabled,
} from '../container-selection';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

function sizeOf(element: HTMLElement, box: Box): HTMLElement {
  element.getBoundingClientRect = (): DOMRect => ({
    top: box.top,
    left: box.left,
    right: box.left + box.width,
    bottom: box.top + box.height,
    width: box.width,
    height: box.height,
    x: box.left,
    y: box.top,
    toJSON: () => {},
  } as DOMRect);
  return element;
}

function makeContainer(tag: string, box: Box = { top: 0, left: 0, width: 800, height: 600 }): HTMLElement {
  const el: HTMLElement = document.createElement(tag);
  el.setAttribute('data-dev-id', 'abc123');
  el.setAttribute('data-dev-file', 'src/pages/index.tsx');
  return sizeOf(el, box);
}

describe('container-selection', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    setContainerSelectEnabled(false);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    setContainerSelectEnabled(false);
  });

  describe('the enable flag', () => {
    it('defaults to off so an older builder that never sends the field keeps current behaviour', () => {
      expect(isContainerSelectEnabled()).toBe(false);
    });

    it('round-trips', () => {
      setContainerSelectEnabled(true);
      expect(isContainerSelectEnabled()).toBe(true);
      setContainerSelectEnabled(false);
      expect(isContainerSelectEnabled()).toBe(false);
    });
  });

  describe('isSelectableContainer', () => {
    it('accepts every structural tag the delete strategy treats as a container', () => {
      for (const tag of ['div', 'section', 'main', 'article', 'header', 'footer', 'aside', 'form']) {
        const el: HTMLElement = makeContainer(tag);
        document.body.appendChild(el);
        expect(isSelectableContainer(el), tag).toBe(true);
      }
    });

    it('rejects a container without data-dev-id, which the agent could not locate in source', () => {
      const el: HTMLElement = sizeOf(document.createElement('section'), { top: 0, left: 0, width: 800, height: 600 });
      document.body.appendChild(el);
      expect(isSelectableContainer(el)).toBe(false);
    });

    it('rejects text and media tags so they keep their own resolution paths', () => {
      for (const tag of ['h1', 'p', 'span', 'img', 'ul']) {
        const el: HTMLElement = makeContainer(tag);
        document.body.appendChild(el);
        expect(isSelectableContainer(el), tag).toBe(false);
      }
    });

    it('rejects a zero-area container', () => {
      const el: HTMLElement = makeContainer('section', { top: 0, left: 0, width: 0, height: 0 });
      document.body.appendChild(el);
      expect(isSelectableContainer(el)).toBe(false);
    });

    it('rejects a container inside a navigation surface, where clicks must navigate', () => {
      const nav: HTMLElement = document.createElement('nav');
      const el: HTMLElement = makeContainer('div');
      nav.appendChild(el);
      document.body.appendChild(nav);
      expect(isSelectableContainer(el)).toBe(false);
    });

    it('rejects dev-tools chrome', () => {
      const chrome: HTMLElement = document.createElement('div');
      chrome.setAttribute('data-airo-dev-tools', '');
      const el: HTMLElement = makeContainer('div');
      chrome.appendChild(el);
      document.body.appendChild(chrome);
      expect(isSelectableContainer(el)).toBe(false);
    });

    it('rejects commerce-managed content', () => {
      const commerce: HTMLElement = document.createElement('div');
      commerce.setAttribute('data-dev-source-origin', 'commerce');
      const el: HTMLElement = makeContainer('div');
      commerce.appendChild(el);
      document.body.appendChild(commerce);
      expect(isSelectableContainer(el)).toBe(false);
    });

    it('accepts a loop-rendered container so a repeated card stays selectable', () => {
      const first: HTMLElement = makeContainer('div');
      const second: HTMLElement = makeContainer('div');
      for (const el of [first, second]) {
        el.setAttribute('data-dev-line', '42');
        document.body.appendChild(el);
      }
      expect(isSelectableContainer(first)).toBe(true);
    });
  });

  describe('findSelectableContainerAncestor', () => {
    it('skips a wrapper sharing the start element box and lands on the section', () => {
      const section: HTMLElement = makeContainer('section', { top: 0, left: 0, width: 1000, height: 900 });
      const inner: HTMLElement = makeContainer('div', { top: 50, left: 0, width: 1000, height: 800 });
      const grid: HTMLElement = makeContainer('div', { top: 50, left: 0, width: 1000, height: 800 });

      section.appendChild(inner);
      inner.appendChild(grid);
      document.body.appendChild(section);

      expect(findSelectableContainerAncestor(grid)).toBe(section);
    });

    it('reaches a section whose only extra size is padding', () => {
      const section: HTMLElement = makeContainer('section', { top: 0, left: 0, width: 1000, height: 812 });
      const grid: HTMLElement = makeContainer('div', { top: 6, left: 0, width: 1000, height: 800 });

      section.appendChild(grid);
      document.body.appendChild(section);

      expect(findSelectableContainerAncestor(grid)).toBe(section);
    });

    it('climbs from a leaf to the enclosing card, then to the section', () => {
      const section: HTMLElement = makeContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
      const card: HTMLElement = makeContainer('div', { top: 100, left: 20, width: 300, height: 200 });
      const heading: HTMLElement = sizeOf(document.createElement('h2'), { top: 110, left: 30, width: 100, height: 20 });

      section.appendChild(card);
      card.appendChild(heading);
      document.body.appendChild(section);

      expect(findSelectableContainerAncestor(heading)).toBe(card);
      expect(findSelectableContainerAncestor(card)).toBe(section);
    });

    it('returns null at the top of the page so the control is hidden rather than inert', () => {
      const section: HTMLElement = makeContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
      document.body.appendChild(section);
      expect(findSelectableContainerAncestor(section)).toBeNull();
    });

    it('walks past an unselectable wrapper to a selectable ancestor', () => {
      const section: HTMLElement = makeContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
      const unmapped: HTMLElement = sizeOf(document.createElement('div'), { top: 20, left: 10, width: 900, height: 700 });
      const card: HTMLElement = makeContainer('div', { top: 100, left: 20, width: 300, height: 200 });

      section.appendChild(unmapped);
      unmapped.appendChild(card);
      document.body.appendChild(section);

      expect(findSelectableContainerAncestor(card)).toBe(section);
    });
  });

  describe('getSectionName', () => {
    it('prefers data-section, then id, then aria-label, then the first heading', () => {
      const withData: HTMLElement = document.createElement('section');
      withData.setAttribute('data-section', 'testimonials');
      withData.id = 'ignored';
      expect(getSectionName(withData)).toBe('testimonials');

      const withId: HTMLElement = document.createElement('section');
      withId.id = 'reviews';
      withId.setAttribute('aria-label', 'ignored');
      expect(getSectionName(withId)).toBe('reviews');

      const withAria: HTMLElement = document.createElement('section');
      withAria.setAttribute('aria-label', 'What people say');
      expect(getSectionName(withAria)).toBe('What people say');

      const withHeading: HTMLElement = document.createElement('section');
      withHeading.innerHTML = '<h2>  Results speak  </h2>';
      expect(getSectionName(withHeading)).toBe('Results speak');
    });

    it('falls back to the tag name, which still means something to the agent', () => {
      expect(getSectionName(document.createElement('section'))).toBe('section');
    });
  });
});
