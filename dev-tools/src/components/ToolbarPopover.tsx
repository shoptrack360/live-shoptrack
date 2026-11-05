import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type ReactElement,
  type RefObject,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

import {
  getHoverBarViewport,
  HOVER_BAR_REPOSITIONED_EVENT,
  HOVER_BAR_VIEWPORT_CHANGE_EVENT,
  type VerticalPlacement,
} from "../utils/hover-bar-placement";

const POPOVER_GAP_PX = 4;
const VIEWPORT_EDGE_PX = 8;
/** Above `HoverBar` (z-index 10000) inside the dev-tools root stacking context. */
const POPOVER_Z_INDEX = 10001;

const DEV_TOOLS_ROOT_ID = "airo-dev-tools-injected";

/**
 * Portal into the dev-tools root, not document.body. The root is z-index max
 * (2147483647), so a body-level node at 10001 loses to the HoverBar inside the
 * root — same trap Tooltip documents.
 */
function getToolbarPopoverPortalTarget(): HTMLElement {
  return document.getElementById(DEV_TOOLS_ROOT_ID) ?? document.body;
}

export interface ToolbarPopoverProps {
  open: boolean;
  id?: string;
  onClose?: () => void;
  /**
   * Optional external anchor. When omitted, an in-tree sentinel matching the
   * parent wrapper is used so measurement does not race portal mount.
   */
  anchorRef?: RefObject<HTMLElement | null>;
  placement?: VerticalPlacement;
  /** Horizontal alignment relative to the anchor. Defaults to the left edge. */
  align?: "start" | "center";
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

export const TOOLBAR_POPOVER_ROW_PROPS: Pick<ToolbarPopoverProps, "className" | "style"> = {
  className: "flex gap-1 p-1 rounded-xl bg-white",
  style: {
    border: "1px solid rgba(0,0,0,0.1)",
    boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
  },
};

function clampMenuLeft(preferredLeft: number, menuWidth: number, viewportWidth: number): number {
  const minLeft: number = VIEWPORT_EDGE_PX;
  const maxLeft: number = Math.max(minLeft, viewportWidth - menuWidth - VIEWPORT_EDGE_PX);
  return Math.min(Math.max(preferredLeft, minLeft), maxLeft);
}

function measureAnchor(
  anchor: HTMLElement,
  placement: VerticalPlacement,
  align: "start" | "center",
  menuWidth: number,
  menuHeight: number,
): CSSProperties {
  const rect: DOMRect = anchor.getBoundingClientRect();
  const viewportHeight: number = getHoverBarViewport().height;
  const preferredLeft: number = align === "center"
    ? rect.left + rect.width / 2 - menuWidth / 2
    : rect.left;
  const next: CSSProperties = {
    position: "fixed",
    zIndex: POPOVER_Z_INDEX,
    left: clampMenuLeft(preferredLeft, menuWidth, window.innerWidth),
  };
  const belowTop: number = rect.bottom + POPOVER_GAP_PX;
  const aboveBottom: number = window.innerHeight - rect.top + POPOVER_GAP_PX;
  const fitsBelow: boolean = belowTop >= VIEWPORT_EDGE_PX
    && belowTop + menuHeight <= viewportHeight - VIEWPORT_EDGE_PX;
  const fitsAbove: boolean = rect.top - POPOVER_GAP_PX - menuHeight >= VIEWPORT_EDGE_PX
    && rect.top - POPOVER_GAP_PX <= viewportHeight - VIEWPORT_EDGE_PX;
  if ((placement === "above" && fitsAbove) || (!fitsBelow && fitsAbove)) {
    next.bottom = aboveBottom;
  } else if (fitsBelow) {
    next.top = belowTop;
  } else {
    const availableHeight: number = Math.max(0, viewportHeight - 2 * VIEWPORT_EDGE_PX);
    const visibleHeight: number = Math.min(menuHeight, availableHeight);
    const preferredTop: number = placement === "above"
      ? rect.top - POPOVER_GAP_PX - visibleHeight
      : belowTop;
    next.top = Math.max(VIEWPORT_EDGE_PX, Math.min(preferredTop, viewportHeight - VIEWPORT_EDGE_PX - visibleHeight));
    next.maxHeight = availableHeight;
    next.overflowY = "auto";
  }
  return next;
}

const FOCUSABLE_SELECTOR: string = 'button, input, select, textarea, a[href], [tabindex]';

function getPopoverControls(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (control: HTMLElement): boolean => control.tabIndex >= 0
      && !control.matches(':disabled')
      && !control.closest('[hidden], [inert]')
      && getComputedStyle(control).display !== 'none'
      && getComputedStyle(control).visibility !== 'hidden',
  );
}

/**
 * Renders a toolbar submenu in a fixed portal above the hover bar.
 * Avoids clipping when the solid hover bar uses `overflow-x: auto`, and
 * stacks above the bar's shadow by sharing the max-z-index dev-tools root.
 *
 * A zero-size in-tree sentinel anchors measurement to the parent control
 * wrapper so the portal is never stuck waiting on an external ref.
 *
 * ElementHoverBar applies toolbar position via React `barStyle` after scroll,
 * resize, element resize, and `airo:hover-bar-viewport-change`. Window
 * scroll/resize handlers alone still measure the pre-commit anchor, so we also
 * listen for `airo:hover-bar-repositioned` (after barStyle lands) and the
 * viewport event (after paint) so open menus follow the moved toolbar.
 */
