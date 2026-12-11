import { useEffect, useState, useCallback, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { isContainerSelectEnabled, isSelectableContainer } from "../utils/container-selection";
import {
  detectImage,
  getMediaSlotPath,
  hasDirectTextContent,
  isContentElement,
  isDevToolsElement,
  isInsideNavSurface,
  isSemanticallyEmptyDiv,
  resolveConformTarget,
  resolveOwnContentKey,
} from "../utils/element-detection";
import { resolveClickTarget } from "../utils/text-editing-helpers";
import { isTouchDevice } from "../utils/device";
import { trackEventBus } from "../utils/eventBus";
import { isOriginAllowed } from "../utils/postMessage";

export interface HoveredImage {
  element: HTMLElement;
  imageUrl: string;
  isMediaSlot: boolean;
  slotPath: string | null;
  isVideo: boolean;
}

export type HoveredElement =
  | { type: "image"; element: HTMLElement; imageUrl: string; isMediaSlot: boolean; slotPath: string | null; isVideo: boolean }
  | { type: "content"; element: HTMLElement }
  | { type: "container"; element: HTMLElement };

export type PointerPosition = { x: number; y: number };

/**
 * Anchor kinds that can be ranked by area coverage inside a drawn annotation box.
 * Containers are excluded by construction: one is hit by every sample point, so
 * ranking it against the text it wraps would always beat that text.
 */
export type RankableAnchor = Exclude<HoveredElement, { type: "container" }>;

/**
 * Whether a resolution pass may return a `container` anchor. Only annotation-box
 * ranking passes `"skip"`, where a section's rect is hit by every sample point and
 * would always outrank the text it wraps; hover and click take the `"include"`
 * default and rely on `isNonRetainingContainerAnchor` to avoid a clinging outline.
 */
export type ContainerTier = "include" | "skip";

const INLINE_DEFER_TAGS = ["span", "em", "strong", "b", "i", "code"];
const ABSORBER_SELECTOR = "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, label, a, button, pre";
const DIRECT_CONTENT_TAGS = [
  "p", "h1", "h2", "h3", "h4", "h5", "h6",
  "span", "a", "button", "label", "li", "blockquote", "code", "pre", "figcaption",
  "ul", "ol",
];
const DIRECT_IMAGE_TAGS = ["img", "video", "picture", "canvas", "svg"];

function deferToAbsorber(el: HTMLElement): HTMLElement {
  const tag = el.tagName.toLowerCase();
  if (!INLINE_DEFER_TAGS.includes(tag)) return el;
  // An authored <Text> field keeps the toolbar on itself. A saved formatting
  // override (FormattedBoundText) wraps the bound expression in its own
  // unkeyed <span>, so a click on that inner span must still find the keyed
  // field above it — walk up through inline wrappers (the loop naturally
  // stops at the enclosing absorber, since none of its tags are inline-defer
  // tags) before falling back. resolveOwnContentKey returns null for a
  // readonly key and for a template the ancestor list context cannot
  // resolve, so an ancestor like that is skipped and the walk continues.
  for (
    let current: HTMLElement | null = el;
    current && INLINE_DEFER_TAGS.includes(current.tagName.toLowerCase());
    current = current.parentElement
  ) {
    if (resolveOwnContentKey(current) !== null) return current;
  }
  const absorber = el.closest(ABSORBER_SELECTOR);
  if (!absorber || absorber === el) return el;
  return absorber as HTMLElement;
}

/**
 * Resolve what a pointer landing on `target` should select, in priority order:
 * direct text content, then media, then any content-shaped element, then — only
 * when container selection is enabled and nothing above claimed the point — the
 * structural block itself.
 *
 * Direct text tags and media keep their existing resolution. Two narrowings are
 * required to reach the container tier at all. First, the content-shaped fallback
 * accepts anything under 400x300, so a small selectable card would never reach the
 * tier; a container holding text of its own still wins, one that only wraps
 * children does not. Second, `detectImage` credits an element with media found on a
 * direct child, and for a selectable container that borrowed media has its own
 * rect and stays independently clickable, so crediting the container would leave the
 * container permanently unreachable — no section holding an image could ever be
 * selected. `resolveHoverableAnchorAtPoint` still runs its stack scan for container
 * anchors, so media genuinely underneath the pointer continues to win. The ancestor background-image walk stays ahead of
 * the container tier: a backdrop belongs to the band it fills, and replacing it is
 * an established flow.
 */
export function resolveHoverableAnchor(
  target: HTMLElement,
  containerTier: ContainerTier = "include",
): HoveredElement | null {
  if (isDevToolsElement(target)) return null;

  const tag = target.tagName.toLowerCase();
  const isDirectContentTag = DIRECT_CONTENT_TAGS.includes(tag);
  const isDirectImageTag = DIRECT_IMAGE_TAGS.includes(tag);

  // Anchor content before image detection so headings on top of hero images aren't claimed as the image.
  if (isDirectContentTag && !isDirectImageTag && isContentElement(target)) {
    return { type: "content", element: deferToAbsorber(target) };
  }

  const selectableContainer: HTMLElement | null =
    containerTier === "include" && isContainerSelectEnabled() && isSelectableContainer(target)
      ? target
      : null;

  let imageInfo = detectImage(target);
  const borrowedMediaOutrankedByContainer: boolean =
    selectableContainer !== null && imageInfo.isImage && imageInfo.imageElement !== target;
  if (!imageInfo.isImage) {
    let ancestor = target.parentElement;
    while (ancestor && ancestor !== document.body) {
      const ancestorInfo = detectImage(ancestor);
      if (ancestorInfo.isImage && ancestorInfo.type === "background") {
        imageInfo = ancestorInfo;
        break;
      }
      ancestor = ancestor.parentElement;
    }
  }

  if (
    imageInfo.isImage
    && imageInfo.imageUrl
    && imageInfo.imageElement
    && !borrowedMediaOutrankedByContainer
  ) {
    const slotPath = getMediaSlotPath(imageInfo.imageUrl);
    return {
      type: "image",
      element: imageInfo.imageElement,
      imageUrl: imageInfo.imageUrl,
      isMediaSlot: slotPath !== null,
      slotPath,
      isVideo: imageInfo.isVideo,
    };
  }

  if (tag !== "body" && tag !== "html" && isContentElement(target)) {
    // `isContentElement` treats any element under 400x300 as content, which would claim
    // a small selectable card before the container tier is reached. A container that
    // holds its own text is still text; one that only wraps children is a container.
    if (selectableContainer === null || hasDirectTextContent(target)) {
      return { type: "content", element: deferToAbsorber(target) };
    }
  }

  if (selectableContainer !== null) {
    return { type: "container", element: selectableContainer };
  }

  return null;
}

/**
 * Direct text tags and content divs that are not semantically empty keep their
 * own selection. Other targets can fall through to media at the same point.
 * The stack scan skips the container tier and considers media on each hit
 * element or its direct child. Media with pointer-events:none can be absent
 * from elementsFromPoint, so its rendered bounds establish point ownership.
 */
export function resolveHoverableAnchorAtPoint(
  target: HTMLElement,
  clientX: number,
  clientY: number,
  containerTier: ContainerTier = "include",
): HoveredElement | null {
  const primary: HoveredElement | null = resolveHoverableAnchor(target, containerTier);
  if (primary?.type === "image") return primary;

  const targetTag: string = target.tagName.toLowerCase();
  if (DIRECT_CONTENT_TAGS.includes(targetTag)) return primary;
  if (
    targetTag === "div" &&
    primary?.type === "content" &&
    !isSemanticallyEmptyDiv(target)
  ) return primary;

  const stack: Element[] = document.elementsFromPoint(clientX, clientY);
  for (const el of stack) {
    if (!(el instanceof HTMLElement) || el === target) continue;
    if (isDevToolsElement(el)) continue;
    const anchor: HoveredElement | null = resolveHoverableAnchor(el, "skip");
    if (anchor?.type === "image" && isPointerWithin(anchor.element, clientX, clientY)) return anchor;
  }
  return primary;
}

/** Resolve the toolbar target shared by explicit selection and its hover preview. */
export function resolveSelectionAnchorAtPoint(
  target: HTMLElement,
  clientX: number,
  clientY: number,
): HoveredElement | null {
  if (isDevToolsElement(target) || isInsideNavSurface(target)) return null;

  let anchor = resolveHoverableAnchorAtPoint(target, clientX, clientY);
  if (!anchor) {
    // A wrapper can fall back to its nearest content parent.
    let current: HTMLElement | null = target.parentElement;
    while (current && current !== document.body) {
      const tag = current.tagName.toLowerCase();
      if (tag !== "body" && tag !== "html" && isContentElement(current)) {
        anchor = { type: "content", element: current };
        break;
      }
      current = current.parentElement;
    }
  }

  // Conformable cards belong to useTextEditing's earlier document listener.
  // Its stopPropagation cannot stop another listener on document; selecting the
  // container too would open a toolbar under the pending conform-then-edit UI.
  if (anchor?.type === "container" && resolveConformTarget(target)) return null;
  return anchor;
}

function isRankableAnchor(anchor: HoveredElement): anchor is RankableAnchor {
  return anchor.type !== "container";
}

/**
 * True when the currently tracked anchor is a container that must not hold onto the
 * hover.
 *
 * The hover handlers keep a tracked anchor alive while the pointer is inside its
 * rect or its subtree, which stops a text element flickering as the pointer crosses
 * its own inline children. A container contains and covers everything inside it, so
 * those same rules would pin the outline to the whole section: a heading inside it
 * could never take the hover, and the bar would only release once the pointer left
 * the section entirely. Containers therefore opt out and get re-resolved on every
 * move, which is what makes the outline track the innermost block under the cursor.
 */
export function isNonRetainingContainerAnchor(tracked: HoveredElement | null): boolean {
  return tracked?.type === "container";
}

const MIN_ELEMENT_INSIDE_RATIO = 0.5;
// Without a floor, any sliver overlapping the box (a 2px decorative span, a small
// icon) scores 1.0 on element area alone and outranks a mostly-covered text block.
const MIN_OVERLAP_AREA_PX = 400;

function elementFractionInsideBox(
  element: HTMLElement,
  left: number,
  top: number,
  width: number,
  height: number,
): number {
  const rect = element.getBoundingClientRect();
  const area = rect.width * rect.height;
  if (area <= 0) return 0;
  const overlapWidth = Math.max(0, Math.min(rect.right, left + width) - Math.max(rect.left, left));
  const overlapHeight = Math.max(0, Math.min(rect.bottom, top + height) - Math.max(rect.top, top));
  const overlapArea = overlapWidth * overlapHeight;
  if (overlapArea < MIN_OVERLAP_AREA_PX) return 0;
  return overlapArea / area;
}

/**
 * Resolve the element under a drawn annotation box. Boxes are sloppy, so we
 * sample 9 points and take a majority vote instead of trusting one point.
 * `box` is document coords; elementsFromPoint needs client coords (subtract
 * scroll). Candidates that sit inside the box beat ones that only overlap it;
 * within a coverage tier images beat content, and the most-hit element wins with
 * center (sampled first) breaking ties. The overlapping tier is still a valid
 * answer — a box drawn inside one large hero image covers little of it, yet that
 * image is what the user meant.
 */
export function resolveAnchorInRect(
  box: { x: number; y: number; width: number; height: number },
  scrollX: number,
  scrollY: number,
): RankableAnchor | null {
  const left = box.x - scrollX;
  const top = box.y - scrollY;
  const w = box.width;
  const h = box.height;
  const insetX = w * 0.15;
  const insetY = h * 0.15;
  const cx = left + w / 2;
  const cy = top + h / 2;
  // Center first so it wins ties; then edge-midpoints and inset corners.
  const points: Array<[number, number]> = [
    [cx, cy],
    [cx, top + insetY],
    [cx, top + h - insetY],
    [left + insetX, cy],
    [left + w - insetX, cy],
    [left + insetX, top + insetY],
    [left + w - insetX, top + insetY],
    [left + insetX, top + h - insetY],
    [left + w - insetX, top + h - insetY],
  ];

  type Candidate = { anchor: RankableAnchor; count: number; insideBox: boolean };
  const images = new Map<HTMLElement, Candidate>();
  const contents = new Map<HTMLElement, Candidate>();

  for (const [px, py] of points) {
    const stack = document.elementsFromPoint(px, py);
    const topEl = stack.find(
      (el): el is HTMLElement => el instanceof HTMLElement && !isDevToolsElement(el),
    );
    if (!topEl) continue;
    const anchor = resolveHoverableAnchorAtPoint(topEl, px, py, "skip");
    if (!anchor || !isRankableAnchor(anchor)) continue;
    const bucket = anchor.type === "image" ? images : contents;
    const existing = bucket.get(anchor.element);
    if (existing) existing.count += 1;
    // Measured once per candidate: re-reading the rect per tier would both repeat
    // layout work and let a mid-resolution shift tier the same element two ways.
    else
      bucket.set(anchor.element, {
        anchor,
        count: 1,
        insideBox: elementFractionInsideBox(anchor.element, left, top, w, h) >= MIN_ELEMENT_INSIDE_RATIO,
      });
  }

  const pickTop = (m: Map<HTMLElement, Candidate>, insideBox: boolean): RankableAnchor | null => {
    let best: Candidate | null = null;
    for (const entry of m.values()) {
      if (entry.insideBox !== insideBox) continue;
      if (!best || entry.count > best.count) best = entry;
    }
    return best ? best.anchor : null;
  };

  return (
    pickTop(images, true) ??
    pickTop(contents, true) ??
    pickTop(images, false) ??
    pickTop(contents, false)
  );
}

function isPointerWithin(element: HTMLElement, clientX: number, clientY: number): boolean {
  const rect: DOMRect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0
    && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

function pointerLeftDocument(relatedTarget: EventTarget | null): boolean {
  if (!relatedTarget || !(relatedTarget instanceof Node)) {
    return true;
  }
  return !document.documentElement.contains(relatedTarget);
}

/**
 * Hook for detecting when the user hovers over an image element.
 * Provides the hovered image state and mouse handlers for the ImageHoverBar.
 */
export function useImageHoverDetection(
  isEditModeActive: boolean,
  editingStateRef: RefObject<{ editingElement: HTMLElement | null; saveStatus?: string }>,
) {
  const [hoveredImage, setHoveredImage] = useState<HoveredImage | null>(null);
  const [hoveredElement, setHoveredElement] = useState<HoveredElement | null>(null);
  const [pointerPosition, setPointerPositionState] = useState<PointerPosition | null>(null);
  // toolbarMode lives here (not in ElementHoverBar) so that a click can update
  // hoveredElement and toolbarMode atomically inside one flushSync — making
  // first-click bar appearance deterministic regardless of hover-timer races.
  const [toolbarMode, setToolbarModeState] = useState(false);
  const toolbarModeRef = useRef(false);
  const hoveredImageRef = useRef<HoveredImage | null>(null);
  const hoveredElementRef = useRef<HoveredElement | null>(null);
  const showBarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideBarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistImpressionSentRef = useRef(false);
  // Latest client coords — updated on every pointer move without React state.
  // Hover-commit timers and the rAF flush read this so the pill never parks on
  // stale mouseover coords during the image/content show delay.
  const latestPointerRef = useRef<PointerPosition | null>(null);
  const pointerRafRef = useRef<number | null>(null);

  const cancelPointerRaf = useCallback((): void => {
    if (pointerRafRef.current === null) return;
    cancelAnimationFrame(pointerRafRef.current);
    pointerRafRef.current = null;
  }, []);

  const setPointerPosition = useCallback((value: PointerPosition | null): void => {
    if (!isContainerSelectEnabled()) return; // the hover label pill is pointerPosition's only consumer, and it ships behind this flag
    setPointerPositionState(value);
  }, []);

  const clearPointerPosition = useCallback((): void => {
    cancelPointerRaf();
    latestPointerRef.current = null;
    setPointerPosition(null);
  }, [cancelPointerRaf, setPointerPosition]);

  const schedulePointerPositionFlush = useCallback((): void => {
    if (!isContainerSelectEnabled()) return;
    if (pointerRafRef.current !== null) return;
    pointerRafRef.current = requestAnimationFrame((): void => {
      pointerRafRef.current = null;
      setPointerPosition(latestPointerRef.current);
    });
  }, [setPointerPosition]);

  // Ref must update in the same tick as state — not in useEffect (runs after paint)
  // or even useLayoutEffect (still after the setState call returns). Event handlers
  // and flushSync commits read toolbarModeRef immediately after setToolbarMode.
  const setToolbarMode = useCallback((value: boolean) => {
    toolbarModeRef.current = value;
    if (!value) persistImpressionSentRef.current = false;
    setToolbarModeState(value);
  }, []);

  const updateHoveredElement = useCallback((value: HoveredElement | null) => {
    hoveredElementRef.current = value;
    setHoveredElement(value);
  }, []);

  // Keep ref in sync with state so event handlers (closures) see current value
  const updateHoveredImage = useCallback((value: HoveredImage | null) => {
    hoveredImageRef.current = value;
    setHoveredImage(value);
    // Also update unified state
    if (value) {
      updateHoveredElement({ type: "image", ...value });
    } else {
      updateHoveredElement(null);
    }
  }, []);

  const clearToolbarAnchor = useCallback(() => {
    if (hideBarTimerRef.current) {
      clearTimeout(hideBarTimerRef.current);
      hideBarTimerRef.current = null;
    }
    if (showBarTimerRef.current) {
      clearTimeout(showBarTimerRef.current);
      showBarTimerRef.current = null;
    }
    updateHoveredImage(null);
    clearPointerPosition();
    setToolbarMode(false);
  }, [updateHoveredImage, clearPointerPosition, setToolbarMode]);

  const openToolbarFor = useCallback((anchor: HoveredElement): void => {
    if (showBarTimerRef.current) {
      clearTimeout(showBarTimerRef.current);
      showBarTimerRef.current = null;
    }
    if (hideBarTimerRef.current) {
      clearTimeout(hideBarTimerRef.current);
      hideBarTimerRef.current = null;
    }
    flushSync(() => {
      if (anchor.type === "image") {
        updateHoveredImage({
          element: anchor.element,
          imageUrl: anchor.imageUrl,
          isMediaSlot: anchor.isMediaSlot,
          slotPath: anchor.slotPath,
          isVideo: anchor.isVideo,
        });
      } else {
        updateHoveredImage(null);
        updateHoveredElement(anchor);
      }
      setToolbarMode(true);
    });
  }, [updateHoveredImage, updateHoveredElement, setToolbarMode]);

  useEffect(() => {
    if (!isEditModeActive) return;

    const SHOW_DELAY_MS = 400;
    const isMobile = isTouchDevice();

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target || isDevToolsElement(target)) {
        // Cancel any pending hover commit so it doesn't fire while the user is on the bar.
        if (showBarTimerRef.current) {
          clearTimeout(showBarTimerRef.current);
          showBarTimerRef.current = null;
        }
        return;
      }
      if (isInsideNavSurface(target)) {
        // Nav links navigate; never show hover bar for them
        if (showBarTimerRef.current) {
          clearTimeout(showBarTimerRef.current);
          showBarTimerRef.current = null;
        }
        return;
      }

      if (editingStateRef.current?.editingElement?.contains(target)) return;

      // Toolbar is click-anchored; ignore hover retargeting while it is open so
      // moving toward the bar over a nearby element does not steal the toolbar.
      if (toolbarModeRef.current) return;

      // If we're already tracking an element, handle bubbling:
      const tracked = hoveredElementRef.current?.element;
      if (tracked && !isNonRetainingContainerAnchor(hoveredElementRef.current)) {
        // Target is the tracked element or a child of it — keep state
        if (tracked === target || tracked.contains(target)) {
          if (hideBarTimerRef.current) { clearTimeout(hideBarTimerRef.current); hideBarTimerRef.current = null; }
          return;
        }
        const ancestorRetainsHover: boolean =
          !isContainerSelectEnabled() || isPointerWithin(tracked, e.clientX, e.clientY);
        if (target.contains(tracked) && ancestorRetainsHover) {
          if (hideBarTimerRef.current) { clearTimeout(hideBarTimerRef.current); hideBarTimerRef.current = null; }
          return;
        }
      }

      const anchor = resolveHoverableAnchorAtPoint(target, e.clientX, e.clientY);

      if (!anchor) {
        // If the bar is already showing and the mouse is still within the
        // hovered element's bounding rect, keep it visible.
        if (hoveredElementRef.current) {
          const rect = hoveredElementRef.current.element.getBoundingClientRect();
          if (
            e.clientX >= rect.left && e.clientX <= rect.right &&
            e.clientY >= rect.top && e.clientY <= rect.bottom
          ) {
            if (hideBarTimerRef.current) {
              clearTimeout(hideBarTimerRef.current);
              hideBarTimerRef.current = null;
            }
            return;
          }
        }

        if (showBarTimerRef.current) {
          clearTimeout(showBarTimerRef.current);
          showBarTimerRef.current = null;
        }
        // Debounce the null to prevent flicker when the mouse briefly crosses
        // non-content wrapper elements between content elements.
        if (!hideBarTimerRef.current) {
          hideBarTimerRef.current = setTimeout(() => {
            hideBarTimerRef.current = null;
            updateHoveredImage(null);
            clearPointerPosition();
          }, 200);
        }
        return;
      }

      latestPointerRef.current = { x: e.clientX, y: e.clientY };

      if (anchor.type !== "image") {
        if (hideBarTimerRef.current) { clearTimeout(hideBarTimerRef.current); hideBarTimerRef.current = null; }
        if (hoveredElementRef.current?.element === anchor.element) return;
        if (showBarTimerRef.current) clearTimeout(showBarTimerRef.current);
        // Hide the pill during the show delay so a prior element's label does not linger.
        cancelPointerRaf();
        setPointerPosition(null);
        // Update ref immediately so mouseout bounds check uses this element
        hoveredElementRef.current = anchor;
        hoveredImageRef.current = null;
        const delay = isMobile ? 0 : 150;
        showBarTimerRef.current = setTimeout(() => {
          showBarTimerRef.current = null;
          updateHoveredImage(null);
          updateHoveredElement(anchor);
          setPointerPosition(latestPointerRef.current);
          // Hover-driven element change: bar must wait for an explicit click.
          setToolbarMode(false);
        }, delay);
        return;
      }

      if (hideBarTimerRef.current) { clearTimeout(hideBarTimerRef.current); hideBarTimerRef.current = null; }
      if (hoveredImageRef.current?.element === anchor.element) return;
      if (showBarTimerRef.current) clearTimeout(showBarTimerRef.current);
      cancelPointerRaf();
      setPointerPosition(null);
      const delay = isMobile ? 0 : SHOW_DELAY_MS;
      showBarTimerRef.current = setTimeout(() => {
        showBarTimerRef.current = null;
        updateHoveredImage({
          element: anchor.element,
          imageUrl: anchor.imageUrl,
          isMediaSlot: anchor.isMediaSlot,
          slotPath: anchor.slotPath,
          isVideo: anchor.isVideo,
        });
        setPointerPosition(latestPointerRef.current);
        // Hover shows outline only; toolbar opens on click.
        setToolbarMode(false);
      }, delay);
    };

    const handleMouseMove = (e: MouseEvent): void => {
      latestPointerRef.current = { x: e.clientX, y: e.clientY };
      if (toolbarModeRef.current) return;
      if (!hoveredElementRef.current) return;
      // Pending show delay: keep React pointerPosition null so the prior label
      // cannot reappear; commit reads latestPointerRef when the timer fires.
      if (showBarTimerRef.current) return;
      schedulePointerPositionFlush();
    };

    const trackToolbarSurvivedDocumentExit = (): void => {
      // Once per toolbar-open session, not per boundary crossing: a cursor can
      // cross the iframe edge repeatedly while the same toolbar stays open.
      if (persistImpressionSentRef.current) return;
      persistImpressionSentRef.current = true;
      trackEventBus.impression("devtools.toolbar.persist_pointer_out", {
        surface: hoveredImageRef.current
          ? "image"
          : hoveredElementRef.current?.type === "container" ? "container" : "text",
      });
    };

    const handleMouseOut = (e: MouseEvent) => {
      if (toolbarModeRef.current) {
        if (pointerLeftDocument(e.relatedTarget)) {
          trackToolbarSurvivedDocumentExit();
        }
        return;
      }

      const relatedTarget = e.relatedTarget as HTMLElement | null;
      if (relatedTarget?.closest(".edit-mode-hover-bar")) return;
      if (relatedTarget?.closest(".edit-mode-link-follow-bar")) return;

      // If the mouse is still within the hovered element's bounds, keep the bar.
      const currentEl = hoveredElementRef.current?.element ?? hoveredImageRef.current?.element;
      const retains = !isNonRetainingContainerAnchor(hoveredElementRef.current);
      if (retains && currentEl && e.clientX && e.clientY) {
        const rect = currentEl.getBoundingClientRect();
        if (
          e.clientX >= rect.left && e.clientX <= rect.right &&
          e.clientY >= rect.top && e.clientY <= rect.bottom
        ) {
          return;
        }
      }

      // If the related target is a child of the current element, keep the bar
      if (retains && currentEl && relatedTarget && currentEl.contains(relatedTarget)) {
        return;
      }

      if (showBarTimerRef.current) {
        clearTimeout(showBarTimerRef.current);
        showBarTimerRef.current = null;
      }

      hideBarTimerRef.current = setTimeout(() => {
        updateHoveredImage(null);
        clearPointerPosition();
      }, 300);
    };

    // Hover state lags refs by a 150ms flicker-guard timer. flushSync in
    // capture phase commits the pending state before the click reaches
    // ElementHoverBar's closure, which would otherwise see stale props.
    const handleMouseDown = (e: MouseEvent) => {
      if (!showBarTimerRef.current) return;
      const target = e.target as HTMLElement | null;
      if (!target || isDevToolsElement(target)) return;

      clearTimeout(showBarTimerRef.current);
      showBarTimerRef.current = null;

      const elemRefValue = hoveredElementRef.current;
      const imgRefValue = hoveredImageRef.current;
      if (!elemRefValue && !imgRefValue) return;

      flushSync(() => {
        if (imgRefValue) {
          updateHoveredImage(imgRefValue);
        } else if (elemRefValue) {
          updateHoveredElement(elemRefValue);
        }
        setPointerPosition(latestPointerRef.current);
      });
    };

    // Click is the source of truth for opening the bar. Registered after
    // useTextEditing's capture handler so text edit claims the event first;
    // bail during in-flight save to preserve the optimistic overlay.
    const handleClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      // Same retarget as the text click handler, so a caption over an image never opens the image toolbar.
      const rawTarget: HTMLElement = resolveClickTarget(e);
      if (isDevToolsElement(rawTarget)) return;
      if (editingStateRef.current?.saveStatus === "saving") return;
      // Nav links pass through to native navigation — mirror the hover and
      // useTextEditing-click bails so a click on a nav link doesn't open the
      // bar over the link before (or instead of) the route change.
      if (isInsideNavSurface(rawTarget)) return;

      const anchor = resolveSelectionAnchorAtPoint(rawTarget, e.clientX, e.clientY);
      if (!anchor) return;

      // Text/image clicks are already consumed by useTextEditing's earlier capture
      // listener, which preventDefaults them. A container anchor is not, so without
      // this the same trusted event would reach the customer's section/card onClick
      // and navigate or mutate while we open the toolbar.
      if (anchor.type === "container") {
        e.preventDefault();
        e.stopPropagation();
      }
      openToolbarFor(anchor);
    };

    const ownsItsOwnEscape = (target: HTMLElement | null): boolean => {
      if (!target) return false;
      const tag = target.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || isDevToolsElement(target);
    };

    const handleEscapeDismiss = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!toolbarModeRef.current) return;
      if (ownsItsOwnEscape(e.target as HTMLElement | null)) return;
      clearToolbarAnchor();
    };

    const handleMessage = (event: MessageEvent): void => {
      if (!isOriginAllowed(event)) return;
      if (event.data?.type === "CLEAR_SELECTION") clearToolbarAnchor();
    };

    document.addEventListener("mouseover", handleMouseOver);
    document.addEventListener("mouseout", handleMouseOut);
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mousedown", handleMouseDown, true);
    document.addEventListener("click", handleClick, true);
    document.addEventListener("keydown", handleEscapeDismiss);
    window.addEventListener("message", handleMessage);
    return () => {
      document.removeEventListener("mouseover", handleMouseOver);
      document.removeEventListener("mouseout", handleMouseOut);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mousedown", handleMouseDown, true);
      document.removeEventListener("click", handleClick, true);
      document.removeEventListener("keydown", handleEscapeDismiss);
      window.removeEventListener("message", handleMessage);
      clearToolbarAnchor();
    };
  }, [isEditModeActive, editingStateRef, updateHoveredImage, updateHoveredElement, setToolbarMode, clearToolbarAnchor, openToolbarFor, clearPointerPosition, cancelPointerRaf, schedulePointerPositionFlush]);

  const handleBarMouseEnter = useCallback(() => {
    if (hideBarTimerRef.current) {
      clearTimeout(hideBarTimerRef.current);
      hideBarTimerRef.current = null;
    }
  }, []);

  const handleBarMouseLeave = useCallback(() => {
    if (toolbarModeRef.current) return;
    hideBarTimerRef.current = setTimeout(clearToolbarAnchor, 300);
  }, [clearToolbarAnchor]);

  return {
    hoveredImage,
    hoveredElement,
    pointerPosition,
    toolbarMode,
    setToolbarMode,
    handleBarMouseEnter,
    handleBarMouseLeave,
    openToolbarFor,
    clearToolbarAnchor,
  };
}
