/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup, type RenderHookResult } from '@testing-library/react';
import { createRef } from 'react';

import {
  isNonRetainingContainerAnchor,
  resolveAnchorInRect,
  resolveHoverableAnchor,
  resolveHoverableAnchorAtPoint,
  useImageHoverDetection,
  type HoveredElement,
} from '../useImageHoverDetection';
import { setContainerSelectEnabled } from '../../utils/container-selection';
import { resolveFollowTarget } from '../../utils/link-follow';

type EditingState = { editingElement: HTMLElement | null; saveStatus?: string };

function makeEditingRef(saveStatus: string = 'idle') {
  const ref = createRef<EditingState>() as { current: EditingState };
  ref.current = { editingElement: null, saveStatus };
  return ref;
}

function fireClick(target: HTMLElement): void {
  act(() => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function fireMouseOver(target: HTMLElement): void {
  act(() => {
    target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  });
}

// Several blocks replace document.elementsFromPoint outright rather than
// spying, so vi.restoreAllMocks() cannot undo it and the stub leaks forward.
const nativeElementsFromPoint: typeof document.elementsFromPoint = document.elementsFromPoint;
afterEach(() => {
  document.elementsFromPoint = nativeElementsFromPoint;
});

describe('useImageHoverDetection hover path', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('shows outline target on hover without opening the toolbar', () => {
    const h1 = document.createElement('h1');
    h1.textContent = 'Hello';
    document.body.appendChild(h1);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireMouseOver(h1);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current.hoveredElement?.element).toBe(h1);
    expect(result.current.toolbarMode).toBe(false);
  });
});

