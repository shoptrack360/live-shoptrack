/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { trackClick } = vi.hoisted(() => ({ trackClick: vi.fn() }));
vi.mock('../eventBus', () => ({
  trackEventBus: { click: trackClick, impression: vi.fn() },
}));

import { trackInlineEdit, trackNonEditableTextAttempt } from '../inline-edit-tracking';
import { resolveEditableContainer, type TextEditTargetResolution } from '../text-editing-helpers';

function setCaretAt(node: Node): void {
  const range: Range = document.createRange();
  range.setStart(node, 0);
  document.caretRangeFromPoint = vi.fn((): Range => range);
}

function trackTextAttempt(element: HTMLElement, cmsInlineEditEnabled: boolean = true): void {
  const textNode: Text | undefined = Array.from(element.childNodes).find(
    (node: ChildNode): node is Text => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim()),
  );
  if (!textNode) throw new Error('Expected a direct text node');
  setCaretAt(textNode);
  const resolution: TextEditTargetResolution = resolveEditableContainer(element, cmsInlineEditEnabled);
  expect(resolution.reason).not.toBeNull();
  trackNonEditableTextAttempt(element, 0, 0, resolution);
}

describe('trackInlineEdit', () => {
  beforeEach(() => vi.clearAllMocks());

  it('fires a click EID with contentKey + fieldType for a content target', () => {
    trackInlineEdit('field', { key: 'home.hero.title', kind: 'copy' });
    expect(trackClick).toHaveBeenCalledWith('devtools.inline_edit.field', {
      contentKey: 'home.hero.title',
      fieldType: 'copy',
    });
  });

  it('maps save and cancel actions to their EIDs', () => {
    trackInlineEdit('save', { key: 'a.b', kind: 'richText' });
    trackInlineEdit('cancel', { key: 'a.b', kind: 'richText' });
    expect(trackClick).toHaveBeenNthCalledWith(1, 'devtools.inline_edit.save', {
      contentKey: 'a.b',
      fieldType: 'richText',
    });
    expect(trackClick).toHaveBeenNthCalledWith(2, 'devtools.inline_edit.cancel', {
      contentKey: 'a.b',
      fieldType: 'richText',
    });
  });

  it('is a no-op when target is null (non-content element)', () => {
    trackInlineEdit('field', null);
    expect(trackClick).not.toHaveBeenCalled();
  });

  it('swallows errors from the underlying track call so it never breaks the edit flow', () => {
    trackClick.mockImplementationOnce(() => {
      throw new Error('postMessage blocked');
    });
    expect(() => trackInlineEdit('save', { key: 'a.b', kind: 'copy' })).not.toThrow();
  });
});

