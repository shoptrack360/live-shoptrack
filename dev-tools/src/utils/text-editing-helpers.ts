import {
  getTextEditRejectionReason,
  hasDirectTextContent,
  hasDynamicContent,
  isDevToolsElement,
  isExcludedTextTarget,
  isProjectOwnedText,
  isTextEditable,
  isUnresolvableContentOwned,
  resolveContentKey,
  resolveOwnContentKey,
  type TextEditRejectionReason,
} from "./element-detection";
import { isCommerceManagedContent } from "./commerce-managed-content";
import { t } from "./translations";
import { rgbToHex } from "./color";
import { nativeRequestAnimationFrame } from "./raf-gate";
import { getTextEditDecision, mayUseTreatment } from "./text-edit-decision";

export const INDICATOR_MS = 1500;
export const SAVE_INDICATOR_CLASS = "airo-save-indicator";

export const INLINE_TAGS = new Set(["em", "strong", "b", "i", "span", "br", "a"]);

const BLOCK_LEVEL_TAGS = new Set(["div", "p", "li"]);

/**
 * Extract an element's text with `<br>` and block boundaries turned into "\n",
 * so line breaks a user inserts while inline-editing survive the save.
 * `textContent` joins block boundaries with nothing ("a</div><div>b" → "ab");
 * `innerText` is layout- and jsdom-dependent. This walk is deterministic.
 */
export function extractEditableText(element: HTMLElement): string {
  const render = (node: Node): string =>
    Array.from(node.childNodes)
      .map((child: Node): string => {
        if (child.nodeType === Node.TEXT_NODE) return child.textContent ?? "";
        if (!(child instanceof HTMLElement)) return "";
        const tag: string = child.tagName.toLowerCase();
        if (tag === "br") return "\n";
        const inner: string = render(child);
        return BLOCK_LEVEL_TAGS.has(tag) ? `\n${inner}\n` : inner;
      })
      .join("");
  return render(element).replace(/\n{3,}/g, "\n\n").trim();
}

// CSS properties to copy from target element to editor overlay
const COPY_STYLES = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariant",
  "color",
  "lineHeight",
  "letterSpacing",
  "wordSpacing",
  "textAlign",
  "textTransform",
  "textDecoration",
  "textIndent",
  "whiteSpace",
  "direction",
  "backgroundColor",
  "padding",
] as const;

// ── Element finding ──

export function findEditableContainer(el: HTMLElement, cmsInlineEditEnabled: boolean, agentPrimary: boolean = false): HTMLElement | null {
  const resolution: TextEditTargetResolution = resolveEditableContainer(el, cmsInlineEditEnabled, agentPrimary);
  return resolution.reason === null ? resolution.element : null;
}

export type TextEditTargetResolution = { element: HTMLElement; reason: TextEditRejectionReason | null };

export function hasVisibleText(element: HTMLElement): boolean {
  if (!element.textContent?.trim()) return false;
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style: CSSStyleDeclaration = getComputedStyle(node);
    if (style.display === "none" || style.opacity === "0" || (node === element && style.visibility === "hidden")) return false;
  }
  return true;
}

/**
 * Visible project-owned text at (x, y) that hit testing skips because it is `pointer-events: none`
 * (e.g. a caption overlay on an image card), unless something painted above it (an image, a modal) owns the point.
 * The browser's own paint order decides; no tag list or source-file ancestor is required.
 */
export function findPointerTransparentTextAt(x: number, y: number): HTMLElement | null {
  // Style-only pass: only pointer-events:none text can be skipped by hit testing, so ordinary targets never pay for range geometry.
  // Ownership is checked last: a record-copy check scans the whole document, so only a caption over the point may pay for it.
  const transparent = new Map<HTMLElement, Text[]>();
  const ordinary = new Set<HTMLElement>();
  const walker: TreeWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node: Node | null = walker.nextNode(); node; node = walker.nextNode()) {
    const parent: HTMLElement | null = node.parentElement;
    if (!parent || ordinary.has(parent) || !node.textContent?.trim() || isDevToolsElement(parent)) continue;
    const texts: Text[] | undefined = transparent.get(parent);
    if (texts) texts.push(node as Text);
    else if (getComputedStyle(parent).pointerEvents === "none") transparent.set(parent, [node as Text]);
    else ordinary.add(parent);
  }
  if (transparent.size === 0) return null;
  // Native narrowing: with every transparent text hittable, a caption that can own the point is an ancestor-or-self of something in the
  // browser's hit stack (so display:contents and overflow behave as the browser decides). Anything else is offscreen/unrelated: no geometry.
  const stack: Element[] = hitTestWithHittable(transparent.keys(), (): Element[] => document.elementsFromPoint(x, y));
  const onStack = new Set<Element>();
  for (const el of stack) for (let n: Element | null = el; n && !onStack.has(n); n = n.parentElement) onStack.add(n);
  const range: Range = document.createRange();
  const candidates: HTMLElement[] = [];
  for (const [parent, texts] of transparent) {
    if (!onStack.has(parent)) continue;
    const overGlyph: boolean = texts.some((text: Text): boolean => {
      range.selectNodeContents(text);
      return Array.from(range.getClientRects()).some((r: DOMRect): boolean => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
    });
    if (overGlyph && hasVisibleText(parent) && isProjectOwnedText(parent)) candidates.push(parent);
  }
  if (candidates.length === 0) return null;
  // The browser's own paint-order hit test decides: make every candidate hittable at once so the topmost owner of the point wins.
  const hit: Element | null = hitTestWithHittable(candidates, (): Element | null => document.elementFromPoint(x, y));
  for (let el: Element | null = hit; el; el = el.parentElement) if (el instanceof HTMLElement && candidates.includes(el)) return el;
  return null;
}

/** Runs `test` with `elements` forced hittable, then restores their inline pointer-events (value, priority, absent style attribute) even if `test` throws. */
function hitTestWithHittable<T>(elements: Iterable<HTMLElement>, test: () => T): T {
  const saved = Array.from(elements, (el: HTMLElement) => ({
    el,
    value: el.style.getPropertyValue("pointer-events"),
    priority: el.style.getPropertyPriority("pointer-events"),
    hadStyleAttr: el.hasAttribute("style"),
  }));
  try {
    for (const { el } of saved) el.style.setProperty("pointer-events", "auto", "important");
    return test();
  } finally {
    for (const { el, value, priority, hadStyleAttr } of saved) {
      if (value) el.style.setProperty("pointer-events", value, priority);
      else el.style.removeProperty("pointer-events");
      if (!hadStyleAttr && el.style.length === 0) el.removeAttribute("style");
    }
  }
}

const resolvedClickTargets: WeakMap<MouseEvent, HTMLElement> = new WeakMap();

