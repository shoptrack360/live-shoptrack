import { isCommerceManagedContent } from "./commerce-managed-content";

// ─── Tag sets (composed smallest → largest) ──────────────────────────────────

export const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

export const INLINE_TEXT_TAGS = new Set(["span", "a", "label", "button"]);

/** Inline child tags allowed inside a text element (decorative/formatting, not structural). */
export const INLINE_CHILD_TAGS = new Set(["br", "span", "strong", "em", "b", "i", "a", "svg"]);

/** Block-level text: headings + semantic block elements. */
export const BLOCK_TEXT_TAGS = new Set([...HEADING_TAGS, "p", "li", "blockquote"]);

/** All text formatting targets — inline (INLINE_TEXT_TAGS) + block (BLOCK_TEXT_TAGS). */
export const TEXT_TAGS = new Set([...INLINE_TEXT_TAGS, ...BLOCK_TEXT_TAGS]);

/** List container elements. */
export const LIST_TAGS = new Set(["ul", "ol"]);

/** Embedded media elements. */
export const MEDIA_TAGS = new Set(["img", "video", "svg", "canvas", "picture"]);

/** Form control elements. */
export const FORM_TAGS = new Set(["input", "textarea", "select"]);

/** Structural block elements — the tags a customer can select or delete as a whole
 *  unit. Shared by `classifyDeleteStrategy`'s container strategy and
 *  `isSelectableContainer` so the two cannot drift apart. */
export const CONTAINER_TAGS: ReadonlySet<string> = new Set([
  "div", "section", "main", "article", "nav", "header", "footer", "aside", "form",
]);

/**
 * All content elements — superset of TEXT_TAGS, LIST_TAGS, MEDIA_TAGS, and
 * FORM_TAGS. Used for hover-bar visibility and AI edit targeting.
 */
export const CONTENT_TAGS = new Set([...TEXT_TAGS, ...LIST_TAGS, ...MEDIA_TAGS, ...FORM_TAGS]);

// ─── Element classification helpers ──────────────────────────────────────────

/**
 * Returns true for elements that carry user-visible text and support inline
 * formatting actions (bold, italic, color, font size).
 * Includes both inline (span, a, label) and
 * block-level (p, h1–h6, li, blockquote) tags.
 */
export function isTextElement(element: HTMLElement): boolean {
  const tag = element.tagName.toLowerCase();
  if (TEXT_TAGS.has(tag)) return true;
  // Source-mapped elements with only text/inline content are text elements
  // (Tailwind patterns use div as text containers).
  if (element.hasAttribute("data-dev-file") && element.textContent?.trim() &&
      (element.children.length === 0 || Array.from(element.children).every((c) =>
        INLINE_CHILD_TAGS.has(c.tagName.toLowerCase())
      ))) {
    return true;
  }
  return false;
}

/**
 * Returns true for block-level text elements that support block-level
 * formatting actions (e.g. text-align). Inline tags (span, a, label)
 * are excluded because block-level formatting has no effect on them.
 */
export function isTextBlockElement(element: HTMLElement): boolean {
  return BLOCK_TEXT_TAGS.has(element.tagName.toLowerCase());
}

/**
 * Returns true for list container elements (ul, ol).
 * Use alongside isTextElement to gate list-type formatting controls.
 */
export function isListElement(element: HTMLElement): boolean {
  return LIST_TAGS.has(element.tagName.toLowerCase());
}

/** Check if an element is interactive (clicks should pass through) */
export function isClickable(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (tag === "a" || tag === "button") return true;
  if (element.getAttribute("role") === "button") return true;
  if ((element instanceof HTMLElement && element.onclick) || element.hasAttribute("onclick")) return true;
  if (element.closest("a, button, [role='button']")) return true;
  return false;
}

/** True when the element is inside a navigation surface — a <nav>, or any
 *  ARIA navigation/menu/menubar. Used in Edit mode to let nav clicks pass
 *  through to the SPA router instead of opening the Hover Bar / inline editor.
 *
 *  Target-agnostic: a child span inside a nav anchor returns true too,
 *  which matches how mouseover/click events often land on inner elements.
 *
 *  The role selectors cover navigation surfaces that may live outside a
 *  <nav> element — e.g. agent-authored markup using `role='navigation'`
 *  instead of the semantic tag, Radix DropdownMenu (portalled,
 *  role='menu'), or Radix Menubar (role='menubar'). Menu items are
 *  aria-defined as action triggers, never editable text content, so this
 *  broadening is safe. */
export function isInsideNavSurface(element: Element): boolean {
  return !!element.closest("nav, [role='navigation'], [role='menu'], [role='menubar']");
}

/** True when the element sits in a site-map surface — a nav surface as above,
 *  plus the site's <header> / <footer> chrome (a header CTA like "Explore
 *  flavors" is a site-map link even though it lives outside the <nav>).
 *
 *  Distinct from isInsideNavSurface, which answers an edit-mode question. This
 *  answers a destination question: a fragment link here names somewhere in the
 *  site's map, so it stands in for a page. The same fragment inside body copy
 *  is a scroll affordance and stays one. */
export function isInsideSiteNavigation(element: Element): boolean {
  return !!element.closest(
    "nav, [role='navigation'], [role='menu'], [role='menubar'], header, footer",
  );
}

