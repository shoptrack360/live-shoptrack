/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
import { createElement } from 'react';
import type { HoveredElement } from '../../hooks/useImageHoverDetection';
import { isOriginAllowed, safePostMessage } from '../../utils/postMessage';
import {
  isClickable,
  isListElement,
  isTextBlockElement,
  isTextElement,
  isTextFixSaveable,
} from '../../utils/element-detection';
import { ESTIMATED_NON_TEXT_BAR_WIDTH, HOVER_BAR_REPOSITIONED_EVENT, HOVER_BAR_VIEWPORT_CHANGE_EVENT } from '../../utils/hover-bar-placement';
import { trackEventBus } from '../../utils/eventBus';
import { MIN_ZOOM, ZOOM_STEP } from '../../hooks/useMediaReposition';
import { computePopoverPlacement } from '../ElementHoverBar';

type ImageHoveredElement = Extract<HoveredElement, { type: 'image' }>;

const textFixMock = vi.hoisted(() => ({
  request: vi.fn(),
  accept: vi.fn(),
  reject: vi.fn(),
  reset: vi.fn(),
}));

const formatOverrideControlsMock = vi.hoisted(() => ({
  render: vi.fn(),
}));

const quickEditBarMock = vi.hoisted(() => ({
  render: vi.fn(),
}));

vi.mock('../../utils/postMessage', () => ({
  safePostMessage: vi.fn(),
  isOriginAllowed: vi.fn(() => true),
}));

vi.mock('../../utils/element-helpers', () => ({
  extractDevContext: vi.fn(() => ({ devId: 'test-id', fileName: 'test.tsx', lineNumber: 1, componentName: 'Test' })),
  generatePreciseSelector: vi.fn(() => 'div > img'),
  getElementClassName: vi.fn((el: HTMLElement) => el.className),
}));

vi.mock('../../utils/translations', async () => {
  return await vi.importActual<typeof import('../../utils/translations')>('../../utils/translations');
});

vi.mock('../../utils/device', () => ({
  isTouchDevice: vi.fn(() => false),
}));

vi.mock('../../utils/element-detection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/element-detection')>()),
  isClickable: vi.fn(() => false),
  isTextElement: vi.fn(() => false),
  isTextBlockElement: vi.fn(() => false),
  isListElement: vi.fn(() => false),
  isTextFixSaveable: vi.fn(() => true),
  isDevToolsElement: vi.fn(() => false),
  isInsideNavSurface: vi.fn(() => false),
  CONTAINER_TAGS: new Set(['div', 'section', 'main', 'article', 'nav', 'header', 'footer', 'aside', 'form']),
}));

vi.mock('../../utils/selection-overlay', () => ({
  showSelectionOverlay: vi.fn(),
  clearSelectionOverlay: vi.fn(),
  addNumberedOverlay: vi.fn(),
  removeNumberedOverlay: vi.fn(),
  getNextSelectionNumber: vi.fn(() => 1),
}));

vi.mock('../../utils/popover-coordinator', () => ({
  nextOpenMenu: vi.fn(() => null),
}));

vi.mock('../../hooks/useTextFix', () => ({
  useTextFix: vi.fn(() => ({
    state: { status: 'idle' },
    request: textFixMock.request,
    accept: textFixMock.accept,
    reject: textFixMock.reject,
    reset: textFixMock.reset,
  })),
}));

vi.mock('../TextFixPopover', () => ({ default: () => null, TextFixPopover: () => null }));
vi.mock('../TextFixButton', () => ({ default: () => <button title="mock-textfix" /> }));
vi.mock('../QuickEditBar', async () => {
  const actual = await vi.importActual<typeof import('../QuickEditBar')>('../QuickEditBar');
  return {
    QuickEditBar: (props: Parameters<typeof actual.QuickEditBar>[0]) => {
      quickEditBarMock.render(props);
      return <div title="mock-quickeditbar" style={{ display: 'contents' }}><actual.QuickEditBar {...props} /></div>;
    },
  };
});
// Text-formatting buttons are stubbed as titled buttons (not null) so their
// presence/absence is assertable — this is how the loop-rendered gating tests
// observe whether the formatting group renders.
vi.mock('../TextAlignButton', () => ({ default: () => <button title="mock-textalign" /> }));
vi.mock('../BoldButton', () => ({ default: () => <button title="mock-bold" /> }));
vi.mock('../ItalicButton', () => ({ default: () => <button title="mock-italic" /> }));
vi.mock('../TextColorButton', () => ({ default: () => <button title="mock-textcolor" /> }));
vi.mock('../TextSizeStepperButton', () => ({ default: () => <button title="mock-textsize" /> }));
vi.mock('../FontFamilyButton', () => ({ default: () => <button title="mock-fontfamily" /> }));
vi.mock('../ListTypeButton', () => ({ default: () => <button title="mock-listtype" /> }));
vi.mock('../FormatOverrideControls', () => ({
  default: (props: unknown) => {
    formatOverrideControlsMock.render(props);
    return (
      <>
        <button title="Bound format controls" />
        <button title="mock-textsize" />
      </>
    );
  },
}));

import ElementHoverBar from '../ElementHoverBar';
import { setTranslations } from '../../utils/translations';

function makeImageElement(attrs: Record<string, string> = {}): HTMLElement {
  const img = document.createElement('img');
  img.src = 'https://commerce-cdn.example.com/product-1.jpg';
  Object.entries(attrs).forEach(([key, value]) => img.setAttribute(key, value));
  img.getBoundingClientRect = vi.fn(() => ({
    top: 100, left: 100, width: 200, height: 200, right: 300, bottom: 300, x: 100, y: 100, toJSON: () => {},
  } as DOMRect));
  document.body.appendChild(img);
  return img;
}

function makeImageHover(
  element: HTMLElement,
  overrides: Partial<Omit<ImageHoveredElement, 'type' | 'element'>> = {},
): ImageHoveredElement {
  return {
    type: 'image',
    element,
    imageUrl: 'https://commerce-cdn.example.com/product-1.jpg',
    isMediaSlot: false,
    slotPath: null,
    isVideo: false,
    ...overrides,
  };
}

// toolbarMode is owned by useImageHoverDetection in production, but for unit
// tests we render with toolbarMode=true directly to exercise the open-bar UI.
function renderHoverBar(
  hoveredElement: HoveredElement,
  nonTextBarEnabled: boolean = false,
  setToolbarMode: (open: boolean) => void = vi.fn(),
  askAiroToolbarEnabled: boolean = false,
) {
  return render(
    createElement(ElementHoverBar, {
      hoveredElement,
      isMultiSelectActive: false,
      toolbarMode: true,
      setToolbarMode,
      onMouseEnter: vi.fn(),
      onMouseLeave: vi.fn(),
      saveStatus: 'idle',
      nonTextBarEnabled,
      askAiroToolbarEnabled,
    })
  );
}

function openToolbar(element: HTMLElement): void {
  fireEvent.click(element);
  const properties: HTMLElement | null = screen.queryByRole('button', { name: 'Properties' });
  if (properties) fireEvent.click(properties);
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.mocked(isClickable).mockReturnValue(false);
  vi.mocked(isTextElement).mockReturnValue(false);
  vi.mocked(isTextBlockElement).mockReturnValue(false);
  vi.mocked(isListElement).mockReturnValue(false);
  vi.mocked(isTextFixSaveable).mockReturnValue(true);
  document.body.innerHTML = '';
  document.body.style.paddingBottom = '';
  vi.unstubAllEnvs();
  vi.stubGlobal('ResizeObserver', class ResizeObserver {
    observe = vi.fn();
    disconnect = vi.fn();
  });
});

afterEach(() => {
  setTranslations({ devtools_ask_airo: '' });
});

function makeTextElement(attrs: Record<string, string>): HTMLElement {
  const paragraph: HTMLElement = document.createElement('p');
  paragraph.textContent = 'Welcome to our studio';
  Object.entries(attrs).forEach(([key, value]) => paragraph.setAttribute(key, value));
  document.body.appendChild(paragraph);
  return paragraph;
}

function renderContentHover(element: HTMLElement, cmsInlineEditEnabled: boolean) {
  return render(
    createElement(ElementHoverBar, {
      hoveredElement: { type: 'content', element },
      isMultiSelectActive: false,
      toolbarMode: false,
      setToolbarMode: vi.fn(),
      onMouseEnter: vi.fn(),
      onMouseLeave: vi.fn(),
      saveStatus: 'idle',
      cmsInlineEditEnabled,
    })
  );
}