/** Treatment only: retarget a click on a textless element (e.g. a card image) to pointer-transparent text the hit test skipped. Resolved once per event. */
export function resolveClickTarget(e: MouseEvent): HTMLElement {
  const cached: HTMLElement | undefined = resolvedClickTargets.get(e);
  if (cached) return cached;
  // SVG targets are not HTMLElements but carry the same DOM API the click handlers use.
  const target: HTMLElement = e.target as HTMLElement;
  const resolved: HTMLElement = !mayUseTreatment(getTextEditDecision()) || hasDirectTextContent(target)
    ? target : findPointerTransparentTextAt(e.clientX, e.clientY) ?? target;
  resolvedClickTargets.set(e, resolved);
  return resolved;
}

export function resolveEditableContainer(el: HTMLElement, cmsInlineEditEnabled: boolean, agentPrimary: boolean = false): TextEditTargetResolution {
  // Hard-stop: isTextEditable rejects Commerce content, but the outermost-inline
  // fallback below bypasses it, so re-apply the check here.
  if (isCommerceManagedContent(el)) return { element: el, reason: "commerce_managed" };
  // Protected data takes the control path's own answer, never the treatment's.
  if (agentPrimary && isExcludedTextTarget(el)) return resolveEditableContainer(el, cmsInlineEditEnabled);

  let current: HTMLElement | null = el;
  let best: HTMLElement | null = null;
  let outermostInline: HTMLElement | null = null;
  while (current) {
    // Hard-stop: when the flag is off, a content-keyed element must not be walked
    // past. Rejecting here — at the top of each iteration, before any
    // editable-container or outermostInline fallback below can return — prevents
    // the walk from landing on a non-content ancestor and opening the JSX editor
    // on it, which would hardcode the value and corrupt the CMS binding.
    if (!agentPrimary && !cmsInlineEditEnabled && resolveContentKey(current) !== null) return { element: current, reason: "other" };

    const isInline: boolean = INLINE_TAGS.has(current.tagName.toLowerCase());
    let reason: TextEditRejectionReason | null = getTextEditRejectionReason(current, cmsInlineEditEnabled, agentPrimary);
    // A treatment-only inline child that merely inherits its block's marker is part of that block's formatting: keep walking to the
    // block. A child carrying its own marker stays its own target; control-editable inlines keep control's answer.
    if (reason === null && isInline && agentPrimary && !current.hasAttribute("data-dev-project-copy") &&
      getTextEditRejectionReason(current, cmsInlineEditEnabled) !== null) reason = "other";
    if (reason === null) {
      if (isInline) {
        best = current;
      } else {
        const result: HTMLElement = best || current;
        return { element: liftToParentList(result, cmsInlineEditEnabled, agentPrimary), reason: null };
      }
    }
    if (isInline) {
      outermostInline = current;
    } else {
      if (best) return { element: best, reason: null };
      // Fallback: the outermost inline element (e.g. motion.i used as a heading)
      // may not be in textTags but still looks like a text container. This path
      // bypasses isTextEditable, so it must re-apply isTextEditable's own
      // shut-off checks itself — a data-dev-dynamic inline node (e.g. an animated
      // counter's bound-expression <span>) or a content-owned-but-unresolvable
      // wrapper (e.g. two <Text> spans) would otherwise open an editor here and
      // 400 on save.
      if (
        outermostInline &&
        outermostInline.textContent?.trim() &&
        hasOnlyInlineChildren(outermostInline) &&
        !outermostInline.closest("[data-dev-dynamic]") &&
        !hasDynamicContent(outermostInline) &&
        !isUnresolvableContentOwned(outermostInline)
      ) {
        return { element: outermostInline, reason: null };
      }
      return { element: current, reason };
    }
    current = current.parentElement;
  }
  return { element: best ?? el, reason: best ? null : "other" };
}

function hasOnlyInlineChildren(el: HTMLElement): boolean {
  return el.children.length === 0 ||
    Array.from(el.children).every((child) => {
      const tag = child.tagName.toLowerCase();
      return INLINE_TAGS.has(tag);
    });
}

function liftToParentList(el: HTMLElement, cmsInlineEditEnabled: boolean, agentPrimary: boolean = false): HTMLElement {
  if (el.tagName.toLowerCase() !== "li") return el;
  const parent = el.parentElement;
  if (!parent) return el;
  const parentTag = parent.tagName.toLowerCase();
  if ((parentTag === "ul" || parentTag === "ol") && isTextEditable(parent, cmsInlineEditEnabled, agentPrimary)) {
    return parent;
  }
  return el;
}

/** Where a BR-separated segment starts and ends: the sibling nodes between two `<br>`s of `parent`. Looking one up changes nothing. */
export interface BrSegmentTarget {
  parent: HTMLElement;
  nodes: Node[];
}

function locateBrSegment(
  el: HTMLElement,
  x: number,
  y: number,
  cmsInlineEditEnabled: boolean,
  agentPrimary: boolean,
  unwrapStale: boolean,
): BrSegmentTarget | null {
  // Protected data takes the control path's own answer.
  if (agentPrimary && isExcludedTextTarget(el)) return locateBrSegment(el, x, y, cmsInlineEditEnabled, false, unwrapStale);
  let brParent: HTMLElement | null = el;
  while (brParent) {
    // Hard-stop: same as findEditableContainer — don't walk past a content-keyed
    // element when the flag is off.
    if (!agentPrimary && !cmsInlineEditEnabled && resolveContentKey(brParent) !== null) return null;

    const isInline = INLINE_TAGS.has(brParent.tagName.toLowerCase());
    if (!isInline && isTextEditable(brParent, cmsInlineEditEnabled, agentPrimary) && brParent.querySelector("br")) break;
    if (!isInline) return null;
    brParent = brParent.parentElement;
  }
  if (!brParent) return null;

  if (el === brParent) {
    if (unwrapStale) unwrapAiroSpans(brParent);
    const node: Text | null = bareTextNodeAt(brParent, x, y);
    return node ? { parent: brParent, nodes: [node] } : null;
  }

  let directChild: HTMLElement | null = el;
  while (directChild && directChild.parentElement !== brParent) {
    directChild = directChild.parentElement;
  }

  if (
    !directChild ||
    directChild.tagName.toLowerCase() === "br" ||
    !directChild.textContent?.trim()
  ) {
    return null;
  }

  return { parent: brParent, nodes: segmentSiblings(directChild, brParent) };
}

/** Side-effect-free lookup of the BR segment a click selects. Wrap it with {@link wrapBrSegment} once the click is accepted. */
export function findBrSegmentTarget(
  el: HTMLElement,
  x: number,
  y: number,
  cmsInlineEditEnabled: boolean,
  agentPrimary: boolean = false,
): BrSegmentTarget | null {
  return locateBrSegment(el, x, y, cmsInlineEditEnabled, agentPrimary, false);
}

/**
 * Wraps a looked-up segment so it can be edited on its own. Returns null when the nodes no longer sit
 * under the same parent (a re-render superseded the lookup); the DOM is then left as it is.
 */