describe('trackNonEditableTextAttempt', () => {
  beforeEach((): void => {
    vi.clearAllMocks();
    sessionStorage.clear();
    document.body.replaceChildren();
    Range.prototype.getClientRects = vi.fn((): DOMRectList => [new DOMRect(0, 0, 100, 20)] as unknown as DOMRectList);
  });

  afterEach((): void => {
    delete (Range.prototype as Partial<Range>).getClientRects;
  });

  it('does not report text that the resolver accepts for editing', (): void => {
    const text: HTMLSpanElement = document.createElement('span');
    text.textContent = 'Editable text';
    document.body.appendChild(text);
    setCaretAt(text.firstChild!);

    trackNonEditableTextAttempt(text, 0, 0, resolveEditableContainer(text, true));

    expect(trackClick).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });

  it('emits the locked Commerce properties without customer text or markup', (): void => {
    const commerce: HTMLElement = document.createElement('div');
    commerce.setAttribute('data-dev-source-origin', 'commerce');
    const text: HTMLElement = document.createElement('span');
    text.setAttribute('data-dev-bound-text', 'true');
    text.textContent = 'Price on request';
    commerce.appendChild(text);
    document.body.appendChild(commerce);

    trackTextAttempt(text);

    expect(trackClick).toHaveBeenCalledWith('devtools.inline_edit.non_editable', {
      reason: 'commerce_managed',
      elementType: 'text',
      surface: 'commerce',
      contentType: 'bound',
      tagName: 'span',
    });
  });

  it.each([
    [false, 'content-readonly', 'content_readonly', 'heading', 'content_backed', 'h2', (element: HTMLElement): void => {
      element.setAttribute('data-dev-content-key', 'data.posts[0].title');
      element.setAttribute('data-dev-content-readonly', '');
    }],
    [true, 'content-readonly', 'content_readonly', 'heading', 'content_backed', 'h2', (element: HTMLElement): void => {
      element.setAttribute('data-dev-content-key', 'data.posts[0].title');
      element.setAttribute('data-dev-content-readonly', '');
    }],
    [false, 'dynamic', 'dynamic_content', 'body_text', 'dynamic', 'p', (element: HTMLElement): void => {
      element.setAttribute('data-dev-dynamic', 'true');
      element.setAttribute('data-dev-file', 'src/pages/index.tsx');
    }],
    [true, 'dynamic', 'dynamic_content', 'body_text', 'dynamic', 'p', (element: HTMLElement): void => {
      element.setAttribute('data-dev-dynamic', 'true');
      element.setAttribute('data-dev-file', 'src/pages/index.tsx');
    }],
    [true, 'not source-mapped', 'not_source_mapped', 'text', 'unknown', 'div', (): void => {}],
    [false, 'source-mapped div', 'unsupported_structure', 'text', 'static', 'div', (element: HTMLElement): void => {
      element.setAttribute('data-dev-file', 'src/pages/index.tsx');
    }],
    [false, 'unmarked paragraph', 'other', 'body_text', 'static', 'p', (element: HTMLElement): void => {
      element.setAttribute('data-dev-file', 'src/pages/index.tsx');
    }],
    [false, 'button', 'other', 'button', 'unknown', 'button', (): void => {}],
    [true, 'button', 'not_source_mapped', 'button', 'unknown', 'button', (): void => {}],
    [false, 'label', 'other', 'label', 'unknown', 'label', (): void => {}],
    [true, 'label', 'not_source_mapped', 'label', 'unknown', 'label', (): void => {}],
    [false, 'unmapped custom text', 'unsupported_structure', 'text', 'unknown', 'ai-copy', (): void => {}],
    [true, 'unmapped custom text', 'not_source_mapped', 'text', 'unknown', 'ai-copy', (): void => {}],
    [true, 'unsupported fallback', 'unsupported_structure', 'text', 'static', 'div', (element: HTMLElement): void => {
      element.setAttribute('data-dev-file', 'src/pages/index.tsx');
      element.appendChild(document.createElement('div'));
    }],
  ])('classifies CMS inline editing=%s %s text with locked properties', (
    cmsInlineEditEnabled: boolean,
    _label: string,
    reason: string,
    elementType: string,
    contentType: string,
    tagName: string,
    configure: (element: HTMLElement) => void,
  ): void => {
    const text: HTMLElement = document.createElement(tagName);
    text.textContent = 'Visible text';
    configure(text);
    document.body.appendChild(text);

    trackTextAttempt(text, cmsInlineEditEnabled);

    expect(trackClick).toHaveBeenCalledWith('devtools.inline_edit.non_editable', {
      reason,
      elementType,
      surface: 'generic',
      contentType,
      tagName,
    });
  });

  it.each([
    ['data-dev-content-key-template', 'unresolvable_content'],
    ['data-dev-content-file', 'not_source_mapped'],
  ])('classifies %s as content-backed', (attribute: string, reason: string): void => {
    const text: HTMLElement = document.createElement('p');
    text.setAttribute(attribute, 'data.posts[].title');
    text.textContent = 'Visible text';
    document.body.appendChild(text);

    trackTextAttempt(text);

    expect(trackClick).toHaveBeenCalledWith('devtools.inline_edit.non_editable', {
      reason,
      elementType: 'body_text',
      surface: 'generic',
      contentType: 'content_backed',
      tagName: 'p',
    });
  });

  it('classifies ambiguous content and unsupported structure', (): void => {
    const ambiguous: HTMLElement = document.createElement('p');
    ambiguous.setAttribute('data-dev-file', 'src/pages/index.tsx');
    ambiguous.textContent = 'Prefix ';
    const keyed: HTMLElement = document.createElement('span');
    keyed.setAttribute('data-dev-content-key', 'home.title');
    keyed.textContent = 'title';
    ambiguous.appendChild(keyed);

    const unsupported: HTMLElement = document.createElement('p');
    unsupported.setAttribute('data-dev-file', 'src/pages/index.tsx');
    unsupported.textContent = 'Visible text';
    const nestedBlock: HTMLElement = document.createElement('div');
    nestedBlock.textContent = 'Nested text';
    unsupported.appendChild(nestedBlock);
    document.body.append(ambiguous, unsupported);

    trackTextAttempt(ambiguous);
    trackTextAttempt(unsupported);

    expect(trackClick).toHaveBeenNthCalledWith(1, 'devtools.inline_edit.non_editable', {
      reason: 'unresolvable_content',
      elementType: 'body_text',
      surface: 'generic',
      contentType: 'content_backed',
      tagName: 'p',
    });
    expect(trackClick).toHaveBeenNthCalledWith(2, 'devtools.inline_edit.non_editable', {
      reason: 'unsupported_structure',
      elementType: 'body_text',
      surface: 'generic',
      contentType: 'static',
      tagName: 'p',
    });
  });

  it('classifies commerce, carousel, and content-list surfaces with their documented precedence', (): void => {
    const carousel: HTMLElement = document.createElement('div');
    carousel.setAttribute('aria-roledescription', 'carousel');
    carousel.setAttribute('data-dev-content-list', 'products');
    const carouselText: HTMLElement = document.createElement('li');
    carouselText.textContent = 'Visible text';
    carousel.appendChild(carouselText);

    const contentList: HTMLElement = document.createElement('div');
    contentList.setAttribute('data-dev-content-list', 'posts');
    const dynamicText: HTMLElement = document.createElement('p');
    dynamicText.setAttribute('data-dev-dynamic', 'true');
    dynamicText.textContent = 'Runtime text';
    contentList.appendChild(dynamicText);

    const commerceList: HTMLElement = document.createElement('div');
    commerceList.setAttribute('data-dev-source-origin', 'commerce');
    commerceList.setAttribute('data-dev-content-list', 'products');
    const commerceText: HTMLElement = document.createElement('p');
    commerceText.textContent = 'Price on request';
    commerceList.appendChild(commerceText);
    document.body.append(carousel, contentList, commerceList);

    trackTextAttempt(carouselText);
    trackTextAttempt(dynamicText);
    trackTextAttempt(commerceText);

    expect(trackClick).toHaveBeenNthCalledWith(1, 'devtools.inline_edit.non_editable', {
      reason: 'not_source_mapped',
      elementType: 'list',
      surface: 'carousel',
      contentType: 'unknown',
      tagName: 'li',
    });
    expect(trackClick).toHaveBeenNthCalledWith(2, 'devtools.inline_edit.non_editable', {
      reason: 'dynamic_content',
      elementType: 'body_text',
      surface: 'content_list',
      contentType: 'dynamic',
      tagName: 'p',
    });
    expect(trackClick).toHaveBeenNthCalledWith(3, 'devtools.inline_edit.non_editable', {
      reason: 'commerce_managed',
      elementType: 'body_text',
      surface: 'commerce',
      contentType: 'unknown',
      tagName: 'p',
    });
  });

  it('deduplicates by route and precise selector without merging distinct elements', (): void => {
    const first: HTMLElement = document.createElement('p');
    first.textContent = 'First';
    const second: HTMLElement = document.createElement('p');
    second.textContent = 'Second';
    document.body.append(first, second);

    trackTextAttempt(first);
    trackTextAttempt(first);
    trackTextAttempt(second);
    history.pushState({}, '', '/second-route');
    trackTextAttempt(first);

    expect(trackClick).toHaveBeenCalledTimes(3);
  });

  it('excludes non-text media and deduplicates telemetry failures', (): void => {
    const image: HTMLImageElement = document.createElement('img');
    image.alt = 'Not tracked';
    const text: HTMLElement = document.createElement('p');
    text.textContent = 'Visible text';
    document.body.append(image, text);

    trackNonEditableTextAttempt(image, 0, 0, resolveEditableContainer(image, true));
    trackClick.mockImplementationOnce((): never => {
      throw new Error('postMessage blocked');
    });

    expect(() => trackTextAttempt(text)).not.toThrow();
    trackTextAttempt(text);
    expect(trackClick).toHaveBeenCalledTimes(1);
  });

  it('excludes hidden text', (): void => {
    const text: HTMLElement = document.createElement('p');
    text.textContent = 'Hidden text';
    text.style.opacity = '0';
    document.body.appendChild(text);

    trackTextAttempt(text);

    expect(trackClick).not.toHaveBeenCalled();
  });

  it('tracks text that overrides a hidden ancestor', (): void => {
    const hidden: HTMLElement = document.createElement('div');
    hidden.style.visibility = 'hidden';
    const text: HTMLElement = document.createElement('p');
    text.style.visibility = 'visible';
    text.textContent = 'Visible text';
    hidden.appendChild(text);
    document.body.appendChild(hidden);

    trackTextAttempt(text);

    expect(trackClick).toHaveBeenCalledTimes(1);
  });

  it('does not track padding around an editable child', (): void => {
    const wrapper: HTMLElement = document.createElement('div');
    wrapper.setAttribute('data-dev-file', 'src/pages/index.tsx');
    const heading: HTMLElement = document.createElement('h2');
    heading.setAttribute('data-dev-file', 'src/pages/index.tsx');
    heading.setAttribute('data-dev-editable', 'text');
    heading.textContent = 'Editable heading';
    wrapper.appendChild(heading);
    document.body.appendChild(wrapper);
    setCaretAt(heading.firstChild!);
    vi.mocked(Range.prototype.getClientRects).mockReturnValue([new DOMRect(40, 40, 100, 20)] as unknown as DOMRectList);

    trackNonEditableTextAttempt(wrapper, 0, 0, resolveEditableContainer(wrapper, true));

    expect(trackClick).not.toHaveBeenCalled();
  });

  it('does not track a wrapper containing only hidden text', (): void => {
    const wrapper: HTMLElement = document.createElement('div');
    const text: HTMLElement = document.createElement('span');
    text.style.display = 'none';
    text.textContent = 'Hidden text';
    wrapper.appendChild(text);
    document.body.appendChild(wrapper);
    setCaretAt(text.firstChild!);

    trackNonEditableTextAttempt(wrapper, 0, 0, resolveEditableContainer(wrapper, true));

    expect(trackClick).not.toHaveBeenCalled();
  });
});