describe('ElementHoverBar - hover cursor', () => {
  it('shows the text cursor over source-mapped editable text', () => {
    const paragraph: HTMLElement = makeTextElement({ 'data-dev-file': 'src/pages/index.tsx', 'data-dev-editable': 'text' });

    renderContentHover(paragraph, false);

    expect(paragraph.style.cursor).toBe('text');
  });

  it('shows the text cursor over content-bound text only when CMS inline editing is on', () => {
    const control: HTMLElement = makeTextElement({ 'data-dev-content-key': 'hero.title' });
    const { unmount } = renderContentHover(control, false);
    expect(control.style.cursor).toBe('pointer');
    unmount();

    const treatment: HTMLElement = makeTextElement({ 'data-dev-content-key': 'hero.title' });
    renderContentHover(treatment, true);
    expect(treatment.style.cursor).toBe('text');
  });

  it('shows the text cursor over an inline-only heading that a click opens for editing', () => {
    const wrapper: HTMLElement = document.createElement('div');
    const heading: HTMLElement = document.createElement('i');
    heading.setAttribute('data-dev-file', 'src/pages/index.tsx');
    heading.textContent = 'Crafted with care';
    wrapper.appendChild(heading);
    document.body.appendChild(wrapper);

    renderContentHover(heading, false);

    expect(heading.style.cursor).toBe('text');
  });

  it('shows the text cursor over a block with a manual line break, matching the click resolver', () => {
    // The hover anchor is always the absorbed block (deferToAbsorber bubbles an
    // inline child like <span>/<strong> up to its nearest p/h*/li/etc. ancestor
    // before ElementHoverBar ever sees it), never the raw inline child a click
    // can land on. findEditableContainer already resolves that block directly —
    // reaching the same "editable" outcome resolveEditableContainer/findBrSegment
    // give a click landing anywhere inside it, including on either side of the
    // <br>. No bare-text-node caret lookup (findBrSegment's wrapBareTextNode) is
    // needed to answer the cursor's yes/no question.
    const heading: HTMLElement = document.createElement('h1');
    heading.setAttribute('data-dev-file', 'src/pages/index.tsx');
    heading.setAttribute('data-dev-editable', 'text');
    heading.innerHTML = 'Hello<br /><span>World</span>';
    document.body.appendChild(heading);

    renderContentHover(heading, false);

    expect(heading.style.cursor).toBe('text');
  });

  it('keeps the pointer over read-only content text even when CMS inline editing is on', () => {
    const paragraph: HTMLElement = makeTextElement({
      'data-dev-content-key': 'directory.items[0].name',
      'data-dev-content-readonly': '',
    });

    renderContentHover(paragraph, true);

    expect(paragraph.style.cursor).toBe('pointer');
  });

  it('keeps the pointer over an image anchor', () => {
    const img: HTMLElement = makeImageElement();

    renderHoverBar(makeImageHover(img));

    expect(img.style.cursor).toBe('pointer');
  });

  it('clears the cursor when the hover bar unmounts', () => {
    const paragraph: HTMLElement = makeTextElement({ 'data-dev-file': 'src/pages/index.tsx', 'data-dev-editable': 'text' });
    const { unmount } = renderContentHover(paragraph, false);

    unmount();

    expect(paragraph.style.cursor).toBe('');
  });
});

describe('ElementHoverBar - viewport gutter changes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('measures the shell when a hovered element first opens its toolbar', () => {
    vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, width: 1024, height: 768, right: 1024, bottom: 768, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const originalRect: typeof Element.prototype.getBoundingClientRect = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element): DOMRect {
      if (this.firstElementChild?.classList.contains('edit-mode-hover-bar')) {
        return { top: 0, left: 0, width: 600, height: 48, right: 600, bottom: 48, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      }
      return originalRect.call(this);
    });
    const image: HTMLElement = makeImageElement();
    image.getBoundingClientRect = vi.fn((): DOMRect => ({
      top: 100, left: 700, width: 100, height: 200, right: 800, bottom: 300, x: 700, y: 100, toJSON: () => ({}),
    } as DOMRect));
    const props: Parameters<typeof ElementHoverBar>[0] = {
      hoveredElement: makeImageHover(image),
      isMultiSelectActive: false,
      toolbarMode: false,
      setToolbarMode: vi.fn(),
      onMouseEnter: vi.fn(),
      onMouseLeave: vi.fn(),
      saveStatus: 'idle',
    };
    const view: ReturnType<typeof render> = render(createElement(ElementHoverBar, props));
    expect(document.querySelector('.edit-mode-hover-bar')).toBeNull();

    view.rerender(createElement(ElementHoverBar, { ...props, toolbarMode: true }));

    const shell: HTMLElement | null = document.querySelector('.edit-mode-hover-bar')?.parentElement ?? null;
    expect(shell?.style.left).toBe('800px');
    expect(shell?.style.transform).toBe('translateX(-100%)');
  });

  it('notifies portaled menus after either position coordinate commits, without notifying for unchanged coordinates', async () => {
    vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, width: 1024, height: 768, right: 1024, bottom: 768, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
    const image: HTMLElement = makeImageElement();
    renderHoverBar(makeImageHover(image));
    const shell: HTMLElement = document.querySelector('.edit-mode-hover-bar')!.parentElement!;
    await waitFor(() => expect(shell.style.top).toBe('316px'));
    const initialLeft: string = shell.style.left;
    const committedPosition: Mock<() => { top: string; left: string }> = vi.fn((): { top: string; left: string } => ({
      top: shell.style.top,
      left: shell.style.left,
    }));
    window.addEventListener(HOVER_BAR_REPOSITIONED_EVENT, committedPosition);
    try {
      act(() => window.dispatchEvent(new Event('resize')));
      expect(committedPosition).not.toHaveBeenCalled();

      document.body.style.paddingBottom = '500px';
      act(() => window.dispatchEvent(new Event(HOVER_BAR_VIEWPORT_CHANGE_EVENT)));
      await waitFor(() => expect(committedPosition).toHaveReturnedWith({ top: '84px', left: initialLeft }));
      expect(committedPosition).toHaveBeenCalledTimes(1);

      committedPosition.mockClear();
      const bounds: DOMRect = image.getBoundingClientRect();
      vi.mocked(image.getBoundingClientRect).mockReturnValue({ ...bounds, left: bounds.left + 40, right: bounds.right + 40, x: bounds.x + 40 });
      act(() => window.dispatchEvent(new Event('resize')));
      await waitFor(() => expect(committedPosition).toHaveReturnedWith({ top: '84px', left: `${parseFloat(initialLeft) + 40}px` }));
      expect(committedPosition).toHaveBeenCalledTimes(1);

      act(() => window.dispatchEvent(new Event('resize')));
      expect(committedPosition).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(HOVER_BAR_REPOSITIONED_EVENT, committedPosition);
    }
  });

  it('repositions when the hover-bar viewport changes', async () => {
    vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, width: 1024, height: 768, right: 1024, bottom: 768, x: 0, y: 0, toJSON: () => {},
    } as DOMRect);
    const img: HTMLElement = makeImageElement();
    const hovered: ImageHoveredElement = makeImageHover(img);

    renderHoverBar(hovered);

    // Solid HoverBar applies barStyle (top/left) on the outer shell; the
    // `.edit-mode-hover-bar` scroll row does not carry position. Re-query
    // inside waitFor so CI sees the committed effect, not the empty initial style.
    await waitFor(() => {
      const shell: HTMLElement | null = document.querySelector('.edit-mode-hover-bar')?.parentElement ?? null;
      expect(shell).not.toBeNull();
      expect(shell?.style.top).toBe('316px');
    });

    document.body.style.paddingBottom = '500px';
    act(() => {
      window.dispatchEvent(new Event(HOVER_BAR_VIEWPORT_CHANGE_EVENT));
    });

    await waitFor(() => {
      const shell: HTMLElement | null = document.querySelector('.edit-mode-hover-bar')?.parentElement ?? null;
      expect(shell).not.toBeNull();
      expect(shell?.style.top).toBe('84px');
    });
  });
});