describe('useImageHoverDetection click path', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
  });

  it('resolves a click on a <span> inside an <h1> to the <h1>', () => {
    const h1 = document.createElement('h1');
    h1.appendChild(document.createTextNode('Hello '));
    const span = document.createElement('span');
    span.textContent = 'world';
    h1.appendChild(span);
    document.body.appendChild(h1);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(span);

    expect(result.current.hoveredElement?.type).toBe('content');
    expect(result.current.hoveredElement?.element).toBe(h1);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('keeps a bare div selected as content beside a bare hero div', (): void => {
    const block: HTMLDivElement = document.createElement('div');
    block.textContent = 'Under the hero';
    const hero: HTMLDivElement = document.createElement('div');
    const image: HTMLImageElement = document.createElement('img');
    image.src = '/hero.jpg';
    hero.appendChild(image);
    document.body.append(block, hero);

    const editingRef: ReturnType<typeof makeEditingRef> = makeEditingRef();
    const { result }: RenderHookResult<ReturnType<typeof useImageHoverDetection>, unknown> = renderHook(
      (): ReturnType<typeof useImageHoverDetection> => useImageHoverDetection(true, editingRef),
    );

    fireClick(block);

    expect(result.current.hoveredElement?.type).toBe('content');
    expect(result.current.hoveredElement?.element).toBe(block);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('anchors a bound price span on itself instead of its parent li', () => {
    const li = document.createElement('li');
    const heading = document.createElement('h3');
    heading.textContent = 'Dish name';
    const span = document.createElement('span');
    span.setAttribute('data-dev-content-key', 'menu.items[0].price');
    span.textContent = '$12';
    li.append(heading, span);
    document.body.appendChild(li);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(span);

    expect(result.current.hoveredElement?.type).toBe('content');
    expect(result.current.hoveredElement?.element).toBe(span);
    expect(result.current.hoveredElement?.element).not.toBe(li);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('anchors a bound price span on itself when a saved formatting override wraps it in an unkeyed inner span', () => {
    // Mirrors FormattedBoundText's runtime output: the keyed <span> stays on
    // the JSX element the source mapper attributed, and the format override
    // wraps the bound expression itself in a second, unkeyed <span> inside it.
    const li = document.createElement('li');
    const heading = document.createElement('h3');
    heading.textContent = 'Dish name';
    const keyedSpan = document.createElement('span');
    keyedSpan.setAttribute('data-dev-content-key', 'menu.items[0].price');
    const formattedInner = document.createElement('span');
    formattedInner.setAttribute('data-airo-formatted-bound-text', 'true');
    formattedInner.textContent = '$12';
    keyedSpan.appendChild(formattedInner);
    li.append(heading, keyedSpan);
    document.body.appendChild(li);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(formattedInner);

    expect(result.current.hoveredElement?.type).toBe('content');
    expect(result.current.hoveredElement?.element).toBe(keyedSpan);
    expect(result.current.hoveredElement?.element).not.toBe(li);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('still defers to the card when a formatting wrapper sits inside a readonly or unresolved key', () => {
    const li = document.createElement('li');
    const readonlySpan = document.createElement('span');
    readonlySpan.setAttribute('data-dev-content-key', 'menu.items[0].price');
    readonlySpan.setAttribute('data-dev-content-readonly', '');
    const formattedInner = document.createElement('span');
    formattedInner.setAttribute('data-airo-formatted-bound-text', 'true');
    formattedInner.textContent = '$12';
    readonlySpan.appendChild(formattedInner);
    li.appendChild(readonlySpan);
    document.body.appendChild(li);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(formattedInner);

    expect(result.current.hoveredElement?.element).toBe(li);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('anchors a bound span inside a link on itself, and the link follow target still resolves', () => {
    const link = document.createElement('a');
    link.setAttribute('href', '/menu');
    const span = document.createElement('span');
    span.setAttribute('data-dev-content-key', 'menu.items[0].price');
    span.textContent = '$12';
    link.appendChild(span);
    document.body.appendChild(link);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(span);

    expect(result.current.hoveredElement?.element).toBe(span);
    expect(result.current.hoveredElement?.element).not.toBe(link);
    expect(resolveFollowTarget(span)).toMatchObject({ kind: 'link', href: expect.stringMatching(/\/menu$/) });
  });

  it('anchors a bound span inside a paragraph on itself', () => {
    const paragraph = document.createElement('p');
    const span = document.createElement('span');
    span.setAttribute('data-dev-content-key', 'home.hero.title');
    span.textContent = 'Welcome';
    paragraph.appendChild(span);
    document.body.appendChild(paragraph);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(span);

    expect(result.current.hoveredElement?.element).toBe(span);
    expect(result.current.hoveredElement?.element).not.toBe(paragraph);
  });

  it('anchors a resolvable content-key template span on itself', () => {
    const ul = document.createElement('ul');
    ul.setAttribute('data-dev-content-list', 'menu.items');
    const li = document.createElement('li');
    li.setAttribute('data-dev-content-list-index', '0');
    const span = document.createElement('span');
    span.setAttribute('data-dev-content-key-template', 'menu.items[].price');
    span.textContent = '$12';
    li.appendChild(span);
    ul.appendChild(li);
    document.body.appendChild(ul);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(span);

    expect(result.current.hoveredElement?.element).toBe(span);
    expect(result.current.hoveredElement?.element).not.toBe(li);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('defers a readonly content key inside an li to the card', () => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.setAttribute('data-dev-content-key', 'menu.items[0].price');
    span.setAttribute('data-dev-content-readonly', '');
    span.textContent = '$12';
    li.appendChild(span);
    document.body.appendChild(li);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(span);

    expect(result.current.hoveredElement?.element).toBe(li);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('defers an unresolvable content-key template inside an li to the card', () => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.setAttribute('data-dev-content-key-template', 'menu.items[].price');
    span.textContent = '$12';
    li.appendChild(span);
    document.body.appendChild(li);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(span);

    expect(result.current.hoveredElement?.element).toBe(li);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('openToolbarFor opens the toolbar for a resolved anchor without a click', () => {
    const h1 = document.createElement('h1');
    h1.textContent = 'Hello';
    document.body.appendChild(h1);
    const anchor = resolveHoverableAnchor(h1);
    expect(anchor).not.toBeNull();

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    act(() => {
      result.current.openToolbarFor(anchor!);
    });

    expect(result.current.hoveredElement?.element).toBe(h1);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('opens the bar on a <p> that contains an <a>', () => {
    const p = document.createElement('p');
    p.appendChild(document.createTextNode('Visit '));
    const a = document.createElement('a');
    a.href = '/x';
    a.textContent = 'link';
    p.appendChild(a);
    document.body.appendChild(p);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(p);

    expect(result.current.hoveredElement?.type).toBe('content');
    expect(result.current.hoveredElement?.element).toBe(p);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('does not open the bar while saveStatus is "saving"', () => {
    const h1 = document.createElement('h1');
    h1.textContent = 'Saving in flight';
    document.body.appendChild(h1);

    const editingRef = makeEditingRef('saving');
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(h1);

    expect(result.current.hoveredElement).toBeNull();
    expect(result.current.toolbarMode).toBe(false);
  });

  it('clears the pending hover commit when the mouse reaches the dev-tools bar', () => {
    vi.useFakeTimers();
    try {
      const h1 = document.createElement('h1');
      h1.textContent = 'Wildflowers';
      const p = document.createElement('p');
      p.textContent = 'Each arrangement is a one-of-a-kind creation.';
      const bar = document.createElement('div');
      bar.setAttribute('data-airo-dev-tools', '');
      bar.className = 'edit-mode-hover-bar';
      document.body.append(h1, p, bar);

      const editingRef = makeEditingRef();
      const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

      act(() => {
        p.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      });
      expect(result.current.toolbarMode).toBe(true);
      expect(result.current.hoveredElement?.element).toBe(p);

      act(() => {
        h1.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      act(() => {
        bar.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      act(() => {
        vi.advanceTimersByTime(300);
      });

      expect(result.current.toolbarMode).toBe(true);
      expect(result.current.hoveredElement?.element).toBe(p);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not open the bar on a link inside a <nav>', () => {
    const nav = document.createElement('nav');
    const a = document.createElement('a');
    a.href = '/x';
    a.textContent = 'Home';
    nav.appendChild(a);
    document.body.appendChild(nav);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireClick(a);

    expect(result.current.hoveredElement).toBeNull();
    expect(result.current.toolbarMode).toBe(false);
  });
});

describe('useImageHoverDetection toolbar dismiss', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  function renderWithOpenToolbar() {
    const paragraph = document.createElement('p');
    paragraph.textContent = 'Body';
    document.body.appendChild(paragraph);

    const editingRef = makeEditingRef();
    const rendered = renderHook(
      ({ active }: { active: boolean }) => useImageHoverDetection(active, editingRef),
      { initialProps: { active: true } },
    );

    fireClick(paragraph);
    expect(rendered.result.current.toolbarMode).toBe(true);
    return { ...rendered, paragraph };
  }

  it('keeps the toolbar open on in-document mouseout while toolbar is open', () => {
    const h1 = document.createElement('h1');
    h1.textContent = 'Title';
    document.body.appendChild(h1);

    const { result, paragraph } = renderWithOpenToolbar();
    act(() => {
      paragraph.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: h1 }));
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.element).toBe(paragraph);
  });

  it('keeps the toolbar open when the pointer leaves the document, and tracks it (AIROBUILD-5123)', () => {
    const postMessageSpy = vi.spyOn(window.parent, 'postMessage');

    const { result, paragraph } = renderWithOpenToolbar();
    act(() => {
      paragraph.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: null }));
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.element).toBe(paragraph);
    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'TRACK_EVENT',
        kind: 'impression',
        eid: 'devtools.toolbar.persist_pointer_out',
        properties: { surface: 'text' },
      }),
      expect.anything(),
    );
  });

  it('fires the persist impression once per toolbar-open session, not per crossing (AIROBUILD-5123)', () => {
    const postMessageSpy = vi.spyOn(window.parent, 'postMessage');
    const persistImpressions = (): number =>
      postMessageSpy.mock.calls.filter(
        ([message]) => (message as { eid?: string }).eid === 'devtools.toolbar.persist_pointer_out',
      ).length;

    const { result, paragraph } = renderWithOpenToolbar();
    const crossDocumentEdge = (): void => {
      act(() => {
        paragraph.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: null }));
      });
    };

    crossDocumentEdge();
    crossDocumentEdge();
    crossDocumentEdge();
    expect(result.current.toolbarMode).toBe(true);
    expect(persistImpressions()).toBe(1);

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    fireClick(paragraph);
    crossDocumentEdge();
    expect(persistImpressions()).toBe(2);
  });

  it('keeps the toolbar open when the pointer leaves the toolbar itself', () => {
    vi.useFakeTimers();
    const { result, paragraph } = renderWithOpenToolbar();

    act(() => {
      result.current.handleBarMouseLeave();
      vi.advanceTimersByTime(1_000);
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.element).toBe(paragraph);
    vi.useRealTimers();
  });

  it('keeps the toolbar open when the document becomes hidden', () => {
    const visibilitySpy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

    const { result, paragraph } = renderWithOpenToolbar();
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.element).toBe(paragraph);

    visibilitySpy.mockRestore();
  });

  it('dismisses the toolbar on Escape', () => {
    const { result } = renderWithOpenToolbar();

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(result.current.toolbarMode).toBe(false);
    expect(result.current.hoveredElement).toBeNull();
  });

  it('clears edit chrome without leaving edit mode when the parent clears selection', function clearsSelection(): void {
    const { result, paragraph }: ReturnType<typeof renderWithOpenToolbar> = renderWithOpenToolbar();

    act((): void => {
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'CLEAR_SELECTION' },
        origin: 'http://localhost:3000',
      }));
    });

    expect(result.current.toolbarMode).toBe(false);
    expect(result.current.hoveredElement).toBeNull();

    fireClick(paragraph);
    expect(result.current.toolbarMode).toBe(true);
  });

  it('ignores clear-selection messages from rejected origins', function rejectsOrigin(): void {
    const { result, paragraph }: ReturnType<typeof renderWithOpenToolbar> = renderWithOpenToolbar();

    act((): void => {
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'CLEAR_SELECTION' },
        origin: 'https://example.com',
      }));
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.element).toBe(paragraph);
  });

  it('ignores unrelated messages from allowed origins', function ignoresUnrelated(): void {
    const { result, paragraph }: ReturnType<typeof renderWithOpenToolbar> = renderWithOpenToolbar();

    act((): void => {
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'IFRAME_READY' },
        origin: 'http://localhost:3000',
      }));
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.element).toBe(paragraph);
  });

  it('leaves Escape to the focused input so quick edit keeps its own dismissal', () => {
    const { result } = renderWithOpenToolbar();
    const input = document.createElement('input');
    document.body.appendChild(input);

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(result.current.toolbarMode).toBe(true);
  });

  it('drops the anchor when edit mode turns off so re-entering starts clean', () => {
    const { result, rerender } = renderWithOpenToolbar();

    rerender({ active: false });
    rerender({ active: true });

    expect(result.current.toolbarMode).toBe(false);
    expect(result.current.hoveredElement).toBeNull();
  });
});

