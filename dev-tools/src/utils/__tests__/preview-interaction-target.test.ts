/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resolvePreviewInteractionTarget } from '../preview-interaction-target';
import { generatePreciseSelector } from '../element-helpers';
import { getTextEditRejectionReason } from '../element-detection';
import { setContainerSelectEnabled } from '../container-selection';

describe('resolvePreviewInteractionTarget', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    setContainerSelectEnabled(false);
    Reflect.deleteProperty(document, 'elementsFromPoint');
  });

  // jsdom has no document.elementsFromPoint; the resolver's point scan
  // (resolveHoverableAnchorAtPoint) needs one for non-content tags. Same stub as
  // hooks/__tests__/usePendingEditTarget.test.ts.
  function stubElementsFromPoint(stack: Element[]): void {
    document.elementsFromPoint = ((): Element[] => [...stack, document.body]) as Document['elementsFromPoint'];
  }

  it('ignores buttons and links', () => {
    const button = document.createElement('button');
    button.textContent = 'Go';
    document.body.appendChild(button);
    expect(
      resolvePreviewInteractionTarget(button, 0, 0, {
        forDoubleClick: true,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('ignore');

    const anchor = document.createElement('a');
    anchor.href = '#';
    anchor.textContent = 'Link';
    document.body.appendChild(anchor);
    expect(
      resolvePreviewInteractionTarget(anchor, 0, 0, {
        forDoubleClick: true,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('ignore');
  });

  it('ignores nav surfaces', () => {
    const nav = document.createElement('nav');
    const span = document.createElement('span');
    span.textContent = 'Home';
    nav.appendChild(span);
    document.body.appendChild(nav);
    expect(
      resolvePreviewInteractionTarget(span, 0, 0, {
        forDoubleClick: false,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('ignore');
  });

  it('ignores single and double clicks on nested Commerce-managed text', () => {
    const commerce: HTMLElement = document.createElement('article');
    commerce.setAttribute('data-dev-source-origin', 'commerce');
    const heading: HTMLHeadingElement = document.createElement('h2');
    heading.setAttribute('data-dev-editable', 'text');
    heading.setAttribute('data-dev-file', 'src/pages/product.tsx');
    const strong: HTMLElement = document.createElement('strong');
    strong.textContent = 'Product name';
    heading.appendChild(strong);
    commerce.appendChild(heading);
    document.body.appendChild(commerce);

    expect(
      resolvePreviewInteractionTarget(strong, 0, 0, {
        forDoubleClick: false,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('ignore');
    expect(
      resolvePreviewInteractionTarget(strong, 0, 0, {
        forDoubleClick: true,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('ignore');
  });

  it('ignores single and double clicks on Commerce-managed images and unmarked list items', () => {
    const commerce: HTMLElement = document.createElement('article');
    commerce.setAttribute('data-dev-source-origin', 'commerce');
    const img: HTMLImageElement = document.createElement('img');
    img.src = 'https://example.com/product.png';
    const li: HTMLLIElement = document.createElement('li');
    li.textContent = 'Product detail';
    commerce.append(img, li);
    document.body.appendChild(commerce);

    expect(resolvePreviewInteractionTarget(img, 0, 0, { forDoubleClick: false, cmsInlineEditEnabled: true }).action).toBe('ignore');
    expect(resolvePreviewInteractionTarget(img, 0, 0, { forDoubleClick: true, cmsInlineEditEnabled: true }).action).toBe('ignore');
    expect(resolvePreviewInteractionTarget(li, 0, 0, { forDoubleClick: false, cmsInlineEditEnabled: true }).action).toBe('ignore');
    expect(resolvePreviewInteractionTarget(li, 0, 0, { forDoubleClick: true, cmsInlineEditEnabled: true }).action).toBe('ignore');
  });

  it('returns affordance for single-click on heading element', () => {
    const h1 = document.createElement('h1');
    h1.setAttribute('data-dev-editable', 'text');
    h1.setAttribute('data-dev-file', 'src/pages/index.tsx');
    h1.textContent = 'Hello';
    document.body.appendChild(h1);
    expect(
      resolvePreviewInteractionTarget(h1, 0, 0, {
        forDoubleClick: false,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('affordance');
  });

  it('returns enter-edit for double-click on marked heading', () => {
    const h1 = document.createElement('h1');
    h1.setAttribute('data-dev-editable', 'text');
    h1.setAttribute('data-dev-file', 'src/pages/index.tsx');
    h1.textContent = 'Hello';
    document.body.appendChild(h1);
    const result = resolvePreviewInteractionTarget(h1, 0, 0, {
      forDoubleClick: true,
      cmsInlineEditEnabled: true,
    });
    expect(result.action).toBe('enter-edit');
    if (result.action === 'enter-edit') {
      expect(result.elementKind).toBe('text');
      expect(result.selector.length).toBeGreaterThan(0);
    }
  });

  // The single-click path promises "Double click to edit" for an
  // inline tag inside editable text (line `!forDoubleClick && editableContainer`), so the
  // double-click must deliver enter-edit on the enclosing editable block, never a
  // browser word-selection. Fixture markup = what the source-mapper emits
  // (app-templates/v8/source-mapper/src/index.ts:1335-1375: data-dev-editable="text" + data-dev-file).
  it('returns enter-edit on the enclosing block for double-click on a formatting inline', () => {
    const p = document.createElement('p');
    p.setAttribute('data-dev-editable', 'text');
    p.setAttribute('data-dev-file', 'src/pages/index.tsx');
    p.append('We build with ');
    const strong = document.createElement('strong');
    strong.textContent = 'quality';
    p.appendChild(strong);
    document.body.appendChild(p);
    stubElementsFromPoint([strong, p]);
    const result = resolvePreviewInteractionTarget(strong, 0, 0, {
      forDoubleClick: true,
      cmsInlineEditEnabled: true,
    });
    expect(result).toEqual({
      action: 'enter-edit',
      selector: generatePreciseSelector(p),
      elementKind: 'text',
    });
  });

  // Shape 2 — a marked block the client REJECTS as a text target: <code> is not one of the
  // client's inline text tags, so a <p> holding only <code> is rejected. The marker fallback
  // must not override that (it would open the editor on a block the client refused); the
  // double-click resolves like a click in Edit mode does — the content toolbar on the block.
  it('double-click on code in a block the client rejects as text resolves to content on the block', () => {
    const p = document.createElement('p');
    p.setAttribute('data-dev-editable', 'text');
    p.setAttribute('data-dev-file', 'src/pages/index.tsx');
    const code = document.createElement('code');
    code.textContent = 'npm test';
    p.appendChild(code);
    document.body.appendChild(p);
    stubElementsFromPoint([code, p]);
    expect(getTextEditRejectionReason(p, true)).not.toBeNull();
    expect(
      resolvePreviewInteractionTarget(code, 0, 0, { forDoubleClick: true, cmsInlineEditEnabled: true }),
    ).toEqual({ action: 'enter-edit', selector: generatePreciseSelector(p), elementKind: 'content' });
  });

  // second input shape: nested inlines (em inside span) under an editable heading
  it('returns enter-edit on the enclosing heading for double-click on nested inlines', () => {
    const h2 = document.createElement('h2');
    h2.setAttribute('data-dev-editable', 'text');
    h2.setAttribute('data-dev-file', 'src/pages/about.tsx');
    const span = document.createElement('span');
    const em = document.createElement('em');
    em.textContent = 'really';
    span.appendChild(em);
    h2.append('We ', span, ' care');
    document.body.appendChild(h2);
    stubElementsFromPoint([em, span, h2]);
    const result = resolvePreviewInteractionTarget(em, 0, 0, {
      forDoubleClick: true,
      cmsInlineEditEnabled: true,
    });
    expect(result).toEqual({
      action: 'enter-edit',
      selector: generatePreciseSelector(h2),
      elementKind: 'text',
    });
  });

  // The marker never decides on its own: an inline resolves to exactly what the block's own
  // plain text resolves to. Shape 1 — a read-only wrapper around a marked, non-content-keyed
  // paragraph: the client accepts the paragraph (data-dev-content-readonly only rejects
  // content-keyed elements, element-detection.ts:195), so both targets enter text edit on it.
  it('resolves an inline exactly like the plain text of its marked block (read-only wrapper)', () => {
    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-dev-content-readonly', '');
    const p = document.createElement('p');
    p.setAttribute('data-dev-editable', 'text');
    p.setAttribute('data-dev-file', 'src/pages/index.tsx');
    p.append('a ');
    const strong = document.createElement('strong');
    strong.textContent = 'b';
    p.appendChild(strong);
    wrapper.appendChild(p);
    document.body.appendChild(wrapper);
    stubElementsFromPoint([strong, p, wrapper]);
    expect(getTextEditRejectionReason(p, true)).toBeNull();
    const onText = resolvePreviewInteractionTarget(p, 0, 0, { forDoubleClick: true, cmsInlineEditEnabled: true });
    const onInline = resolvePreviewInteractionTarget(strong, 0, 0, { forDoubleClick: true, cmsInlineEditEnabled: true });
    expect(onInline).toEqual(onText);
    expect(onText).toEqual({ action: 'enter-edit', selector: generatePreciseSelector(p), elementKind: 'text' });
    expect(
      resolvePreviewInteractionTarget(strong, 0, 0, { forDoubleClick: false, cmsInlineEditEnabled: true }),
    ).toEqual(resolvePreviewInteractionTarget(p, 0, 0, { forDoubleClick: false, cmsInlineEditEnabled: true }));
  });

  it('still shows the affordance (not enter-edit) for a single click on a formatting inline', () => {
    const p = document.createElement('p');
    p.setAttribute('data-dev-editable', 'text');
    p.setAttribute('data-dev-file', 'src/pages/index.tsx');
    const b = document.createElement('b');
    b.textContent = 'Bold';
    p.appendChild(b);
    document.body.appendChild(p);
    expect(
      resolvePreviewInteractionTarget(b, 0, 0, {
        forDoubleClick: false,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('affordance');
  });

  it('returns enter-edit for double-click on image', () => {
    const img = document.createElement('img');
    img.src = 'https://example.com/x.png';
    document.body.appendChild(img);
    const result = resolvePreviewInteractionTarget(img, 0, 0, {
      forDoubleClick: true,
      cmsInlineEditEnabled: true,
    });
    expect(result.action).toBe('enter-edit');
    if (result.action === 'enter-edit') {
      expect(result.elementKind).toBe('image');
      expect(result.selector.length).toBeGreaterThan(0);
    }
  });

  it('returns enter-edit with elementKind content for double-click on an unmarked hoverable list item', () => {
    const li = document.createElement('li');
    li.textContent = 'Item one';
    document.body.appendChild(li);
    const result = resolvePreviewInteractionTarget(li, 0, 0, {
      forDoubleClick: true,
      cmsInlineEditEnabled: true,
    });
    expect(result.action).toBe('enter-edit');
    if (result.action === 'enter-edit') {
      expect(result.elementKind).toBe('content');
      expect(result.selector.length).toBeGreaterThan(0);
    }
  });

  it('returns affordance for single-click on image with no editable container', () => {
    const img = document.createElement('img');
    img.src = 'https://example.com/x.png';
    document.body.appendChild(img);
    expect(
      resolvePreviewInteractionTarget(img, 0, 0, {
        forDoubleClick: false,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('affordance');
  });

  it('returns enter-edit for double-click on content-keyed heading', () => {
    const h1 = document.createElement('h1');
    h1.setAttribute('data-dev-content-key', 'heroTitle');
    h1.textContent = 'Welcome';
    document.body.appendChild(h1);
    const result = resolvePreviewInteractionTarget(h1, 0, 0, {
      forDoubleClick: true,
      cmsInlineEditEnabled: true,
    });
    expect(result.action).toBe('enter-edit');
    if (result.action === 'enter-edit') {
      expect(result.elementKind).toBe('text');
    }
  });

  it('returns affordance for single-click on content-keyed heading', () => {
    const h1 = document.createElement('h1');
    h1.setAttribute('data-dev-content-key', 'heroTitle');
    h1.textContent = 'Welcome';
    document.body.appendChild(h1);
    expect(
      resolvePreviewInteractionTarget(h1, 0, 0, {
        forDoubleClick: false,
        cmsInlineEditEnabled: true,
      }).action,
    ).toBe('affordance');
  });

  it('returns enter-edit with elementKind content (not text) when cmsInlineEditEnabled is false', () => {
    const h1 = document.createElement('h1');
    h1.setAttribute('data-dev-content-key', 'heroTitle');
    h1.textContent = 'Welcome';
    document.body.appendChild(h1);
    const result = resolvePreviewInteractionTarget(h1, 0, 0, {
      forDoubleClick: true,
      cmsInlineEditEnabled: false,
    });
    expect(result.action).toBe('enter-edit');
    if (result.action === 'enter-edit') {
      expect(result.elementKind).toBe('content');
    }
  });

  // A bare <section data-dev-id> with no own text, sized like a real band: the shape the
  // container tier selects (isSelectableContainer) and not a small card isContentElement claims.
  function appendBareSection(): HTMLElement {
    const section: HTMLElement = document.createElement('section');
    section.setAttribute('data-dev-id', 'sec-1');
    section.setAttribute('data-dev-file', 'src/pages/index.tsx');
    section.getBoundingClientRect = (): DOMRect =>
      ({ top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0, toJSON: () => {} }) as DOMRect;
    const a: HTMLElement = document.createElement('div');
    const b: HTMLElement = document.createElement('div');
    const c: HTMLElement = document.createElement('div');
    const d: HTMLElement = document.createElement('div');
    section.append(a, b, c, d);
    document.body.appendChild(section);
    return section;
  }

  it('section: single click offers the hint and double click enters edit as a container when container select is on', () => {
    setContainerSelectEnabled(true);
    const section: HTMLElement = appendBareSection();
    stubElementsFromPoint([section]);
    expect(
      resolvePreviewInteractionTarget(section, 10, 10, { forDoubleClick: false, cmsInlineEditEnabled: true }),
    ).toEqual({ action: 'affordance' });
    expect(
      resolvePreviewInteractionTarget(section, 10, 10, { forDoubleClick: true, cmsInlineEditEnabled: true }),
    ).toEqual({ action: 'enter-edit', selector: generatePreciseSelector(section), elementKind: 'container' });
  });

  it('section: neither gesture is offered or sent when container select is off', () => {
    setContainerSelectEnabled(false);
    const section: HTMLElement = appendBareSection();
    stubElementsFromPoint([section]);
    expect(
      resolvePreviewInteractionTarget(section, 10, 10, { forDoubleClick: false, cmsInlineEditEnabled: true }),
    ).toEqual({ action: 'ignore' });
    expect(
      resolvePreviewInteractionTarget(section, 10, 10, { forDoubleClick: true, cmsInlineEditEnabled: true }),
    ).toEqual({ action: 'ignore' });
  });

  it('section holding its own text is still a content target, not a container, when container select is on', () => {
    setContainerSelectEnabled(true);
    const section: HTMLElement = document.createElement('section');
    section.setAttribute('data-dev-id', 'sec-2');
    section.textContent = 'Direct text';
    section.getBoundingClientRect = (): DOMRect =>
      ({ top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0, toJSON: () => {} }) as DOMRect;
    document.body.appendChild(section);
    stubElementsFromPoint([section]);
    const result = resolvePreviewInteractionTarget(section, 10, 10, { forDoubleClick: true, cmsInlineEditEnabled: false });
    expect(result).toMatchObject({ action: 'enter-edit', elementKind: 'content' });
  });
});