describe('ElementHoverBar - Commerce product image gating', () => {
  it('shows Replace/Modify for images on non-Commerce apps', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');

    const img = makeImageElement();
    const hovered = makeImageHover(img);

    renderHoverBar(hovered);

    openToolbar(img);

    expect(await screen.findByRole('button', { name: 'Replace' })).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Modify' })).not.toBeNull();
  });

  it('hides Replace/Modify for Commerce product images (no data-dev-id, not a media slot)', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', 'store-123');

    const img = makeImageElement(); // No data-dev-id
    const hovered = makeImageHover(img);

    renderHoverBar(hovered);
    openToolbar(img);

    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Modify' })).toBeNull();
  });

  it('shows Replace/Modify for Commerce app images that ARE media slots', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', 'store-123');

    const img = makeImageElement();
    const hovered = makeImageHover(img, {
      imageUrl: '/airo-assets/images/hero.jpg',
      isMediaSlot: true,
      slotPath: 'hero',
    });

    renderHoverBar(hovered);
    openToolbar(img);

    expect(await screen.findByRole('button', { name: 'Replace' })).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Modify' })).not.toBeNull();
  });

  it('shows Replace/Modify for Commerce app images with data-dev-id (user source code)', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', 'store-123');

    const img = makeImageElement({ 'data-dev-id': 'src/pages/index.tsx:15' });
    const hovered = makeImageHover(img, {
      imageUrl: 'https://example.com/banner.jpg',
    });

    renderHoverBar(hovered);
    openToolbar(img);

    expect(await screen.findByRole('button', { name: 'Replace' })).not.toBeNull();
    expect(await screen.findByRole('button', { name: 'Modify' })).not.toBeNull();
  });

  it('preserves reference access but hides Ask Airo for Commerce product images', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', 'store-123');

    const img = makeImageElement();
    const hovered = makeImageHover(img);

    renderHoverBar(hovered);
    openToolbar(img);

    expect(await screen.findByRole('button', { name: 'Add as reference' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to Ask Airo' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('hides image mutation actions for direct-DOM Commerce product images', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');

    const root = document.createElement('article');
    root.setAttribute('data-dev-source-origin', 'commerce');
    root.setAttribute('data-dev-commerce-product-id', 'sku-group-1');
    const img = makeImageElement({ 'data-dev-id': 'src/pages/Product.tsx:15' });
    root.appendChild(img);
    document.body.appendChild(root);
    const hovered = makeImageHover(img);

    renderHoverBar(hovered);
    openToolbar(img);

    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Modify' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

describe('ElementHoverBar - Commerce product text gating', () => {
  it('preserves reference access but hides Ask Airo for direct-DOM Commerce product text', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);

    const root = document.createElement('article');
    root.setAttribute('data-dev-source-origin', 'commerce');
    root.setAttribute('data-dev-commerce-product-id', 'sku-group-1');
    const h2 = document.createElement('h2');
    h2.textContent = 'Commerce product';
    h2.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 50, right: 300, bottom: 150, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    root.appendChild(h2);
    document.body.appendChild(root);

    renderHoverBar({ type: 'content', element: h2 });
    openToolbar(h2);

    expect(await screen.findByRole('button', { name: 'Add as reference' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to Ask Airo' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('ElementHoverBar - commerce Ask Airo guard', () => {
  for (const enabled of [false, true]) {
    for (const kind of ['text', 'image'] as const) {
      it(`blocks Ask Airo for commerce ${kind} with the flag ${enabled ? 'on' : 'off'}, with the non-text bar enabled, including reopen`, () => {
        const element: HTMLElement = makeImageElement();
        if (kind === 'text') {
          element.setAttribute('data-dev-source-origin', 'commerce');
          vi.mocked(isTextElement).mockReturnValue(true);
        } else {
          vi.stubEnv('VITE_GODADDY_STORE_ID', 'store-123');
        }
        const props: Parameters<typeof ElementHoverBar>[0] = {
          hoveredElement: kind === 'image' ? makeImageHover(element) : { type: 'content', element },
          isMultiSelectActive: false,
          toolbarMode: true,
          setToolbarMode: vi.fn(),
          onMouseEnter: vi.fn(),
          onMouseLeave: vi.fn(),
          askAiroToolbarEnabled: enabled,
          nonTextBarEnabled: true,
          saveStatus: 'idle',
        };
        const { rerender } = render(createElement(ElementHoverBar, props));
        const assertBlocked = (): void => {
          expect(screen.queryByRole('textbox')).toBeNull();
          expect(screen.queryByRole('button', { name: 'Ask Airo' })).toBeNull();
          expect(screen.queryByRole('button', { name: 'Back to Ask Airo' })).toBeNull();
          expect(screen.getByRole('button', { name: 'Add as reference' })).toBeTruthy();
        };
        assertBlocked();

        rerender(createElement(ElementHoverBar, { ...props, toolbarMode: false }));
        rerender(createElement(ElementHoverBar, props));
        assertBlocked();
      });
    }
  }
});

describe('ElementHoverBar - link follow bar', () => {
  it('shows link follow bar below links and removes toolbar follow icon', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isClickable).mockReturnValue(true);

    const anchor = document.createElement('a');
    anchor.href = 'https://loom.com/share/c587cabe155a499fa63ae88fe0d61d23';
    anchor.textContent = 'Loom';
    anchor.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 120, height: 24, right: 220, bottom: 124, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    document.body.appendChild(anchor);

    renderHoverBar({ type: 'content', element: anchor });
    openToolbar(anchor);

    expect(screen.queryByTitle('Follow link')).toBeNull();
    expect(await screen.findByTestId('devtools-link-follow-destination')).not.toBeNull();
    expect(screen.getByText('Go to: loom.com · /share')).toBeTruthy();
  });
});

describe('ElementHoverBar - bound text formatting gating', () => {
  it('shows bound format controls for eligible bound text', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);

    const h1 = document.createElement('h1');
    h1.textContent = 'Title';
    h1.setAttribute('data-dev-id', 'abc123');
    h1.setAttribute('data-dev-line', '7');
    h1.setAttribute('data-dev-file', '/app/src/pages/index.tsx');
    h1.setAttribute('data-dev-bound-text', 'true');
    h1.setAttribute('data-dev-bound-source-kind', 'bound-expression');
    h1.setAttribute('data-dev-bound-expression-hash', `sha256:${'a'.repeat(64)}`);
    h1.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 50, right: 300, bottom: 150, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    document.body.appendChild(h1);

    renderHoverBar({ type: 'content', element: h1 });
    openToolbar(h1);

    expect(await screen.findByTitle('Bound format controls')).not.toBeNull();
    expect(screen.getByTitle('mock-textsize')).not.toBeNull();
  });

  it('uses ancestor bound format controls for children inside bound text', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);

    const h1 = document.createElement('h1');
    h1.setAttribute('data-dev-id', 'abc123');
    h1.setAttribute('data-dev-line', '7');
    h1.setAttribute('data-dev-file', '/app/src/pages/index.tsx');
    h1.setAttribute('data-dev-bound-text', 'true');
    h1.setAttribute('data-dev-bound-source-kind', 'bound-expression');
    h1.setAttribute('data-dev-bound-expression-hash', `sha256:${'a'.repeat(64)}`);

    const child = document.createElement('span');
    child.textContent = 'Title';
    child.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 50, right: 300, bottom: 150, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    h1.appendChild(child);
    document.body.appendChild(h1);

    renderHoverBar({ type: 'content', element: child });
    openToolbar(child);

    expect(await screen.findByTitle('Bound format controls')).not.toBeNull();
    expect(formatOverrideControlsMock.render).toHaveBeenCalledWith(expect.objectContaining({ selectedElement: h1 }));
  });

  it('blocks bound format controls for loop-rendered bound text', async () => {
    const first = document.createElement('li');
    const second = document.createElement('li');
    for (const li of [first, second]) {
      li.textContent = 'Product';
      li.setAttribute('data-dev-id', 'loopid');
      li.setAttribute('data-dev-line', '9');
      li.setAttribute('data-dev-file', '/app/src/pages/index.tsx');
      li.setAttribute('data-dev-bound-text', 'true');
      li.setAttribute('data-dev-bound-source-kind', 'content-key-template');
      li.getBoundingClientRect = vi.fn(() => ({
        top: 100, left: 100, width: 200, height: 50, right: 300, bottom: 150, x: 100, y: 100, toJSON: () => {},
      } as DOMRect));
      document.body.appendChild(li);
    }

    renderHoverBar({ type: 'content', element: first });
    openToolbar(first);

    expect(await screen.findByRole('button', { name: 'Add as reference' })).not.toBeNull();
    expect(screen.queryByTitle('Bound format controls')).toBeNull();
  });
});

// AIROBUILD-4419: clicking a list item in a .map()-rendered list must still
// show the text-formatting toolbar. Previously the loop-rendered guard
// suppressed it (all mapped <li> share one data-dev-id/line).
describe('ElementHoverBar - loop-rendered text formatting (AIROBUILD-4419)', () => {
  function appendLoopLis(): HTMLElement {
    const first = document.createElement('li');
    const second = document.createElement('li');
    (['First item', 'Second item'] as const).forEach((text, i) => {
      const li = i === 0 ? first : second;
      li.textContent = text;
      li.setAttribute('data-dev-id', 'loopid');
      li.setAttribute('data-dev-line', '9');
      li.setAttribute('data-dev-file', '/app/src/pages/index.tsx');
      li.getBoundingClientRect = vi.fn(() => ({
        top: 100, left: 100, width: 200, height: 50, right: 300, bottom: 150, x: 100, y: 100, toJSON: () => {},
      } as DOMRect));
      document.body.appendChild(li);
    });
    return first;
  }

  it('shows the text-formatting toolbar for a loop-rendered <li>', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);
    vi.mocked(detection.isTextBlockElement).mockReturnValue(true);

    const first: HTMLElement = appendLoopLis();
    renderHoverBar({ type: 'content', element: first });
    openToolbar(first);

    expect(await screen.findByTitle('mock-bold')).not.toBeNull();
    expect(screen.getByTitle('mock-italic')).not.toBeNull();
    expect(screen.getByTitle('mock-textcolor')).not.toBeNull();
    expect(screen.getByTitle('mock-textsize')).not.toBeNull();
    expect(screen.getByTitle('mock-fontfamily')).not.toBeNull();
    expect(screen.getByTitle('mock-textalign')).not.toBeNull();
  });

  it('still shows the toolbar for a single-instance (non-loop) <li>', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);
    vi.mocked(detection.isTextBlockElement).mockReturnValue(true);

    const li: HTMLElement = document.createElement('li');
    li.textContent = 'Only item';
    li.setAttribute('data-dev-id', 'uniqueid');
    li.setAttribute('data-dev-line', '9');
    li.setAttribute('data-dev-file', '/app/src/pages/index.tsx');
    li.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 50, right: 300, bottom: 150, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    document.body.appendChild(li);

    renderHoverBar({ type: 'content', element: li });
    openToolbar(li);

    expect(await screen.findByTitle('mock-bold')).not.toBeNull();
  });
});

describe('ElementHoverBar - Fix button saveability (isTextFixSaveable)', () => {
  function makeFixCandidate(): HTMLElement {
    const p = document.createElement('p');
    p.textContent = 'teh cat sat';
    p.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 30, right: 300, bottom: 130, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    document.body.appendChild(p);
    return p;
  }

  it('shows the Fix button when isTextFixSaveable returns true', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);
    vi.mocked(detection.isTextFixSaveable).mockReturnValue(true);

    const p: HTMLElement = makeFixCandidate();
    renderHoverBar({ type: 'content', element: p });
    openToolbar(p);

    expect(await screen.findByTitle('mock-textfix')).not.toBeNull();
  });

  it('hides the Fix button when isTextFixSaveable returns false', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);
    vi.mocked(detection.isTextFixSaveable).mockReturnValue(false);

    const p: HTMLElement = makeFixCandidate();
    renderHoverBar({ type: 'content', element: p });
    openToolbar(p);

    await screen.findByTitle('mock-bold');
    expect(screen.queryByTitle('mock-textfix')).toBeNull();
  });
});

const trackCalls = () =>
  vi.mocked(safePostMessage).mock.calls.filter(
    ([, msg]) => (msg as { type?: string })?.type === 'TRACK_EVENT',
  );

