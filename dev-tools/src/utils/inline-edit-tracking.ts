import { trackEventBus } from "./eventBus";
import { generatePreciseSelector } from "./element-helpers";
import { isCommerceManagedContent } from "./commerce-managed-content";
import { hasDynamicContent } from "./element-detection";
import { getTextNodeAtPoint, INLINE_TAGS, type TextEditTargetResolution } from "./text-editing-helpers";

type InlineEditAction = "field" | "save" | "cancel";
type ContentTarget = { key: string; kind: "copy" | "richText" };
type NonEditableElementType = "heading" | "body_text" | "list" | "link" | "button" | "label" | "text";
type NonEditableSurface = "commerce" | "carousel" | "content_list" | "generic";
type NonEditableContentType = "static" | "content_backed" | "dynamic" | "bound" | "unknown";

const NON_EDITABLE_TEXT_EID = "devtools.inline_edit.non_editable";
const NON_EDITABLE_TEXT_SESSION_KEY = "airo:non-editable-text:";
function isWithinOrContains(element: HTMLElement, selector: string): boolean {
  return element.closest(selector) !== null || element.querySelector(selector) !== null;
}

function hasDynamicText(element: HTMLElement): boolean {
  return element.closest("[data-dev-dynamic]") !== null || hasDynamicContent(element);
}

function hasVisibleText(element: HTMLElement): boolean {
  if (!element.textContent?.trim()) return false;

  let current: HTMLElement | null = element;
  while (current) {
    const style: CSSStyleDeclaration = window.getComputedStyle(current);
    if (style.display === "none" || style.opacity === "0" || (current === element && style.visibility === "hidden")) return false;
    current = current.parentElement;
  }
  return true;
}

function visibleTextTargetAtPoint(target: HTMLElement, x: number, y: number): HTMLElement | null {
  const textNode: Text | null = getTextNodeAtPoint(x, y);
  const element: HTMLElement | null = textNode?.parentElement ?? null;
  if (!element || !target.contains(element) || !textNode?.textContent?.trim() || !hasVisibleText(element)) return null;
  const range: Range = document.createRange();
  range.selectNodeContents(textNode);
  return Array.from(range.getClientRects()).some((rect: DOMRect): boolean =>
    x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
  ) ? element : null;
}

function nonEditableElementType(element: HTMLElement, candidate: HTMLElement): NonEditableElementType {
  let boundary: HTMLElement = candidate;
  while (INLINE_TAGS.has(boundary.tagName.toLowerCase()) && boundary.parentElement) {
    boundary = boundary.parentElement;
  }
  const semantic: HTMLElement | null = element.closest("h1, h2, h3, h4, h5, h6, p, blockquote, ul, ol, li, a, button, [role='button'], label");
  const surface: HTMLElement = semantic && boundary.contains(semantic) ? semantic : element;
  const tagName: string = surface.tagName.toLowerCase();
  if (/^h[1-6]$/.test(tagName)) return "heading";
  if (tagName === "p" || tagName === "blockquote") return "body_text";
  if (tagName === "ul" || tagName === "ol" || tagName === "li") return "list";
  if (tagName === "a") return "link";
  if (tagName === "button" || surface.getAttribute("role") === "button") return "button";
  if (tagName === "label") return "label";
  return "text";
}

function nonEditableSurface(element: HTMLElement, commerceManaged: boolean): NonEditableSurface {
  if (commerceManaged) return "commerce";
  if (element.closest('[aria-roledescription="carousel"]')) return "carousel";
  if (element.closest("[data-dev-content-list]")) return "content_list";
  return "generic";
}

function nonEditableContentType(element: HTMLElement, dynamicText: boolean): NonEditableContentType {
  if (isWithinOrContains(element, '[data-dev-bound-text="true"]')) return "bound";
  if (isWithinOrContains(element, "[data-dev-content-key], [data-dev-content-key-template], [data-dev-content-file]")) return "content_backed";
  if (dynamicText) return "dynamic";
  if (element.hasAttribute("data-dev-file")) return "static";
  return "unknown";
}

/** Emits the bounded event for one rejected visible-text target per tab session. */
export function trackNonEditableTextAttempt(target: HTMLElement, x: number, y: number, resolution: TextEditTargetResolution): void {
  if (resolution.reason === null) return;
  try {
    const element: HTMLElement | null = visibleTextTargetAtPoint(target, x, y);
    if (!element || element.closest("img, video, audio, canvas, svg, picture")) return;
    const candidate: HTMLElement = resolution.element;
    const commerceManaged: boolean = isCommerceManagedContent(candidate);
    const dynamicText: boolean = hasDynamicText(candidate);
    const selector: string = generatePreciseSelector(element);
    const sessionKey: string = `${NON_EDITABLE_TEXT_SESSION_KEY}${window.location.pathname}:${selector}`;
    if (window.sessionStorage.getItem(sessionKey)) return;
    window.sessionStorage.setItem(sessionKey, "1");
    trackEventBus.click(NON_EDITABLE_TEXT_EID, {
      reason: resolution.reason,
      elementType: nonEditableElementType(element, candidate),
      surface: nonEditableSurface(element, commerceManaged),
      contentType: nonEditableContentType(candidate, dynamicText),
      tagName: element.tagName.toLowerCase(),
    });
  } catch (cause: unknown) {
    void cause;
  }
}

/**
 * Emit an inline-edit funnel EID for a content-backed element. No-op for
 * non-content elements (target null) so JSX-literal edits aren't tracked here.
 * Forwarded to FullStory by the parent's registerTrackEventBus as
 * `appbuilder.devtools.inline_edit.<action>.click`.
 *
 * Best-effort: the underlying postMessage rethrows non-DataCloneError failures
 * (e.g. SecurityError on a misconfigured parent origin). This is called first
 * in the edit lifecycle handlers, so a throw would strand the user mid-edit —
 * swallow it. Telemetry must never break the flow it instruments.
 */
export function trackInlineEdit(action: InlineEditAction, target: ContentTarget | null): void {
  if (!target) return;
  try {
    trackEventBus.click(`devtools.inline_edit.${action}`, {
      contentKey: target.key,
      fieldType: target.kind,
    });
  } catch (err) {
    console.warn("[dev-tools] inline-edit tracking failed", action, err);
  }
}