export function wrapBrSegment(target: BrSegmentTarget): { segment: HTMLElement; parent: HTMLElement } | null {
  const { parent, nodes } = target;
  if (nodes.length === 0 || !nodes.every((node: Node): boolean => node.parentNode === parent)) return null;
  if (nodes.length === 1) {
    const only: Node = nodes[0];
    if (only instanceof HTMLElement) return { segment: only, parent };
    return { segment: wrapTextNode(parent, only as Text), parent };
  }
  const span = document.createElement("span");
  span.setAttribute("data-airo-segment", "true");
  parent.insertBefore(span, nodes[0]);
  for (const node of nodes) span.appendChild(node);
  return { segment: span, parent };
}

export function findBrSegment(
  el: HTMLElement,
  x: number,
  y: number,
  cmsInlineEditEnabled: boolean,
  agentPrimary: boolean = false,
): { segment: HTMLElement; parent: HTMLElement } | null {
  const target: BrSegmentTarget | null = locateBrSegment(el, x, y, cmsInlineEditEnabled, agentPrimary, true);
  return target ? wrapBrSegment(target) : null;
}

function segmentSiblings(child: HTMLElement, parent: HTMLElement): Node[] {
  const children = Array.from(parent.childNodes);
  const idx = children.indexOf(child);

  let start = idx;
  while (start > 0) {
    const prev = children[start - 1];
    if (prev instanceof HTMLElement && prev.tagName.toLowerCase() === "br") break;
    start--;
  }

  let end = idx;
  while (end < children.length - 1) {
    const next = children[end + 1];
    if (next instanceof HTMLElement && next.tagName.toLowerCase() === "br") break;
    end++;
  }

  return children.slice(start, end + 1);
}

// ── DOM manipulation ──

export function safeSetInnerHtml(element: HTMLElement, html: string) {
  const doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
  const container = doc.body.querySelector("div")!;
  while (element.firstChild) element.removeChild(element.firstChild);
  while (container.firstChild) element.appendChild(element.ownerDocument.adoptNode(container.firstChild));
}

function unwrapBySelector(root: HTMLElement | DocumentFragment, selector: string) {
  for (const span of root.querySelectorAll(selector)) {
    const parent = span.parentNode!;
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    span.remove();
  }
}

export function unwrapAiroSpans(root: HTMLElement | DocumentFragment) {
  unwrapBySelector(root, "[data-airo-wrapped]");
}

export function unwrapAiroSegments(root: HTMLElement | DocumentFragment) {
  unwrapBySelector(root, "[data-airo-segment]");
}

export function unwrapOrReveal(element: HTMLElement) {
  if ((element.hasAttribute("data-airo-wrapped") || element.hasAttribute("data-airo-segment")) && element.parentNode) {
    const parent = element.parentNode;
    while (element.firstChild) parent.insertBefore(element.firstChild, element);
    element.remove();
    (parent as HTMLElement).style.visibility = "";
  } else {
    element.style.visibility = "";
  }
}

function caretRangeAt(x: number, y: number): Range | null {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const pos = (document as any).caretPositionFromPoint?.(x, y);
  if (!pos) return null;
  const range = document.createRange();
  range.setStart(pos.offsetNode, pos.offset);
  return range;
}

export function getTextNodeAtPoint(x: number, y: number): Text | null {
  const node: Node | null = caretRangeAt(x, y)?.startContainer ?? null;
  return node?.nodeType === Node.TEXT_NODE ? node as Text : null;
}

function wrapTextNode(parent: HTMLElement, node: Text): HTMLElement {
  const span: HTMLElement = document.createElement("span");
  span.setAttribute("data-airo-wrapped", "true");
  parent.insertBefore(span, node);
  span.appendChild(node);
  return span;
}

function bareChildTextNodes(parent: HTMLElement): Text[] {
  const result: Text[] = [];
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      result.push(node as Text);
    }
  }
  return result;
}

// Self-healing fallback: when the caret resolves to a glyph (precise click) we
// wrap that exact bare text node. But on large/centered display headings the
// click frequently resolves to the element itself or to null, leaving the
// heading uneditable. Rather than refuse the cursor, fall back to a sensible
// direct-child bare text node so the user always gets a caret. With real
// layout we prefer the line nearest the click `y`; in jsdom (no layout, all
// rects zero) this cleanly degrades to the first non-empty bare text node.
function pickFallbackTextNode(candidates: Text[], y: number): Text {
  let best: Text = candidates[0];
  let bestDistance: number = Infinity;
  for (const node of candidates) {
    let rect: DOMRect;
    try {
      const range: Range = document.createRange();
      range.selectNodeContents(node);
      rect = range.getBoundingClientRect();
    } catch {
      continue;
    }
    if (rect.height === 0 && rect.width === 0) continue;
    const center: number = rect.top + rect.height / 2;
    const distance: number = Math.abs(center - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = node;
    }
  }
  return best;
}

function bareTextNodeAt(parent: HTMLElement, x: number, y: number): Text | null {
  const range: Range | null = caretRangeAt(x, y);
  const node: Node | null = range ? range.startContainer : null;
  if (
    node &&
    node.nodeType === Node.TEXT_NODE &&
    node.textContent?.trim() &&
    node.parentElement === parent
  ) {
    return node as Text;
  }

  const candidates: Text[] = bareChildTextNodes(parent);
  return candidates.length === 0 ? null : pickFallbackTextNode(candidates, y);
}

export function wrapBareChildTextNodes(parent: HTMLElement) {
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      const span = parent.ownerDocument.createElement("span");
      parent.insertBefore(span, node);
      span.appendChild(node);
    }
  }
}

// ── Formatting signature ──

const SIGNATURE_SEMANTIC: Record<string, string> = { b: "strong", i: "em", strong: "strong" };

/**
 * Produce a structural "signature" of the formatting tags in an HTML fragment.
 * Used to detect whether the user changed formatting (bold/italic) vs Lexical
 * just re-serializing the same content with its own wrappers.
 *
 * Resilient to two Lexical quirks:
 * 1. Lexical double-wraps italic as <i><em>X</em></i> — after normalizing
 *    i→em, the redundant <em><em> nesting is collapsed.
 * 2. Lexical wraps bare text in <span> (no attributes) — these are ignored.
 */
export function formattingSignature(html: string): string {
  const doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
  const root = doc.body.querySelector("div")!;

  function walk(el: Element, parentTag: string | null): string {
    let sig = "";
    for (const child of el.childNodes) {
      if (!(child instanceof Element)) continue;
      const rawTag = child.tagName.toLowerCase();
      const tag = SIGNATURE_SEMANTIC[rawTag] || rawTag;

      // Ignore <span> with no visual attributes (Lexical wraps text in
      // <span data-lexical-text="true"> which isn't a formatting change)
      if (tag === "span" && !child.hasAttribute("style") && !child.hasAttribute("class")) {
        sig += walk(child, parentTag);
        continue;
      }

      // Collapse redundant nesting: <em><em>X</em></em> → <em>X</em>
      if (tag === parentTag) {
        sig += walk(child, parentTag);
        continue;
      }

      sig += `<${tag}>` + walk(child, tag) + `</${tag}>`;
    }
    return sig;
  }

  return walk(root, null);
}

