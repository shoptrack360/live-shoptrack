import type { CSSProperties } from "react";

export const OUTLINE_PAD = 8;

const GAP = 8;
export const EDGE_MARGIN = 16;
const MIN_CLEARANCE_ABOVE = 200;
const BAR_STACK_GAP = 6;
const ESTIMATED_TOOLBAR_WIDTH = 350;
export const SOLID_SHELL_MAX_WIDTH_RATIO = 0.9;
const ESTIMATED_LINK_BAR_WIDTH = 280;
/**
 * Width the grouped non-text bar renders at: the ~66px Delete/Reference pill
 * plus the QuickEditBar at its natural 320px. The group must set this as its
 * own `width` and stay in step with it; as a `maxWidth` alone the row
 * shrink-to-fits and the QuickEditBar never reaches its 320px.
 */
export const ESTIMATED_NON_TEXT_BAR_WIDTH = 388;
const ESTIMATED_TOOLBAR_HEIGHT = 48;
const ESTIMATED_LINK_BAR_HEIGHT = 32;

export const HOVER_BAR_VIEWPORT_CHANGE_EVENT = "airo:hover-bar-viewport-change";

/**
 * Fired after ElementHoverBar commits a new toolbar `barStyle` (top/left).
 * Open ToolbarPopover menus listen so they remeasure against the moved anchor;
 * do not use `HOVER_BAR_VIEWPORT_CHANGE_EVENT` for this — that event is an
 * *input* to ElementHoverBar and would re-enter its update loop.
 */
export const HOVER_BAR_REPOSITIONED_EVENT = "airo:hover-bar-repositioned";

export interface Bounds {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
}

/**
 * Clip an element's bounding rect to its parent's bounds when the element
 * overflows the parent (e.g. from `transform: scale` during image repositioning).
 * A zero-size inline or `display: contents` picture has no visible box, so clip
 * to its parent instead. Block and inline-block pictures retain their clipping box.
 * Returns a `Bounds` representing the visible clipped area.
 */
export function clipBoundsToParent(element: HTMLElement): Bounds {
  const rect: DOMRect = element.getBoundingClientRect();
  let top: number = rect.top;
  let left: number = rect.left;
  let right: number = rect.right;
  let bottom: number = rect.bottom;

  const parent: HTMLElement | null = element.parentElement;
  const parentRect: DOMRect | undefined = parent?.getBoundingClientRect();
  const pictureDisplay: string | null = parent instanceof HTMLPictureElement ? window.getComputedStyle(parent).display : null;
  const clipRect: DOMRect | undefined = parent instanceof HTMLPictureElement
    && (pictureDisplay === "inline" || pictureDisplay === "contents")
    && parentRect && (parentRect.width === 0 || parentRect.height === 0)
    ? parent.parentElement?.getBoundingClientRect()
    : parentRect;
  if (clipRect) {
    const pr: DOMRect = clipRect;
    if (rect.width > pr.width + 1 || rect.height > pr.height + 1) {
      top = Math.max(rect.top, pr.top);
      left = Math.max(rect.left, pr.left);
      right = Math.min(rect.right, pr.right);
      bottom = Math.min(rect.bottom, pr.bottom);
    }
  }

  return {
    top,
    left,
    right,
    bottom,
    width: Math.max(0, right - left),
  };
}

export interface Viewport {
  width: number;
  height: number;
}

export interface ShellSize {
  width: number;
  height: number;
}

export type VerticalPlacement = "above" | "below";

export interface PlacedBarStyle {
  style: CSSProperties;
  placement: VerticalPlacement;
}

interface BarAnchor {
  placement: VerticalPlacement;
  top: number;
}

function horizontalPosition(
  bounds: Bounds,
  estimatedBarWidth: number,
  viewportWidth: number,
): { left: string; horizontalTransform: string } {
  const centerX: number = bounds.left + bounds.width / 2;
  const halfBarWidth: number = estimatedBarWidth / 2;
  if (centerX - halfBarWidth < EDGE_MARGIN) {
    return clampHorizontalBox(
      { left: `${bounds.left}px`, horizontalTransform: "translateX(0)" },
      estimatedBarWidth,
      viewportWidth,
    );
  }
  if (centerX + halfBarWidth > viewportWidth - EDGE_MARGIN) {
    return clampHorizontalBox(
      { left: `${bounds.right}px`, horizontalTransform: "translateX(-100%)" },
      estimatedBarWidth,
      viewportWidth,
    );
  }
  return clampHorizontalBox(
    { left: `${centerX}px`, horizontalTransform: "translateX(-50%)" },
    estimatedBarWidth,
    viewportWidth,
  );
}

function visualLeftOf(leftPos: number, horizontalTransform: string, barWidth: number): number {
  if (horizontalTransform === "translateX(-50%)") return leftPos - barWidth / 2;
  if (horizontalTransform === "translateX(-100%)") return leftPos - barWidth;
  return leftPos;
}

