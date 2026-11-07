/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { classifyDeleteStrategy, dispatchElementDelete } from '../delete-strategy.js';
import { send } from '../eventBus';
import { reconcileMediaSlotElement, setVersionedMediaSlotImageSource } from '../media-slot-dom';
import { previewMediaSlot, revertMediaSlotPreview } from '../media-slot-preview';

vi.mock('../eventBus', () => ({ send: vi.fn() }));

vi.mock('../formatOverrideMessages', () => ({
  isLoopRenderedElement: (el: HTMLElement): boolean => el.hasAttribute('data-dev-loop-rendered'),
}));

vi.mock('../commerce-managed-content', () => ({
  isCommerceManagedContent: (el: HTMLElement): boolean => el.getAttribute('data-dev-source-origin') === 'commerce',
}));

function el(html: string): HTMLElement {
  const wrapper: HTMLDivElement = document.createElement('div');
  // Test-only DOM fixtures built from static literal HTML, never user input.
  // nosemgrep: javascript.browser.security.insecure-document-method.insecure-document-method, godaddy.js.jquery.security.frameworks.dom-text-interpreted-as-html
  wrapper.innerHTML = html;
  return wrapper.firstElementChild as HTMLElement;
}

function nested(outerHtml: string, selector: string): HTMLElement {
  const wrapper: HTMLDivElement = document.createElement('div');
  // Test-only DOM fixtures built from static literal HTML, never user input.
  // nosemgrep: javascript.browser.security.insecure-document-method.insecure-document-method, godaddy.js.jquery.security.frameworks.dom-text-interpreted-as-html
  wrapper.innerHTML = outerHtml;
  return wrapper.querySelector(selector) as HTMLElement;
}