describe('resolveHoverableAnchorAtPoint image hit ownership', (): void => {
  function resolveHit(target: HTMLElement, stack: Element[]): HoveredElement | null {
    const original: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(document, 'elementsFromPoint');
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: (): Element[] => stack });
    try {
      return resolveHoverableAnchorAtPoint(target, 10, 10);
    } finally {
      if (original) Object.defineProperty(document, 'elementsFromPoint', original);
      else Reflect.deleteProperty(document, 'elementsFromPoint');
    }
  }

  it('keeps an empty accent below a card image selected as content', (): void => {
    const card: HTMLDivElement = document.createElement('div');
    const image: HTMLImageElement = document.createElement('img');
    image.src = '/card-photo.jpg';
    image.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 5);
    const body: HTMLDivElement = document.createElement('div');
    const accent: HTMLDivElement = document.createElement('div');
    const title: HTMLHeadingElement = document.createElement('h3');
    title.textContent = 'Card heading';
    body.append(accent, title);
    card.append(image, body);
    expect(resolveHit(accent, [accent, body, card])).toEqual({ type: 'content', element: accent });
  });

  it('selects the actual image behind an empty overlay', (): void => {
    const overlay: HTMLDivElement = document.createElement('div');
    const image: HTMLImageElement = document.createElement('img');
    image.src = '/covered-photo.jpg';
    image.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 100);
    expect(resolveHit(overlay, [overlay, image])).toMatchObject({ type: 'image', element: image });
  });

  it.each([
    '<div>Sale ends Friday</div>',
    '<div data-dev-content-key="hero.tagline"></div>',
  ])('preserves content ownership over in-bounds media: %s', (markup: string): void => {
    const host: HTMLDivElement = document.createElement('div');
    host.innerHTML = markup;
    const block: HTMLElement = host.firstElementChild as HTMLElement;
    const image: HTMLImageElement = document.createElement('img');
    image.src = '/covered-photo.jpg';
    image.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 100);

    expect(resolveHit(block, [block, image])).toEqual({ type: 'content', element: block });
  });

  it('selects the rendered image in a zero-size picture behind an empty overlay', (): void => {
    const host: HTMLDivElement = document.createElement('div');
    const picture: HTMLPictureElement = document.createElement('picture');
    const image: HTMLImageElement = document.createElement('img');
    image.src = '/covered-photo.jpg';
    image.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 100);
    picture.append(image);
    const overlay: HTMLDivElement = document.createElement('div');
    host.append(picture, overlay);

    expect(resolveHit(overlay, [overlay, host])).toMatchObject({ type: 'image', element: image });
  });

  it('selects background video beneath an empty overlay with container selection enabled', (): void => {
    const host: HTMLDivElement = document.createElement('div');
    host.setAttribute('data-dev-id', 'hero');
    host.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 1000, 800);
    const video: HTMLVideoElement = document.createElement('video');
    video.src = '/background.mp4';
    video.style.pointerEvents = 'none';
    video.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 1000, 800);
    const overlay: HTMLDivElement = document.createElement('div');
    host.append(video, overlay);
    setContainerSelectEnabled(true);
    try {
      expect(resolveHit(overlay, [overlay, host])).toMatchObject({
        type: 'image', element: video, isVideo: true,
      });
    } finally {
      setContainerSelectEnabled(false);
    }
  });

  it('selects pointer-events-none media returned through its hit-tested host', (): void => {
    const host: HTMLDivElement = document.createElement('div');
    const video: HTMLVideoElement = document.createElement('video');
    video.src = '/background.mp4';
    video.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 100);
    const overlay: HTMLDivElement = document.createElement('div');
    host.append(video, overlay);

    expect(resolveHit(overlay, [overlay, host])).toMatchObject({
      type: 'image',
      element: video,
      isVideo: true,
    });
  });
});