const findTrackCall = (eid: string) =>
  trackCalls().find(([, msg]) => (msg as { eid?: string })?.eid === eid);

function makeTextHover(): HoveredElement {
  const p = document.createElement('p');
  p.textContent = 'Hello world';
  p.getBoundingClientRect = vi.fn(() => ({
    top: 100, left: 100, width: 200, height: 30, right: 300, bottom: 130, x: 100, y: 100, toJSON: () => {},
  } as DOMRect));
  document.body.appendChild(p);
  return { type: 'content', element: p };
}

describe('ElementHoverBar - tracking', () => {
  it('fires toolbar-view impression with surface=image when toolbar opens on an image', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    const hovered = makeImageHover(img, { imageUrl: 'x' });
    renderHoverBar(hovered);
    openToolbar(img);
    expect(findTrackCall('devtools.toolbar.view')).toEqual([
      window.parent,
      { type: 'TRACK_EVENT', kind: 'impression', eid: 'devtools.toolbar.view', properties: { surface: 'image' } },
    ]);
  });

  it('fires toolbar-view impression with surface=text when toolbar opens on a text element', () => {
    const hovered = makeTextHover();
    renderHoverBar(hovered);
    openToolbar(hovered.element);
    expect(findTrackCall('devtools.toolbar.view')).toEqual([
      window.parent,
      { type: 'TRACK_EVENT', kind: 'impression', eid: 'devtools.toolbar.view', properties: { surface: 'text' } },
    ]);
  });

  it('fires replace_image click when Replace is clicked', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    const hovered = makeImageHover(img, { imageUrl: 'https://x/y.jpg' });
    renderHoverBar(hovered);
    openToolbar(img);
    fireEvent.click(screen.getByTestId('element-replace-media'));
    expect(findTrackCall('devtools.toolbar.replace_image')).toBeTruthy();
  });

  it('fires modify_image click when Modify is clicked', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    const hovered = makeImageHover(img, { imageUrl: 'https://x/y.jpg' });
    renderHoverBar(hovered);
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Modify' }));
    expect(findTrackCall('devtools.toolbar.modify_image')).toBeTruthy();
  });

  it('fires multi_select_add click when Reference is clicked', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    const hovered = makeImageHover(img, { imageUrl: 'https://x/y.jpg' });
    renderHoverBar(hovered);
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Add as reference' }));
    expect(findTrackCall('devtools.toolbar.multi_select_add')).toBeTruthy();
  });

  it('uses the translated Ask Airo label', () => {
    setTranslations({ devtools_ask_airo: 'Translated Ask Airo' });
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    const hovered = makeImageHover(img, { imageUrl: 'https://x/y.jpg' });
    renderHoverBar(hovered);
    openToolbar(img);

    expect(screen.getByRole('button', { name: 'Translated Ask Airo' })).toBeTruthy();
  });

  it('opens Ask Airo without sending element context', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    const hovered = makeImageHover(img, { imageUrl: 'https://x/y.jpg' });
    renderHoverBar(hovered);
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Airo' }));
    expect(screen.getByRole('textbox')).toBeTruthy();
    expect(findPostMessageByType('QUICK_EDIT_SEND')).toBeUndefined();
  });
});

const findDeleteMediaCall = () =>
  vi.mocked(safePostMessage).mock.calls.find(
    ([, msg]) => (msg as { type?: string })?.type === 'DELETE_ELEMENT',
  );

describe('ElementHoverBar - delete media button', () => {
  it('renders Delete for an image', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    renderHoverBar(makeImageHover(img));
    openToolbar(img);
    expect(screen.getByRole('button', { name: 'Delete' })).not.toBeNull();
  });

  it('does not render Delete for a non-image element the strategy classifier does not recognize', () => {
    // A bare <div> with no dev/content/conformable attributes matches none of
    // classifyDeleteStrategy's branches (not a leaf tag, not a container
    // without data-dev-id, not agent-fallback without data-dev-file) — unlike
    // a bare <p>/<li>, which are LEAF_TAGS and are deletable by design.
    const div: HTMLElement = document.createElement('div');
    div.textContent = 'Hello world';
    div.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 30, right: 300, bottom: 130, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    document.body.appendChild(div);

    renderHoverBar({ type: 'content', element: div });
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('sends DELETE_ELEMENT with elementInfo/devContext when Delete is clicked', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement({ alt: 'A product photo' });
    renderHoverBar(makeImageHover(img, { imageUrl: 'https://x/y.jpg' }));
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findDeleteMediaCall();
    expect(call).toBeTruthy();
    const msg = call![1] as {
      type: string;
      data: {
        selector: string;
        preciseSelector: string;
        devContext?: unknown;
        elementInfo?: { tagName?: string; devContext?: unknown };
        isVideo: boolean;
        imageUrl: string | null;
        alt?: string;
      };
    };
    expect(msg.type).toBe('DELETE_ELEMENT');
    expect(msg.data.preciseSelector).toBe('div > img');
    expect(msg.data.selector).toBe('div > img');
    expect(msg.data.isVideo).toBe(false);
    expect(msg.data.imageUrl).toBe('https://x/y.jpg');
    expect(msg.data.alt).toBe('A product photo');
    expect(msg.data.devContext).toMatchObject({ devId: 'test-id' });
    expect(msg.data.elementInfo).toMatchObject({ tagName: 'img', devContext: { devId: 'test-id' } });
  });

  it('reports isVideo from the captured hovered element', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    renderHoverBar(makeImageHover(img, { isVideo: true }));
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findDeleteMediaCall();
    expect(call).toBeTruthy();
    expect((call![1] as { data: { isVideo: boolean } }).data.isVideo).toBe(true);
  });

  it('fires delete_media click tracking when Delete is clicked', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    renderHoverBar(makeImageHover(img, { imageUrl: 'https://x/y.jpg' }));
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(findTrackCall('devtools.toolbar.delete_media')).toBeTruthy();
  });

  it('renders Delete for a static-leaf text element (p tag)', () => {
    const hovered = makeTextHover();
    hovered.element.setAttribute('data-dev-file', 'src/pages/index.tsx');
    renderHoverBar(hovered);
    openToolbar(hovered.element);

    expect(screen.getByRole('button', { name: 'Delete' })).not.toBeNull();
  });

  it('does not render Delete for a loop-rendered element without data-dev-file', () => {
    const first: HTMLElement = document.createElement('li');
    const second: HTMLElement = document.createElement('li');
    for (const li of [first, second]) {
      li.textContent = 'Loop item';
      li.setAttribute('data-dev-id', 'loopid-delete');
      li.setAttribute('data-dev-line', '11');
      li.getBoundingClientRect = vi.fn(() => ({
        top: 100, left: 100, width: 200, height: 30, right: 300, bottom: 130, x: 100, y: 100, toJSON: () => {},
      } as DOMRect));
      document.body.appendChild(li);
    }

    renderHoverBar({ type: 'content', element: first });
    openToolbar(first);

    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

const findPostMessageByType = (eventType: string) =>
  vi.mocked(safePostMessage).mock.calls.find(
    ([, msg]) => (msg as { type?: string })?.type === eventType,
  );

describe('ElementHoverBar - delete dispatch routing', () => {
  function makeContentElement(el: HTMLElement): void {
    el.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 30, right: 300, bottom: 130, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    document.body.appendChild(el);
  }

  it('dispatches DELETE_CONTENT_ITEM for a content-item element', () => {
    const article: HTMLElement = document.createElement('article');
    article.setAttribute('data-dev-content-list', 'home.stories');
    article.setAttribute('data-dev-content-list-index', '2');
    article.setAttribute('data-dev-item-id', 'abc123');
    article.setAttribute('data-dev-file', 'src/pages/index.tsx');
    makeContentElement(article);

    renderHoverBar({ type: 'content', element: article });
    openToolbar(article);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_CONTENT_ITEM');
    expect(call).toBeTruthy();
    const msg = call![1] as { type: string; data: { collectionKey: string; itemId: string; itemIndex: number } };
    expect(msg.data.collectionKey).toBe('home.stories');
    expect(msg.data.itemId).toBe('abc123');
    expect(msg.data.itemIndex).toBe(2);
  });

  it('dispatches DELETE_ELEMENT with skipAst for a conformable-item element (agent path)', () => {
    const div: HTMLElement = document.createElement('div');
    div.setAttribute('data-dev-conformable-array', 'features');
    div.setAttribute('data-dev-conformable-page', 'home');
    div.setAttribute('data-dev-conformable-id', 'L42C5');
    div.setAttribute('data-dev-content-list-index', '1');
    div.setAttribute('data-dev-file', 'src/pages/index.tsx');
    makeContentElement(div);

    renderHoverBar({ type: 'content', element: div });
    openToolbar(div);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_ELEMENT');
    expect(call).toBeTruthy();
    const msg = call![1] as {
      type: string;
      data: { preciseSelector: string; devContext?: unknown; elementInfo: { tagName: string }; skipAst?: boolean };
    };
    expect(msg.data.elementInfo.tagName).toBe('div');
    expect(msg.data.preciseSelector).toBe('div > img');
    expect(msg.data.devContext).toMatchObject({ devId: 'test-id' });
    expect(msg.data.skipAst).toBe(true);
  });

  it('dispatches DELETE_ELEMENT with skipAst for an agent-fallback element (agent path)', () => {
    const span: HTMLElement = document.createElement('span');
    span.setAttribute('data-dev-dynamic', 'true');
    span.setAttribute('data-dev-file', 'src/pages/index.tsx');
    span.textContent = 'Dynamic counter';
    makeContentElement(span);

    renderHoverBar({ type: 'content', element: span });
    openToolbar(span);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_ELEMENT');
    expect(call).toBeTruthy();
    const msg = call![1] as {
      type: string;
      data: { preciseSelector: string; devContext?: unknown; elementInfo: { tagName: string }; skipAst?: boolean };
    };
    expect(msg.data.elementInfo.tagName).toBe('span');
    expect(msg.data.preciseSelector).toBe('div > img');
    expect(msg.data.devContext).toMatchObject({ devId: 'test-id' });
    expect(msg.data.skipAst).toBe(true);
  });

  it('dispatches DELETE_ELEMENT for an agent-fallback element inside a content list', () => {
    const list: HTMLElement = document.createElement('ul');
    list.setAttribute('data-dev-content-list', 'home.items');
    const span: HTMLElement = document.createElement('span');
    span.setAttribute('data-dev-dynamic', 'true');
    span.setAttribute('data-dev-file', 'src/pages/index.tsx');
    span.textContent = 'Looped';
    list.appendChild(span);
    document.body.appendChild(list);
    span.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 30, right: 300, bottom: 130, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));

    renderHoverBar({ type: 'content', element: span });
    openToolbar(span);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_ELEMENT');
    expect(call).toBeTruthy();
  });

  it('dispatches DELETE_ELEMENT with forceContainer for a container element', () => {
    const section: HTMLElement = document.createElement('section');
    section.setAttribute('data-dev-id', 'sec-123');
    section.setAttribute('data-dev-file', 'src/pages/index.tsx');
    makeContentElement(section);

    renderHoverBar({ type: 'content', element: section });
    openToolbar(section);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_ELEMENT');
    expect(call).toBeTruthy();
    const msg = call![1] as { type: string; data: { forceContainer?: boolean } };
    expect(msg.data.forceContainer).toBe(true);
  });

  it('dispatches DELETE_ELEMENT without forceContainer for a static-leaf text element', () => {
    const p: HTMLElement = document.createElement('p');
    p.setAttribute('data-dev-file', 'src/pages/index.tsx');
    p.textContent = 'Hello';
    makeContentElement(p);

    renderHoverBar({ type: 'content', element: p });
    openToolbar(p);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_ELEMENT');
    expect(call).toBeTruthy();
    const msg = call![1] as { type: string; data: { forceContainer?: boolean } };
    expect(msg.data.forceContainer).toBeUndefined();
  });
});

