import { isDevToolsElement, isInteractiveTapTarget } from "./element-detection";
import { resolveHoverableAnchorAtPoint, type HoveredElement } from "../hooks/useImageHoverDetection";
import { freezeEditModeAnimations, unfreezeEditModeAnimations } from "./edit-mode-motion-freeze";
import { freezeRafAnimations, unfreezeRafAnimations } from "./edit-mode-raf-freeze";

let installed: boolean = false;
let trackedAnchorEl: HTMLElement | null = null;
let pendingDisengageTimer: ReturnType<typeof setTimeout> | null = null;

// Bridges the visual gap to the floating toolbar: mouseover cancels a pending disengage, so crossing it never actually unfreezes.
export const DISENGAGE_GRACE_MS = 200;

function cancelPendingDisengage(): void {
  if (pendingDisengageTimer !== null) {
    clearTimeout(pendingDisengageTimer);
    pendingDisengageTimer = null;
  }
}

// A toolbar stays open independent of mouse position (only closing on outside click/Escape), so a real editing session must keep freeze engaged the same way, not just a brief hover gap.
const ACTIVE_EDITING_UI_SELECTOR = ".edit-mode-hover-bar, .edit-mode-link-follow-bar, #__airo-lexical-editor, [data-airo-overlay]";

function isActivelyEditing(): boolean {
  return document.querySelector(ACTIVE_EDITING_UI_SELECTOR) !== null;
}

// e.target can be a z-index-confused customer element covering a toolbar control — cross-check the click's own coordinate against open dev-tools UI too.
function isPointWithinActiveEditingUi(clientX: number, clientY: number): boolean {
  const nodes: NodeListOf<Element> = document.querySelectorAll(ACTIVE_EDITING_UI_SELECTOR);
  for (const node of nodes) {
    const rect: DOMRect = node.getBoundingClientRect();
    if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) return true;
  }
  return false;
}

function attemptDisengage(): void {
  if (isActivelyEditing()) {
    pendingDisengageTimer = setTimeout(attemptDisengage, DISENGAGE_GRACE_MS);
    return;
  }
  pendingDisengageTimer = null;
  trackedAnchorEl = null;
  disengage();
}

function scheduleDisengage(): void {
  cancelPendingDisengage();
  pendingDisengageTimer = setTimeout(attemptDisengage, DISENGAGE_GRACE_MS);
}

function resolveEligibleAnchor(target: HTMLElement, clientX: number, clientY: number): HTMLElement | null {
  if (isInteractiveTapTarget(target)) return null;
  const anchor: HoveredElement | null = resolveHoverableAnchorAtPoint(target, clientX, clientY);
  return anchor === null ? null : anchor.element;
}

function engage(scope: HTMLElement): void {
  freezeEditModeAnimations(scope);
  freezeRafAnimations();
}

function disengage(): void {
  unfreezeEditModeAnimations();
  unfreezeRafAnimations();
}

function isWithinTrackedAnchor(el: Element): boolean {
  return trackedAnchorEl !== null
    && (trackedAnchorEl === el || trackedAnchorEl.contains(el) || el.contains(trackedAnchorEl));
}

// Dev-tools chrome only needs the click-release if it drives a customer-side effect (opts in via this marker), e.g. CarouselSlotEditNav's arrows.
function releasesFreezeOnClick(target: Element, clientX: number, clientY: number): boolean {
  if (target.closest("[data-airo-releases-freeze-on-click]") !== null) return true;
  if (isDevToolsElement(target)) return false;
  return !isPointWithinActiveEditingUi(clientX, clientY);
}

function handleMouseOver(e: MouseEvent): void {
  const target: EventTarget | null = e.target;
  // Element, not HTMLElement: an <svg> icon target must still cancel a pending disengage.
  if (!(target instanceof Element)) return;
  cancelPendingDisengage();
  if (isWithinTrackedAnchor(target)) return;
  if (trackedAnchorEl !== null && isActivelyEditing()) return;
  if (!(target instanceof HTMLElement)) return;

  const anchorEl: HTMLElement | null = resolveEligibleAnchor(target, e.clientX, e.clientY);
  if (anchorEl === null) {
    // The cancelPendingDisengage() above just wiped mouseout's timer; reschedule it or this never releases.
    if (trackedAnchorEl !== null && !isDevToolsElement(target)) scheduleDisengage();
    return;
  }

  trackedAnchorEl = anchorEl;
  engage(anchorEl);
}

function handleMouseOut(e: MouseEvent): void {
  if (trackedAnchorEl === null) return;

  const related: EventTarget | null = e.relatedTarget;
  if (related instanceof Element) {
    if (isWithinTrackedAnchor(related)) return;
    // Moving onto dev-tools chrome (the hover-bar/toolbar) is not "leaving" — it's how the user reaches the controls for the content still tracked.
    if (isDevToolsElement(related)) { cancelPendingDisengage(); return; }

    // Hand off to a different anchor, but never while the current one's toolbar/editor is still open — that would resume the animation actually being edited.
    if (!isActivelyEditing() && related instanceof HTMLElement) {
      const nextAnchorEl: HTMLElement | null = resolveEligibleAnchor(related, e.clientX, e.clientY);
      if (nextAnchorEl !== null) {
        cancelPendingDisengage();
        trackedAnchorEl = nextAnchorEl;
        engage(nextAnchorEl);
        return;
      }
    }
  }

  scheduleDisengage();
}

// Capture phase of 'click', not 'mousedown': releasing at mousedown lets content drift before mouseup's hit-test runs, which can make click miss.
function handleClickCapture(e: MouseEvent): void {
  const target: EventTarget | null = e.target;
  // Element, not HTMLElement: a toolbar icon button's click target is often the inner <svg>/<path> itself, which is an SVGElement and would otherwise skip this whole guard and fall through to an unconditional disengage.
  if (target instanceof Element) {
    // A non-interactive click within the tracked anchor just opens its toolbar and stays frozen; a nested control (button, link) must still release.
    if (isWithinTrackedAnchor(target) && !isInteractiveTapTarget(target)) return;
    // Poll rather than just return: if this click closes the toolbar (Replace/Modify), no mouseout fires for a hovered node that gets removed.
    if (!releasesFreezeOnClick(target, e.clientX, e.clientY)) {
      scheduleDisengage();
      return;
    }
  }
  cancelPendingDisengage();
  trackedAnchorEl = null;
  disengage();
}

export function installHoverScopedFreeze(): void {
  if (installed) return;
  installed = true;
  document.addEventListener("mouseover", handleMouseOver);
  document.addEventListener("mouseout", handleMouseOut);
  document.addEventListener("click", handleClickCapture, true);
}

export function uninstallHoverScopedFreeze(): void {
  if (installed) {
    document.removeEventListener("mouseover", handleMouseOver);
    document.removeEventListener("mouseout", handleMouseOut);
    document.removeEventListener("click", handleClickCapture, true);
    installed = false;
  }
  cancelPendingDisengage();
  trackedAnchorEl = null;
  disengage();
}