describe('container tier in resolveHoverableAnchor', () => {
  function sizeOf(element: HTMLElement, width: number, height: number): HTMLElement {
    element.getBoundingClientRect = (): DOMRect => ({
      top: 0, left: 0, right: width, bottom: height, width, height, x: 0, y: 0, toJSON: () => {},
    } as DOMRect);
    return element;
  }

  function makeSection(width: number = 1000, height: number = 800): HTMLElement {
    const section: HTMLElement = document.createElement('section');
    section.setAttribute('data-dev-id', 'sec123');
    section.setAttribute('data-dev-file', 'src/pages/index.tsx');
    return sizeOf(section, width, height);
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    setContainerSelectEnabled(true);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    setContainerSelectEnabled(false);
  });

  it('resolves a source-mapped section as a container', () => {
    const section = makeSection();
    document.body.appendChild(section);

    const anchor = resolveHoverableAnchor(section);

    expect(anchor).toEqual({ type: 'container', element: section });
  });

  it('resolves nothing for a section when the flag is off, which is what ships', () => {
    setContainerSelectEnabled(false);
    const section = makeSection();
    document.body.appendChild(section);

    expect(resolveHoverableAnchor(section)).toBeNull();
  });

  it('lets a heading inside a selectable section still win, so text selection is unchanged', () => {
    const section = makeSection();
    const heading = sizeOf(document.createElement('h2'), 400, 40);
    heading.textContent = 'Results speak';
    section.appendChild(heading);
    document.body.appendChild(section);

    const anchor = resolveHoverableAnchor(heading);

    expect(anchor?.type).toBe('content');
    expect(anchor?.element).toBe(heading);
  });

  it('resolves the section, not its child image, when the section itself is the target', () => {
    const section = makeSection();
    const img = document.createElement('img');
    img.src = 'https://example.com/hero.png';
    section.appendChild(img);
    document.body.appendChild(section);

    const anchor = resolveHoverableAnchor(section);

    expect(anchor?.type).toBe('container');
    expect(anchor?.element).toBe(section);
  });

  it('still resolves the image when the image itself is the target', () => {
    const section = makeSection();
    const img = document.createElement('img');
    img.src = 'https://example.com/hero.png';
    section.appendChild(img);
    document.body.appendChild(section);

    const anchor = resolveHoverableAnchor(img);

    expect(anchor?.type).toBe('image');
    expect(anchor?.element).toBe(img);
  });

  it('resolves a small source-mapped card as a container, not as generic small content', () => {
    const card = sizeOf(document.createElement('div'), 300, 200);
    card.setAttribute('data-dev-id', 'card123');
    const heading = sizeOf(document.createElement('h3'), 260, 30);
    heading.textContent = 'Fast shipping';
    card.appendChild(heading);
    document.body.appendChild(card);

    const anchor = resolveHoverableAnchor(card);

    expect(anchor?.type).toBe('container');
    expect(anchor?.element).toBe(card);
  });

  it('keeps a small card that holds its own text resolving as content', () => {
    const card = sizeOf(document.createElement('div'), 300, 200);
    card.setAttribute('data-dev-id', 'card123');
    card.appendChild(document.createTextNode('Fast shipping'));
    document.body.appendChild(card);

    const anchor = resolveHoverableAnchor(card);

    expect(anchor?.type).toBe('content');
    expect(anchor?.element).toBe(card);
  });

  it('resolves a small source-mapped card as content when the flag is off, which is what ships', () => {
    setContainerSelectEnabled(false);
    const card = sizeOf(document.createElement('div'), 300, 200);
    card.setAttribute('data-dev-id', 'card123');
    card.appendChild(sizeOf(document.createElement('h3'), 260, 30));
    document.body.appendChild(card);

    expect(resolveHoverableAnchor(card)?.type).toBe('content');
  });

  it('lets a heading inside a small card take the hover once the card is a container', () => {
    const card = sizeOf(document.createElement('div'), 300, 200);
    card.setAttribute('data-dev-id', 'card123');
    const heading = sizeOf(document.createElement('h3'), 260, 30);
    heading.textContent = 'Fast shipping';
    card.appendChild(heading);
    document.body.appendChild(card);

    expect(isNonRetainingContainerAnchor(resolveHoverableAnchor(card))).toBe(true);
    expect(resolveHoverableAnchor(heading)?.element).toBe(heading);
  });

  it('skips the container tier entirely when asked to, which is how annotation-box ranking runs', () => {
    const section = makeSection();
    document.body.appendChild(section);

    expect(resolveHoverableAnchor(section, 'skip')).toBeNull();
  });

  it('keeps a section anchor out of annotation-box ranking', () => {
    const section = makeSection();
    document.body.appendChild(section);
    document.elementsFromPoint = ((): Element[] => [section]) as typeof document.elementsFromPoint;

    const resolved = resolveAnchorInRect({ x: 0, y: 0, width: 600, height: 400 }, 0, 0);

    expect(resolved).toBeNull();
  });
});