/** True when a tap on this element was aimed at a link or interactive control
 *  (anchor, button, role=button, nav/menu surface, form field or its label, or
 *  dev-tools chrome) rather than at plain page content. The mobile editing
 *  toolbar re-shows on a tap of inert content but must stand down when the
 *  customer meant to navigate or operate a control (AIROBUILD-5213).
 *
 *  The form/label selector uses `closest` (not just the tapped element's own
 *  tag) so a tap landing on a child inside a control — or on a `<label>` that
 *  focuses/toggles its associated field — is also treated as interactive. */
export function isInteractiveTapTarget(element: Element): boolean {
  return (
    isClickable(element) ||
    isInsideNavSurface(element) ||
    isDevToolsElement(element) ||
    !!element.closest("input, textarea, select, label")
  );
}

/** True on pages where editing is restricted to the annotated managed fields
 *  (data-editable / data-section) rather than free-form inline editing —
 *  currently the compliance pages (/privacy, /terms), handled by
 *  useComplianceFieldEditor. On these pages the general inline editor must stand
 *  down so customers can't edit the surrounding prose. Mirrors the path check in
 *  useComplianceFieldEditor's inferDocumentType. */
export function isManagedPath(pathname: string = window.location.pathname): boolean {
  return pathname.startsWith("/privacy") || pathname.startsWith("/terms");
}

/** Selector for the compliance fields a generated managed doc contains. Keep in
 *  sync with useComplianceFieldEditor's FIELD_SELECTOR / SECTION_SELECTOR. */
const MANAGED_DOC_SELECTOR = '[data-editable="true"][data-field], [data-section][data-section-when]';

/** True when the document actually contains compliance markup — i.e. it is a
 *  generated managed doc, not a plain page that merely lives at /privacy or
 *  /terms. The data-editable / data-section attributes are present in the
 *  rendered HTML regardless of edit mode, so this is a reliable structural
 *  signal: a pre-existing privacy/terms page without the markup is NOT treated
 *  as managed and keeps full inline editing. */
export function hasManagedDocMarkup(root: ParentNode = document): boolean {
  return !!root.querySelector(MANAGED_DOC_SELECTOR);
}

/** Returns true for elements where block-level formatting (alignment, lists) makes sense for inline editing. */
export function isBodyTextElement(element: HTMLElement): boolean {
  const tag = element.tagName.toLowerCase();
  return tag === "p" || tag === "li" || LIST_TAGS.has(tag);
}

/**
 * True when `element` itself carries data-dev-dynamic, or a descendant does.
 * Shared by isTextEditable's two dynamic-content shut-offs (permissive and
 * conservative mode) and findEditableContainer's outermost-inline fallback,
 * which bypasses isTextEditable and must re-apply the same exemption itself.
 */
export function hasDynamicContent(element: HTMLElement): boolean {
  return element.hasAttribute("data-dev-dynamic") || element.querySelector("[data-dev-dynamic]") !== null;
}

const EXCLUDED_TEXT_SELECTOR: string = '[data-dev-content-readonly], [data-dev-source-origin="external"], [data-dev-readonly], [data-dev-source-origin="commerce"], [aria-readonly="true"], [readonly], [hidden], [data-field][data-editable], [data-section][data-section-when]';

/** Protected text the agent-primary treatment must never select; checks the element, its ancestors and its descendants. */
export function isExcludedTextTarget(element: HTMLElement): boolean {
  return isDevToolsElement(element) || isCommerceManagedContent(element) ||
    element.closest(EXCLUDED_TEXT_SELECTOR) !== null || element.querySelector(EXCLUDED_TEXT_SELECTOR) !== null ||
    (isManagedPath(window.location.pathname) && hasManagedDocMarkup());
}

const NON_TEXT_TAGS: ReadonlySet<string> = new Set(["option", "script", "style", "noscript", "template", "iframe"]);
const INTERACTIVE_SELECTOR: string = "a, button, [role='button']";

/**
 * A link or button inside the site's navigation chrome (nav surface, header, footer). It must keep navigating
 * in Edit mode; plain header/footer copy that is not a control stays editable.
 */
export function isSiteNavigationLink(element: Element): boolean {
  return element.closest(INTERACTIVE_SELECTOR) !== null && isInsideSiteNavigation(element);
}

/**
 * The source identity of one field of one literal record the mapper proved safe: the list and field in the element's
 * own file, and the record's own `id` value. The id travels with the row, so a reorder keeps it and a reused row
 * shows a different one; the row index is never the witness. Ids are customer data: keep them out of telemetry.
 */
export interface RecordWitness {
  file: string;
  list: string;
  field: string;
  id: string;
}

const RECORD_ID_PATTERN: RegExp = /^[\w.:-]+$/;

function cssString(value: string): string {
  return `"${value.replace(/["\\]/g, "\\$&")}"`;
}

/** The selector naming exactly one rendered copy of the record field, built from the witness alone. The optimistic overlay clones the attributes, so it is excluded. */
export function recordSelector(witness: RecordWitness): string {
  return `[data-dev-project-copy="record"]:not([data-airo-overlay])[data-dev-file=${cssString(witness.file)}][data-dev-record-list=${cssString(witness.list)}]` +
    `[data-dev-record-field=${cssString(witness.field)}][data-dev-record-id=${cssString(witness.id)}]`;
}

function readRecordWitness(marked: HTMLElement): RecordWitness | null {
  const file: string | null = marked.getAttribute("data-dev-file");
  const list: string | null = marked.getAttribute("data-dev-record-list");
  const field: string | null = marked.getAttribute("data-dev-record-field");
  const id: string | null = marked.getAttribute("data-dev-record-id");
  return file && list && field && id && RECORD_ID_PATTERN.test(id) ? { file, list, field, id } : null;
}

