/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HoveredElement } from '../../hooks/useImageHoverDetection';

let getHoverElementLabel: (anchor: HoveredElement) => string;
let setTranslations: (translations: Record<string, string>) => void;

function content(tag: string): HoveredElement {
  return { type: 'content', element: document.createElement(tag) };
}

describe('getHoverElementLabel', () => {
  beforeEach(async () => {
    vi.resetModules();
    const labelModule = await import('../hover-element-label');
    const translationsModule = await import('../translations');
    getHoverElementLabel = labelModule.getHoverElementLabel;
    setTranslations = translationsModule.setTranslations;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('labels images and videos from the image anchor', () => {
    const img = document.createElement('img');
    expect(getHoverElementLabel({
      type: 'image', element: img, imageUrl: 'https://x/a.png',
      isMediaSlot: false, slotPath: null, isVideo: false,
    })).toBe('Image');
    expect(getHoverElementLabel({
      type: 'image', element: img, imageUrl: 'https://x/a.mp4',
      isMediaSlot: false, slotPath: null, isVideo: true,
    })).toBe('Video');
  });

  it('labels heading levels 1–6', () => {
    for (let level = 1; level <= 6; level += 1) {
      expect(getHoverElementLabel(content(`h${level}`))).toBe(`Heading ${level}`);
    }
  });

  it('labels common content tags with friendly names', () => {
    expect(getHoverElementLabel(content('p'))).toBe('Paragraph');
    expect(getHoverElementLabel(content('a'))).toBe('Link');
    expect(getHoverElementLabel(content('button'))).toBe('Button');
    expect(getHoverElementLabel(content('li'))).toBe('List item');
    expect(getHoverElementLabel(content('ul'))).toBe('List');
    expect(getHoverElementLabel(content('ol'))).toBe('List');
    expect(getHoverElementLabel(content('blockquote'))).toBe('Quote');
    expect(getHoverElementLabel(content('label'))).toBe('Label');
  });

  it('labels any container anchor as Section', () => {
    expect(getHoverElementLabel({
      type: 'container',
      element: document.createElement('section'),
    })).toBe('Section');
    expect(getHoverElementLabel({
      type: 'container',
      element: document.createElement('div'),
    })).toBe('Section');
  });

  it('capitalizes unknown content tags', () => {
    expect(getHoverElementLabel(content('span'))).toBe('Span');
    expect(getHoverElementLabel(content('figcaption'))).toBe('Figcaption');
  });

  it('uses parent-supplied translations when present', () => {
    setTranslations({
      devtools_hover_label_heading_1: 'Titre 1',
      devtools_hover_label_image: 'Bild',
      devtools_hover_label_section: 'Abschnitt',
      devtools_hover_label_paragraph: 'Paragraphe',
      devtools_hover_label_list_item: 'Élément de liste',
    });

    const img = document.createElement('img');
    expect(getHoverElementLabel(content('h1'))).toBe('Titre 1');
    expect(getHoverElementLabel({
      type: 'image', element: img, imageUrl: 'https://x/a.png',
      isMediaSlot: false, slotPath: null, isVideo: false,
    })).toBe('Bild');
    expect(getHoverElementLabel({
      type: 'container',
      element: document.createElement('section'),
    })).toBe('Abschnitt');
    expect(getHoverElementLabel(content('p'))).toBe('Paragraphe');
    expect(getHoverElementLabel(content('li'))).toBe('Élément de liste');
    // Untranslated keys still fall back to English.
    expect(getHoverElementLabel(content('h2'))).toBe('Heading 2');
  });
});