describe('container click consumes the preview event', () => {
  function makeSection(): HTMLElement {
    const section: HTMLElement = document.createElement('section');
    section.setAttribute('data-dev-id', 'sec123');
    section.setAttribute('data-dev-file', 'src/pages/index.tsx');
    section.getBoundingClientRect = (): DOMRect => ({
      top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0,
      toJSON: () => {},
    } as DOMRect);
    return section;
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    setContainerSelectEnabled(true);
    document.elementsFromPoint = ((): Element[] => []) as typeof document.elementsFromPoint;
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    setContainerSelectEnabled(false);
  });

  it('stops a trusted container click from reaching the customer section handler', () => {
    const section = makeSection();
    const customerClick = vi.fn();
    section.addEventListener('click', customerClick);
    document.body.appendChild(section);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      section.dispatchEvent(event);
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.type).toBe('container');
    expect(result.current.hoveredElement?.element).toBe(section);
    expect(event.defaultPrevented).toBe(true);
    expect(customerClick).not.toHaveBeenCalled();
  });

  it('stands down on a conformable-array card so the conform flow keeps the click', () => {
    const host: HTMLElement = document.createElement('div');
    host.setAttribute('data-dev-conformable-array', 'stats');
    host.setAttribute('data-dev-conformable-page', 'src/pages/index.tsx');
    const card: HTMLElement = makeSection();
    host.appendChild(card);
    document.body.appendChild(host);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      card.dispatchEvent(event);
    });

    expect(result.current.toolbarMode).toBe(false);
    expect(result.current.hoveredElement).toBeNull();
    expect(event.defaultPrevented).toBe(false);
  });

  it('still selects a container that is not inside a conformable array', () => {
    const host: HTMLElement = document.createElement('div');
    const card: HTMLElement = makeSection();
    host.appendChild(card);
    document.body.appendChild(host);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    act(() => {
      card.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    expect(result.current.toolbarMode).toBe(true);
    expect(result.current.hoveredElement?.element).toBe(card);
  });

  it('leaves a content click unconsumed so useTextEditing still owns that path', () => {
    const heading = document.createElement('h2');
    heading.textContent = 'Results speak';
    heading.setAttribute('data-dev-id', 'h2-1');
    heading.setAttribute('data-dev-file', 'src/pages/index.tsx');
    const customerClick = vi.fn();
    heading.addEventListener('click', customerClick);
    document.body.appendChild(heading);

    const editingRef = makeEditingRef();
    renderHook(() => useImageHoverDetection(true, editingRef));

    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      heading.dispatchEvent(event);
    });

    // Content anchors are consumed by useTextEditing, not this hook — bubble
    // listeners still see the event when only this hook is mounted.
    expect(event.defaultPrevented).toBe(false);
    expect(customerClick).toHaveBeenCalledTimes(1);
  });
});