function recordMarker(element: HTMLElement): HTMLElement | null {
  const marked: HTMLElement | null = element.closest<HTMLElement>("[data-dev-project-copy]");
  return marked?.getAttribute("data-dev-project-copy") === "record" && !isExcludedTextTarget(element) && resolveContentKey(element) === null
    ? marked : null;
}

/** The witness of `element`'s record field, or null when it has no verifiable identity, so eligibility refuses before the customer types. */
export function captureRecordWitness(element: HTMLElement): RecordWitness | null {
  const marked: HTMLElement | null = recordMarker(element);
  const witness: RecordWitness | null = marked && readRecordWitness(marked);
  return marked && witness && document.querySelectorAll(recordSelector(witness)).length === 1 ? witness : null;
}

/** True while `element` is still the one rendered copy of the captured record field (same list, field and record id). */
export function recordWitnessHolds(element: HTMLElement, original: RecordWitness): boolean {
  const marked: HTMLElement | null = recordMarker(element);
  const now: RecordWitness | null = marked && readRecordWitness(marked);
  return marked !== null && now !== null && now.file === original.file && now.list === original.list && now.field === original.field &&
    now.id === original.id && document.querySelector(recordSelector(original)) === marked && document.querySelectorAll(recordSelector(original)).length === 1;
}

/**
 * Whether the agent-primary treatment may treat `element`'s words as project-owned copy. Evidence, any one of:
 * a project-copy marker on it or an ancestor (the mapper emits it for literals and local props whose every render
 * passes a literal), a verifiable `record` field of a mapped literal list (see {@link captureRecordWitness}), a resolved
 * CMS key, or bound Markdown under a content file. Protected data never qualifies.
 * A mapped file alone is not evidence. A marked collection row passes here; the save refuses a row it cannot address.
 */
export function isProjectOwnedText(element: HTMLElement): boolean {
  if (isExcludedTextTarget(element)) return false;
  if (resolveContentKey(element) !== null) return true;
  if (element.getAttribute("data-dev-bound-text") === "true" && element.closest("[data-dev-content-file]") !== null) return true;
  if (isUnresolvableContentOwned(element)) return false;
  // Only the source mapper's positive marker proves owned words: it withholds it for spread props, `children=`,
  // raw HTML and runtime expressions, so a mapped file without it (`<p {...props}/>`) must stay on the control editor.
  const kind: string | null | undefined = element.closest("[data-dev-project-copy]")?.getAttribute("data-dev-project-copy");
  return kind === "true" || (kind === "record" && captureRecordWitness(element) !== null);
}

/** Check if an element is suitable for inline text editing */
export function isTextEditable(element: HTMLElement, cmsInlineEditEnabled: boolean, agentPrimary: boolean = false): boolean {
  return getTextEditRejectionReason(element, cmsInlineEditEnabled, agentPrimary) === null;
}

export type TextEditRejectionReason = "commerce_managed" | "content_readonly" | "unresolvable_content" | "dynamic_content" | "not_source_mapped" | "unsupported_structure" | "other";