// Images must be classified like any other element before deletion. An <img>
// rendered from a content-backed .map() carries content-list/item-ID
// attributes and must route to its collection-aware path — not direct AST
// deletion of the shared <img> template, which would strip the image from
// every current and future list item.
describe('ElementHoverBar - image delete routing', () => {
  it.each(['fragment', 'unidentified-map', 'borrowed-card'])('hides Delete before confirmation for an unsupported %s image', (kind: string): void => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const wrapper: HTMLDivElement = document.createElement('div');
    wrapper.setAttribute(kind === 'borrowed-card' ? 'data-dev-content-list' : 'data-dev-map', 'photos');
    if (kind === 'fragment') wrapper.setAttribute('data-dev-map-fragment', 'true');
    const image: HTMLElement = makeImageElement({ 'data-dev-file': 'src/pages/index.tsx' });
    wrapper.appendChild(image);
    document.body.appendChild(wrapper);
    renderHoverBar(makeImageHover(image));
    openToolbar(image);
    expect(screen.queryByTestId('element-delete-button')).toBeNull();
    expect(findPostMessageByType('DELETE_ELEMENT')).toBeFalsy();
  });

  it.each(['single', 'collection', 'conformable', 'repeated', 'repeated-parent', 'missing-source'] as const)('keeps background deletion scoped to a single source (%s)', (source): void => {
    const hero: HTMLElement = document.createElement('section');
    hero.setAttribute('data-dev-id', 'hero');
    hero.setAttribute('data-dev-line', '12');
    hero.setAttribute('data-dev-file', 'src/pages/index.tsx');
    if (source === 'collection') {
      hero.setAttribute('data-dev-content-list', 'home.heroes');
      hero.setAttribute('data-dev-content-list-index', '0');
    }
    if (source === 'conformable') hero.setAttribute('data-dev-conformable-array', 'heroes');
    if (source === 'missing-source') hero.removeAttribute('data-dev-line');
    if (source === 'repeated') document.body.appendChild(hero.cloneNode());
    if (source === 'repeated-parent') {
      const parent: HTMLElement = document.createElement('article');
      parent.setAttribute('data-dev-id', 'card');
      parent.setAttribute('data-dev-line', '6');
      document.body.appendChild(parent.cloneNode());
      document.body.appendChild(parent);
      parent.appendChild(hero);
    }
    hero.style.backgroundImage = 'url("https://x/hero.jpg")';
    hero.innerHTML = '<h1>Earlier manual edit</h1><button>Book now</button>';
    if (!hero.isConnected) document.body.appendChild(hero);
    renderHoverBar(makeImageHover(hero, { imageUrl: 'https://x/hero.jpg' }));
    openToolbar(hero);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(!!findPostMessageByType('DELETE_BACKGROUND_IMAGE')).toBe(source === 'single');
    expect(!!findPostMessageByType('MEDIA_DELETE_UNSUPPORTED')).toBe(source !== 'single');
    expect(findPostMessageByType('DELETE_ELEMENT')).toBeFalsy();
    expect(findPostMessageByType('DELETE_CONTENT_ITEM')).toBeFalsy();
    expect(hero.querySelector('h1')?.textContent).toBe('Earlier manual edit');
    expect(hero.style.backgroundImage).toContain('hero.jpg'); // confirmation has not happened
  });

  it('routes responsive picture media through foreground deletion', (): void => {
    const picture: HTMLElement = document.createElement('picture');
    picture.setAttribute('data-dev-file', 'src/pages/index.tsx');
    picture.innerHTML = '<source srcset="/hero-wide.jpg" media="(min-width: 900px)"><img src="/hero.jpg" alt="Hero">';
    document.body.appendChild(picture);
    renderHoverBar(makeImageHover(picture, { imageUrl: '/hero-wide.jpg' }));
    openToolbar(picture);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(findPostMessageByType('DELETE_ELEMENT')).toBeTruthy();
    expect(findPostMessageByType('DELETE_BACKGROUND_IMAGE')).toBeFalsy();
    expect(findPostMessageByType('DELETE_CONTENT_ITEM')).toBeFalsy();
    expect(picture.querySelector('img')).not.toBeNull();
  });

  it('dispatches DELETE_CONTENT_ITEM for an image carrying content-list/item-ID attributes', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement({
      'data-dev-content-list': 'home.products',
      'data-dev-content-list-index': '3',
      'data-dev-item-id': 'prod-3',
      'data-dev-file': 'src/pages/index.tsx',
    });
    renderHoverBar(makeImageHover(img));
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_CONTENT_ITEM');
    expect(call).toBeTruthy();
    const msg = call![1] as { type: string; data: { collectionKey: string; itemId: string; itemIndex: number } };
    expect(msg.data.collectionKey).toBe('home.products');
    expect(msg.data.itemId).toBe('prod-3');
    expect(msg.data.itemIndex).toBe(3);
    // Must NOT fall back to raw media deletion of the shared <img> template.
    expect(findPostMessageByType('DELETE_ELEMENT')).toBeFalsy();
  });

  it('dispatches DELETE_ELEMENT for a conformable image root (AST-first path)', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement({
      'data-dev-conformable-array': 'gallery',
      'data-dev-conformable-page': 'home',
      'data-dev-conformable-id': 'L10C2',
      'data-dev-content-list-index': '1',
      'data-dev-file': 'src/pages/index.tsx',
    });
    renderHoverBar(makeImageHover(img));
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_ELEMENT');
    expect(call).toBeTruthy();
    const msg = call![1] as { type: string; data: { elementInfo: { tagName: string } } };
    expect(msg.data.elementInfo.tagName).toBe('img');
  });

  it('still dispatches DELETE_ELEMENT for a normal standalone image', () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement({ 'data-dev-file': 'src/pages/index.tsx' });
    renderHoverBar(makeImageHover(img, { imageUrl: 'https://x/y.jpg' }));
    openToolbar(img);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const call = findPostMessageByType('DELETE_ELEMENT');
    expect(call).toBeTruthy();
    const msg = call![1] as { type: string; data: { imageUrl: string | null; forceContainer?: boolean } };
    expect(msg.data.imageUrl).toBe('https://x/y.jpg');
    expect(msg.data.forceContainer).toBeUndefined();
    expect(findPostMessageByType('DELETE_CONTENT_ITEM')).toBeFalsy();
  });
});

function dispatchMediaEditLock(locked: boolean): void {
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'MEDIA_EDIT_LOCKED', locked } }));
}