/**
 * Ordered text runs of an HTML fragment: each run is the text under one formatting
 * path (same normalization as `formattingSignature`: b/i→strong/em, nested duplicates
 * collapsed, attribute-less spans transparent). Adjacent runs with the same path merge,
 * so Lexical's span wrappers never split a run. Bare text has the empty path.
 */
function textRuns(html: string): { path: string; text: string }[] {
  const root: Element = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html").body.querySelector("div")!;
  const runs: { path: string; text: string }[] = [];

  function walk(el: Element, path: string, parentTag: string | null): void {
    for (const child of el.childNodes) {
      if (child instanceof Element) {
        const tag: string = SIGNATURE_SEMANTIC[child.tagName.toLowerCase()] || child.tagName.toLowerCase();
        const transparent: boolean = tag === "span" && !child.hasAttribute("style") && !child.hasAttribute("class");
        const alignment = tag === 'li' && child instanceof HTMLElement ? child.style.textAlign : '';
        const token = alignment ? `${tag}[${alignment}]` : tag;
        walk(child, transparent || token === parentTag ? path : path ? `${path}>${token}` : token, transparent ? parentTag : token);
        continue;
      }
      if (child.nodeType !== Node.TEXT_NODE) continue;
      const text: string = child.textContent ?? "";
      if (!text) continue;
      const last: { path: string; text: string } | undefined = runs[runs.length - 1];
      if (last?.path === path) last.text += text;
      else runs.push({ path, text });
    }
  }

  walk(root, "", null);
  return runs;
}

/**
 * Whether an edit changed presentation (bold, italic, links, block tags) rather
 * than only words. Line breaks count as text: `extractEditableText` already
 * carries them in the plain text as `\n`.
 *
 * Compares ordered text runs by formatting path. A different run structure or
 * a retained word moving to another formatting path is a formatting change.
 * Replacing words in several runs does not by itself change formatting.
 */
export function changesFormatting(originalInnerHtml: string, newHtml: string | null, elementTag: string): boolean {
  if (!newHtml) return false;
  const root: Element | null = new DOMParser().parseFromString(newHtml, "text/html").body.firstElementChild;
  if (!root) return false;
  const rootTag: string = root.tagName.toLowerCase();
  if (rootTag !== "p" && rootTag !== elementTag.toLowerCase()) return true;
  const breaks: RegExp = /<br\s*\/?>/gi;
  const before: { path: string; text: string }[] = textRuns(originalInnerHtml.replace(breaks, ""));
  const after: { path: string; text: string }[] = textRuns(root.innerHTML.replace(breaks, ""));
  if (before.length !== after.length) return true;
  for (let i = 0; i < before.length; i++) {
    if (before[i].path !== after[i].path) return true;
  }
  // Formatting paths owning each token occurrence, in document order, so a repeated word keeps
  // per-occurrence ownership ("<strong>Go Go</strong> Go" ≠ "<strong>Go</strong> Go Go").
  function tokenPaths(runs: { path: string; text: string }[]): Map<string, string[]> {
    const paths = new Map<string, string[]>();
    for (const run of runs) {
      for (const token of run.text.match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? []) {
        const owners = paths.get(token) ?? [];
        owners.push(run.path);
        paths.set(token, owners);
      }
    }
    return paths;
  }
  const originalPaths = tokenPaths(before);
  for (const [token, paths] of tokenPaths(after)) {
    const previous = originalPaths.get(token);
    if (!previous) continue;
    // A retained word keeps its owners. When occurrence counts changed, alignment is only
    // unambiguous if every occurrence sat under one path; otherwise keep the HTML.
    const sameOwners: boolean = paths.length === previous.length
      ? paths.every((path, i) => path === previous[i])
      : paths.every(path => path === paths[0]) && previous.every(path => path === paths[0]);
    if (!sameOwners) return true;
  }
  return false;
}

// ── HTML normalization ──

const SEMANTIC_TAGS: Record<string, string> = { B: "STRONG", I: "EM" };

function normalizeSemanticTags(root: Element) {
  for (const [from, to] of Object.entries(SEMANTIC_TAGS)) {
    for (const el of Array.from(root.querySelectorAll(from))) {
      const replacement = root.ownerDocument.createElement(to);
      for (const attr of Array.from(el.attributes))
        replacement.setAttribute(attr.name, attr.value);
      while (el.firstChild) replacement.appendChild(el.firstChild);
      el.parentNode!.replaceChild(replacement, el);
    }
  }
}

const SEMANTIC_COLLAPSE: Record<string, string> = { B: "STRONG", I: "EM" };

function collapseRedundantNesting(node: Element) {
  for (const child of Array.from(node.children)) collapseRedundantNesting(child);
  const kids = Array.from(node.childNodes);
  if (
    kids.length === 1 &&
    kids[0] instanceof Element &&
    (SEMANTIC_COLLAPSE[kids[0].tagName] || kids[0].tagName) ===
      (SEMANTIC_COLLAPSE[node.tagName] || node.tagName) &&
    node.attributes.length === 0
  ) {
    const inner = kids[0];
    while (inner.firstChild) node.insertBefore(inner.firstChild, inner);
    node.removeChild(inner);
  }
}

const FORMAT_ORDER: Record<string, number> = { strong: 0, b: 0, em: 1, i: 1 };

function canonicalizeFormattingOrder(node: Element) {
  for (const child of Array.from(node.children)) canonicalizeFormattingOrder(child);
  const kids = Array.from(node.childNodes);
  if (kids.length !== 1 || !(kids[0] instanceof Element)) return;
  const child = kids[0] as Element;
  const outerTag = node.tagName.toLowerCase();
  const innerTag = child.tagName.toLowerCase();
  if (!(outerTag in FORMAT_ORDER) || !(innerTag in FORMAT_ORDER)) return;
  if (FORMAT_ORDER[outerTag] <= FORMAT_ORDER[innerTag]) return;
  if (node.attributes.length > 0 || child.attributes.length > 0) return;
  // <em><strong>X</strong></em> → <strong><em>X</em></strong>
  const doc = node.ownerDocument;
  const newOuter = doc.createElement(innerTag);
  const newInner = doc.createElement(outerTag);
  while (child.firstChild) newInner.appendChild(child.firstChild);
  newOuter.appendChild(newInner);
  node.parentNode!.replaceChild(newOuter, node);
}

function shellMatch(a: Element, b: Element): boolean {
  if (a.tagName !== b.tagName) return false;
  if (a.attributes.length !== b.attributes.length) return false;
  return Array.from(a.attributes).every(attr =>
    b.getAttribute(attr.name) === attr.value
  );
}