export function getTextEditRejectionReason(element: HTMLElement, cmsInlineEditEnabled: boolean, agentPrimary: boolean = false): TextEditRejectionReason | null {
  if (agentPrimary) {
    // Control keeps every path it already edits. The treatment only adds project-owned copy it would refuse.
    const controlReason: TextEditRejectionReason | null = getTextEditRejectionReason(element, cmsInlineEditEnabled);
    if (controlReason === null || isSiteNavigationLink(element) || !isProjectOwnedText(element)) return controlReason;
    const tag: string = element.tagName.toLowerCase();
    if (MEDIA_TAGS.has(tag) || FORM_TAGS.has(tag) || NON_TEXT_TAGS.has(tag) || !element.textContent?.trim()) return controlReason;
    const style: CSSStyleDeclaration = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return controlReason;
    const structured: boolean = Array.from(element.children).every((child: Element): boolean =>
      INLINE_CHILD_TAGS.has(child.tagName.toLowerCase()) || (LIST_TAGS.has(tag) && child.tagName === "LI"));
    return structured ? null : "unsupported_structure";
  }
  if (isCommerceManagedContent(element)) return "commerce_managed";
  if (MEDIA_TAGS.has(element.tagName.toLowerCase())) return "unsupported_structure";

  // Content-layer elements are editable only when CMS inline-edit is enabled.
  // When the flag is off they are NOT editable AND must not fall through to the
  // AST heuristics below — editing a content-bound element via the JSX source
  // path hardcodes the value and breaks the binding for every mapped item.
  if (resolveContentKey(element) !== null) return cmsInlineEditEnabled ? null : "other";

  if (isUnresolvableContentOwned(element)) {
    return element.closest("[data-dev-content-readonly]") || element.querySelector("[data-dev-content-readonly]")
      ? "content_readonly" : "unresolvable_content";
  }

  // data-dev-bound-text marks text-tag elements whose sole JSX child is a bound
  // expression rendered via a render-prop pattern (e.g. ReactMarkdown renderers:
  // `p: ({children}) => <p>{children}</p>`). These elements carry data-dev-dynamic
  // on *themselves* because {children} is a dynamic expression, but their actual
  // DOM content is user-authored text.
  // Such a node is only SAVEABLE when it lives under a [data-dev-content-file]
  // ancestor: the save path (useTextEditing) redirects the write to that markdown
  // file. Today that ancestor is emitted only by the blog-post component. WITHOUT
  // it, the save falls through to the AST editor, which rejects the {expr} child
  // (hasUnsupportedDynamicTextExpression) → the user edits then gets a 400 on blur.
  // The classic offender is prop-drilled copy: `<Banner headline="…"/>` →
  // `<h2>{headline}</h2>`. So editability requires the content-file ancestor,
  // mirroring the save path's own success condition (strictly-restrictive).
  // The source mapper only adds data-dev-bound-text when genericMapDepth === 0
  // (not inside any .map() call), so ancestor dynamic checks are unnecessary —
  // a dynamic ancestor is always a page-level conditional render, not a list.
  // Block only when a descendant is dynamic (nested programmatic subtrees).
  const hasBoundText: boolean = element.getAttribute("data-dev-bound-text") === "true";
  if (hasBoundText) {
    if (!cmsInlineEditEnabled && !element.closest("[data-dev-content-file]")) return "other";
    if (element.querySelector("[data-dev-dynamic]")) return "dynamic_content";
  } else if (cmsInlineEditEnabled) {
    // Permissive mode. A content-bound field ({bean.name}, mapped items) already
    // returned editable at the content-key early-return above, so any element
    // reaching here with data-dev-dynamic on ITSELF has no content key — it is
    // genuinely non-attributable (e.g. `body.split('\n\n').map(p => <p>{p}</p>)`)
    // and would 400 on the /text/edit AST path (AIROBUILD-4362). Block self-
    // dynamic as well as dynamic descendants, matching conservative mode.
    if (hasDynamicContent(element)) return "dynamic_content";
  } else {
    if (hasDynamicContent(element)) return "dynamic_content";

    const isPerItemList: boolean =
      isListElement(element) && element.closest("[data-dev-content-list]") !== null;
    if (isPerItemList) return "other";
  }

  const tagName: string = element.tagName.toLowerCase();
  const textContent: string = element.textContent?.trim() || "";

  const hasText: boolean = textContent.length > 0;
  const isListContainer: boolean = LIST_TAGS.has(tagName);
  const hasOnlyText: boolean = isListContainer
    ? Array.from(element.children).every((child: Element): boolean => child.tagName.toLowerCase() === "li")
    : element.children.length === 0 ||
      Array.from(element.children).every((child: Element): boolean =>
        INLINE_CHILD_TAGS.has(child.tagName.toLowerCase())
      );

  // In permissive mode (CMS inline-edit ON), allow any source-mapped element
  // with text-only content — regardless of tag name. Covers <div> used as text
  // containers in Tailwind-based designs (cards, stats, tips).
  if (cmsInlineEditEnabled) {
    if (!hasText) return "other";
    if (!hasOnlyText) return "unsupported_structure";
    return element.hasAttribute("data-dev-file") ? null : "not_source_mapped";
  }

  if (!(TEXT_TAGS.has(tagName) || isListContainer) || !hasOnlyText) return "unsupported_structure";
  if (!hasText) return "other";

  // Conservative mode: require the source-mapper's authoritative marker.
  const passesMarkerGate: boolean = isListContainer || hasBoundText || element.getAttribute("data-dev-editable") === "text";
  return passesMarkerGate ? null : "other";
}

/**
 * Which editor a content-backed element takes, read from `data-dev-content-kind`.
 *
 * These are that attribute's own text, and they travel on as a content save's `kind` field to the
 * agents service, which types the same pair as `ContentKind`. Three independently built artifacts
 * compare these strings, so a rename here needs the other two.
 */
export const CONTENT_KIND = {
  Copy: "copy",
  RichText: "richText",
} as const;

export type ContentKind = (typeof CONTENT_KIND)[keyof typeof CONTENT_KIND];

type ContentKeyResolution = { key: string; kind: ContentKind };
export type ContentKeyResolutionWithElement = ContentKeyResolution & { element: HTMLElement };

/**
 * Resolve a concrete content key from an element's own data-dev-content-key
 * attributes only (direct key, or a data-dev-content-key-template resolved
 * via the ancestor ContentListContext walk). Does not look at descendants.
 *
 * Callers that need to know whether `element` itself is the authored
 * `<Text>` primitive (as opposed to "is this element's text content-backed
 * at all", which `resolveContentKey` answers) should use this instead.
 *
 * Returns null when the element itself is not content-keyed, and also when it
 * carries `data-dev-content-readonly` — a key that is present but withheld
 * from editing (e.g. a directory-backed collection item) must not resolve.
 */
export function resolveOwnContentKey(element: HTMLElement): ContentKeyResolution | null {
  if (element.hasAttribute("data-dev-content-readonly")) return null;

  const direct: string | null = element.getAttribute("data-dev-content-key");
  const kindAttr: string | null = element.getAttribute("data-dev-content-kind");
  const kind: ContentKind = kindAttr === CONTENT_KIND.RichText ? CONTENT_KIND.RichText : CONTENT_KIND.Copy;
  if (direct) {
    return { key: direct, kind };
  }

  const template: string | null = element.getAttribute("data-dev-content-key-template");
  if (!template) return null;

  return resolveTemplateContentKey(element, template, kind);
}

/** Background bindings are separate from text bindings on the same element. */
export function resolveBackgroundImageKey(element: HTMLElement): ContentKeyResolution | null {
  if (element.hasAttribute("data-dev-content-readonly")) return null;
  const key: string | null = element.getAttribute("data-dev-background-image-key");
  return key ? resolveTemplateContentKey(element, key, "copy") : null;
}