describe('hover retargeting between a leaf and its enclosing container', () => {
  function rect(top: number, left: number, width: number, height: number): DOMRect {
    return {
      top, left, right: left + width, bottom: top + height, width, height, x: left, y: top,
      toJSON: () => {},
    } as DOMRect;
  }

  function fireMouseOverAt(target: HTMLElement, clientX: number, clientY: number): void {
    act(() => {
      target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX, clientY }));
    });
  }

  let section: HTMLElement;
  let heading: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
    setContainerSelectEnabled(true);

    section = document.createElement('section');
    section.setAttribute('data-dev-id', 'sec123');
    section.setAttribute('data-dev-file', 'src/pages/index.tsx');
    section.getBoundingClientRect = (): DOMRect => rect(0, 0, 1000, 800);

    heading = document.createElement('h2');
    heading.textContent = 'Results speak';
    heading.getBoundingClientRect = (): DOMRect => rect(300, 0, 400, 40);

    section.appendChild(heading);
    document.body.appendChild(section);
    document.elementsFromPoint = ((): Element[] => []) as typeof document.elementsFromPoint;
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    vi.useRealTimers();
    setContainerSelectEnabled(false);
  });

  function hoverHeadingFirst() {
    const editingRef = makeEditingRef();
    const rendered = renderHook(() => useImageHoverDetection(true, editingRef));
    fireMouseOverAt(heading, 200, 320);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(rendered.result.current.hoveredElement?.element).toBe(heading);
    return rendered;
  }

  it('retargets to the section when the pointer leaves the heading for the section padding', () => {
    const { result } = hoverHeadingFirst();

    fireMouseOverAt(section, 900, 100);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current.hoveredElement?.type).toBe('container');
    expect(result.current.hoveredElement?.element).toBe(section);
  });

  it('keeps the heading while the pointer is still over it, preserving the anti-flicker guard', () => {
    const { result } = hoverHeadingFirst();

    fireMouseOverAt(section, 200, 320);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current.hoveredElement?.element).toBe(heading);
  });

  it('keeps the heading when the pointer moves into the section padding with the flag off', () => {
    setContainerSelectEnabled(false);
    const { result } = hoverHeadingFirst();

    fireMouseOverAt(section, 900, 100);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current.hoveredElement?.element).toBe(heading);
  });

  it('lets a tracked container hand the hover to a heading inside it', () => {
    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireMouseOverAt(section, 900, 100);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.hoveredElement?.element).toBe(section);

    fireMouseOverAt(heading, 200, 320);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current.hoveredElement?.type).toBe('content');
    expect(result.current.hoveredElement?.element).toBe(heading);
  });

  it('releases a tracked container on mouseout instead of clinging until the pointer leaves it', () => {
    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    fireMouseOverAt(section, 900, 100);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.hoveredElement?.element).toBe(section);

    act(() => {
      section.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, clientX: 500, clientY: 400 }));
      vi.advanceTimersByTime(400);
    });

    expect(result.current.hoveredElement).toBeNull();
  });
});