function mergeAdjacentSiblings(node: Element) {
  for (const child of Array.from(node.children)) mergeAdjacentSiblings(child);
  let i = 0;
  const kids = node.childNodes;
  while (i < kids.length - 1) {
    const curr = kids[i];
    const next = kids[i + 1];
    if (
      curr instanceof Element &&
      next instanceof Element &&
      shellMatch(curr, next)
    ) {
      while (next.firstChild) curr.appendChild(next.firstChild);
      next.remove();
      mergeAdjacentSiblings(curr);
    } else {
      i++;
    }
  }
}

export function normalizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(
    "<div>" + html + "</div>",
    "text/html",
  );
  const root = doc.body.querySelector("div")!;
  for (const el of root.querySelectorAll("[data-dev-file]")) {
    el.removeAttribute("data-dev-file");
    el.removeAttribute("data-dev-line");
  }
  for (const el of root.querySelectorAll("[style], [class]")) {
    if (el.getAttribute("style")?.trim() === "") el.removeAttribute("style");
    if (el.getAttribute("class")?.trim() === "") el.removeAttribute("class");
  }
  normalizeSemanticTags(root);
  collapseRedundantNesting(root);
  canonicalizeFormattingOrder(root);
  mergeAdjacentSiblings(root);
  return root.innerHTML;
}

// ── Style computation ──

function isTransparent(color: string): boolean {
  return !color || color === "transparent" || color === "rgba(0, 0, 0, 0)";
}

