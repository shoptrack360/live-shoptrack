/**
 * @vitest-environment jsdom
 *
 * Inline-edit eligibility for the two shapes reported as uneditable: an
 * accordion trigger (a `<button>` holding text plus a chevron `<svg>`) and a
 * card title (a `<div>`). The report attributed the refusal to those
 * structures. It is not: both are editable in the configuration that
 * ships, and the only refusal is `content_readonly`, which comes from the
 * collection item's `id`, not from the element's tag or children.
 *
 * Two halves, deliberately in one file. `describe("predicate")` is the subject
 * under test. `describe("mapper output")` pins the fixture attributes to what
 * the source-mapper actually emits, so a change there fails here instead of
 * leaving the matrix asserting a shape that no longer ships.
 */
import { transformSync, type BabelFileResult } from '@babel/core';
import { describe, it, expect } from 'vitest';
import jsxSourceMapper from '../../../../source-mapper/src/index.js';
import {
  getTextEditRejectionReason,
  type TextEditRejectionReason,
} from '../element-detection';

// ── The attributes the source-mapper emits for a mapped collection item ──
// Evaluated forms of its runtime conditionals: a usable id yields a concrete
// key and no readonly marker; an unusable one yields no key and readonly.
// `describe("mapper output")` below pins these to the real transform.
const KEY_TEMPLATE_ATTR: string = 'data-dev-content-key-template';
const KEY_ATTR: string = 'data-dev-content-key';
const READONLY_ATTR: string = 'data-dev-content-readonly';

/** `AccordionTrigger` renders Radix's Trigger — a `<button>` — and appends a
 *  `<ChevronDown/>` svg after `{children}` (src/components/ui/accordion.tsx:24-37). */
function accordionTrigger(attrs: Record<string, string>): HTMLElement {
  const button: HTMLElement = document.createElement('button');
  for (const [name, value] of Object.entries(attrs)) button.setAttribute(name, value);
  button.appendChild(document.createTextNode('How do I book?'));
  button.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  return button;
}

/** `CardTitle` renders a `<div>` (src/components/ui/card.tsx:32-45). */
function cardTitle(attrs: Record<string, string>): HTMLElement {
  const div: HTMLElement = document.createElement('div');
  for (const [name, value] of Object.entries(attrs)) div.setAttribute(name, value);
  div.textContent = 'Deep Clean';
  return div;
}

type Shape = (attrs: Record<string, string>) => HTMLElement;

/** Mount under an item wrapper, as the mapper nests it, then ask the predicate. */
function reasonFor(shape: Shape, attrs: Record<string, string>): TextEditRejectionReason | null {
  const wrapper: HTMLElement = document.createElement('div');
  wrapper.setAttribute('data-dev-content-list', 'home.faq.items');
  wrapper.setAttribute('data-dev-content-list-index', '0');
  const el: HTMLElement = shape(attrs);
  wrapper.appendChild(el);
  document.body.replaceChildren(wrapper);
  return getTextEditRejectionReason(el, true);
}

const SHAPES: ReadonlyArray<readonly [string, Shape]> = [
  ['accordion trigger (button + svg chevron)', accordionTrigger],
  ['card title (div)', cardTitle],
];