describe('isNonRetainingContainerAnchor', () => {
  it('is true only for a container anchor, the one kind that must not hold the hover', () => {
    const el = document.createElement('section');
    expect(isNonRetainingContainerAnchor({ type: 'container', element: el })).toBe(true);
    expect(isNonRetainingContainerAnchor({ type: 'content', element: el })).toBe(false);
    expect(isNonRetainingContainerAnchor(null)).toBe(false);
  });

  it('is false for an image anchor, so media keeps its retention behaviour', () => {
    const img = document.createElement('img');
    expect(isNonRetainingContainerAnchor({
      type: 'image', element: img, imageUrl: 'x', isMediaSlot: false, slotPath: null, isVideo: false,
    })).toBe(false);
  });
});

describe('pointerPosition for edit hover tag', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    setContainerSelectEnabled(true);
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    setContainerSelectEnabled(false);
    vi.useRealTimers();
  });

  function appendHeading(tag: string = 'h2'): HTMLHeadingElement {
    const heading = document.createElement(tag) as HTMLHeadingElement;
    heading.textContent = 'Hello';
    heading.getBoundingClientRect = (): DOMRect => ({
      top: 100, left: 50, right: 250, bottom: 140, width: 200, height: 40, x: 50, y: 100,
      toJSON: () => {},
    } as DOMRect);
    document.body.appendChild(heading);
    document.elementsFromPoint = ((): Element[] => []) as typeof document.elementsFromPoint;
    return heading;
  }

  function flushPointerRaf(): void {
    act(() => {
      vi.advanceTimersByTime(16);
    });
  }

  it('tracks client coordinates while hovering a content element', () => {
    const heading = appendHeading();
    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    act(() => {
      heading.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 120, clientY: 110 }));
      vi.advanceTimersByTime(200);
    });

    expect(result.current.hoveredElement?.element).toBe(heading);

    act(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 130, clientY: 115 }));
    });
    flushPointerRaf();

    expect(result.current.pointerPosition).toEqual({ x: 130, y: 115 });
  });

  it('clears pointerPosition when hover clears', () => {
    const heading = appendHeading();
    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    act(() => {
      heading.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 120, clientY: 110 }));
      vi.advanceTimersByTime(200);
    });
    expect(result.current.pointerPosition).not.toBeNull();

    act(() => {
      heading.dispatchEvent(new MouseEvent('mouseout', {
        bubbles: true, clientX: 500, clientY: 500, relatedTarget: document.body,
      }));
      vi.advanceTimersByTime(400);
    });

    expect(result.current.hoveredElement).toBeNull();
    expect(result.current.pointerPosition).toBeNull();
  });

  it('clears pointerPosition when a new show timer starts and commits latest coords', () => {
    const first = appendHeading('h1');
    const second = document.createElement('h2');
    second.textContent = 'World';
    second.getBoundingClientRect = (): DOMRect => ({
      top: 200, left: 50, right: 250, bottom: 240, width: 200, height: 40, x: 50, y: 200,
      toJSON: () => {},
    } as DOMRect);
    document.body.appendChild(second);

    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    act(() => {
      first.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 100, clientY: 110 }));
      vi.advanceTimersByTime(150);
    });
    expect(result.current.pointerPosition).toEqual({ x: 100, y: 110 });
    expect(result.current.hoveredElement?.element).toBe(first);

    act(() => {
      second.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 140, clientY: 210 }));
    });
    expect(result.current.pointerPosition).toBeNull();

    act(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 155, clientY: 220 }));
    });
    expect(result.current.pointerPosition).toBeNull();

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current.hoveredElement?.element).toBe(second);
    expect(result.current.pointerPosition).toEqual({ x: 155, y: 220 });
  });

  it('does not update pointerPosition while toolbarMode is open', () => {
    const heading = appendHeading();
    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    act(() => {
      heading.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 120, clientY: 110 }));
      vi.advanceTimersByTime(200);
    });
    expect(result.current.pointerPosition).toEqual({ x: 120, y: 110 });

    act(() => {
      fireClick(heading);
    });
    expect(result.current.toolbarMode).toBe(true);
    const parked: { x: number; y: number } | null = result.current.pointerPosition;

    act(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 300, clientY: 300 }));
    });
    flushPointerRaf();

    expect(result.current.pointerPosition).toEqual(parked);
  });

  it('never commits pointerPosition while container select is off, so no hover-label state churn ships', () => {
    setContainerSelectEnabled(false);
    const heading = appendHeading();
    const editingRef = makeEditingRef();
    const { result } = renderHook(() => useImageHoverDetection(true, editingRef));

    act(() => {
      heading.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 120, clientY: 110 }));
      vi.advanceTimersByTime(200);
    });
    expect(result.current.hoveredElement?.element).toBe(heading);

    act(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 130, clientY: 115 }));
    });
    flushPointerRaf();

    expect(result.current.pointerPosition).toBeNull();
  });
});