describe('ElementHoverBar - media edit lock (AIROBUILD-5037)', () => {
  it('enables Replace/Modify by default', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    renderHoverBar(makeImageHover(img));
    openToolbar(img);

    const replace = await screen.findByRole('button', { name: /Replace/ });
    const modify = screen.getByRole('button', { name: /Modify/ });
    expect(replace.getAttribute('aria-disabled')).toBeNull();
    expect(modify.getAttribute('aria-disabled')).toBeNull();
  });

  it('disables Replace/Modify when the site is locked', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    renderHoverBar(makeImageHover(img));
    openToolbar(img);

    dispatchMediaEditLock(true);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Replace/ }).getAttribute('aria-disabled')).toBe('true'),
    );
    expect(screen.getByRole('button', { name: /Modify/ }).getAttribute('aria-disabled')).toBe('true');
  });

  it('exposes the lock reason in the accessible name of the disabled buttons', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    renderHoverBar(makeImageHover(img));
    openToolbar(img);

    dispatchMediaEditLock(true);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Replace, Available when Airo finishes the current change/ }),
      ).not.toBeNull(),
    );
    expect(
      screen.getByRole('button', { name: /Modify, Available when Airo finishes the current change/ }),
    ).not.toBeNull();
  });

  it('ignores a MEDIA_EDIT_LOCKED message from a disallowed origin', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    vi.mocked(isOriginAllowed).mockReturnValue(false);
    try {
      const img = makeImageElement();
      renderHoverBar(makeImageHover(img));
      openToolbar(img);

      dispatchMediaEditLock(true);
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(screen.getByRole('button', { name: /Replace/ }).getAttribute('aria-disabled')).toBeNull();

      vi.mocked(isOriginAllowed).mockReturnValue(true);
      dispatchMediaEditLock(true);
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /Replace/ }).getAttribute('aria-disabled')).toBe('true'),
      );
    } finally {
      vi.mocked(isOriginAllowed).mockReturnValue(true);
    }
  });

  it('re-enables Replace/Modify when the lock clears', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img = makeImageElement();
    renderHoverBar(makeImageHover(img));
    openToolbar(img);

    dispatchMediaEditLock(true);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Replace/ }).getAttribute('aria-disabled')).toBe('true'),
    );

    dispatchMediaEditLock(false);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Replace/ }).getAttribute('aria-disabled')).toBeNull(),
    );
  });
});

describe('ElementHoverBar - Reposition "Show full image" toggle', () => {
  async function enterRepositionMode(img: HTMLElement): Promise<void> {
    renderHoverBar(makeImageHover(img));
    openToolbar(img);
    fireEvent.click(await screen.findByRole('button', { name: 'Reposition' }));
  }

  function makeBackdropImageElement({ objectFit = 'cover' }: { objectFit?: string } = {}): HTMLElement {
    const wrapper: HTMLElement = document.createElement('div');
    document.body.appendChild(wrapper);
    const img: HTMLElement = makeImageElement();
    wrapper.appendChild(img);
    img.style.setProperty('object-fit', objectFit);
    const overlay: HTMLElement = document.createElement('div');
    Object.defineProperty(overlay, 'offsetWidth', { value: 120, configurable: true });
    wrapper.appendChild(overlay);
    return img;
  }

  function repositionSavePayload(): Record<string, unknown> {
    const calls: unknown[][] = vi.mocked(safePostMessage).mock.calls;
    const match: unknown[] | undefined = [...calls]
      .reverse()
      .find((call: unknown[]) => (call[1] as { type?: string })?.type === 'REPOSITION_MEDIA_ELEMENT');
    if (!match) throw new Error('No REPOSITION_MEDIA_ELEMENT message was sent');
    return (match[1] as { data: Record<string, unknown> }).data;
  }

  it('collapses zoom to MIN_ZOOM and switches to contain when toggled on', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeImageElement();
    await enterRepositionMode(img);

    fireEvent.click(await screen.findByRole('button', { name: 'Zoom in' }));
    expect(img.style.transform).toBe(`scale(${MIN_ZOOM + ZOOM_STEP})`);

    fireEvent.click(screen.getByTestId('reposition-show-full-image-button'));

    expect(img.style.objectFit).toBe('contain');
    expect(img.style.transform).toBe('none');
  });

  it('restores the pre-toggle zoom when full-image mode is turned back off', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeImageElement();
    await enterRepositionMode(img);

    const zoomIn: HTMLElement = await screen.findByRole('button', { name: 'Zoom in' });
    fireEvent.click(zoomIn);
    fireEvent.click(zoomIn);
    const croppedTransform: string = img.style.transform;
    expect(croppedTransform).toMatch(/^scale\(1\.2/);

    const toggle: HTMLElement = screen.getByTestId('reposition-show-full-image-button');
    fireEvent.click(toggle);
    expect(img.style.transform).toBe('none');

    fireEvent.click(toggle);
    expect(img.style.transform).toBe(croppedTransform);
  });

  it('is not offered for a backdrop image, so saving cannot expose click actions (AIROBUILD-1556)', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeBackdropImageElement();
    await enterRepositionMode(img);

    expect(await screen.findByRole('button', { name: 'Move left' })).not.toBeNull();
    expect(screen.queryByTestId('reposition-show-full-image-button')).toBeNull();
  });

  it('is offered for a foreground image in the same parent shape', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeBackdropImageElement({ objectFit: 'fill' });
    await enterRepositionMode(img);

    expect(screen.getByTestId('reposition-show-full-image-button')).not.toBeNull();
  });

  it('sends showFullImage true in the save payload after toggling on', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeImageElement();
    await enterRepositionMode(img);

    fireEvent.click(screen.getByTestId('reposition-show-full-image-button'));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(repositionSavePayload()).toMatchObject({ showFullImage: true });
  });

  it('sends showFullImage false in the save payload when the toggle is untouched', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeImageElement();
    await enterRepositionMode(img);

    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));

    expect(repositionSavePayload()).toMatchObject({ showFullImage: false });
  });

  it('returns to cover when toggled off', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeImageElement();
    await enterRepositionMode(img);

    const toggle: HTMLElement = screen.getByTestId('reposition-show-full-image-button');
    fireEvent.click(toggle);
    expect(img.style.objectFit).toBe('contain');

    fireEvent.click(toggle);
    expect(img.style.objectFit).toBe('cover');
  });

  it('reports aria-pressed for the toggled state', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const img: HTMLElement = makeImageElement();
    await enterRepositionMode(img);

    const toggle: HTMLElement = screen.getByTestId('reposition-show-full-image-button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('emits a distinct tracking EID for each direction of the toggle', async () => {
    vi.stubEnv('VITE_GODADDY_STORE_ID', '');
    const clickSpy = vi.spyOn(trackEventBus, 'click');
    const img: HTMLElement = makeImageElement();
    await enterRepositionMode(img);

    const toggle: HTMLElement = screen.getByTestId('reposition-show-full-image-button');
    fireEvent.click(toggle);
    expect(clickSpy).toHaveBeenCalledWith('devtools.toolbar.reposition_show_full_image');

    fireEvent.click(toggle);
    expect(clickSpy).toHaveBeenCalledWith('devtools.toolbar.reposition_fill_frame');
  });
});

describe('computePopoverPlacement', () => {
  it('returns "below" when there is enough space below', () => {
    expect(computePopoverPlacement(400, 500, 360)).toBe('below');
  });

  it('returns "above" when not enough space below but enough above', () => {
    expect(computePopoverPlacement(100, 500, 360)).toBe('above');
  });

  it('returns "below" as fallback when neither direction fits', () => {
    expect(computePopoverPlacement(100, 100, 360)).toBe('below');
  });

  it('returns "below" when space below exactly equals picker height', () => {
    expect(computePopoverPlacement(360, 200, 360)).toBe('below');
  });

  it('returns "above" when space below is 1px short', () => {
    expect(computePopoverPlacement(359, 400, 360)).toBe('above');
  });
});