/**
 * Resolve a concrete content key for an element, following the same
 * attributes as {@link resolveOwnContentKey}.
 *
 * Precedence: the element's own data-dev-content-key wins; then its own
 * data-dev-content-key-template resolved via the ancestor walk; then, only
 * when both produce nothing, a last-resort search of descendants. The
 * descendant search exists because animation/style wrappers (e.g.
 * `motion.div`, a Tailwind padding `<li>`) cannot themselves be the `<Text>`
 * primitive, so a click frequently lands on an unkeyed ancestor instead of
 * the keyed leaf. It resolves only when exactly one descendant is keyed,
 * that descendant is not media, its trimmed textContent equals the element's
 * own trimmed textContent, AND every level from `element` down to that descendant has
 * exactly one element child — otherwise the parent's text/markup is not
 * fully owned by that one key (ambiguous, partially covered, or sharing the
 * wrapper with an unrelated element such as an `<img>`), and guessing would
 * risk an ambiguous write or silently dropping/duplicating sibling content
 * on save. `kind` is read from the descendant that supplied the key, not
 * from `element`.
 *
 * Returns null when the element is not content-keyed. A null result does not
 * by itself mean "no content involvement" — see isTextEditable, which must
 * treat "not content-owned" and "content-owned but unresolvable" differently.
 *
 * Strips the resolved `element` from the return value: pre-existing callers
 * assert this result with `toEqual({key, kind})` exact-match, which fails
 * against an object carrying extra properties.
 */
export function resolveContentKey(element: HTMLElement): ContentKeyResolution | null {
  const resolution: ContentKeyResolutionWithElement | null = resolveContentKeyResolution(element);
  if (!resolution) return null;
  return { key: resolution.key, kind: resolution.kind };
}

/**
 * Same resolution as {@link resolveContentKey}, but also reports which
 * element actually carries the resolved key — `element` itself when its own
 * attributes resolve, or the covering keyed descendant when resolution fell
 * through the last-resort search. Callers that need to read attributes
 * (e.g. `data-dev-content-derived`) that live alongside the key rather than
 * on the originally-clicked element must use this instead of re-deriving the
 * source element via a second, independent search.
 */
export function resolveContentKeyWithElement(element: HTMLElement): ContentKeyResolutionWithElement | null {
  return resolveContentKeyResolution(element);
}

function resolveContentKeyResolution(element: HTMLElement): ContentKeyResolutionWithElement | null {
  const own: ContentKeyResolution | null = resolveOwnContentKey(element);
  if (own) return { ...own, element };
  return resolveContentKeyFromDescendant(element);
}

function resolveContentKeyFromDescendant(element: HTMLElement): ContentKeyResolutionWithElement | null {
  const keyedDescendants: NodeListOf<HTMLElement> = element.querySelectorAll<HTMLElement>(
    "[data-dev-content-key]:not([data-dev-content-readonly]), [data-dev-content-key-template]:not([data-dev-content-readonly])",
  );
  if (keyedDescendants.length !== 1) return null;

  const descendant: HTMLElement = keyedDescendants[0];
  if (MEDIA_TAGS.has(descendant.tagName.toLowerCase())) return null;
  const descendantText: string = (descendant.textContent ?? "").trim();
  const elementText: string = (element.textContent ?? "").trim();
  if (descendantText !== elementText) return null;
  if (!isSingleElementChildChain(element, descendant)) return null;

  const resolved: ContentKeyResolution | null = resolveOwnContentKey(descendant);
  return resolved ? { ...resolved, element: descendant } : null;
}

function isSingleElementChildChain(ancestor: HTMLElement, descendant: HTMLElement): boolean {
  let cursor: HTMLElement | null = descendant;
  while (cursor && cursor !== ancestor) {
    const parent: HTMLElement | null = cursor.parentElement;
    if (!parent || parent.children.length !== 1) return false;
    cursor = parent;
  }
  return cursor === ancestor;
}

/**
 * True when `element`'s subtree is content-owned (carries content-key
 * attribution somewhere in it, per {@link hasContentKeyAttribution}, which
 * unlike {@link resolveContentKey} doesn't require a single unambiguous
 * match) but {@link resolveContentKey} cannot resolve a single unambiguous
 * key from it — two or more keyed descendants, a keyed descendant covering
 * only part of the element's text, or an unresolvable template. Every path
 * that might open a source-rewriting (AST) editor on `element` must decline
 * when this is true and consult this instead of re-deriving the check: the
 * source line holds a `<Text/>` element rather than a string literal, so
 * accepting the edit produces an accept-then-400 on save.
 */
export function isUnresolvableContentOwned(element: HTMLElement): boolean {
  return resolveContentKey(element) === null && hasContentKeyAttribution(element);
}

function hasContentKeyAttribution(element: HTMLElement): boolean {
  if (element.hasAttribute("data-dev-content-key") || element.hasAttribute("data-dev-content-key-template")) {
    return true;
  }
  return element.querySelectorAll("[data-dev-content-key], [data-dev-content-key-template]").length > 0;
}

interface ListPair {
  field: string;
  index: string;
  id: string | null;
}

/**
 * Walk ancestors (starting at `element` itself) collecting (field, index) pairs.
 * Supports both self-describing layout (field + index on same element) and
 * ContentListContext layout (field on wrapper, index on child).
 */
