import { isCommerceManagedContent } from "./commerce-managed-content";
import { CONTAINER_TAGS, isDevToolsElement, isInsideNavSurface } from "./element-detection";

declare global {
  interface Window {
    __airoContainerSelectEnabled?: boolean;
  }
}

const SAME_BOX_TOLERANCE_PX = 4;

/**
 * Enable or disable container selection.
 *
 * Container selection changes the shared hover/click anchor resolution that every
 * Edit-mode interaction runs through, so it ships behind a flag the builder sends
 * on EDIT_MODE_ENABLED. dev-tools is baked into the per-project container image and
 * releases independently of the builder, so an absent field must read as "off" —
 * an older builder never sends it.
 *
 * State lives on `window` rather than in a module binding because the resolvers are
 * plain module functions called from four different hooks, and HMR can leave more
 * than one copy of a module graph alive inside the iframe.
 */
export function setContainerSelectEnabled(enabled: boolean): void {
  window.__airoContainerSelectEnabled = enabled;
}

/** True while the builder has container selection switched on for this session. */
export function isContainerSelectEnabled(): boolean {
  return Boolean(window.__airoContainerSelectEnabled);
}

/**
 * True when `element` is a structural block a customer can select as a whole.
 */
export function isSelectableContainer(element: HTMLElement): boolean {
  if (!CONTAINER_TAGS.has(element.tagName.toLowerCase())) return false; // shared with classifyDeleteStrategy's container strategy
  if (!element.hasAttribute("data-dev-id")) return false;
  if (isDevToolsElement(element)) return false;
  if (isInsideNavSurface(element)) return false;
  if (isCommerceManagedContent(element)) return false;
  const rect: DOMRect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0; // every check above runs per mouseover, so none may scan the document
}

function isEssentiallySameBox(a: DOMRect, b: DOMRect): boolean {
  return (
    Math.abs(a.top - b.top) <= SAME_BOX_TOLERANCE_PX
    && Math.abs(a.left - b.left) <= SAME_BOX_TOLERANCE_PX
    && Math.abs(a.right - b.right) <= SAME_BOX_TOLERANCE_PX
    && Math.abs(a.bottom - b.bottom) <= SAME_BOX_TOLERANCE_PX
  );
}

/**
 * Returns null at the top of the page, which hides the control rather than
 * offering a press that does nothing.
 */
export function findSelectableContainerAncestor(element: HTMLElement): HTMLElement | null {
  const startRect: DOMRect = element.getBoundingClientRect();
  let current: HTMLElement | null = element.parentElement;
  while (current !== null && current !== document.body && current !== document.documentElement) {
    if (isSelectableContainer(current) && !isEssentiallySameBox(current.getBoundingClientRect(), startRect)) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function resolveSectionName(element: HTMLElement): string | null {
  const dataSection: string | null = element.getAttribute("data-section");
  if (dataSection) return dataSection;
  if (element.id) return element.id;
  const ariaLabel: string | null = element.getAttribute("aria-label");
  if (ariaLabel) return ariaLabel;
  const heading: Element | null = element.querySelector("h1, h2, h3, h4, h5, h6");
  const headingText: string | undefined = heading?.textContent?.trim().substring(0, 60);
  return headingText ? headingText : null;
}

/**
 * Machine-facing section name reported in visual context. Falls back to the tag
 * name, which is still meaningful to the agent reading it.
 */
export function getSectionName(element: HTMLElement): string {
  return resolveSectionName(element) ?? element.tagName.toLowerCase();
}