describe('ElementHoverBar experiment control', () => {
  it('defaults to properties when no flag is supplied', () => {
    render(createElement(ElementHoverBar, {
      hoveredElement: makeImageHover(makeImageElement()),
      isMultiSelectActive: false,
      toolbarMode: true,
      setToolbarMode: vi.fn(),
      onMouseEnter: vi.fn(),
      onMouseLeave: vi.fn(),
      saveStatus: 'idle',
    }));
    expect(screen.getByRole('button', { name: 'Replace' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ask Airo' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  for (const kind of ['text', 'image', 'content', 'container'] as const) {
    it(`keeps properties first for ${kind} when the flag is off`, () => {
      vi.mocked(isTextElement).mockReturnValue(kind === 'text');
      const image: ImageHoveredElement = makeImageHover(makeImageElement());
      const hovered: HoveredElement = kind === 'image' ? image : { type: kind === 'text' ? 'content' : kind, element: image.element };
      renderHoverBar(hovered, false, vi.fn(), false);
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Back to Ask Airo' })).toBeNull();
      expect(document.querySelector('[data-airo-toolbar-view]')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Ask Airo' }));
      expect(screen.getByRole('textbox')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Properties' })).toBeNull();
    });
  }

  it('preserves the Quick Edit prompt when the toolbar reopens with the flag off', () => {
    const props: Parameters<typeof ElementHoverBar>[0] = {
      hoveredElement: makeImageHover(makeImageElement()),
      isMultiSelectActive: false,
      toolbarMode: true,
      setToolbarMode: vi.fn(),
      onMouseEnter: vi.fn(),
      onMouseLeave: vi.fn(),
      saveStatus: 'idle',
      askAiroToolbarEnabled: false,
    };
    const { rerender } = render(createElement(ElementHoverBar, props));
    fireEvent.click(screen.getByRole('button', { name: 'Ask Airo' }));
    expect(props.setToolbarMode).toHaveBeenCalledWith(false);
    rerender(createElement(ElementHoverBar, { ...props, toolbarMode: false }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'make this warmer' } });

    rerender(createElement(ElementHoverBar, { ...props, toolbarMode: true }));

    const textbox: HTMLInputElement = screen.getByRole('textbox');
    expect(textbox.value).toBe('make this warmer');
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
  });
});

describe('ElementHoverBar - Ask Airo first', () => {
  it.each([false, true])('keeps focus in an active inline text editor (nested: %s)', (nested: boolean): void => {
    vi.mocked(isTextElement).mockReturnValue(true);
    const heading: HTMLHeadingElement = document.createElement('h1');
    heading.textContent = 'Editable heading';
    const editor: HTMLElement = nested ? document.createElement('span') : heading;
    if (nested) heading.replaceChildren(editor);
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(heading);
    editor.focus();
    const onBlur = vi.fn((): void => editor.removeAttribute('contenteditable'));
    editor.addEventListener('blur', onBlur);

    renderHoverBar({ type: 'content', element: heading }, false, vi.fn(), true);

    expect(document.querySelector('[data-airo-toolbar-view="ask"]')).not.toBeNull();
    expect(screen.getByRole('textbox')).not.toBe(document.activeElement);
    expect(document.activeElement).toBe(editor);
    expect(editor.getAttribute('contenteditable')).toBe('true');
    expect(onBlur).not.toHaveBeenCalled();
  });

  it.each([false, true])('preserves inline editing when reopening the same heading after Properties (nested: %s)', (nested: boolean): void => {
    vi.mocked(isTextElement).mockReturnValue(true);
    const heading: HTMLHeadingElement = document.createElement('h1');
    heading.textContent = 'Editable heading';
    const editor: HTMLElement = nested ? document.createElement('span') : heading;
    if (nested) heading.replaceChildren(editor);
    document.body.appendChild(heading);
    const props: Parameters<typeof ElementHoverBar>[0] = {
      hoveredElement: { type: 'content', element: heading },
      isMultiSelectActive: false,
      toolbarMode: true,
      setToolbarMode: vi.fn(),
      onMouseEnter: vi.fn(),
      onMouseLeave: vi.fn(),
      saveStatus: 'idle',
      askAiroToolbarEnabled: true,
    };
    const { rerender } = render(createElement(ElementHoverBar, props));
    fireEvent.click(screen.getByRole('button', { name: 'Properties' }));
    expect(document.activeElement).toBe(document.querySelector('[data-airo-toolbar-view="properties"]'));
    rerender(createElement(ElementHoverBar, { ...props, toolbarMode: false }));
    editor.setAttribute('contenteditable', 'true');
    editor.focus();
    const onBlur = vi.fn((): void => editor.removeAttribute('contenteditable'));
    editor.addEventListener('blur', onBlur);

    rerender(createElement(ElementHoverBar, props));

    expect(document.querySelector('[data-airo-toolbar-view="ask"]')).not.toBeNull();
    expect(document.activeElement).toBe(editor);
    expect(editor.getAttribute('contenteditable')).toBe('true');
    expect(screen.getByRole('textbox')).not.toBe(document.activeElement);
    expect(onBlur).not.toHaveBeenCalled();
  });

  it('focuses the prompt when the selected text is not being edited', (): void => {
    vi.mocked(isTextElement).mockReturnValue(true);
    const heading: HTMLHeadingElement = document.createElement('h1');
    heading.textContent = 'Selected heading';
    document.body.appendChild(heading);

    renderHoverBar({ type: 'content', element: heading }, false, vi.fn(), true);

    expect(screen.getByRole('textbox')).toBe(document.activeElement);
  });

  for (const kind of ['text', 'image', 'content', 'container'] as const) {
    it(`opens Ask Airo first for ${kind} and returns from properties in the same shell`, () => {
      vi.mocked(isTextElement).mockReturnValue(kind === 'text');
      const image: ImageHoveredElement = makeImageHover(makeImageElement());
      const hovered: HoveredElement = kind === 'image' ? image : { type: kind === 'text' ? 'content' : kind, element: image.element };
      renderHoverBar(hovered, false, vi.fn(), true);
      const shell: Element | null | undefined = document.querySelector('.edit-mode-hover-bar')?.parentElement;
      expect(screen.getByTitle('mock-quickeditbar')).toBeTruthy();
      expect(screen.queryByTitle('mock-bold')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
      expect(document.querySelector('[data-airo-toolbar-view="ask"]')).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Properties' }));
      const back: HTMLElement = screen.getByRole('button', { name: 'Back to Ask Airo' });
      expect(document.activeElement).toBe(document.querySelector('[data-airo-toolbar-view="properties"]'));
      expect(document.querySelector('.airo-tooltip-bubble')).toBeNull();
      expect(screen.queryByTitle('mock-quickeditbar')).toBeNull();
      expect(document.querySelector('[data-airo-toolbar-view="properties"]')).not.toBeNull();
      if (kind === 'image') expect(screen.getByRole('button', { name: 'Replace' })).toBeTruthy();
      expect(document.querySelector('.edit-mode-hover-bar')?.parentElement).toBe(shell);
      fireEvent.click(back);
      expect(screen.getByTitle('mock-quickeditbar')).toBeTruthy();
      expect(document.querySelector('[data-airo-toolbar-view="ask"]')).not.toBeNull();
      expect(document.querySelector('.edit-mode-hover-bar')?.parentElement).toBe(shell);
    });
  }

  it('preserves an unsent draft through properties', () => {
    renderHoverBar(makeImageHover(makeImageElement()), false, vi.fn(), true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'make this warmer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Properties' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to Ask Airo' }));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('make this warmer');
  });

  it('sends selected element context before the prompt and closes the toolbar', () => {
    const setToolbarMode = vi.fn();
    renderHoverBar(makeImageHover(makeImageElement()), false, setToolbarMode, true);
    const props = quickEditBarMock.render.mock.calls.at(-1)![0] as { onSubmit: (prompt: string) => void };
    act(() => props.onSubmit('make it warmer'));
    const messages: (string | undefined)[] = vi.mocked(safePostMessage).mock.calls
      .map(([, message]) => (message as { type?: string }).type)
      .filter((type) => type === 'EDIT_WITH_AI' || type === 'QUICK_EDIT_SEND');
    expect(messages).toEqual(['EDIT_WITH_AI', 'QUICK_EDIT_SEND']);
    expect(setToolbarMode).toHaveBeenCalledWith(false);
  });

  it('dismisses without sending a prompt', () => {
    const setToolbarMode = vi.fn();
    renderHoverBar(makeImageHover(makeImageElement()), false, setToolbarMode, true);
    const props = quickEditBarMock.render.mock.calls.at(-1)![0] as { onDismiss: () => void };
    act(() => props.onDismiss());
    expect(setToolbarMode).toHaveBeenCalledWith(false);
    expect(findPostMessageByType('QUICK_EDIT_SEND')).toBeUndefined();
  });
});

describe('ElementHoverBar - non-text element bar', () => {
  function makeNonTextCard(): HTMLElement {
    const root: HTMLElement = document.createElement('article');
    const card: HTMLElement = document.createElement('div');
    card.textContent = 'Studio custom deck';
    card.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 240, height: 320, right: 340, bottom: 420, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    root.appendChild(card);
    document.body.appendChild(root);
    return card;
  }

  it('opens the ask-Airo bar alongside Reference instead of a lone Reference button', () => {
    const card: HTMLElement = makeNonTextCard();
    renderHoverBar({ type: 'content', element: card }, true, vi.fn(), false);
    openToolbar(card);

    expect(screen.getByRole('button', { name: 'Add as reference' })).not.toBeNull();
    expect(screen.getByTitle('mock-quickeditbar')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Ask Airo' })).toBeNull();
    expect(screen.queryByTitle('mock-bold')).toBeNull();
  });

  it('hides the dismiss control in this state, because the bar is the toolbar', () => {
    const card: HTMLElement = makeNonTextCard();
    renderHoverBar({ type: 'content', element: card }, true, vi.fn(), false);
    openToolbar(card);

    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('sends the element context before the prompt when submitted from the bar', () => {
    const card: HTMLElement = makeNonTextCard();
    renderHoverBar({ type: 'content', element: card }, true, vi.fn(), false);
    openToolbar(card);

    const props = quickEditBarMock.render.mock.calls.at(-1)![0] as { onSubmit: (prompt: string) => void };
    act(() => props.onSubmit('make the card taller'));

    const editTypes: (string | undefined)[] = vi.mocked(safePostMessage).mock.calls
      .map(([, msg]) => (msg as { type?: string })?.type)
      .filter((type) => type === 'EDIT_WITH_AI' || type === 'QUICK_EDIT_SEND');
    expect(editTypes).toEqual(['EDIT_WITH_AI', 'QUICK_EDIT_SEND']);
    expect(findPostMessageByType('QUICK_EDIT_SEND')![1]).toMatchObject({
      data: { prompt: 'make the card taller' },
    });
  });

  it('closes the toolbar after submitting from the ask-Airo bar on a no-edit-controls element', () => {
    const card: HTMLElement = makeNonTextCard();
    const setToolbarMode: (open: boolean) => void = vi.fn();
    renderHoverBar({ type: 'content', element: card }, true, setToolbarMode, false);
    openToolbar(card);

    const props = quickEditBarMock.render.mock.calls.at(-1)![0] as { onSubmit: (prompt: string) => void };
    act(() => props.onSubmit('make the card taller'));

    expect(setToolbarMode).toHaveBeenCalledWith(false);
  });

  it('closes the toolbar after dismissing the ask-Airo bar on a no-edit-controls element', () => {
    const card: HTMLElement = makeNonTextCard();
    const setToolbarMode: (open: boolean) => void = vi.fn();
    renderHoverBar({ type: 'content', element: card }, true, setToolbarMode, false);
    openToolbar(card);

    const props = quickEditBarMock.render.mock.calls.at(-1)![0] as { onDismiss: () => void };
    act(() => props.onDismiss());

    expect(setToolbarMode).toHaveBeenCalledWith(false);
  });

  it('still fires reference tracking when Reference is clicked from this bar', () => {
    const card: HTMLElement = makeNonTextCard();
    renderHoverBar({ type: 'content', element: card }, true, vi.fn(), false);
    openToolbar(card);

    fireEvent.click(screen.getByRole('button', { name: 'Add as reference' }));
    expect(findTrackCall('devtools.toolbar.multi_select_add')).toBeTruthy();
  });

  it('renders and dispatches Delete for a deletable, non-commerce element', () => {
    const p: HTMLElement = document.createElement('p');
    p.textContent = 'Static leaf text';
    p.setAttribute('data-dev-file', 'src/pages/index.tsx');
    p.getBoundingClientRect = vi.fn(() => ({
      top: 100, left: 100, width: 200, height: 30, right: 300, bottom: 130, x: 100, y: 100, toJSON: () => {},
    } as DOMRect));
    document.body.appendChild(p);

    renderHoverBar({ type: 'content', element: p }, true, vi.fn(), false);
    openToolbar(p);

    const deleteButton: HTMLElement = screen.getByTestId('element-delete-button');
    expect(deleteButton).not.toBeNull();
    expect(screen.getByTitle('mock-quickeditbar')).not.toBeNull();
    fireEvent.click(deleteButton);

    expect(findDeleteMediaCall()).toBeTruthy();
  });

  it('sizes the grouped bar to the width placement reserves for it, so Send stays on screen', () => {
    const card: HTMLElement = makeNonTextCard();
    renderHoverBar({ type: 'content', element: card }, true, vi.fn(), false);
    openToolbar(card);

    const group = document.querySelector('div[data-airo-dev-tools]') as HTMLElement;
    expect(group.style.width).toBe(`${ESTIMATED_NON_TEXT_BAR_WIDTH}px`);
    expect(group.style.maxWidth).toBe('calc(100vw - 32px)');
  });

  it('lets the Ask Airo bar grow into the whole budget, so its placeholder is not clipped', () => {
    const card: HTMLElement = makeNonTextCard();
    renderHoverBar({ type: 'content', element: card }, true, vi.fn(), false);
    openToolbar(card);

    expect(quickEditBarMock.render).toHaveBeenCalledWith(
      expect.objectContaining({ style: { flex: 1, minWidth: 0 } }),
    );
  });

  it('keeps the properties toolbar when the non-text flag is off', () => {
    const card: HTMLElement = makeNonTextCard();
    renderHoverBar({ type: 'content', element: card }, false, vi.fn(), false);
    openToolbar(card);

    expect(screen.getByRole('button', { name: 'Add as reference' })).not.toBeNull();
    expect(screen.queryByTitle('mock-quickeditbar')).toBeNull();
  });

  it('keeps the format toolbar for a text element rather than the ask-Airo bar', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);
    const hovered = makeTextHover();

    renderHoverBar(hovered, true, vi.fn(), false);
    openToolbar(hovered.element);

    expect(screen.getByTitle('mock-bold')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Ask Airo' })).not.toBeNull();
    expect(screen.queryByTitle('mock-quickeditbar')).toBeNull();
  });

  it('does not close the toolbar when dismissing the legacy Sparkles Quick Edit on a text element', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);
    const hovered = makeTextHover();
    const setToolbarMode = vi.fn();

    renderHoverBar(hovered, true, setToolbarMode, false);
    openToolbar(hovered.element);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Airo' }));
    setToolbarMode.mockClear();

    const dismissProps = quickEditBarMock.render.mock.calls.at(-1)![0] as { onDismiss: () => void };
    act(() => dismissProps.onDismiss());
    expect(setToolbarMode).not.toHaveBeenCalled();
  });

  it('does not close the toolbar when submitting the legacy Sparkles Quick Edit on a text element', async () => {
    const detection = await import('../../utils/element-detection');
    vi.mocked(detection.isTextElement).mockReturnValue(true);
    const hovered = makeTextHover();
    const setToolbarMode = vi.fn();

    renderHoverBar(hovered, true, setToolbarMode, false);
    openToolbar(hovered.element);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Airo' }));
    setToolbarMode.mockClear();

    const submitProps = quickEditBarMock.render.mock.calls.at(-1)![0] as { onSubmit: (prompt: string) => void };
    act(() => submitProps.onSubmit('make it bolder'));
    expect(setToolbarMode).not.toHaveBeenCalled();
  });
});

describe('ElementHoverBar container anchors', () => {
  interface Box { top: number; left: number; width: number; height: number }

  function sizedContainer(tag: string, box: Box): HTMLElement {
    const el: HTMLElement = document.createElement(tag);
    el.setAttribute('data-dev-id', `dev-${tag}-${box.top}`);
    el.setAttribute('data-dev-file', 'src/pages/index.tsx');
    el.getBoundingClientRect = vi.fn(() => ({
      top: box.top,
      left: box.left,
      right: box.left + box.width,
      bottom: box.top + box.height,
      width: box.width,
      height: box.height,
      x: box.left,
      y: box.top,
      toJSON: () => {},
    } as DOMRect));
    return el;
  }

  function renderForContainer(
    element: HTMLElement,
    onSelectParent?: (container: HTMLElement) => void,
    onDismiss?: () => void,
  ) {
    const view = render(
      createElement(ElementHoverBar, {
        askAiroToolbarEnabled: false,
        hoveredElement: { type: 'container', element } as HoveredElement,
        isMultiSelectActive: false,
        toolbarMode: true,
        setToolbarMode: vi.fn(),
        onMouseEnter: vi.fn(),
        onMouseLeave: vi.fn(),
        onSelectParent,
        onDismiss,
        saveStatus: 'idle' as const,
      })
    );
    return view;
  }

  function sectionWithCard(): { section: HTMLElement; card: HTMLElement } {
    const section: HTMLElement = sizedContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
    const card: HTMLElement = sizedContainer('div', { top: 100, left: 20, width: 300, height: 200 });
    section.appendChild(card);
    document.body.appendChild(section);
    return { section, card };
  }

  it('renders the Select-parent control for a container that has a selectable ancestor', () => {
    const { card } = sectionWithCard();

    renderForContainer(card, vi.fn());

    expect(screen.queryByTestId('element-select-parent')).not.toBeNull();
  });

  it('passes the enclosing section to onSelectParent when the control is clicked', () => {
    const { section, card } = sectionWithCard();
    const onSelectParent = vi.fn();

    renderForContainer(card, onSelectParent);
    fireEvent.click(screen.getByTestId('element-select-parent'));

    expect(onSelectParent).toHaveBeenCalledTimes(1);
    expect(onSelectParent).toHaveBeenCalledWith(section);
  });

  it('omits the control when container selection is off, so the flag-off toolbar is unchanged', () => {
    const { card } = sectionWithCard();

    renderForContainer(card, undefined);

    expect(screen.queryByTestId('element-select-parent')).toBeNull();
  });

  it('omits the control at the top of the page, where escalating would do nothing', () => {
    const section: HTMLElement = sizedContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
    document.body.appendChild(section);

    renderForContainer(section, vi.fn());

    expect(screen.queryByTestId('element-select-parent')).toBeNull();
  });

  it('still offers Delete for a container', () => {
    const { card } = sectionWithCard();

    renderForContainer(card, vi.fn());

    expect(screen.queryByTestId('element-delete-button')).not.toBeNull();
  });

  it('clears the selection when the Dismiss control is clicked, so hover can retarget a nested element', () => {
    const { card } = sectionWithCard();
    const onDismiss = vi.fn();

    renderForContainer(card, vi.fn(), onDismiss);
    fireEvent.click(screen.getByTestId('element-dismiss-selection'));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('omits the Dismiss control when container selection is off, so the flag-off toolbar is unchanged', () => {
    const { card } = sectionWithCard();

    renderForContainer(card, undefined, undefined);

    expect(screen.queryByTestId('element-dismiss-selection')).toBeNull();
  });

  function renderForImageAnchor(
    element: HTMLElement,
    onSelectParent?: (container: HTMLElement) => void,
  ) {
    const view = render(
      createElement(ElementHoverBar, {
        askAiroToolbarEnabled: false,
        hoveredElement: makeImageHover(element, { imageUrl: 'https://cdn.example.com/backdrop.jpg' }),
        isMultiSelectActive: false,
        toolbarMode: true,
        setToolbarMode: vi.fn(),
        onMouseEnter: vi.fn(),
        onMouseLeave: vi.fn(),
        onSelectParent,
        saveStatus: 'idle' as const,
      })
    );
    return view;
  }

  it('targets the section itself when its own CSS background anchored the toolbar to it', () => {
    const section: HTMLElement = sizedContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
    document.body.appendChild(section);
    const onSelectParent = vi.fn();

    renderForImageAnchor(section, onSelectParent);
    fireEvent.click(screen.getByTestId('element-select-parent'));

    expect(onSelectParent).toHaveBeenCalledWith(section);
  });

  it('keeps background-image editing on that section — Replace stays available', () => {
    const section: HTMLElement = sizedContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
    document.body.appendChild(section);

    renderForImageAnchor(section, vi.fn());

    expect(screen.getByText('Replace')).toBeTruthy();
  });

  it('escalates a foreground image to its enclosing section, not to the image itself', () => {
    const section: HTMLElement = sizedContainer('section', { top: 0, left: 0, width: 1000, height: 800 });
    document.body.appendChild(section);
    const image: HTMLElement = makeImageElement({ 'data-dev-id': 'img-1' });
    section.appendChild(image);
    const onSelectParent = vi.fn();

    renderForImageAnchor(image, onSelectParent);
    fireEvent.click(screen.getByTestId('element-select-parent'));

    expect(onSelectParent).toHaveBeenCalledWith(section);
  });
});