function collectListPairs(element: HTMLElement): ListPair[] {
  const pairs: ListPair[] = [];
  let pendingIndex: string | null = null;
  let pendingId: string | null = null;
  let cursor: HTMLElement | null = element;
  while (cursor) {
    const field = cursor.getAttribute("data-dev-content-list");
    const idx = cursor.getAttribute("data-dev-content-list-index");
    const itemId = cursor.getAttribute("data-dev-item-id");
    if (field !== null) {
      // Index = own idx if present, else the nearest pending index from below.
      const resolvedIndex = idx ?? pendingIndex;
      if (resolvedIndex !== null) {
        pairs.push({ field, index: resolvedIndex, id: itemId ?? pendingId });
        pendingIndex = null;
        pendingId = null;
      }
    } else {
      if (idx !== null && pendingIndex === null) {
        // No field on this element — stash the index for the next field above.
        pendingIndex = idx;
      }
      if (itemId !== null && pendingId === null) {
        // No field here — stash the item id for the next field above.
        pendingId = itemId;
      }
    }
    cursor = cursor.parentElement;
  }
  return pairs;
}

/**
 * A collection item addressed by position, with an optional id the server checks the address
 * against before it writes. See {@link ItemAddress.expectedItemId}.
 */
export interface ItemAddress {
  /** Array path, template form with every enclosing `[]` made positional. */
  readonly collectionKey: string;
  /** Index of the item itself within that array. */
  readonly itemIndex: number;
  /**
   * The id the clicked item renders right now, for the server to check the address against. Needed
   * because the index is the `.map` callback's own and the mapper peels `filter`/`slice`/`sort`
   * (`DERIVE_METHODS`), so a derived list emits identical attributes to the base one.
   *
   * Undefined for an absent or empty id attribute — never by itself a mismatch. See
   * `MutateRequest.expectedItemId`.
   */
  readonly expectedItemId?: string;
}

/**
 * Address the collection item that owns `element`'s text, by position, plus the id it renders
 * right now for the server to confirm that position against.
 *
 * The id is the defect here, so it cannot also be the address: `resolveTemplateContentKey` prefers
 * `data-dev-item-id` and would splice the broken id back into the key.
 *
 * `element` must carry `data-dev-content-key-template`. Returns null when the template names no
 * collection, or an enclosing `[]` has no index. Applies no charset rule — which level is broken
 * is the server's decision.
 */
export function resolveItemAddress(element: HTMLElement): ItemAddress | null {
  const template: string | null = element.getAttribute("data-dev-content-key-template");
  if (template === null) return null;
  const segments: string[] = template.split("[]");
  if (segments.length < 2) return null;

  const pairs: ListPair[] = collectListPairs(element);
  // Every `[]` resolves to the pair naming its own prefix; a missing one, or a
  // non-index, means this element is not inside the list the template describes.
  const resolved: Array<{ index: number; id: string | null }> = [];
  for (const [i] of segments.slice(1).entries()) {
    const pair: ListPair | undefined = pairs.find(
      (p: ListPair): boolean => p.field === segments.slice(0, i + 1).join("[]"),
    );
    if (!pair) return null;
    const index: number = Number(pair.index);
    if (!Number.isInteger(index) || index < 0) return null;
    resolved.push({ index, id: pair.id });
  }
  // The innermost `[]` is the item itself, so the array path stops before it and
  // that pair supplies both the index and the id the server checks it against.
  const innermost: { index: number; id: string | null } = resolved[resolved.length - 1]!;
  const collectionKey: string = resolved
    .slice(0, -1)
    .reduce(
      (key: string, level: { index: number }, i: number): string =>
        `${key}[${level.index}]${segments[i + 1]}`,
      segments[0],
    );
  return {
    collectionKey,
    itemIndex: innermost.index,
    ...(innermost.id !== null && innermost.id !== "" ? { expectedItemId: innermost.id } : {}),
  };
}

function resolveTemplateContentKey(
  element: HTMLElement,
  template: string,
  kind: ContentKind,
): ContentKeyResolution | null {
  // Each [] in the template is resolved left→right by matching the prefix
  // before that [] to a collected pair's field.
  const pairs: ListPair[] = collectListPairs(element);

  // Substitute each [] left→right. The prefix before the i-th [] is the
  // template-form list path (e.g. "menu.categories[].items"); match it to a
  // collected pair's field and splice in that pair's id-anchored ref (@id) when
  // present, else its positional index.
  const segments = template.split("[]");
  let result = segments[0];
  for (let i = 1; i < segments.length; i++) {
    const prefix = segments.slice(0, i).join("[]");
    const pair = pairs.find((p) => p.field === prefix);
    if (!pair) return null;
    const ref = pair.id !== null ? `@${pair.id}` : pair.index;
    result += `[${ref}]${segments[i]}`;
  }

  return { key: result, kind };
}

const CONTENT_BOUNDARY_SELECTOR =
  '[data-dev-content-key], [data-dev-content-key-template], [data-dev-content-list]';

// A resolvable element's sole child is always a bare expression (never JSX), so it can never also wrap a keyed descendant.
/** True when `element` is itself content-backed, or wraps a content-backed descendant. */
export function hasContentBoundary(element: HTMLElement): boolean {
  return (
    element.matches(CONTENT_BOUNDARY_SELECTOR) || element.querySelector(CONTENT_BOUNDARY_SELECTOR) !== null
  );
}

/** True when a Fix-typo edit on `element` can be saved without ambiguity — shared by the Fix button and useTextFix's own guards. */
export function isTextFixSaveable(element: HTMLElement): boolean {
  return !!resolveContentKey(element) || !hasContentBoundary(element);
}

const INTERACTIVE_DESCENDANT_SELECTOR =
  "a, button, input, select, textarea, label, [role='button'], [onclick]";