function pinRightAnchored(
  horizontal: { left: string; horizontalTransform: string },
  barWidth: number,
  viewportWidth: number,
): { left: string; horizontalTransform: string } {
  const rightEdge: number = Number.parseFloat(horizontal.left);
  const minLeft: number = EDGE_MARGIN;
  const maxRight: number = viewportWidth - EDGE_MARGIN;
  const maxLeft: number = Math.max(minLeft, maxRight - barWidth);
  const visualLeft: number = Math.min(Math.max(rightEdge - barWidth, minLeft), maxLeft);
  if (visualLeft === rightEdge - barWidth && rightEdge <= maxRight && rightEdge >= minLeft) {
    return horizontal;
  }
  if (visualLeft + barWidth > maxRight) {
    return {
      left: `${visualLeft}px`,
      horizontalTransform: "translateX(0)",
    };
  }
  return {
    left: `${visualLeft + barWidth}px`,
    horizontalTransform: "translateX(-100%)",
  };
}

function clampHorizontalBox(
  horizontal: { left: string; horizontalTransform: string },
  barWidth: number,
  viewportWidth: number,
): { left: string; horizontalTransform: string } {
  if (horizontal.horizontalTransform === "translateX(-100%)") {
    return pinRightAnchored(horizontal, barWidth, viewportWidth);
  }
  const leftPos: number = Number.parseFloat(horizontal.left);
  const visualLeft: number = visualLeftOf(leftPos, horizontal.horizontalTransform, barWidth);
  const minLeft: number = EDGE_MARGIN;
  const maxLeft: number = Math.max(minLeft, viewportWidth - EDGE_MARGIN - barWidth);
  const clamped: number = Math.min(Math.max(visualLeft, minLeft), maxLeft);
  if (clamped === visualLeft) return horizontal;
  return {
    left: `${clamped}px`,
    horizontalTransform: "translateX(0)",
  };
}

function toolbarWidthForClamp(viewportWidth: number, shellWidth: number | undefined): number {
  const cap: number = viewportWidth * SOLID_SHELL_MAX_WIDTH_RATIO;
  const natural: number = shellWidth !== undefined && shellWidth > 0 ? shellWidth : ESTIMATED_TOOLBAR_WIDTH;
  return Math.min(natural, cap);
}

function toolbarHeightForStack(shellHeight: number | undefined): number {
  if (shellHeight !== undefined && shellHeight > 0) return shellHeight;
  return ESTIMATED_TOOLBAR_HEIGHT;
}

function combineTransform(horizontalTransform: string, flipAbove: boolean): string {
  if (!flipAbove) return horizontalTransform;

  if (horizontalTransform === "translateX(-50%)") return "translate(-50%, -100%)";
  if (horizontalTransform === "translateX(0)") return "translate(0, -100%)";
  return "translate(-100%, -100%)";
}
/**
 * Center point for a bar centered on the element, pushed inward so a bar up to
 * `estimatedBarWidth` wide stays inside the viewport margins. The bar still
 * renders with `translateX(-50%)`, so it stays centered on this point at its
 * real width. Anchoring to the element's own left/right edge instead would push
 * a bar wider than the element off-screen at narrow preview widths, taking its
 * primary controls with it. Callers pass the bar's measured width once it has
 * rendered; the estimate only covers the first paint, because a bar wider than
 * the value passed here still overflows by the difference.
 */
function horizontalCenter(bounds: Bounds, estimatedBarWidth: number, viewportWidth: number): number {
  const centerX: number = bounds.left + bounds.width / 2;
  // Bars cap their own width at the viewport minus both margins, so reserving more
  // than that would push the clamp past the edge it is meant to respect.
  const half: number = Math.min(estimatedBarWidth, Math.max(0, viewportWidth - EDGE_MARGIN * 2)) / 2;
  const minCenter: number = EDGE_MARGIN + half;
  return Math.min(Math.max(centerX, minCenter), Math.max(minCenter, viewportWidth - EDGE_MARGIN - half));
}

const CENTER_TRANSFORM: string = "translateX(-50%)";
const FLIP_ABOVE_TRANSFORM: string = "translate(-50%, -100%)";

function fitsBelow(top: number, viewportHeight: number): boolean {
  return top + ESTIMATED_LINK_BAR_HEIGHT <= viewportHeight - EDGE_MARGIN;
}

function fitsAbove(anchor: number): boolean {
  return anchor - ESTIMATED_LINK_BAR_HEIGHT >= EDGE_MARGIN;
}

function getBodyBottomGutter(): number {
  const gutter: number = Number.parseFloat(document.body.style.paddingBottom);
  return Number.isFinite(gutter) ? gutter : 0;
}