export function ToolbarPopover({
  open,
  id,
  onClose,
  anchorRef,
  placement = "below",
  align = "start",
  className,
  style,
  children,
}: ToolbarPopoverProps): ReactElement {
  const sentinelRef: RefObject<HTMLSpanElement | null> = useRef<HTMLSpanElement>(null);
  const popoverRef: RefObject<HTMLDivElement | null> = useRef<HTMLDivElement>(null);
  const [fixedStyle, setFixedStyle] = useState<CSSProperties>({
    position: "fixed",
    zIndex: POPOVER_Z_INDEX,
    top: 0,
    left: 0,
  });

  useLayoutEffect(() => {
    if (!open) return;

    const resolveAnchor: () => HTMLElement | null = (): HTMLElement | null =>
      anchorRef?.current ?? sentinelRef.current?.parentElement ?? sentinelRef.current;

    const update: () => void = (): void => {
      const nextAnchor: HTMLElement | null = resolveAnchor();
      if (!nextAnchor) return;
      const menuRect: DOMRect | undefined = popoverRef.current?.getBoundingClientRect();
      const menuHeight: number = Math.max(menuRect?.height ?? 0, popoverRef.current?.scrollHeight ?? 0);
      const next: CSSProperties = measureAnchor(nextAnchor, placement, align, menuRect?.width ?? 0, menuHeight);
      setFixedStyle((prev: CSSProperties): CSSProperties => (
        prev.top === next.top
        && prev.left === next.left
        && prev.bottom === next.bottom
        && prev.transform === next.transform
        && prev.maxHeight === next.maxHeight
        && prev.overflowY === next.overflowY
          ? prev
          : next
      ));
    };

    /** Viewport input fires before ElementHoverBar commits the new barStyle. */
    const updateAfterPaint: () => void = (): void => {
      requestAnimationFrame(update);
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.addEventListener(HOVER_BAR_REPOSITIONED_EVENT, update);
    window.addEventListener(HOVER_BAR_VIEWPORT_CHANGE_EVENT, updateAfterPaint);

    const scrollRoot: Element | null | undefined = resolveAnchor()?.closest(".edit-mode-hover-bar");
    scrollRoot?.addEventListener("scroll", update);

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener(HOVER_BAR_REPOSITIONED_EVENT, update);
      window.removeEventListener(HOVER_BAR_VIEWPORT_CHANGE_EVENT, updateAfterPaint);
      scrollRoot?.removeEventListener("scroll", update);
    };
  }, [open, placement, align, anchorRef]);

  useLayoutEffect((): (() => void) | undefined => {
    if (!open) return;
    const menu: HTMLDivElement | null = popoverRef.current;
    const anchor: HTMLElement | null = anchorRef?.current ?? sentinelRef.current?.parentElement ?? null;
    const trigger: HTMLButtonElement | null = anchor?.querySelector('button') ?? null;
    if (!menu) return;
    const firstControl: HTMLElement | undefined = getPopoverControls(menu).find(
      (control: HTMLElement): boolean => control.getAttribute("aria-disabled") !== "true",
    );
    (firstControl ?? menu).focus({ preventScroll: true });
    return (): void => {
      if (trigger?.isConnected && (menu.contains(document.activeElement) || document.activeElement === document.body)) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [open, anchorRef]);

  const handleKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void = (event: KeyboardEvent<HTMLDivElement>): void => {
    const menu: HTMLDivElement = event.currentTarget;
    const controls: HTMLElement[] = getPopoverControls(menu);
    const anchor: HTMLElement | null = anchorRef?.current ?? sentinelRef.current?.parentElement ?? null;
    const trigger: HTMLButtonElement | null = anchor?.querySelector('button') ?? null;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      trigger?.focus({ preventScroll: true });
      onClose?.();
      return;
    }
    if (event.key !== 'Tab') return;
    const atBoundary: boolean = controls.length === 0 || document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1));
    if (!atBoundary) return;
    event.preventDefault();
    if (event.shiftKey) {
      trigger?.focus({ preventScroll: true });
    } else {
      const pageControls: HTMLElement[] = getPopoverControls(document.body).filter((control: HTMLElement): boolean => !menu.contains(control));
      const triggerIndex: number = trigger ? pageControls.indexOf(trigger) : -1;
      const nextControl: HTMLElement | undefined = triggerIndex >= 0 ? pageControls[triggerIndex + 1] : undefined;
      (nextControl ?? trigger)?.focus({ preventScroll: true });
    }
    onClose?.();
  };

  return (
    <>
      <span
        ref={sentinelRef}
        aria-hidden="true"
        data-airo-toolbar-popover-anchor=""
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          width: 0,
          height: 0,
          overflow: "hidden",
        }}
      />
      {open
        ? createPortal(
            <div
              ref={popoverRef}
              id={id}
              tabIndex={-1}
              onKeyDownCapture={handleKeyDown}
              data-airo-dev-tools=""
              data-airo-toolbar-popover=""
              className={className}
              // Override inherit from #airo-dev-tools-injected (pointer-events: none).
              style={{ ...fixedStyle, ...style, pointerEvents: "auto" }}
            >
              {children}
            </div>,
            getToolbarPopoverPortalTarget(),
          )
        : null}
    </>
  );
}