/** True when a div has no authored content and is outside an interactive target, with no interactive descendants. */
export function isSemanticallyEmptyDiv(element: HTMLElement): boolean {
  return (
    element.tagName.toLowerCase() === "div" &&
    (element.textContent?.trim().length ?? 0) === 0 &&
    !hasContentBoundary(element) &&
    !isInteractiveTapTarget(element) &&
    element.querySelector(INTERACTIVE_DESCENDANT_SELECTOR) === null
  );
}

/** Check if an element is a leaf content element worth targeting for AI edit */
export function isContentElement(element: HTMLElement): boolean {
  const tag = element.tagName.toLowerCase();

  if (CONTENT_TAGS.has(tag)) return true;

  const rect = element.getBoundingClientRect();
  const isSmall = rect.width < 400 && rect.height < 300;
  const hasFewChildren = element.children.length <= 3;
  return isSmall || (hasFewChildren && hasDirectTextContent(element));
}

/** True when the element itself holds non-empty text, not only via descendants. */
export function hasDirectTextContent(element: HTMLElement): boolean {
  return Array.from(element.childNodes).some(
    (node: ChildNode): boolean =>
      node.nodeType === Node.TEXT_NODE && (node.textContent?.trim().length ?? 0) > 0,
  );
}

/** Check whether dev-tools should ignore this element. Covers dev-tools chrome
 *  itself plus any runtime UI that opts out via `data-airo-non-editable` (e.g.
 *  the cookie consent banner, which is consent-state UI, not authored content). */
export function isDevToolsElement(element: Element): boolean {
  return (
    !!element.closest("#dev-mode-overlay") ||
    !!element.closest("[data-dev-tools]") ||
    !!element.closest("[data-airo-dev-tools]") ||
    !!element.closest("[data-airo-non-editable]") ||
    !!element.closest(".edit-mode-hover-bar") ||
    !!element.closest(".edit-mode-link-follow-bar") ||
    !!element.closest("[id^='ai-select-overlay']")
  );
}

/** Generate a basic CSS selector for an element */
export function generateSelector(element: HTMLElement): string {
  if (element.id) return `#${element.id}`;

  let selector = element.tagName.toLowerCase();
  if (element.className && typeof element.className === "string") {
    const classes = element.className
      .split(" ")
      .filter((c) => c.trim() && !c.includes(":") && !(c === 'fs-mask' && element.hasAttribute('data-dev-fs-mask')))
      .map((c) => c.replace(/[^\w-]/g, ""))
      .filter((c) => c.length > 0);
    if (classes.length > 0) {
      selector += "." + classes.join(".");
    }
  }
  return selector;
}

/** Resolve a <picture>'s effective candidate URL: prefers the browser's actually-selected
 *  candidate (fallbackImg.currentSrc), since that already accounts for source.media, the
 *  active viewport, and srcset density/width descriptors. Falls back to the first <source>
 *  whose media query is inactive-or-absent (skipping one the browser wouldn't render), then
 *  to the fallback <img>'s own src. Without this, a responsive picture could be resolved
 *  using an inactive source and report the wrong image. Mirrors extractPictureSlotPath in
 *  media-slot-dom.ts. */
export function resolvePictureCandidateUrl(picture: Element, fallbackImg: HTMLImageElement): string | null {
  if (fallbackImg.currentSrc) return fallbackImg.currentSrc;
  const sources = picture.querySelectorAll<HTMLSourceElement>("source");
  for (const source of sources) {
    const media = source.media || source.getAttribute("media") || "";
    if (media && typeof window.matchMedia === "function" && !window.matchMedia(media).matches) {
      continue;
    }
    const srcset = source.srcset || source.getAttribute("srcset") || "";
    const url = srcset.split(",")[0]?.trim().split(/\s+/)[0];
    if (url) return url;
  }
  return fallbackImg.src || null;
}

/** Detect img, video or picture media on the element or a direct child, plus the element’s own CSS background. */
export function detectImage(element: HTMLElement): {
  isImage: boolean;
  imageUrl: string | null;
  imageElement: HTMLElement | null;
  type: "img" | "video" | "background" | null;
  isVideo: boolean;
} {
  const none = { isImage: false, imageUrl: null, imageElement: null, type: null, isVideo: false } as const;

  if (element.tagName.toLowerCase() === "img") {
    const img = element as HTMLImageElement;
    const parent = img.parentElement;
    // A click normally targets the rendered <img>, not its <picture> parent, so this
    // direct-hit branch needs the same media/currentSrc-aware resolution as the
    // "picture" branch below — otherwise a click on a responsive picture's fallback
    // img resolves to its (possibly unrelated) src instead of the active source.
    const imageUrl =
      parent?.tagName.toLowerCase() === "picture" ? resolvePictureCandidateUrl(parent, img) : img.src || img.currentSrc || null;
    return {
      isImage: true,
      imageUrl,
      imageElement: element,
      type: "img",
      isVideo: false,
    };
  }

  if (element.tagName.toLowerCase() === "video") {
    const video = element as HTMLVideoElement;
    const sourceEl = video.querySelector("source") as HTMLSourceElement | null;
    const videoUrl = video.src || sourceEl?.src || video.currentSrc || null;
    return {
      isImage: true,
      imageUrl: videoUrl,
      imageElement: element,
      type: "video",
      isVideo: true,
    };
  }

  if (element.tagName.toLowerCase() === "picture") {
    const fallbackImg = element.querySelector("img") as HTMLImageElement | null;
    const pictureUrl = fallbackImg ? resolvePictureCandidateUrl(element, fallbackImg) : null;
    if (pictureUrl) {
      return {
        isImage: true,
        imageUrl: pictureUrl,
        imageElement: fallbackImg,
        type: "img",
        isVideo: false,
      };
    }
  }

  const bg = window.getComputedStyle(element).backgroundImage;
  if (bg && bg !== "none") {
    const match = bg.match(/url\(["']?([^"')]+)["']?\)/);
    if (match?.[1])
      return { isImage: true, imageUrl: match[1], imageElement: element, type: "background", isVideo: false };
  }

  const candidates: Element[] = Array.from(element.children);
  for (const candidate of candidates) {
    if (candidate.hasAttribute("data-airo-video-patched")) continue;
    if (candidate.tagName.toLowerCase() === "video") {
      const video = candidate as HTMLVideoElement;
      const sourceEl = video.querySelector("source") as HTMLSourceElement | null;
      const videoUrl = video.src || sourceEl?.src || video.currentSrc || null;
      return {
        isImage: true,
        imageUrl: videoUrl,
        imageElement: candidate as HTMLElement,
        type: "video",
        isVideo: true,
      };
    }
    if (candidate.tagName.toLowerCase() === "img") {
      const img = candidate as HTMLImageElement;
      return {
        isImage: true,
        imageUrl: img.src || img.currentSrc || null,
        imageElement: candidate as HTMLElement,
        type: "img",
        isVideo: false,
      };
    }
    if (candidate instanceof HTMLPictureElement) {
      const fallbackImg: HTMLImageElement | null = candidate.querySelector("img");
      const pictureUrl: string | null = fallbackImg
        ? resolvePictureCandidateUrl(candidate, fallbackImg)
        : null;
      if (pictureUrl) {
        return {
          isImage: true,
          imageUrl: pictureUrl,
          imageElement: fallbackImg,
          type: "img",
          isVideo: false,
        };
      }
    }
  }

  return none;
}

