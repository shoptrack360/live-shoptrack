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

/** Check if an element is suitable for inline text editing */
export function isTextEditable(element: HTMLElement, cmsInlineEditEnabled: boolean): boolean {
  return getTextEditRejectionReason(element, cmsInlineEditEnabled) === null;
}

export type TextEditRejectionReason = "commerce_managed" | "content_readonly" | "unresolvable_content" | "dynamic_content" | "not_source_mapped" | "unsupported_structure" | "other";

export function getTextEditRejectionReason(element: HTMLElement, cmsInlineEditEnabled: boolean): TextEditRejectionReason | null {
  if (isCommerceManagedContent(element)) return "commerce_managed";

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

type ContentKeyResolution = { key: string; kind: "copy" | "richText" };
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
  const kind: "copy" | "richText" = kindAttr === "richText" ? "richText" : "copy";
  if (direct) {
    return { key: direct, kind };
  }

  const template: string | null = element.getAttribute("data-dev-content-key-template");
  if (!template) return null;

  return resolveTemplateContentKey(element, template, kind);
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
 * that descendant's trimmed textContent equals the element's own trimmed
 * textContent, AND every level from `element` down to that descendant has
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

function resolveTemplateContentKey(
  element: HTMLElement,
  template: string,
  kind: "copy" | "richText",
): ContentKeyResolution | null {
  // Walk ancestors (starting at the element itself) collecting (field, index) pairs.
  // Supports both self-describing layout (field + index on same element) and
  // ContentListContext layout (field on wrapper, index on child). Each [] in the
  // template is resolved left→right by matching the prefix before that [] to a
  // collected pair's field.
  const pairs: Array<{ field: string; index: string; id: string | null }> = [];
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
    (n) => n.nodeType === Node.TEXT_NODE && (n.textContent?.trim().length || 0) > 0,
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
      .filter((c) => c.trim() && !c.includes(":"))
      .map((c) => c.replace(/[^\w-]/g, ""))
      .filter((c) => c.length > 0);
    if (classes.length > 0) {
      selector += "." + classes.join(".");
    }
  }
  return selector;
}

const REGION_TAGS: ReadonlySet<string> = new Set([
  "section", "header", "footer", "main", "article", "aside", "nav",
]);
const REGION_ROLES: ReadonlySet<string> = new Set([
  "region", "banner", "contentinfo", "main", "article", "complementary", "navigation",
]);

function isRegionElement(element: Element): boolean {
  if (REGION_TAGS.has(element.tagName.toLowerCase())) return true;
  const role: string | null = element.getAttribute("role");
  return (
    role !== null
    && role.trim().toLowerCase().split(/\s+/).some((token: string): boolean => REGION_ROLES.has(token))
  );
}

function crossesRegionBoundary(descendant: Element, ancestor: Element): boolean {
  let current: Element | null = descendant.parentElement;
  while (current !== null && current !== ancestor) {
    if (isRegionElement(current)) return true;
    current = current.parentElement;
  }
  return false;
}

function firstMediaWithinRegion<T extends Element>(sibling: Element, selector: "video" | "img"): T | null {
  const matches: Element[] = Array.from(sibling.querySelectorAll(selector));
  for (const match of matches) {
    if (!crossesRegionBoundary(match, sibling)) return match as T;
  }
  return null;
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

/** Check if an element is an image or contains/wraps an image. Sibling scanning skips landmark
 *  regions, whose media belongs to that region and not to the clicked element (AIROBUILD-5570). */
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
        imageElement: element,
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

  const siblings: Element[] = element.parentElement
    ? Array.from(element.parentElement.children).filter(
        (sibling: Element): boolean => sibling !== element && !isRegionElement(sibling),
      )
    : [];
  const candidates: Element[] = [
    ...Array.from(element.children),
    ...siblings,
  ];
  for (const candidate of candidates) {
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
  }

  for (const sibling of siblings) {
    const nestedVideo: HTMLVideoElement | null = firstMediaWithinRegion<HTMLVideoElement>(sibling, "video");
    if (nestedVideo) {
      const sourceEl = nestedVideo.querySelector("source") as HTMLSourceElement | null;
      const videoUrl: string | null = nestedVideo.src || sourceEl?.src || nestedVideo.currentSrc || null;
      return {
        isImage: true,
        imageUrl: videoUrl,
        imageElement: nestedVideo,
        type: "video",
        isVideo: true,
      };
    }
    const nestedImg: HTMLImageElement | null = firstMediaWithinRegion<HTMLImageElement>(sibling, "img");
    if (nestedImg) {
      return {
        isImage: true,
        imageUrl: nestedImg.src || nestedImg.currentSrc || null,
        imageElement: nestedImg,
        type: "img",
        isVideo: false,
      };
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

/** Check if a URL is a media slot and extract the slot path */
export function getMediaSlotPath(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/airo-assets\/(?:images|videos)\/(.+?)(?:\?|$)/);
  return match ? match[1] : null;
}