describe('classifyDeleteStrategy', () => {
  describe('blocked scenarios', () => {
    it('keeps a shared component heading on the agent path even when only one mapped card is present', () => {
      const heading: HTMLElement = nested(
        '<div data-dev-map="true" data-dev-map-array="items" data-dev-map-index="0" data-dev-file="src/pages/index.tsx">' +
          '<article data-dev-file="src/components/Card.tsx">' +
            '<h2 data-dev-file="src/components/Card.tsx" data-dev-id="card-heading">Card title</h2>' +
          '</article></div>',
        'h2',
      );
      const strategy = classifyDeleteStrategy(heading);
      expect(strategy).toEqual({ type: 'agent-fallback' });
      if (!strategy) throw new Error('Expected a deletion strategy');
      dispatchElementDelete(heading, strategy);
      const message = vi.mocked(send).mock.calls.at(-1)?.[0];
      expect(message).toMatchObject({ type: 'DELETE_ELEMENT', data: { skipAst: true } });
      expect(message).not.toHaveProperty('data.loopItem');
    });

    it('does not borrow collection identity from a fragment-root map boundary even when it shares an explicit collection wrapper', () => {
      const element: HTMLElement = nested(
        '<section data-dev-content-list="home.groups" data-dev-item-id="outer-group">' +
          '<div data-dev-map="true" data-dev-map-fragment="true" data-dev-content-list="home.groups">' +
            '<img src="/one.jpg" data-dev-file="src/pages/index.tsx" />' +
          '</div></section>',
        'img',
      );
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
      dispatchElementDelete(element, classifyDeleteStrategy(element)!);
      expect(send).toHaveBeenLastCalledWith(expect.objectContaining({
        type: 'DELETE_ELEMENT',
        data: expect.objectContaining({ skipAst: true }),
      }));
      const calls = vi.mocked(send).mock.calls;
      expect(calls[calls.length - 1]?.[0]).not.toHaveProperty('data.loopItem');
    });

    it('returns null for commerce-managed elements', () => {
      const element: HTMLElement = el('<p data-dev-source-origin="commerce" data-dev-file="src/pages/index.tsx">Buy</p>');
      expect(classifyDeleteStrategy(element)).toBeNull();
    });

    it('returns null for elements with no data-dev-file and no recognized tag', () => {
      const element: HTMLElement = el('<custom-element>Hello</custom-element>');
      expect(classifyDeleteStrategy(element)).toBeNull();
    });
  });

  describe('content-item strategy', () => {
    it.each(['article', 'img'])('deletes the indexed %s inside a ContentListContext wrapper', (tag: string) => {
      const element: HTMLElement = nested(
        '<div data-dev-content-list="home.products">' +
          `<${tag} data-dev-map="true" data-dev-content-list-index="1" data-dev-file="src/pages/index.tsx"></${tag}>` +
        '</div>',
        tag,
      );
      const strategy = classifyDeleteStrategy(element);
      expect(strategy).toEqual({ type: 'content-item', collectionKey: 'home.products', itemId: null, itemIndex: 1 });
      dispatchElementDelete(element, strategy!);
      expect(send).toHaveBeenLastCalledWith({ type: 'DELETE_CONTENT_ITEM', data: { collectionKey: 'home.products', itemId: null, itemIndex: 1 } });
    });

    it('retains content-item deletion when the map and content list share the indexed root', () => {
      const element: HTMLElement = el('<article data-dev-map="true" data-dev-content-list="home.products" data-dev-content-list-index="1" data-dev-file="src/pages/index.tsx"></article>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'content-item', collectionKey: 'home.products', itemId: null, itemIndex: 1 });
    });

    it('does not borrow a wrapper collection identity through another map boundary', () => {
      const element: HTMLElement = nested(
        '<div data-dev-content-list="home.products"><article data-dev-map="true" data-dev-content-list-index="0">' +
          '<img data-dev-map="true" data-dev-content-list-index="1" data-dev-file="src/pages/index.tsx" />' +
        '</article></div>',
        'img',
      );
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });

    it('classifies element with data-dev-content-list and data-dev-item-id', () => {
      const element: HTMLElement = el(
        '<article data-dev-content-list="home.stories" data-dev-content-list-index="2" data-dev-item-id="abc123" data-dev-file="src/pages/index.tsx"></article>'
      );
      const result = classifyDeleteStrategy(element);
      expect(result).toEqual({
        type: 'content-item',
        collectionKey: 'home.stories',
        itemId: 'abc123',
        itemIndex: 2,
      });
    });

    it('classifies element with data-dev-content-list and itemIndex but no itemId (primitive array)', () => {
      const element: HTMLElement = el(
        '<button data-dev-content-list="home.rankings.tabs" data-dev-content-list-index="1" data-dev-file="src/pages/index.tsx">Tab</button>'
      );
      const result = classifyDeleteStrategy(element);
      expect(result).toEqual({
        type: 'content-item',
        collectionKey: 'home.rankings.tabs',
        itemId: null,
        itemIndex: 1,
      });
    });

    it('does NOT classify content-key-template children inside a content-list as content-item', () => {
      const element: HTMLElement = nested(
        '<article data-dev-content-list="home.stories" data-dev-content-list-index="0" data-dev-item-id="xyz">' +
          '<h3 data-dev-content-key-template="home.stories[].title" data-dev-file="src/pages/index.tsx">Title</h3>' +
        '</article>',
        'h3'
      );
      const result = classifyDeleteStrategy(element);
      // h3 has its own content-key-template binding — it should NOT trigger full
      // item deletion (which would delete the entire story record).
      expect(result).toEqual({ type: 'agent-fallback' });
    });

    it.each([false, true])('refuses an image borrowing its enclosing card identity (outer literal array: %s)', (literal: boolean) => {
      const element: HTMLElement = nested(
        `<article data-dev-content-list="home.gallery" data-dev-content-list-index="2" data-dev-item-id="photo-3" ${literal ? 'data-dev-map="true" data-dev-map-array="cards" data-dev-map-index="2"' : ''}>` +
          '<img data-dev-file="src/pages/index.tsx" src="/img.jpg" />' +
        '</article>',
        'img'
      );
      const strategy = classifyDeleteStrategy(element);
      expect(strategy).toEqual({ type: 'agent-fallback' });
      dispatchElementDelete(element, strategy!);
      expect(send).toHaveBeenLastCalledWith(expect.objectContaining({
        type: 'DELETE_ELEMENT',
        data: expect.objectContaining({ skipAst: true }),
      }));
      const calls = vi.mocked(send).mock.calls;
      expect(calls[calls.length - 1]?.[0]).not.toHaveProperty('data.loopItem');
      expect(classifyDeleteStrategy(element.parentElement!)).toEqual({
        type: 'content-item', collectionKey: 'home.gallery', itemId: 'photo-3', itemIndex: 2,
      });
    });

    it('keeps an independently marked literal gallery map writable inside a content card', () => {
      const element: HTMLElement = nested(
        '<article data-dev-content-list="home.groups" data-dev-content-list-index="0">' +
          '<figure data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="1" data-dev-conformable-array="photos" data-dev-conformable-page="src/Gallery.tsx">' +
            '<img data-dev-file="src/Gallery.tsx" src="/two.jpg" />' +
          '</figure></article>',
        'img',
      );
      const strategy = classifyDeleteStrategy(element);
      expect(strategy?.type).toBe('conformable-item');
      dispatchElementDelete(element, strategy!);
      expect(send).toHaveBeenLastCalledWith(expect.objectContaining({
        type: 'DELETE_ELEMENT',
        data: expect.objectContaining({ loopItem: { arrayName: 'photos', itemIndex: 1, imageSrc: '/two.jpg' }, skipAst: true }),
      }));
    });

    it('resolves nested bracket notation: home.pricing[].features → home.pricing[0].features', () => {
      const element: HTMLElement = nested(
        '<article data-dev-content-list="home.pricing" data-dev-content-list-index="2" data-dev-item-id="parent-id">' +
          '<li data-dev-content-list="home.pricing[].features" data-dev-content-list-index="1" data-dev-file="src/pages/index.tsx">Feature</li>' +
        '</article>',
        'li'
      );
      const result = classifyDeleteStrategy(element);
      expect(result).toEqual({
        type: 'content-item',
        collectionKey: 'home.pricing[2].features',
        itemId: null,
        itemIndex: 1,
      });
    });

    it('does not leak parent itemId into nested primitive array deletions', () => {
      const element: HTMLElement = nested(
        '<article data-dev-content-list="home.pricing" data-dev-content-list-index="0" data-dev-item-id="parent-id">' +
          '<li data-dev-content-list="home.pricing[].features" data-dev-content-list-index="3" data-dev-file="src/pages/index.tsx">Feature</li>' +
        '</article>',
        'li'
      );
      const result = classifyDeleteStrategy(element);
      // itemId should be null (not "parent-id") because the li's contentListEl !== the itemId-bearing article
      expect(result?.type).toBe('content-item');
      if (result?.type === 'content-item') {
        expect(result.itemId).toBeNull();
        expect(result.itemIndex).toBe(3);
      }
    });

    it('resolves deeply nested brackets: a[].b[].items', () => {
      const element: HTMLElement = nested(
        '<div data-dev-content-list="a" data-dev-content-list-index="1">' +
          '<div data-dev-content-list="a[].b" data-dev-content-list-index="2">' +
            '<li data-dev-content-list="a[].b[].items" data-dev-content-list-index="0" data-dev-file="src/pages/index.tsx">Item</li>' +
          '</div>' +
        '</div>',
        'li'
      );
      const result = classifyDeleteStrategy(element);
      expect(result).toEqual({
        type: 'content-item',
        collectionKey: 'a[1].b[2].items',
        itemId: null,
        itemIndex: 0,
      });
    });
  });

  describe('conformable-item strategy', () => {
    it('classifies element with data-dev-conformable-array', () => {
      const element: HTMLElement = el(
        '<div data-dev-conformable-array="features" data-dev-conformable-page="home" data-dev-conformable-id="L42C5" data-dev-content-list-index="2" data-dev-file="src/pages/index.tsx"></div>'
      );
      const result = classifyDeleteStrategy(element);
      expect(result).toEqual({
        type: 'conformable-item',
        page: 'home',
        arrayName: 'features',
        conformId: 'L42C5',
        itemIndex: 2,
      });
    });
  });

  describe('container strategy', () => {
    it('classifies div with data-dev-id as container', () => {
      const element: HTMLElement = el('<div data-dev-id="abc123" data-dev-file="src/pages/index.tsx"></div>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'container' });
    });

    it('classifies section with data-dev-id as container', () => {
      const element: HTMLElement = el('<section data-dev-id="def456" data-dev-file="src/pages/index.tsx"></section>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'container' });
    });

    it('does not classify container tag without data-dev-id', () => {
      const element: HTMLElement = el('<div data-dev-file="src/pages/index.tsx"></div>');
      // No data-dev-id → not container, falls through to agent-fallback (has data-dev-file)
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });

    it('does not classify a loop-rendered container as container (routes to agent-fallback)', () => {
      const element: HTMLElement = el('<div data-dev-id="9d67f8" data-dev-loop-rendered="true" data-dev-file="src/pages/index.tsx"></div>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });
  });

  describe('static-leaf strategy', () => {
    it('classifies a plain p element as static-leaf', () => {
      const element: HTMLElement = el('<p data-dev-file="src/pages/index.tsx">Hello</p>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'static-leaf' });
    });

    it('classifies h1-h6 as static-leaf', () => {
      const element: HTMLElement = el('<h2 data-dev-file="src/pages/index.tsx">Title</h2>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'static-leaf' });
    });

    it('classifies img as static-leaf', () => {
      const element: HTMLElement = el('<img data-dev-file="src/pages/index.tsx" src="foo.jpg" />');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'static-leaf' });
    });

    it('classifies button as static-leaf', () => {
      const element: HTMLElement = el('<button data-dev-file="src/pages/index.tsx">Click</button>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'static-leaf' });
    });

    it('does NOT classify loop-rendered element as static-leaf', () => {
      const element: HTMLElement = el('<p data-dev-loop-rendered="true" data-dev-file="src/pages/index.tsx">Item</p>');
      // Falls to agent-fallback
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });

    it('does NOT classify dynamic element as static-leaf', () => {
      const element: HTMLElement = el('<span data-dev-dynamic="true" data-dev-file="src/pages/index.tsx">01</span>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });

    it('does NOT classify element with data-dev-content-key-template as static-leaf', () => {
      const element: HTMLElement = el(
        '<p data-dev-content-key-template="home.stories[].title" data-dev-file="src/pages/index.tsx">Title</p>'
      );
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });
  });

  describe('agent-fallback strategy', () => {
    it('classifies element with data-dev-file that matches no other strategy', () => {
      const element: HTMLElement = el('<span data-dev-dynamic="true" data-dev-file="src/pages/index.tsx">Dynamic</span>');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });

    it('classifies template-internal element (content-key-template) as agent-fallback', () => {
      const element: HTMLElement = el(
        '<h3 data-dev-content-key-template="home.analysis.stories[].title" data-dev-file="src/pages/index.tsx">Title</h3>'
      );
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'agent-fallback' });
    });
  });

  describe('priority ordering', () => {
    it('content-item takes priority over container tag', () => {
      // An article that is also a content-list item
      const element: HTMLElement = el(
        '<article data-dev-content-list="home.stories" data-dev-content-list-index="0" data-dev-item-id="id1" data-dev-id="abc" data-dev-file="src/pages/index.tsx"></article>'
      );
      const result = classifyDeleteStrategy(element);
      expect(result?.type).toBe('content-item');
    });

    it('content-item takes priority over static-leaf tag', () => {
      // A button that is a content-list item (primitive array like tabs)
      const element: HTMLElement = el(
        '<button data-dev-content-list="home.tabs" data-dev-content-list-index="0" data-dev-file="src/pages/index.tsx">Tab 1</button>'
      );
      const result = classifyDeleteStrategy(element);
      expect(result?.type).toBe('content-item');
    });

    it('conformable takes priority over container', () => {
      const element: HTMLElement = el(
        '<div data-dev-conformable-array="items" data-dev-conformable-page="home" data-dev-content-list-index="0" data-dev-id="abc" data-dev-file="src/pages/index.tsx"></div>'
      );
      const result = classifyDeleteStrategy(element);
      expect(result?.type).toBe('conformable-item');
    });
  });

  describe('content-file-image strategy', () => {
    const MD_BODY: string = '<div data-dev-content-file="src/content/data/blog/post.md">%s</div>';

    function inBody(inner: string, selector: string): HTMLElement {
      return nested(MD_BODY.replace('%s', inner), selector);
    }

    it('classifies an img without data-dev-file under a markdown content-file wrapper', () => {
      const element: HTMLElement = inBody('<img src="/img/one.jpg" alt="One">', 'img');
      expect(classifyDeleteStrategy(element)).toEqual({
        type: 'content-file-image',
        fileName: 'src/content/data/blog/post.md',
        src: '/img/one.jpg',
        alt: 'One',
      });
    });

    it('uses an empty alt when the img has none', () => {
      const element: HTMLElement = inBody('<img src="/img/one.jpg">', 'img');
      expect(classifyDeleteStrategy(element)).toMatchObject({ type: 'content-file-image', alt: '' });
    });

    it('does not claim an img that has its own data-dev-file', () => {
      const element: HTMLElement = inBody('<img src="/img/one.jpg" data-dev-file="src/components/Hero.tsx">', 'img');
      expect(classifyDeleteStrategy(element)).toEqual({ type: 'static-leaf' });
    });

    it('does not claim an img under a non-markdown content file', () => {
      const element: HTMLElement = nested('<article data-dev-content-file="src/content/data/catalog.json"><img src="/a.jpg"></article>', 'img');
      expect(classifyDeleteStrategy(element)).toBeNull();
    });

    it('does not claim an img outside any content-file wrapper', () => {
      expect(classifyDeleteStrategy(el('<img src="/img/one.jpg">'))).toBeNull();
    });

    it('does not claim an img without a src', () => {
      expect(classifyDeleteStrategy(inBody('<img alt="x">', 'img'))).toBeNull();
    });

    it('does not claim a non-img element under the wrapper', () => {
      expect(classifyDeleteStrategy(inBody('<p>Text</p>', 'p'))).toBeNull();
    });

    it('refuses unindexed markdown images instead of deleting their enclosing content record', () => {
      const element: HTMLElement = nested(
        '<div data-dev-content-file="src/content/data/blog/post.md"><ul data-dev-content-list="blog.items" data-dev-content-list-index="0" data-dev-item-id="i1"><img src="/a.jpg"></ul></div>',
        'img'
      );
      expect(classifyDeleteStrategy(element)?.type).toBe('agent-fallback');
    });

    it('still blocks commerce-managed images', () => {
      const element: HTMLElement = inBody('<img src="/a.jpg" data-dev-source-origin="commerce">', 'img');
      expect(classifyDeleteStrategy(element)).toBeNull();
    });
  });

  describe('dispatchElementDelete for content-file-image', () => {
    beforeEach(() => {
      vi.mocked(send).mockClear();
    });

    function mountedImages(): HTMLElement[] {
      document.body.replaceChildren();
      const wrapper: HTMLDivElement = document.createElement('div');
      wrapper.setAttribute('data-dev-content-file', 'src/content/data/blog/post.md');
      // Test-only DOM fixtures built from static literal HTML, never user input.
      // nosemgrep: javascript.browser.security.insecure-document-method.insecure-document-method, godaddy.js.jquery.security.frameworks.dom-text-interpreted-as-html
      wrapper.innerHTML = '<img src="/img/one.jpg" alt="A"><p>x</p><img src="/img/two.jpg" alt="B"><img src="/img/one.jpg" alt="C">';
      document.body.appendChild(wrapper);
      return Array.from(wrapper.querySelectorAll<HTMLElement>('img'));
    }

    it('sends the file, src, alt and the occurrence among same-src images', () => {
      const images: HTMLElement[] = mountedImages();
      const strategy = classifyDeleteStrategy(images[2]!);
      expect(strategy?.type).toBe('content-file-image');

      dispatchElementDelete(images[2]!, strategy!);

      const message = vi.mocked(send).mock.calls[0]![0] as { type: string; data: Record<string, unknown> };
      expect(message.type).toBe('DELETE_ELEMENT');
      expect(message.data.contentFileImage).toEqual({
        fileName: 'src/content/data/blog/post.md',
        src: '/img/one.jpg',
        alt: 'C',
        ordinal: 1,
        sameSrcCount: 2,
      });
      expect(message.data.alt).toBe('C');
      expect(String(message.data.imageUrl)).toContain('/img/one.jpg');
      expect(message.data.skipAst).toBeUndefined();
    });

    it('reports how many images share the src so the server can refuse a mismatch', () => {
      const images: HTMLElement[] = mountedImages();
      dispatchElementDelete(images[0]!, classifyDeleteStrategy(images[0]!)!);
      dispatchElementDelete(images[1]!, classifyDeleteStrategy(images[1]!)!);

      const counts: number[] = vi.mocked(send).mock.calls.map(
        (call) => (call[0] as { data: { contentFileImage: { sameSrcCount: number } } }).data.contentFileImage.sameSrcCount
      );
      expect(counts).toEqual([2, 1]);
    });

    it('reports ordinal 0 for the first occurrence and for a unique src', () => {
      const images: HTMLElement[] = mountedImages();
      dispatchElementDelete(images[0]!, classifyDeleteStrategy(images[0]!)!);
      dispatchElementDelete(images[1]!, classifyDeleteStrategy(images[1]!)!);

      const ordinals: number[] = vi.mocked(send).mock.calls.map(
        (call) => (call[0] as { data: { contentFileImage: { ordinal: number } } }).data.contentFileImage.ordinal
      );
      expect(ordinals).toEqual([0, 0]);
    });

    it('leaves the payload of other strategies free of contentFileImage', () => {
      const element: HTMLElement = el('<p data-dev-file="src/pages/index.tsx">Hi</p>');
      dispatchElementDelete(element, { type: 'static-leaf' });

      const message = vi.mocked(send).mock.calls[0]![0] as { data: Record<string, unknown> };
      expect(message.data).not.toHaveProperty('contentFileImage');
      expect(message.data.imageUrl).toBeNull();
    });
  });

  describe('content-file-image with URLs rewritten by edit mode', () => {
    const REWRITTEN: string =
      'https://local.gasket.dev-godaddy.com:5001/airo-assets/images/blog/img-a-bread-loaf?_v=1791868917189';

    beforeEach(() => {
      vi.mocked(send).mockClear();
    });

    it('classifies with the slot path when src is absolute and cache-busted', () => {
      const element: HTMLElement = nested(
        `<div data-dev-content-file="src/blog/two-images.md"><img src="${REWRITTEN}" alt="A loaf"></div>`,
        'img'
      );
      expect(classifyDeleteStrategy(element)).toEqual({
        type: 'content-file-image',
        fileName: 'src/blog/two-images.md',
        src: '/airo-assets/images/blog/img-a-bread-loaf',
        alt: 'A loaf',
      });
    });

    it('keeps a non-slot absolute URL exactly as written', () => {
      const element: HTMLElement = nested(
        '<div data-dev-content-file="src/blog/post.md"><img src="https://cdn.example.com/a.jpg?x=1"></div>',
        'img'
      );
      expect(classifyDeleteStrategy(element)).toMatchObject({ src: 'https://cdn.example.com/a.jpg?x=1' });
    });

    it('counts plain and rewritten forms of the same slot as one src when computing the ordinal', () => {
      document.body.replaceChildren();
      const wrapper: HTMLDivElement = document.createElement('div');
      wrapper.setAttribute('data-dev-content-file', 'src/blog/same-image-twice.md');
      // Test-only DOM fixtures built from static literal HTML, never user input.
      // nosemgrep: javascript.browser.security.insecure-document-method.insecure-document-method, godaddy.js.jquery.security.frameworks.dom-text-interpreted-as-html
      wrapper.innerHTML = `<img src="/airo-assets/images/blog/cake"><img src="https://host:5001/airo-assets/images/blog/cake?_v=7"><img src="/airo-assets/images/blog/other">`;
      document.body.appendChild(wrapper);
      const images: HTMLElement[] = Array.from(wrapper.querySelectorAll<HTMLElement>('img'));

      dispatchElementDelete(images[1]!, classifyDeleteStrategy(images[1]!)!);

      const message = vi.mocked(send).mock.calls[0]![0] as { data: { contentFileImage: { src: string; ordinal: number } } };
      expect(message.data.contentFileImage).toMatchObject({ src: '/airo-assets/images/blog/cake', ordinal: 1, sameSrcCount: 2 });
    });
  });
});


describe('gallery item dispatch', () => {
  it.each([
    '/airo-assets/images/gallery/one?crop=wide#detail',
    'https://cdn.example.com/airo-assets/images/gallery/one?token=keep&_v=original#detail',
  ])('preserves authored gallery identity after replacement preview and cancel: %s', (source: string): void => {
    const image: HTMLImageElement = el('<img data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="1" data-dev-file="src/Gallery.tsx" />') as HTMLImageElement;
    image.setAttribute('src', source);
    document.body.appendChild(image);
    try {
      expect(previewMediaSlot('gallery/one', 'https://cdn.example.com/replacement.jpg')).toBe(true);
      expect(image.src).toBe('https://cdn.example.com/replacement.jpg');
      expect(revertMediaSlotPreview()).toBe(true);
      dispatchElementDelete(image, classifyDeleteStrategy(image)!);
      expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({
        loopItem: { arrayName: 'photos', itemIndex: 1, imageSrc: source },
      }) }));
      expect(image.getAttribute('src')).toBe(source);
    } finally {
      revertMediaSlotPreview();
      image.remove();
    }
  });

  it('resolves a relative thumbnail against the preview origin and preserves the authored gallery identity', () => {
    const image: HTMLImageElement = el('<img data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="1" data-dev-file="src/Gallery.tsx" src="/photos/selected.jpg" />') as HTMLImageElement;

    dispatchElementDelete(image, classifyDeleteStrategy(image)!);

    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({
      imageUrl: new URL('/photos/selected.jpg', document.baseURI).href,
      loopItem: { arrayName: 'photos', itemIndex: 1, imageSrc: '/photos/selected.jpg' },
    }) }));
  });

  it('uses the browser-selected thumbnail without changing the authored gallery identity', () => {
    const image: HTMLImageElement = el('<img data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="1" data-dev-file="src/Gallery.tsx" src="/photos/selected.jpg" />') as HTMLImageElement;
    Object.defineProperty(image, 'currentSrc', { value: 'https://preview.example.com/photos/selected-large.jpg' });

    dispatchElementDelete(image, classifyDeleteStrategy(image)!);

    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({
      imageUrl: 'https://preview.example.com/photos/selected-large.jpg',
      loopItem: { arrayName: 'photos', itemIndex: 1, imageSrc: '/photos/selected.jpg' },
    }) }));
  });

  it.each([
    '/airo-assets/images/gallery/one?crop=wide#detail',
    'https://cdn.example.com/airo-assets/images/gallery/one?token=keep&_v=original#detail',
  ])('preserves literal source identity through version and reload rewrites: %s', (source: string) => {
    const image: HTMLImageElement = el('<img data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="1" data-dev-file="src/Gallery.tsx" />') as HTMLImageElement;
    image.setAttribute('src', source);
    const versioned: URL = new URL(image.src);
    versioned.searchParams.set('_v', '7');
    setVersionedMediaSlotImageSource(image, versioned.toString());
    reconcileMediaSlotElement(image, 'gallery/one', false, 12345);
    versioned.searchParams.set('_v', '8');
    setVersionedMediaSlotImageSource(image, versioned.toString());
    reconcileMediaSlotElement(image, 'gallery/one', true, 12346);
    const video: HTMLVideoElement = image.nextElementSibling as HTMLVideoElement;
    expect(video?.tagName).toBe('VIDEO');
    reconcileMediaSlotElement(video, 'gallery/one', false, 12347);
    dispatchElementDelete(image, classifyDeleteStrategy(image)!);
    expect(image.src).toContain('_v=8');
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({
      loopItem: { arrayName: 'photos', itemIndex: 1, imageSrc: source }, imageUrl: image.src,
    }) }));
  });

  it('does not reuse preserved identity after an unrelated source change', () => {
    const image: HTMLImageElement = el('<img data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="1" data-dev-file="src/Gallery.tsx" src="/airo-assets/images/gallery/old" />') as HTMLImageElement;
    setVersionedMediaSlotImageSource(image, `${image.src}?_v=7`);
    image.setAttribute('src', '/airo-assets/images/gallery/new?crop=keep');
    dispatchElementDelete(image, classifyDeleteStrategy(image)!);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({
      loopItem: { arrayName: 'photos', itemIndex: 1, imageSrc: '/airo-assets/images/gallery/new?crop=keep' },
    }) }));
    setVersionedMediaSlotImageSource(image, `${image.src}&_v=8`);
    dispatchElementDelete(image, classifyDeleteStrategy(image)!);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({
      loopItem: { arrayName: 'photos', itemIndex: 1, imageSrc: '/airo-assets/images/gallery/new?crop=keep' },
    }) }));
  });

  it.each([0, 2, 5])('carries the conformable identity and selected image for index %i', (itemIndex: number) => {
    const image: HTMLElement = nested(`<figure data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="${itemIndex}" data-dev-conformable-array="photos" data-dev-conformable-page="src/Gallery.tsx"><img src="/${itemIndex}.jpg" alt="Selected photo" data-dev-file="src/Gallery.tsx" data-dev-line="8" /></figure>`, 'img');
    const strategy = classifyDeleteStrategy(image);
    expect(strategy?.type).toBe('conformable-item');
    dispatchElementDelete(image, strategy!);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'DELETE_ELEMENT', data: expect.objectContaining({
      skipAst: true, loopItem: { arrayName: 'photos', itemIndex, imageSrc: `/${itemIndex}.jpg` }, imageUrl: new URL(`/${itemIndex}.jpg`, document.baseURI).href, alt: 'Selected photo',
    }) }));
  });

  it('preserves identity in the non-conformable map fallback', () => {
    const image: HTMLElement = el('<img data-dev-map="true" data-dev-map-array="photos" data-dev-map-index="2" data-dev-file="src/Gallery.tsx" src="/third.jpg" />');
    const strategy = classifyDeleteStrategy(image);
    expect(strategy?.type).toBe('agent-fallback');
    dispatchElementDelete(image, strategy!);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ loopItem: { arrayName: 'photos', itemIndex: 2, imageSrc: '/third.jpg' } }) }));
  });

  it('does not default a missing conformable index to the first item', () => {
    const image: HTMLElement = el('<img data-dev-conformable-array="photos" data-dev-conformable-page="src/Gallery.tsx" data-dev-file="src/Gallery.tsx" src="/third.jpg" />');
    expect(classifyDeleteStrategy(image)?.type).toBe('agent-fallback');
  });

  it('does not borrow an outer content or conformable identity across an unattributed nested map', () => {
    const image: HTMLElement = nested('<article data-dev-content-list="home.groups" data-dev-content-list-index="0" data-dev-conformable-array="groups" data-dev-conformable-page="src/Gallery.tsx"><img data-dev-map="true" data-dev-map-index="2" data-dev-file="src/Gallery.tsx" src="/third.jpg" /></article>', 'img');
    const strategy = classifyDeleteStrategy(image);
    expect(strategy?.type).toBe('agent-fallback');
    dispatchElementDelete(image, strategy!);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'DELETE_ELEMENT', data: expect.any(Object) }));
    expect(vi.mocked(send).mock.calls.at(-1)?.[0]).not.toHaveProperty('data.loopItem');
  });
});