describe('predicate — accordion trigger and card title', () => {
  describe.each(SHAPES)('%s', (_label: string, shape: Shape) => {
    it('is editable when content-backed with a usable item id', () => {
      expect(
        reasonFor(shape, {
          [KEY_TEMPLATE_ATTR]: 'home.faq.items[].question',
          [KEY_ATTR]: 'home.faq.items[@faq-1].question',
        }),
      ).toBeNull();
    });

    it('is refused as content_readonly when the item id cannot anchor a key', () => {
      // No concrete key, and readonly set — what the mapper's conditionals
      // produce for an id like `faq where`.
      expect(
        reasonFor(shape, {
          [KEY_TEMPLATE_ATTR]: 'home.faq.items[].question',
          [READONLY_ATTR]: 'true',
        }),
      ).toBe('content_readonly');
    });

    it('is editable as static JSX, carrying only source attribution', () => {
      // Static JSX gets no content key, but the mapper still stamps
      // data-dev-file/-line/-id. This is the case that actually reaches the
      // structural checks — the content-key early return (element-detection.ts:192)
      // skips them entirely — so it is what disproves the ticket's first
      // hypothesis: the chevron <svg> is in INLINE_CHILD_TAGS, so it does not
      // break hasOnlyText, and permissive mode admits any tag including <div>.
      expect(
        reasonFor(shape, {
          'data-dev-file': '/app/src/pages/index.tsx',
          'data-dev-line': '5',
          'data-dev-id': 'd8aa68',
        }),
      ).toBeNull();
    });

    it('is not editable when source attribution is absent', () => {
      // Guards the line above: it passes because of data-dev-file, not because
      // the predicate is indifferent to attribution.
      expect(reasonFor(shape, {})).toBe('not_source_mapped');
    });
  });

  it('refuses a content-backed element when CMS inline edit is off — a branch production never takes', () => {
    // Every sender of EDIT_MODE_ENABLED passes a literal `true`
    // (useDevelopPageStore.ts:246 via postEditModeEnabled from :1139, :1651,
    // :2632, :2666; page.tsx:790 and :877). This asserts the dead branch so a
    // later change cannot cite its tests as evidence that conservative mode
    // ships. If this is ever reached in production, the matrix above does not
    // describe shipped behaviour.
    const el: HTMLElement = cardTitle({ [KEY_ATTR]: 'home.faq.items[@faq-1].question' });
    document.body.replaceChildren(el);
    expect(getTextEditRejectionReason(el, false)).toBe('other');
  });
});

describe('mapper output — the fixtures above match what ships', () => {
  function transform(code: string): string {
    const result: BabelFileResult | null = transformSync(code, {
      filename: '/app/src/pages/index.tsx',
      parserOpts: { plugins: ['jsx'] },
      plugins: [[jsxSourceMapper, {}]],
      configFile: false,
      babelrc: false,
    });
    if (result === null || result.code == null) throw new Error('transformSync returned null');
    return result.code;
  }

  const MAPPED_ACCORDION: string = `
    import { home } from 'virtual:content';
    export default () => (
      <Accordion type="single" collapsible>
        {home.faq.items.map((item) => (
          <AccordionItem key={item.id} value={item.id}>
            <AccordionTrigger>{item.question}</AccordionTrigger>
          </AccordionItem>
        ))}
      </Accordion>
    );
  `;

  it('emits the key template, a guarded concrete key, and a guarded readonly marker', () => {
    const out: string = transform(MAPPED_ACCORDION);
    expect(out).toContain(`${KEY_TEMPLATE_ATTR}="home.faq.items[].question"`);
    // The concrete key is withheld unless the id is a string matching the
    // charset — so a bad id renders no key, which is what the matrix asserts.
    expect(out).toContain(`${KEY_ATTR}={typeof item.id === "string" && /^[A-Za-z0-9_-]+$/.test(item.id) ?`);
    expect(out).toContain('`home.faq.items[@${item.id}].question`');
    // Readonly is the complement, and only for an object item: it means the id
    // cannot anchor a key, nothing else.
    expect(out).toContain(
      `${READONLY_ATTR}={typeof item === "object" && item !== null && !(typeof item.id === "string" && /^[A-Za-z0-9_-]+$/.test(item.id)) ? "true" : undefined}`,
    );
  });

  it('stamps the item wrapper with the list path and index the fixtures use', () => {
    const out: string = transform(MAPPED_ACCORDION);
    expect(out).toContain('data-dev-content-list="home.faq.items"');
    expect(out).toContain('data-dev-content-list-index={');
  });

  it('gives static JSX source attribution but no content attribution', () => {
    const out: string = transform(`
      export default () => (
        <Card>
          <CardTitle>Deep Clean</CardTitle>
        </Card>
      );
    `);
    expect(out).not.toContain(KEY_ATTR);
    expect(out).not.toContain(KEY_TEMPLATE_ATTR);
    expect(out).not.toContain(READONLY_ATTR);
    // data-dev-file is what the permissive-mode predicate ends on
    // (element-detection.ts:254), so the static fixtures above carry it.
    expect(out).toContain('data-dev-file="/app/src/pages/index.tsx"');
  });
});