function parseRgb(color: string): [number, number, number] | null {
  const m = color.match(
    /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/,
  );
  if (m) return [+m[1], +m[2], +m[3]];
  if (color.startsWith("#")) {
    const hex = color.length === 4
      ? color[1] + color[1] + color[2] + color[2] + color[3] + color[3]
      : color.slice(1);
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return null;
}

// Relative luminance per WCAG 2.0
function luminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function hasLowContrast(color1: string, color2: string): boolean {
  const rgb1 = parseRgb(color1);
  const rgb2 = parseRgb(color2);
  if (!rgb1 || !rgb2) return false;
  const l1 = luminance(...rgb1);
  const l2 = luminance(...rgb2);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return ratio < 2.5;
}

function getEffectiveBackground(element: HTMLElement): string {
  let el: HTMLElement | null = element;
  while (el) {
    const bg = window.getComputedStyle(el).backgroundColor;
    if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") return bg;
    el = el.parentElement;
  }
  return "#ffffff";
}

function getEffectiveColor(element: HTMLElement): string {
  const computed = window.getComputedStyle(element);
  if (!isTransparent(computed.color)) return computed.color;

  const stroke = computed.getPropertyValue("-webkit-text-stroke-color");
  if (stroke && !isTransparent(stroke)) return stroke;

  let el = element.parentElement;
  while (el) {
    const c = window.getComputedStyle(el).color;
    if (!isTransparent(c)) return c;
    el = el.parentElement;
  }
  return "#000000";
}

export function isSingleLine(element: HTMLElement): boolean {
  const rects = element.getClientRects();
  if (rects.length > 1) return false;
  const computed = window.getComputedStyle(element);
  let lineHeight = parseFloat(computed.lineHeight);
  if (!lineHeight || isNaN(lineHeight)) {
    lineHeight = parseFloat(computed.fontSize) * 1.2;
  }
  if (!lineHeight || isNaN(lineHeight)) return false;
  const height = rects.length === 1 ? rects[0].height : element.scrollHeight;
  return height <= lineHeight * 1.5;
}

export function getComputedStyleMap(element: HTMLElement): Record<string, string> {
  const computed = window.getComputedStyle(element);
  const styles: Record<string, string> = {};
  for (const prop of COPY_STYLES) {
    styles[prop] = computed[prop];
  }
  const bg = getEffectiveBackground(element);
  const fg = getEffectiveColor(element);
  styles.backgroundColor = bg;
  styles.color = fg;
  if (hasLowContrast(fg, bg)) {
    const fgRgb = parseRgb(fg);
    const isLightText = fgRgb ? luminance(...fgRgb) > 0.5 : false;
    styles.backgroundColor = isLightText ? "#1a1a1a" : "#ffffff";
  }
  return styles;
}

// ── Overlay ──

export function createFixedOverlay(source: HTMLElement): HTMLElement | null {
  const overlay = source.cloneNode(false) as HTMLElement;
  if (!positionOverlay(overlay, source)) return null;
  // Customer text must not reach session replay through the optimistic copy.
  overlay.classList.add("fs-mask");
  document.body.appendChild(overlay);
  // The overlay shows the pending words; the stale source underneath must not paint beside it.
  source.style.visibility = "hidden";
  return overlay;
}

function positionOverlay(overlay: HTMLElement, target: HTMLElement): boolean {
  // A detached target returns an all-zero rect, which would park the overlay
  // at the page origin. Bail out instead so the caller can skip overlaying.
  if (!target.isConnected) return false;
  const rect = target.getBoundingClientRect();
  const computed: CSSStyleDeclaration = window.getComputedStyle(target);
  for (const prop of COPY_STYLES) overlay.style[prop] = computed[prop];
  overlay.style.position = "absolute";
  overlay.style.top = (rect.top + window.scrollY) + "px";
  overlay.style.left = (rect.left + window.scrollX) + "px";
  overlay.style.width = rect.width + "px";
  overlay.style.minHeight = rect.height + "px";
  overlay.style.margin = "0";
  overlay.style.boxSizing = "border-box";
  overlay.style.zIndex = "99998";
  overlay.style.pointerEvents = "none";
  overlay.style.visibility = "";
  overlay.setAttribute("data-dev-tools", "true");
  overlay.setAttribute("data-airo-overlay", "true");
  return true;
}

/**
 * Merge style declarations and class names from `source` onto `target`,
 * preserving properties already set on `target` (e.g. the positioning styles
 * applied by createFixedOverlay).
 */
export function mergeRootAttrsOntoOverlay(target: HTMLElement, source: HTMLElement): void {
  const sourceStyle = source.getAttribute("style");
  if (sourceStyle) {
    const probe = document.createElement("div");
    probe.setAttribute("style", sourceStyle);
    for (let i = 0; i < probe.style.length; i++) {
      const prop = probe.style[i];
      target.style.setProperty(prop, probe.style.getPropertyValue(prop));
    }
  }
  const sourceClass = source.getAttribute("class");
  if (sourceClass) {
    const existing = target.getAttribute("class") || "";
    const merged = [existing, sourceClass].filter(Boolean).join(" ");
    target.setAttribute("class", merged);
  }
}

/**
 * Retire the optimistic overlay the moment the real `source` element reflects
 * the saved value. The content edit triggers an HMR re-render that updates the
 * source element to `expectedText`; that re-render usually lands well before
 * the save-success ACK. If the overlay (a positioned clone showing the same
 * text) lingers until the ACK, it and the re-rendered element both paint —
 * slightly offset — producing a ghost/double. This calls `onReflected` as soon
 * as the source matches so the caller can drop the overlay immediately.
 *
 * Fires synchronously if the source already matches; otherwise watches for the
 * re-render via a MutationObserver. Returns an idempotent disconnect function.
 */
export function watchTextReflected(
  source: HTMLElement,
  expectedText: string,
  onReflected: () => void,
): () => void {
  const expected = expectedText.trim();
  const matches = (): boolean => (source.textContent ?? "").trim() === expected;
  if (matches()) {
    onReflected();
    return () => {};
  }
  const observer = new MutationObserver(() => {
    if (matches()) {
      observer.disconnect();
      onReflected();
    }
  });
  observer.observe(source, { childList: true, characterData: true, subtree: true });
  return () => observer.disconnect();
}

/**
 * Resolve the nearest content-keyed node at-or-within `el`, or null.
 *
 * Checks `el`'s own attributes (via resolveOwnContentKey, not
 * resolveContentKey) so this keeps returning the actual keyed leaf rather
 * than short-circuiting to `el` through resolveContentKey's own
 * last-resort descendant fallback.
 */
function resolveContentKeyAtOrWithin(el: HTMLElement): HTMLElement | null {
  if (resolveOwnContentKey(el) !== null) return el;
  const descendant = el.querySelector(
    "[data-dev-content-key], [data-dev-content-key-template]",
  ) as HTMLElement | null;
  if (descendant && resolveOwnContentKey(descendant) !== null) return descendant;
  return null;
}

/**
 * After a CONFORM_SUCCEEDED HMR re-render, poll briefly for the element
 * matching `selector` to reappear with a content attribution marker (i.e.
 * resolveContentKey returns non-null). Calls `cb` the moment it does, or
 * silently times out. Mirrors `watchTextReflected` but watches for the
 * content-backed signal rather than a specific text value.
 *
 * Degrades gracefully: when auto-open proves unreliable the user can
 * click the now-content-backed element themselves.
 */
/**
 * Resolve `selector` to an element — now, or as soon as it appears — and call
 * `onFound`. If it has not appeared within `timeoutMs`, call `onTimeout` once.
 * Unlike waitForContentBacked this matches any element, not only content-backed
 * ones, so it can re-find a plain-JSX element after a preview reload
 * (AIROBUILD-7781 restore). Returns a cancel function.
 */
export function waitForElement(
  selector: string,
  onFound: (el: HTMLElement) => void,
  timeoutMs: number,
  onTimeout?: () => void,
): () => void {
  const existing: HTMLElement | null = document.querySelector(selector) as HTMLElement | null;
  if (existing) {
    onFound(existing);
    return (): void => {};
  }
  let settled = false;
  const timer: ReturnType<typeof setTimeout> = setTimeout((): void => {
    if (settled) return;
    settled = true;
    observer.disconnect();
    onTimeout?.();
  }, timeoutMs);
  const observer: MutationObserver = new MutationObserver((): void => {
    const el: HTMLElement | null = document.querySelector(selector) as HTMLElement | null;
    if (el && !settled) {
      settled = true;
      observer.disconnect();
      clearTimeout(timer);
      onFound(el);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return (): void => {
    if (settled) return;
    settled = true;
    observer.disconnect();
    clearTimeout(timer);
  };
}

/**
 * `accept` decides whether a content-backed match is the element the caller is waiting FOR,
 * not merely one at the right position. `selector` comes from `generatePreciseSelector`,
 * which is pure `nth-child`, so a re-render that moved the element resolves it to a sibling
 * with byte-identical markup. A rejected match keeps the wait open, so the caller's
 * `onTimeout` is what runs when the element never comes back where it was — a degraded
 * outcome, but a correct one, where opening the sibling is silently wrong.
 *
 * `onTimeout` is told which of the two it was, because they have different causes and the
 * caller's report is the only place a reader can tell them apart. `'not-rendered'` means nothing
 * content-backed ever resolved at the selector, so the write may not have reached the page at
 * all; `'rejected'` means something did, repeatedly, and `accept` turned every one down — the
 * write landed and the element moved.
 */
export const CONTENT_BACKED_TIMEOUT_REASON = {
  NotRendered: "not-rendered",
  Rejected: "rejected",
} as const;

export type ContentBackedTimeoutReason =
  (typeof CONTENT_BACKED_TIMEOUT_REASON)[keyof typeof CONTENT_BACKED_TIMEOUT_REASON];

export function waitForContentBacked(
  selector: string,
  cb: (el: HTMLElement) => void,
  timeoutMs: number,
  onTimeout?: (reason: ContentBackedTimeoutReason) => void,
  accept?: (el: HTMLElement) => boolean,
): () => void {
  // Set by `check` when `accept` refused a content-backed match; read only in the timeout path,
  // which is where it picks between the two `ContentBackedTimeoutReason` values.
  let rejectedAMatch: boolean = false;
  const check = (): HTMLElement | null => {
    const el = document.querySelector(selector) as HTMLElement | null;
    if (!el) return null;
    const backed: HTMLElement | null = resolveContentKeyAtOrWithin(el);
    if (!backed) return null;
    if (accept === undefined || accept(backed)) return backed;
    rejectedAMatch = true;
    return null;
  };

  const already = check();
  if (already) {
    cb(already);
    return () => {};
  }

  let cancelled = false;

  const observer = new MutationObserver(() => {
    const el = check();
    if (el) {
      observer.disconnect();
      if (timeoutHandle !== null) clearTimeout(timeoutHandle);
      if (!cancelled) cb(el);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-dev-content-key", "data-dev-content-key-template"] });

  // eslint-disable-next-line prefer-const
  let timeoutHandle: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    console.debug('[conform] waitForContentBacked timed out', selector);
    observer.disconnect();
    // A write that landed on disk but never re-rendered is otherwise indistinguishable from
    // nothing having happened. Conform passes no handler and stays silent; a repair has to report
    // the outcome either way. No `cancelled` check: cancelling clears this timer, so reaching
    // here means the wait was still live.
    onTimeout?.(
      rejectedAMatch ? CONTENT_BACKED_TIMEOUT_REASON.Rejected : CONTENT_BACKED_TIMEOUT_REASON.NotRendered,
    );
  }, timeoutMs);

  return () => {
    if (cancelled) return;
    cancelled = true;
    observer.disconnect();
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
      timeoutHandle = null;
    }
  };
}

// ── Theme color extraction ──

const THEME_TEXT_SELECTOR = "p, h1, h2, h3, h4, h5, h6, span, a, li, button, label";
const THEME_BG_SELECTOR = "header, footer, nav, section, main, article, div, button, a";
const RGB_RE = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/;
// Sensible neutral defaults so the row always has 6 swatches even when
// the page palette is sparse.
const FALLBACK_PALETTE = ["#000000", "#ffffff", "#6b7280", "#3b82f6", "#10b981", "#ef4444"];

function parseRgbToHex(computed: string): string | null {
  const m = RGB_RE.exec(computed);
  if (!m) return null;
  const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
  if (alpha === 0) return null;
  return rgbToHex(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));
}

/**
 * Walk visible elements in the document and return the most-used colors as
 * hex strings. Pulls from text `color` AND `background-color` so the swatch
 * row reflects the broader page palette (brand backgrounds, accent fills,
 * etc.), not just text colors. Pads with fallback neutrals so the row always
 * has `maxColors` entries.
 */
export function extractThemeColors(maxColors = 6): string[] {
  const counts = new Map<string, number>();
  const bump = (hex: string | null, weight: number) => {
    if (!hex) return;
    counts.set(hex, (counts.get(hex) || 0) + weight);
  };

  // Text colors (weighted by occurrence in text-bearing elements).
  for (const el of document.querySelectorAll(THEME_TEXT_SELECTOR)) {
    const htmlEl = el as HTMLElement;
    if (isDevToolsElement(htmlEl)) continue;
    if (!htmlEl.textContent?.trim()) continue;
    bump(parseRgbToHex(getComputedStyle(htmlEl).color), 2);
  }

  // Background colors (slightly lower weight; many backgrounds are transparent
  // and skipped, but solid fills like brand panels surface here).
  for (const el of document.querySelectorAll(THEME_BG_SELECTOR)) {
    const htmlEl = el as HTMLElement;
    if (isDevToolsElement(htmlEl)) continue;
    bump(parseRgbToHex(getComputedStyle(htmlEl).backgroundColor), 1);
  }

  const ranked = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex);

  // Pad with fallbacks (deduped) up to maxColors.
  const seen = new Set(ranked);
  for (const fallback of FALLBACK_PALETTE) {
    if (ranked.length >= maxColors) break;
    if (seen.has(fallback)) continue;
    ranked.push(fallback);
    seen.add(fallback);
  }
  return ranked.slice(0, maxColors);
}

// ── Class merging ──

const LIST_ONLY_CLASSES = new Set(["list-disc", "list-decimal", "pl-6"]);

export function mergeOriginalClasses(newHtml: string, originalClasses: string): string {
  if (!originalClasses) return newHtml;
  const doc = new DOMParser().parseFromString(newHtml, "text/html");
  const root = doc.body.firstElementChild;
  if (!root) return newHtml;
  const rootTag = root.tagName.toLowerCase();
  const isListOutput = rootTag === "ul" || rootTag === "ol";
  const existing = new Set((root.getAttribute("class") || "").split(/\s+/).filter(Boolean));
  for (const cls of originalClasses.split(/\s+/).filter(Boolean)) {
    if (!isListOutput && LIST_ONLY_CLASSES.has(cls)) continue;
    if (!existing.has(cls)) {
      existing.add(cls);
      root.classList.add(cls);
    }
  }
  return root.outerHTML;
}

// ── UI ──

export interface IndicatorOptions {
  /** Keep a terminal indicator until the next one replaces it (an indicator that offers an action must not vanish). */
  persistent?: boolean;
  /** Makes the indicator clickable and runs this on click or Enter/Space. */
  onClick?: () => void;
}

type SaveIndicator = { node: HTMLElement; dismiss: ReturnType<typeof setTimeout> | null };

const saveIndicators = new Map<HTMLElement, SaveIndicator>();

export function clearSaveIndicator(element: HTMLElement): void {
  const indicator = saveIndicators.get(element);
  if (!indicator) return;
  if (indicator.dismiss) clearTimeout(indicator.dismiss);
  indicator.node.remove();
  saveIndicators.delete(element);
}

export function clearSaveIndicators(): void {
  for (const anchor of Array.from(saveIndicators.keys())) clearSaveIndicator(anchor);
}

/**
 * Shows the save bubble anchored above the edited element's right edge, one per
 * element: concurrent saves keep their own bubble, and the same element's bubble
 * is reused so "Saving…" turns into its terminal state in place.
 */
export function showIndicator(element: HTMLElement, type: "success" | "error" | "warning" | "saving", message?: string, options?: IndicatorOptions): void {
  injectEditorCss();
  for (const anchor of Array.from(saveIndicators.keys())) if (!anchor.isConnected) clearSaveIndicator(anchor);
  const existing: SaveIndicator | undefined = saveIndicators.get(element);
  if (existing?.dismiss) clearTimeout(existing.dismiss);

  const rect = element.getBoundingClientRect();
  const indicator: HTMLElement = existing?.node ?? document.createElement("div");
  indicator.className = SAVE_INDICATOR_CLASS;
  indicator.setAttribute("data-dev-tools", "true");
  indicator.setAttribute("role", "status");
  indicator.setAttribute("aria-live", "polite");
  indicator.replaceChildren();

  let color: string;
  let bg: string;
  let border: string;
  if (type === "error") {
    color = "#dc2626";
    bg = "#fef2f2";
    border = "#fecaca";
    indicator.textContent = message || t("devtools_edit_failed", "Edit failed");
  } else if (type === "warning") {
    color = "#b45309";
    bg = "#fffbeb";
    border = "#fde68a";
    indicator.textContent = message || t("devtools_edit_partial", "Saved, but the change may be incomplete");
  } else if (type === "saving") {
    color = "#6b7280";
    bg = "#f9fafb";
    border = "#e5e7eb";
    const spinner = document.createElement("span");
    spinner.className = "airo-edit-spinner";
    indicator.appendChild(spinner);
    indicator.appendChild(document.createTextNode(message || t("devtools_saving", "Saving…")));
  } else {
    color = "var(--color-success, #047857)";
    bg = "var(--color-success-bg, #ecfdf5)";
    border = "var(--color-success-border, #a7f3d0)";
    indicator.textContent = t("devtools_saved", "Saved");
  }

  indicator.style.cssText = `
    position: absolute;
    top: ${rect.top + window.scrollY - 24}px;
    left: ${rect.right + window.scrollX}px;
    transform: translateX(-100%);
    width: max-content;
    max-width: 320px;
    font-size: 11px;
    font-weight: 500;
    color: ${color};
    background: ${bg};
    border: 1px solid ${border};
    padding: 2px 8px;
    border-radius: 4px;
    z-index: 10001;
    pointer-events: none;
    opacity: ${existing ? 1 : 0};
    transition: opacity 0.2s ease-in;
    font-family: system-ui, sans-serif;
  `;
  // A reused node must not keep the previous status's action: property handlers replace, never stack.
  indicator.onclick = null;
  indicator.onkeydown = null;
  indicator.removeAttribute("tabindex");
  indicator.setAttribute("role", "status");
  const onClick: (() => void) | undefined = options?.onClick;
  if (onClick) {
    indicator.style.pointerEvents = "auto";
    indicator.style.cursor = "pointer";
    indicator.setAttribute("role", "button");
    indicator.tabIndex = 0;
    indicator.onclick = (event: MouseEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    };
    indicator.onkeydown = (event: KeyboardEvent): void => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onClick();
    };
  }
  if (!existing) document.body.appendChild(indicator);
  const record: SaveIndicator = { node: indicator, dismiss: null };
  saveIndicators.set(element, record);

  nativeRequestAnimationFrame(() => {
    indicator.style.opacity = "1";
  });

  // "saving" persists until a terminal state replaces it. Persistent errors and warnings
  // stay until the next save of that element or edit-mode exit.
  if (type === "success" || (type === "error" && !options?.persistent)) {
    record.dismiss = setTimeout(() => {
      indicator.style.opacity = "0";
      record.dismiss = setTimeout(() => {
        indicator.remove();
        if (saveIndicators.get(element)?.node === indicator) saveIndicators.delete(element);
      }, 200);
    }, INDICATOR_MS);
  }
}

export function showHeldDraftDiscardNotice(onDiscard: () => void): () => void {
  const notice = document.createElement("div");
  notice.setAttribute("data-dev-tools", "true");
  notice.style.cssText = `
    position: fixed; top: 16px; left: 50%; transform: translateX(-50%);
    z-index: 10002; box-sizing: border-box; width: max-content; max-width: calc(100% - 32px);
    padding: 8px 14px; border: 1px solid #fde68a; border-radius: 6px;
    background: #fffbeb; color: #78350f; font: 500 13px system-ui, sans-serif;
    display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
  `;
  const message = document.createElement("span");
  message.setAttribute("role", "status");
  message.textContent = t("devtools_drafts_hold_preview", "Held drafts are pausing preview updates.");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = t("devtools_discard_held_drafts", "Discard held drafts");
  button.addEventListener("click", onDiscard);
  notice.append(message, button);
  document.body.appendChild(notice);
  return (): void => notice.remove();
}

/**
 * Whether a dropped edit session held unsaved changes worth warning about.
 * Compares the text the customer had typed against the text the element held
 * when editing began; equal (trimmed) means nothing was lost, so stay silent.
 */
export function shouldNotifyDroppedEdit(typedText: string | null, originalText: string | null): boolean {
  return (typedText ?? "").trim() !== (originalText ?? "").trim();
}

/**
 * Standalone, element-independent notice telling the customer their in-progress
 * inline edit was discarded because the preview changed under them (the edited
 * element was replaced and could not be preserved). Used when an edit genuinely
 * has to be dropped (AIROBUILD-7781 AC: "if an edit has to be dropped, the
 * customer sees a message"). Unlike showIndicator this is not anchored to the
 * dropped element, which is already detached.
 */
export function showEditDiscardedNotice(message?: string): void {
  injectEditorCss();
  const existing: HTMLElement | null = document.getElementById("airo-edit-discarded-notice");
  if (existing) existing.remove();

  const notice: HTMLDivElement = document.createElement("div");
  notice.id = "airo-edit-discarded-notice";
  notice.setAttribute("data-dev-tools", "true");
  // Live-region semantics so screen-reader users are told their unsaved edit
  // was lost (AIROBUILD-7781 AC: the customer sees a message). role="alert" is
  // an assertive live region announced on insertion; aria-atomic keeps the
  // whole sentence intact rather than reading only a changed fragment. Both
  // must be set before the node is appended, or the insertion is not announced.
  notice.setAttribute("role", "alert");
  notice.setAttribute("aria-atomic", "true");
  notice.textContent =
    message ??
    t(
      "devtools_edit_discarded",
      "Your unsaved edit was discarded because the preview updated. Please re-apply it.",
    );
  notice.style.cssText = `
    position: fixed;
    top: 16px;
    left: 50%;
    transform: translateX(-50%);
    max-width: 420px;
    font-size: 13px;
    font-weight: 500;
    color: #dc2626;
    background: #fef2f2;
    border: 1px solid #fecaca;
    padding: 8px 14px;
    border-radius: 6px;
    z-index: 10002;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.2s ease-in;
    font-family: system-ui, sans-serif;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  `;
  document.body.appendChild(notice);

  nativeRequestAnimationFrame(() => {
    notice.style.opacity = "1";
  });

  setTimeout(() => {
    notice.style.opacity = "0";
    setTimeout(() => notice.remove(), 200);
  }, 4000);
}

let cssInjected = false;
export function injectEditorCss() {
  if (cssInjected) return;
  cssInjected = true;
  const style = document.createElement("style");
  style.textContent = ".airo-rte-p { margin: 0; text-align: inherit; } .airo-rte-single-line { white-space: nowrap; overflow: hidden; } .airo-rte-italic { font-style: italic; } .airo-rte-ul { list-style: disc; padding-left: 1.5em; margin: 0; } .airo-rte-ol { list-style: decimal; padding-left: 1.5em; margin: 0; } .airo-rte-li { margin: 0; } @keyframes airo-edit-spin { to { transform: rotate(360deg); } } .airo-edit-spinner { display: inline-block; width: 9px; height: 9px; border: 1.5px solid currentColor; border-top-color: transparent; border-radius: 50%; animation: airo-edit-spin 0.6s linear infinite; margin-right: 5px; vertical-align: -1px; }";
  document.head.appendChild(style);
}

const loadedBoldFonts = new Set<string>();
const SYSTEM_FONTS = new Set([
  "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "system-ui",
  "Helvetica Neue", "Arial", "sans-serif", "serif", "monospace",
  "Georgia", "Times New Roman", "Courier New",
]);

/**
 * Ensure both regular (400) and bold (700) weights are available for the
 * element's font. Pages often ship only the weight they use, so toggling
 * font-bold can be a no-op visually if the OTHER weight isn't loaded
 * (the browser falls back to the closest available weight).
 */
export function ensureBoldFontLoaded(element: HTMLElement) {
  const fontFamily = window.getComputedStyle(element).fontFamily;
  const primaryFont = fontFamily.split(",")[0].replace(/['"]/g, "").trim();
  if (!primaryFont || loadedBoldFonts.has(primaryFont)) return;
  // System fonts need no loading; cache to skip on future hovers.
  if (SYSTEM_FONTS.has(primaryFont)) {
    loadedBoldFonts.add(primaryFont);
    return;
  }

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${primaryFont.replace(/\s+/g, "+")}:wght@400;700&display=swap`;
  link.onload = () => {
    // Mark as loaded only on success so transient failures (offline, CSP, 404)
    // don't poison the cache for the whole session.
    loadedBoldFonts.add(primaryFont);
    Promise.all([
      document.fonts.load(`400 1em "${primaryFont}"`),
      document.fonts.load(`700 1em "${primaryFont}"`),
    ]).catch((err) => {
      console.warn('[ensureBoldFontLoaded] font load failed', primaryFont, err);
    });
  };
  link.onerror = () => {
    console.warn('[ensureBoldFontLoaded] stylesheet failed to load', primaryFont);
  };
  document.head.appendChild(link);
}