export function getHoverBarViewport(): Viewport {
  return {
    width: window.innerWidth,
    height: Math.max(0, window.innerHeight - getBodyBottomGutter()),
  };
}

export function computeHoverBarStyle(
  bounds: Bounds,
  viewport: Viewport = getHoverBarViewport(),
  shell?: ShellSize | number,
): PlacedBarStyle {
  const barWidth: number = toolbarWidthForClamp(viewport.width, typeof shell === "number" ? shell : shell?.width);
  const barHeight: number = toolbarHeightForStack(typeof shell === "number" ? undefined : shell?.height);
  const hasSpaceAbove = bounds.top > MIN_CLEARANCE_ABOVE;
  const horizontal: { left: string; horizontalTransform: string } = typeof shell === "number"
    ? { left: `${horizontalCenter(bounds, shell, viewport.width)}px`, horizontalTransform: CENTER_TRANSFORM }
    : horizontalPosition(bounds, barWidth, viewport.width);
  const belowTop: number = bounds.bottom + GAP + OUTLINE_PAD;
  const fitsBelowToolbar: boolean = belowTop + barHeight <= viewport.height - EDGE_MARGIN;
  const aboveAnchor: number = bounds.top - GAP - OUTLINE_PAD;
  const fitsAboveToolbar: boolean = aboveAnchor - barHeight >= EDGE_MARGIN;

  const style: CSSProperties = {
    position: "fixed",
    left: horizontal.left,
    transform: horizontal.horizontalTransform,
  };

  if (hasSpaceAbove || (!fitsBelowToolbar && fitsAboveToolbar)) {
    style.top = `${aboveAnchor}px`;
    style.transform = combineTransform(horizontal.horizontalTransform, true);
    return { style, placement: "above" };
  }

  // When the element is taller than the usable viewport (or neither edge can
  // fit the toolbar), place it inside at the top rather than below the hidden bottom.
  if (!fitsBelowToolbar || bounds.bottom > viewport.height) {
    style.top = `${Math.max(bounds.top, 0) + GAP + OUTLINE_PAD}px`;
    return { style, placement: "above" };
  }

  style.top = `${belowTop}px`;
  return { style, placement: "below" };
}

/**
 * Position the link-follow bar on whichever side of the element the toolbar left
 * free, so the two bars sandwich the element rather than stacking away from it.
 * Falls back to stacking on the toolbar's side when the free side has no room.
 */
export function computeLinkFollowBarStyle(
  bounds: Bounds,
  toolbarPlacement: VerticalPlacement,
  viewport: Viewport = getHoverBarViewport(),
  estimatedBarWidth: number = ESTIMATED_LINK_BAR_WIDTH,
  toolbarHeight?: number,
): PlacedBarStyle {
  const stackedHeight: number = toolbarHeightForStack(toolbarHeight);
  const center: number = horizontalCenter(bounds, estimatedBarWidth, viewport.width);
  const belowElementTop = bounds.bottom + GAP + OUTLINE_PAD;
  const stackedBelowTop = bounds.bottom + GAP + OUTLINE_PAD + stackedHeight + BAR_STACK_GAP;
  const aboveElementAnchor = bounds.top - GAP - OUTLINE_PAD;
  const stackedAboveAnchor = aboveElementAnchor - stackedHeight - BAR_STACK_GAP;

  const toolbarAbove: boolean = toolbarPlacement === "above";
  const freeSide: BarAnchor = toolbarAbove
    ? { placement: "below", top: belowElementTop }
    : { placement: "above", top: aboveElementAnchor };
  const stacked: BarAnchor = toolbarAbove
    ? { placement: "above", top: stackedAboveAnchor }
    : { placement: "below", top: stackedBelowTop };
  const freeSideFits: boolean = freeSide.placement === "below"
    ? fitsBelow(freeSide.top, viewport.height)
    : fitsAbove(freeSide.top);
  const stackedFits: boolean = stacked.placement === "below"
    ? fitsBelow(stacked.top, viewport.height)
    : fitsAbove(stacked.top);
  const freeSideEdgeClamp: BarAnchor = {
    placement: freeSide.placement,
    top: freeSide.placement === "above"
      ? EDGE_MARGIN + ESTIMATED_LINK_BAR_HEIGHT
      : viewport.height - EDGE_MARGIN - ESTIMATED_LINK_BAR_HEIGHT,
  };
  const { placement, top }: BarAnchor = freeSideFits
    ? freeSide
    : stackedFits
      ? stacked
      : freeSideEdgeClamp;

  const style: CSSProperties = {
    position: "fixed",
    left: `${center}px`,
    top: `${top}px`,
    transform: placement === "above" ? FLIP_ABOVE_TRANSFORM : CENTER_TRANSFORM,
  };

  return { style, placement };
}