/** Payload identifying a conformable array target — shared by resolveConformTarget,
 *  CONFORM_REQUEST bus data, and the in-flight PendingConform state. */
export interface ConformTarget {
  page: string;
  arrayName: string;
  /** Declarator loc-id (`L<line>C<col>`) from the source-mapper marker, when present.
   *  Threads through to the id-addressed binding-precise heal; absent → S1 batch. */
  conformId?: string;
}

/**
 * Resolve the nearest conformable-array ancestor for `element`. Returns the
 * page file path and array name needed to fire CONFORM_REQUEST, or null when
 * the element is not inside a conformable array wrapper. When the source-mapper
 * stamped a `data-dev-conformable-id`, it is carried as `conformId` for the
 * id-addressed heal; older markup without it falls back to the S1 batch path.
 */
export function resolveConformTarget(element: HTMLElement): ConformTarget | null {
  if (isCommerceManagedContent(element)) return null;
  const host = element.closest("[data-dev-conformable-array]") as HTMLElement | null;
  if (!host) return null;
  const arrayName = host.getAttribute("data-dev-conformable-array");
  const page = host.getAttribute("data-dev-conformable-page");
  if (!arrayName || !page) return null;
  const conformId = host.getAttribute("data-dev-conformable-id");
  return conformId ? { page, arrayName, conformId } : { page, arrayName };
}

/**
 * Address the collection item to repair for a click on `element`, or null when
 * the click is not on an item whose id has been marked as unable to anchor a key.
 *
 * `data-dev-item-id-invalid` is the only marker meaning "an id in this item's `.map()` frames
 * cannot anchor an `[@id]` segment". `data-dev-content-readonly` is not usable: Text.tsx also sets
 * it for causes minting an id would not fix.
 *
 * Looked up both ways, like `getTextEditRejectionReason`, because a click often lands on a styling
 * wrapper above the marked leaf. The caller passes the raw event target.
 *
 * A descendant match must BELONG to the clicked item. Nothing filters the click first, so a click
 * on space owning no text arrives here too, and an unscoped `querySelector` would repair the first
 * marked item anywhere below it.
 */
export function resolveRepairTarget(element: HTMLElement): ItemAddress | null {
  if (isCommerceManagedContent(element)) return null;
  const enclosing: HTMLElement | null = element.closest<HTMLElement>("[data-dev-item-id-invalid]");
  if (enclosing) return resolveItemAddress(enclosing);
  const below: HTMLElement | null = element.querySelector<HTMLElement>("[data-dev-item-id-invalid]");
  if (!below) return null;
  const owner: HTMLElement | null = below.closest<HTMLElement>("[data-dev-content-list-index]");
  return owner?.contains(element) ? resolveItemAddress(below) : null;
}

/**
 * Whether `element` sits inside a collection item carrying `itemId`.
 *
 * Checks a repaired item's identity before its editor reopens. A pending repair's saved selector
 * is purely positional, so a re-render that moved the item — a sort keyed on the very id the
 * repair changed, a sibling inserted above it — resolves it to a byte-identical different item.
 *
 * Every enclosing item is checked, not only the nearest, so the check stays correct if the server
 * ever widens what it will repair.
 */
export function isWithinItem(element: HTMLElement, itemId: string): boolean {
  for (
    let cursor: HTMLElement | null = element.closest<HTMLElement>("[data-dev-item-id]");
    cursor !== null;
    cursor = cursor.parentElement?.closest<HTMLElement>("[data-dev-item-id]") ?? null
  ) {
    if (cursor.getAttribute("data-dev-item-id") === itemId) return true;
  }
  return false;
}

/** Check if a URL is a media slot and extract the slot path */
export function getMediaSlotPath(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/airo-assets\/(?:images|videos)\/(.+?)(?:\?|$)/);
  return match ? match[1] : null;
}
