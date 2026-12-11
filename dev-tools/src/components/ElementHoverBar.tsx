import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type BusAiEditContextPayload, type BusElementDeletePayload, type BusElementInfo, type BusManualEditActionPayload, send } from "../utils/eventBus";
import { setCarouselSlotEdit, setCarouselToolbarPause } from "../utils/carousel-slot-edit";
import { hasActiveCarouselTimers } from "../utils/edit-mode-timer-pause";
import { openMediaSlotDialogForElement } from "../utils/open-media-slot-dialog";
import { generatePreciseSelector, extractDevContext, getElementClassName } from "../utils/element-helpers";
import {
  showSelectionOverlay,
  clearSelectionOverlay,
  addNumberedOverlay,
  removeNumberedOverlay,
  getNextSelectionNumber,
} from "../utils/selection-overlay";
import { isMediaReplaceSessionActive } from "../utils/media-replace-session";
import { isOriginAllowed } from "../utils/postMessage";
import type { HoveredElement } from "../hooks/useImageHoverDetection";
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Expand, Image, MessageSquarePlus, MousePointerClick, Move, Pencil, Sparkles, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import { isClickable, isTextElement, isTextBlockElement, isListElement, isTextFixSaveable } from "../utils/element-detection";
import { findEditableContainer } from "../utils/text-editing-helpers";
import { findSelectableContainerAncestor, isSelectableContainer } from "../utils/container-selection";
import { classifyDeleteStrategy, DELETE_DISPATCH_RESULT, dispatchElementDelete, wouldSendUnidentifiedGalleryImage, type DeleteStrategy } from "../utils/delete-strategy";
import { followClickableElement, resolveFollowTarget } from "../utils/link-follow";
import {
  clipBoundsToParent,
  computeHoverBarStyle,
  computeLinkFollowBarStyle,
  EDGE_MARGIN,
  ESTIMATED_NON_TEXT_BAR_WIDTH,
  getHoverBarViewport,
  HOVER_BAR_REPOSITIONED_EVENT,
  HOVER_BAR_VIEWPORT_CHANGE_EVENT,
  OUTLINE_PAD,
  type PlacedBarStyle,
  type ShellSize,
  type VerticalPlacement,
} from "../utils/hover-bar-placement";
import { trackEventBus } from "../utils/eventBus";
import { t } from "../utils/translations";
import { HoverBar, HoverBarButton, HoverBarDivider } from "./HoverBar";
import { LinkFollowBar } from "./LinkFollowBar";
import { QuickEditBar } from "./QuickEditBar";
import { TextFixPopover } from "./TextFixPopover";
import { ImageActionPopover } from "./ImageActionPopover";
import TextFixButton from "./TextFixButton";
import { useTextFix } from "../hooks/useTextFix";
import type { SaveStatus } from "../hooks/useTextEditing";
import { useSpeechBridge } from "../hooks/useSpeechBridge";
import { htmlStringToDisplayText } from "../utils/text-fix-helpers";
import TextAlignButton from "./TextAlignButton";
import ListTypeButton from "./ListTypeButton";
import BoldButton from "./BoldButton";
import ItalicButton from "./ItalicButton";
import TextColorButton from "./TextColorButton";
import TextSizeStepperButton from "./TextSizeStepperButton";
import FontFamilyButton from "./FontFamilyButton";
import { nextOpenMenu, type HoverBarMenuId } from "../utils/popover-coordinator";
import FormatOverrideControls from "./FormatOverrideControls";
import {
  readExistingState as readRepositionState,
  applyStylesToElement as applyRepositionStyles,
  getMediaPanAvailability,
  type MediaPanAvailability,
  type MediaRepositionState,
  clampPan,
  DEFAULT_REPOSITION_STATE,
  MIN_ZOOM,
  MAX_ZOOM,
  ZOOM_STEP,
  PAN_STEP,
} from "../hooks/useMediaReposition";
import { findFormatOverrideElement, isLoopRenderedElement } from "../utils/formatOverrideMessages";
import { isCommerceManagedContent } from "../utils/commerce-managed-content";
import {
  type MediaEditLock,
  MEDIA_EDIT_UNLOCKED,
  mediaEditLockedTitle,
  parseMediaEditLock,
} from "../utils/media-edit-lock";

/**
 * Determine popover placement given available space.
 * Prefer below; flip above only if below doesn't fit but above does.
 */
export function computePopoverPlacement(
  spaceBelow: number,
  spaceAbove: number,
  pickerHeight: number,
): VerticalPlacement {
  if (spaceBelow >= pickerHeight) return "below";
  if (spaceAbove >= pickerHeight) return "above";
  return "below";
}

const DIRECT_FOREGROUND_IMAGE_TAGS = new Set(["img", "picture", "svg"]);

const NON_TEXT_BAR_GROUP_STYLES: React.CSSProperties = {
  display: "flex",
  gap: "2px",
  alignItems: "flex-start",
  zIndex: 10000,
  pointerEvents: "auto",
  width: `${ESTIMATED_NON_TEXT_BAR_WIDTH}px`,
  maxWidth: `calc(100vw - ${EDGE_MARGIN * 2}px)`,
};

// AIROBUILD-1556: object-cover <img> with overlaid siblings = hero backdrop.
function isBackdropImage(el: HTMLElement): boolean {
  if (el.tagName.toLowerCase() !== "img") return false;
  const cs = getComputedStyle(el);
  if (cs.objectFit !== "cover") return false;
  const parent = el.parentElement;
  if (!parent) return false;
  return Array.from(parent.children).some((c) => c !== el && (c as HTMLElement).offsetWidth > 0);
}

function hasSingleBackgroundSource(element: HTMLElement): boolean {
  if (!element.getAttribute("data-dev-file") || !element.getAttribute("data-dev-id") || !element.getAttribute("data-dev-line")) return false;
  if (element.closest('[data-dev-content-list], [data-dev-conformable-array]')) return false;
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    if (isLoopRenderedElement(current)) return false;
  }
  return true;
}

function findEnclosingLink(el: HTMLElement): { href: string; isInternal: boolean } | null {
  const a = el.closest("a") as HTMLAnchorElement | null;
  if (!a) return null;
  const href = a.getAttribute("href") || "";
  if (!href) return null;
  const isInternal = href.startsWith("/") && !href.startsWith("//");
  return { href, isInternal };
}

const HOVER_PULSE_STYLE_ID = "airo-hover-pulse-keyframes";

function ensureHoverPulseKeyframes(): void {
  if (document.getElementById(HOVER_PULSE_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = HOVER_PULSE_STYLE_ID;
  style.textContent = `
    @keyframes airoHoverPulse {
      0%, 100% {
        box-shadow:
          0 0 4px 0 rgba(255,255,255,0.11),
          0 0 2px rgba(255,255,255,0.18);
      }
      50% {
        box-shadow:
          0 0 10px 2px rgba(255,255,255,0.25),
          0 0 5px rgba(255,255,255,0.33);
      }
    }
    @keyframes airoToolbarPropertiesIn {
      from { opacity: 0; transform: translateX(12px); }
      to { opacity: 1; transform: translateX(0); }
    }
    @keyframes airoToolbarAskIn {
      from { opacity: 0; transform: translateX(-12px); }
      to { opacity: 1; transform: translateX(0); }
    }
    [data-airo-toolbar-view="properties"] { animation: airoToolbarPropertiesIn 180ms ease-out; }
    [data-airo-toolbar-view="ask"] { animation: airoToolbarAskIn 180ms ease-out; }
    @media (prefers-reduced-motion: reduce) {
      [data-airo-toolbar-view] { animation: none !important; }
      [data-airo-hover-overlay] { animation: none !important; }
    }
  `;
  document.head.appendChild(style);
}

function toolbarShellElement(): HTMLElement | null {
  const row: Element | null = document.querySelector(".edit-mode-hover-bar");
  if (!(row instanceof HTMLElement)) return null;
  const parent: HTMLElement | null = row.parentElement;
  if (parent instanceof HTMLElement && parent.style.position === "fixed") return parent;
  return row;
}

interface ElementHoverBarProps {
  hoveredElement: HoveredElement;
  isMultiSelectActive: boolean;
  toolbarMode: boolean;
  setToolbarMode: (open: boolean) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onQuickEditModeChange?: (active: boolean) => void;
  onSelectParent?: (container: HTMLElement) => void;
  onDismiss?: () => void;
  saveStatus: SaveStatus;
  nonTextBarEnabled?: boolean;
  askAiroToolbarEnabled?: boolean;
  cmsInlineEditEnabled?: boolean;
}

export default function ElementHoverBar({
  hoveredElement,
  isMultiSelectActive,
  toolbarMode,
  setToolbarMode,
  onMouseEnter,
  onMouseLeave,
  onQuickEditModeChange,
  onSelectParent,
  onDismiss,
  saveStatus,
  nonTextBarEnabled = false,
  askAiroToolbarEnabled = false,
  cmsInlineEditEnabled = false,
}: ElementHoverBarProps) {
  const { element } = hoveredElement;
  const isImage = hoveredElement.type === "image";
  const isVideo = hoveredElement.type === "image" && hoveredElement.isVideo;

  // Commerce UI (VITE_GODADDY_STORE_ID): product images come from the
  // Commerce API — hide Replace/Modify for images without data-dev-id or media slot.
  const isCommerceIntegrated = !!import.meta.env.VITE_GODADDY_STORE_ID;
  const isUneditableImage = isImage && !element.getAttribute("data-dev-id") && !hoveredElement.isMediaSlot;
  const isCommerceMutationBlocked = isCommerceManagedContent(element) || (isCommerceIntegrated && isUneditableImage);
  const showImageActions = isImage && !isCommerceMutationBlocked;
  // Delete is available for images (via showImageActions) and, separately,
  // for any element the strategy classifier recognizes — static leaves,
  // content-list items, conformable-array items, containers, and the
  // agent-fallback catch-all (routed to AI rather than direct AST removal).
  const deleteStrategy: DeleteStrategy | null = classifyDeleteStrategy(element);
  const showDeleteAction: boolean = (showImageActions || (deleteStrategy !== null)) &&
    !wouldSendUnidentifiedGalleryImage(element, deleteStrategy);
  // AIROBUILD-1556: foreground <img>/<picture>/<svg> only; backdrops excluded.
  const isForegroundImage = isImage && DIRECT_FOREGROUND_IMAGE_TAGS.has(element.tagName.toLowerCase());
  const isBackdrop = isForegroundImage && isBackdropImage(element);
  const showClickActionAction = showImageActions && isForegroundImage && !isBackdrop && !isVideo;
  const isImageLoopRendered = isForegroundImage && isLoopRenderedElement(element);
  const existingLink = isForegroundImage && !isBackdrop ? findEnclosingLink(element) : null;

  const [quickEditMode, setQuickEditMode] = useState<boolean>(askAiroToolbarEnabled && !isCommerceMutationBlocked);
  const [quickEditDraft, setQuickEditDraft] = useState<string>("");
  const toolbarViewRef = useRef<HTMLDivElement | null>(null);
  const focusPropertiesOnSwitchRef = useRef<boolean>(false);
  const [clickActionMode, setClickActionMode] = useState(false);
  const [repositionMode, setRepositionMode] = useState(false);
  const [mediaEditLock, setMediaEditLock] = useState<MediaEditLock>(MEDIA_EDIT_UNLOCKED);
  useEffect(() => {
    const handler = (event: MessageEvent): void => {
      if (!isOriginAllowed(event)) return;
      if (event.data?.type === "MEDIA_EDIT_LOCKED") {
        setMediaEditLock(parseMediaEditLock(event.data));
      }
    };
    window.addEventListener("message", handler);
    send({ type: "request-media-edit-lock" });
    return () => window.removeEventListener("message", handler);
  }, []);
  const mediaEditLocked: boolean = mediaEditLock.locked;
  const mediaEditLockedHint: string = mediaEditLockedTitle(
    mediaEditLock.locked ? mediaEditLock.reason : undefined,
  );
  // Single source of truth for which Hover Bar popover is open (Color Picker /
  // Size Stepper / Text Align). Children are controlled — opening one
  // implicitly closes any other so they never stack on screen.
  const [openMenu, setOpenMenu] = useState<HoverBarMenuId | null>(null);
  const menuController = useCallback(
    (id: HoverBarMenuId) => ({
      isOpen: openMenu === id,
      onOpenChange: (open: boolean) => setOpenMenu((curr) => nextOpenMenu(curr, id, open)),
    }),
    [openMenu],
  );
  // Element context is sent only when the prompt is submitted.
  const pendingContextRef = useRef<BusAiEditContextPayload | null>(null);
  // Capture the element reference when toolbar opens so actions use the correct element
  // even if hover moves away (e.g., mouse enters toolbar, causing parent to track a new hover)
  const toolbarElementRef = useRef<HTMLElement | null>(null);
  const toolbarHoveredElementRef = useRef<HoveredElement | null>(null);

  // ── Text-fix (proofread) lifecycle ──
  // The button posts TEXT_FIX_REQUESTED to the parent, which calls a small
  // LLM and replies with TEXT_FIX_RESULT. We render a diff popover for review;
  // on Accept the hook emits the standard TEXT_UPDATED payload through the
  // existing AST text-edit pipeline. State + request lifecycle live in the
  // hook; the button render lives in TextFixButton.
  const fix = useTextFix(saveStatus);
  const speech = useSpeechBridge();

  // Text a click would open for inline editing shows the insertion cursor; every
  // other anchor (images, containers, read-only or dynamic text) keeps the pointer.
  // Must resolve through the click path's resolver so the cue matches the click.
  const hoverCursor: "text" | "pointer" = useMemo(
    (): "text" | "pointer" =>
      hoveredElement.type === "content" && findEditableContainer(element, cmsInlineEditEnabled) !== null ? "text" : "pointer",
    [hoveredElement.type, element, cmsInlineEditEnabled],
  );
  useEffect(() => {
    element.style.cursor = hoverCursor;
    return () => {
      element.style.cursor = "";
    };
  }, [element, hoverCursor]);

  // Outline overlay on the hovered element.
  // Uses a fixed-position div so the outline stays visible even when
  // useTextEditing hides the element (visibility:hidden) for Lexical editing.
  const outlineRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ensureHoverPulseKeyframes();
    const overlay = document.createElement("div");
    overlay.setAttribute("data-airo-dev-tools", "");
    overlay.setAttribute("data-airo-hover-overlay", "");
    overlay.style.position = "fixed";
    overlay.style.border = "1px solid #8b5cf6";
    overlay.style.background = "rgba(139,92,246,0.1)";
    // Static fallback for prefers-reduced-motion (animation is suppressed).
    overlay.style.boxShadow = "0 0 4px 0 rgba(255,255,255,0.11), 0 0 2px rgba(255,255,255,0.18)";
    overlay.style.animation = "airoHoverPulse 3.2s ease-in-out infinite";
    overlay.style.pointerEvents = "none";
    overlay.style.zIndex = "9999";
    const updatePos = () => {
      const b = clipBoundsToParent(element);
      const width: number = b.width;
      const height: number = Math.max(0, b.bottom - b.top);
      overlay.style.top = `${b.top - OUTLINE_PAD}px`;
      overlay.style.left = `${b.left - OUTLINE_PAD}px`;
      overlay.style.width = `${width + OUTLINE_PAD * 2}px`;
      overlay.style.height = `${height + OUTLINE_PAD * 2}px`;
    };
    updatePos();
    document.body.appendChild(overlay);
    outlineRef.current = overlay;
    // Update on viewport scroll/resize AND when the element itself changes
    // size — the stepper, color picker, and other class-toggle controls can
    // mutate the element's bounding box without firing a window resize, and
    // the outline used to stay anchored to the pre-mutation rect.
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    const elementResizeObserver = new ResizeObserver(updatePos);
    elementResizeObserver.observe(element);
    return () => {
      overlay.remove();
      outlineRef.current = null;
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
      elementResizeObserver.disconnect();
    };
  }, [element]);

  // Reset auxiliary modes when the toolbar anchor changes. toolbarMode is
  // owned by useImageHoverDetection so resetting it here would race click
  // commits and close the bar on first click.
  useEffect(() => {
    setQuickEditMode(askAiroToolbarEnabled && !isCommerceMutationBlocked);
    setQuickEditDraft("");
    setClickActionMode(false);
    setRepositionMode(false);
    setOpenMenu(null);
    pendingContextRef.current = null;
    // Cancel any in-flight fix request — the selected anchor is changing,
    // so a pending result would be stale.
    fix.reset();
    // Dep on `fix.reset` (a stable useCallback), NOT `fix` — the hook returns
    // a fresh object every render, so depending on `fix` would re-run this
    // effect every render and close the toolbar before it's visible.
  }, [element, hoveredElement.type, isVideo, fix.reset, askAiroToolbarEnabled, isCommerceMutationBlocked]);

  useEffect((): void => {
    if (askAiroToolbarEnabled && toolbarMode) setQuickEditMode(!isCommerceMutationBlocked);
  }, [toolbarMode, askAiroToolbarEnabled, isCommerceMutationBlocked]);

  useLayoutEffect((): void => {
    if (!focusPropertiesOnSwitchRef.current) return;
    focusPropertiesOnSwitchRef.current = false;
    if (askAiroToolbarEnabled && toolbarMode && !quickEditMode) {
      toolbarViewRef.current?.focus({ preventScroll: true });
    }
  }, [toolbarMode, quickEditMode, askAiroToolbarEnabled]);

  // Notify parent when toolbar or quick edit is active so it can freeze the element
  useEffect(() => {
    onQuickEditModeChange?.(toolbarMode || (!askAiroToolbarEnabled && quickEditMode) || clickActionMode || repositionMode);
  }, [toolbarMode, quickEditMode, askAiroToolbarEnabled, clickActionMode, repositionMode, onQuickEditModeChange]);

  // Toolbar-view impression: fires once per appearance. Deps are [toolbarMode]
  // so this fires on open, not on element retarget within an open toolbar.
  useEffect(() => {
    if (!toolbarMode) return;
    trackEventBus.impression("devtools.toolbar.view", {
      surface: isImage ? "image" : hoveredElement.type === "container" ? "container" : "text",
    });
  }, [toolbarMode]);

  const askAiroViewVisible: boolean = askAiroToolbarEnabled && toolbarMode && quickEditMode && !repositionMode && !clickActionMode && fix.state.status !== "preview";
  const askAiroSourceRef = useRef<"open" | "back">("open");
  useEffect(() => {
    if (!askAiroViewVisible) return;
    trackEventBus.impression("devtools.toolbar.ask_airo_view", { source: askAiroSourceRef.current });
    askAiroSourceRef.current = "open";
  }, [askAiroViewVisible]);

  // Release the freeze when this component unmounts
  useEffect(() => {
    return () => onQuickEditModeChange?.(false);
  }, [onQuickEditModeChange]);

  // Capture the element/hoveredElement when toolbar opens so action handlers
  // (Replace, Modify, Reference, etc.) target the element the user clicked,
  // even if the cursor has since moved away. The click handler that flips
  // toolbarMode lives in useImageHoverDetection.
  useEffect(() => {
    if (toolbarMode) {
      toolbarElementRef.current = element;
      toolbarHoveredElementRef.current = hoveredElement;
    }
  }, [toolbarMode, element, hoveredElement]);

  // Pause Embla autoplay while the Replace toolbar is open on a carousel image
  // so the slide stays put and scroll-driven overlay updates do not fight the
  // carousel animation (visible flicker during autoplay transitions).
  useEffect(function pauseCarouselAutoplayWhileToolbarOpen() {
    if (!isImage) return;
    const carouselRoot = element.closest('[aria-roledescription="carousel"]') as HTMLElement | null;
    if (!carouselRoot) return;

    if (toolbarMode) {
      setCarouselToolbarPause(true, carouselRoot);
    } else {
      setCarouselToolbarPause(false);
    }
    return () => setCarouselToolbarPause(false);
  }, [toolbarMode, element, isImage]);

  // Dismiss toolbar/quick edit when clicking outside the bar, the element, or editor overlays
  useEffect(() => {
    if (!toolbarMode && (askAiroToolbarEnabled || !quickEditMode) && !clickActionMode && !repositionMode) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest(".edit-mode-hover-bar")) return;
      if (target.closest(".edit-mode-link-follow-bar")) return;
      if (element.contains(target)) return;
      if (target.closest("[data-dev-tools]") || target.closest("[data-airo-dev-tools]")) return;
      // Clear scroll-to-media selection overlay on click outside (unless Replace session is pinning it)
      if (!isMediaReplaceSessionActive()) {
        clearSelectionOverlay();
      }
      // Revert inline styles when dismissing reposition mode via click-outside
      // (mirrors handleRepositionCancel, but inlined here because that callback
      // is declared later in the component and can't appear in this dep array).
      if (repositionMode) {
        const el = toolbarElementRef.current;
        if (el) {
          const orig = repositionOriginalRef.current;
          repositionStateRef.current = orig;
          setRepoUi(orig);
          applyRepositionStyles(el, orig);
          if (el.parentElement) {
            el.parentElement.style.overflow = repositionParentOverflowRef.current;
          }
        }
      }
      setToolbarMode(false);
      setQuickEditMode(false);
      setClickActionMode(false);
      setRepositionMode(false);
      fix.reset();
      pendingContextRef.current = null;
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
    // Dep on `fix.reset` (stable useCallback), not `fix` — see the
    // element-change effect above for the explanation.
  }, [toolbarMode, quickEditMode, askAiroToolbarEnabled, clickActionMode, repositionMode, element, fix.reset]);

  const isLoopRendered: boolean = isLoopRenderedElement(element);
  const boundFormatElement: HTMLElement | null = !isImage ? findFormatOverrideElement(element) : null;
  const isBoundTextFormatEligible: boolean = !isCommerceMutationBlocked && !!boundFormatElement && !!boundFormatElement.textContent?.trim();
  const elementIsText: boolean = !isCommerceMutationBlocked && !isImage && !isBoundTextFormatEligible && isTextElement(element) && !!element.textContent?.trim();
  const targetEl: HTMLElement = toolbarElementRef.current || element;
  const fixEligible: boolean = elementIsText && (targetEl.textContent || "").trim().length > 2 && isTextFixSaveable(targetEl);
  const showListControl: boolean = !isCommerceMutationBlocked && !isLoopRendered && isListElement(element);
  const hasEditingControls: boolean = elementIsText || isBoundTextFormatEligible || showImageActions || showListControl;

  const isNonTextBarMode: boolean = !askAiroToolbarEnabled && nonTextBarEnabled && !hasEditingControls && !isCommerceMutationBlocked;

  // Per-variant impression: fires on open, mode changes, and anchor retargets when the variant changes.
  // Additive to `devtools.toolbar.view` above.
  const lastToolbarVariantRef = useRef<string | null>(null);
  const lastToolbarAnchorRef = useRef<{ element: HTMLElement; type: HoveredElement["type"]; isVideo: boolean } | null>(null);
  useEffect(() => {
    if (!toolbarMode) {
      lastToolbarVariantRef.current = null;
      lastToolbarAnchorRef.current = null;
      return;
    }
    const lastAnchor = lastToolbarAnchorRef.current;
    const anchorChanged = lastAnchor?.element !== element || lastAnchor?.type !== hoveredElement.type || lastAnchor?.isVideo !== isVideo;
    lastToolbarAnchorRef.current = { element, type: hoveredElement.type, isVideo };
    // The mode-reset effect lands a render after an open or retarget. Track the new anchor's
    // default mode so its stale Properties or reposition state cannot log a phantom variant.
    const askAiro: boolean = anchorChanged || lastToolbarVariantRef.current === null
      ? askAiroToolbarEnabled && !isCommerceMutationBlocked
      : askAiroToolbarEnabled && quickEditMode;
    const variant: string = repositionMode && !anchorChanged ? "reposition"
      : askAiro ? "ask_airo"
      : isNonTextBarMode ? "non_text"
      : isCommerceMutationBlocked ? "element"
      : isVideo ? "video"
      : isImage ? "image"
      : elementIsText || isBoundTextFormatEligible ? "text"
      : "element";
    if (variant === lastToolbarVariantRef.current) return;
    lastToolbarVariantRef.current = variant;
    trackEventBus.impression(`devtools.${variant}.toolbar`);
  }, [toolbarMode, quickEditMode, repositionMode, element, hoveredElement.type, isVideo]);

  // Legacy (flag-off) Sparkles input: toolbarMode is false while it shows, so it needs its own trigger.
  const isLegacySparklesInput: boolean = !askAiroToolbarEnabled && quickEditMode;
  useEffect(() => {
    if (isLegacySparklesInput) trackEventBus.impression("devtools.sparkles.toolbar");
  }, [isLegacySparklesInput]);

  // Track toolbar/popover position, updating on scroll/resize so it follows
  // the element. Both surfaces share the same computed style so the popover
  // replaces the toolbar at the exact same anchor — clicking Fix and seeing
  // the diff appear in a different part of the page breaks the action↔result
  // visual link.
  //
  // The top-clearance threshold is 200px (the popover's worst-case height) —
  // larger than the toolbar strictly needs, but using a single threshold keeps
  // both surfaces consistent. When the bottom edge is blocked, the toolbar can
  // still use the smaller toolbar-height threshold to stay visible above.
  const [barStyle, setBarStyle] = useState<React.CSSProperties>({});
  const [linkBarStyle, setLinkBarStyle] = useState<React.CSSProperties>({});
  const [linkBarPlacement, setLinkBarPlacement] = useState<VerticalPlacement>("below");
  // Direction child popovers should open — separate for color (shorter) and font (taller).
  const [colorPickerPlacement, setColorPickerPlacement] = useState<VerticalPlacement>("below");
  const [fontPickerPlacement, setFontPickerPlacement] = useState<VerticalPlacement>("below");
  const shellSizeRef = useRef<ShellSize | null>(null);
  const repositionRef = useRef<() => void>(() => {});
  useEffect(() => {
    const GAP = 8;
    // Derived from ColorPicker's maxHeight.
    const COLOR_PICKER_HEIGHT = 280;
    // Derived from FontPicker's maxHeight style (360px)
    const FONT_PICKER_HEIGHT = 360;
    const update = (): void => {
      const bounds = clipBoundsToParent(element);
      const rect = element.getBoundingClientRect();
      const viewport = getHoverBarViewport();
      const measuredLinkBarWidth: number = document.querySelector(".edit-mode-link-follow-bar")?.getBoundingClientRect().width ?? 0;
      const shell: ShellSize | undefined = shellSizeRef.current ?? undefined;
      const toolbar: PlacedBarStyle = computeHoverBarStyle(bounds, viewport, isNonTextBarMode ? ESTIMATED_NON_TEXT_BAR_WIDTH : shell ?? (askAiroToolbarEnabled && quickEditMode ? { width: 400, height: 48 } : undefined));
      const linkBar: PlacedBarStyle = computeLinkFollowBarStyle(bounds, toolbar.placement, viewport, measuredLinkBarWidth > 0 ? measuredLinkBarWidth : undefined, shell?.height);
      setBarStyle(toolbar.style);
      setLinkBarStyle(linkBar.style);
      setLinkBarPlacement(linkBar.placement);

      // Determine popover direction for tall pickers (color/font):
      // 1. If enough space below → show below
      // 2. Else if enough space above → show above
      // 3. Else (neither fits) → show below (better to clip at bottom than top)
      const placedAbove = toolbar.placement === "above";
      const barHeight: number = shell?.height
        ?? document.querySelector('.edit-mode-hover-bar')?.getBoundingClientRect().height
        ?? 48;
      const barBottomY = placedAbove
        ? (rect.top - GAP - OUTLINE_PAD) // bar translateY(-100%) makes this its bottom edge
        : (rect.bottom + GAP + OUTLINE_PAD + barHeight);
      const spaceBelow = viewport.height - barBottomY;
      const barTopY = placedAbove
        ? (rect.top - GAP - OUTLINE_PAD - barHeight)
        : (rect.bottom + GAP + OUTLINE_PAD);
      const spaceAbove = barTopY;
      setColorPickerPlacement(computePopoverPlacement(spaceBelow, spaceAbove, COLOR_PICKER_HEIGHT));
      setFontPickerPlacement(computePopoverPlacement(spaceBelow, spaceAbove, FONT_PICKER_HEIGHT));

      observeBar(".edit-mode-hover-bar");
      observeBar(".edit-mode-link-follow-bar");
    };
    // The first update runs before either bar exists, so it can only use the estimate.
    // Observing each bar once it mounts re-runs placement with its real width. Width does
    // not depend on the position we then set, so this settles after one extra pass.
    const elementResizeObserver = new ResizeObserver(update);
    const observedBars: Set<Element> = new Set();
    const observeBar = (selector: string): void => {
      const node: Element | null = document.querySelector(selector);
      if (!node || observedBars.has(node)) return;
      observedBars.add(node);
      elementResizeObserver.observe(node);
    };
    repositionRef.current = update;
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    window.addEventListener(HOVER_BAR_VIEWPORT_CHANGE_EVENT, update);
    elementResizeObserver.observe(element);
    return () => {
      repositionRef.current = () => {};
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      window.removeEventListener(HOVER_BAR_VIEWPORT_CHANGE_EVENT, update);
      elementResizeObserver.disconnect();
    };
  }, [element, quickEditMode, isNonTextBarMode, askAiroToolbarEnabled]);

  useLayoutEffect(() => {
    shellSizeRef.current = null;
    const shell: HTMLElement | null = toolbarShellElement();
    if (!shell) return;

    const applyMeasuredShell = (): void => {
      const box: DOMRect = shell.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;
      const prev: ShellSize | null = shellSizeRef.current;
      if (
        prev !== null
        && Math.abs(prev.width - box.width) < 1
        && Math.abs(prev.height - box.height) < 1
      ) {
        return;
      }
      shellSizeRef.current = { width: box.width, height: box.height };
      repositionRef.current();
    };

    applyMeasuredShell();
    const observer: ResizeObserver = new ResizeObserver(applyMeasuredShell);
    observer.observe(shell);
    return () => observer.disconnect();
  }, [element, toolbarMode, quickEditMode, clickActionMode, repositionMode, fix.state.status]);

  const barPositionRef = useRef<{ top?: string | number; left?: string | number }>({});
  useLayoutEffect(function notifyPortaledMenusAfterPositionCommit(): void {
    const prev: { top?: string | number; left?: string | number } = barPositionRef.current;
    const nextTop: React.CSSProperties["top"] = barStyle.top;
    const nextLeft: React.CSSProperties["left"] = barStyle.left;
    barPositionRef.current = { top: nextTop, left: nextLeft };
    if (prev.top === nextTop && prev.left === nextLeft) return;
    window.dispatchEvent(new Event(HOVER_BAR_REPOSITIONED_EVENT));
  }, [barStyle]);

  const handleReplace = useCallback(() => {
    const el = toolbarElementRef.current;
    const hovered = toolbarHoveredElementRef.current;
    if (!el || !hovered || hovered.type !== "image") return;
    trackEventBus.click("devtools.toolbar.replace_image");
    const { imageUrl, isMediaSlot, slotPath } = hovered;
    if (isMediaSlot && slotPath) {
      const targetEl = hovered.element;
      const carouselRoot = targetEl.closest('[aria-roledescription="carousel"]') as HTMLElement | null
      // Fallback for hand-rolled rotators without the ARIA marker: if any carousel-shape setInterval/setTimeout is registered, treat as carousel context so pauseEditModeTimers fires.
      const isCarouselContext = !!carouselRoot || hasActiveCarouselTimers()
      const opened = openMediaSlotDialogForElement(
        targetEl,
        isCarouselContext ? { carouselSlotEdit: true, skipPreviewScroll: true } : undefined,
      )
      if (opened && isCarouselContext) setCarouselSlotEdit(true, carouselRoot)
    } else {
      const devContext = extractDevContext(el);
      const imgEl = el.tagName.toLowerCase() === "img" ? (el as HTMLImageElement) : null;
      send({
        type: "AUTO_IMPORT_MEDIA_SLOT",
        imageUrl,
        devContext,
        imageType: imgEl ? "img" : "background",
        imageAlt: imgEl?.alt || "",
        className: getElementClassName(el),
      });
    }
    setToolbarMode(false);
  }, []);

  const handleModify = useCallback(() => {
    const el = toolbarElementRef.current;
    const hovered = toolbarHoveredElementRef.current;
    if (!el || !hovered || hovered.type !== "image") return;
    trackEventBus.click("devtools.toolbar.modify_image");
    const { imageUrl, isMediaSlot, slotPath } = hovered;
    if (isMediaSlot && slotPath) {
      send({ type: "OPEN_IMAGE_EDITOR", slotName: slotPath });
    } else {
      const devContext = extractDevContext(el);
      const imgEl = el.tagName.toLowerCase() === "img" ? (el as HTMLImageElement) : null;
      send({
        type: "AUTO_IMPORT_MEDIA_SLOT",
        imageUrl,
        devContext,
        imageType: imgEl ? "img" : "background",
        imageAlt: imgEl?.alt || "",
        className: getElementClassName(el),
        openEditor: true,
      });
    }
    setToolbarMode(false);
  }, []);

  const handleDelete = useCallback(() => {
    const el = toolbarElementRef.current;
    const hovered = toolbarHoveredElementRef.current;
    if (!el || !hovered) return;
    trackEventBus.click("devtools.toolbar.delete_media");

    const hoveredIsImage: boolean = hovered.type === "image";
    const backgroundOnly: boolean = hoveredIsImage && !['img', 'video', 'picture'].includes(el.tagName.toLowerCase());
    if (backgroundOnly && !hasSingleBackgroundSource(el)) {
      send({ type: "MEDIA_DELETE_UNSUPPORTED" });
      setToolbarMode(false);
      return;
    }
    const strategy: DeleteStrategy | null = backgroundOnly ? null : classifyDeleteStrategy(el);
    const dispatchResult = backgroundOnly ? DELETE_DISPATCH_RESULT.Deferred
      : dispatchElementDelete(el, strategy, { deferDirectDelete: true });
    if (dispatchResult === DELETE_DISPATCH_RESULT.Refused) {
      send({ type: "MEDIA_DELETE_UNSUPPORTED" });
    }
    if (dispatchResult !== DELETE_DISPATCH_RESULT.Deferred || (!strategy && !hoveredIsImage)) {
      setToolbarMode(false);
      return;
    }

    const capturedIsVideo: boolean = hovered.type === "image" && !!hovered.isVideo;
    const capturedImageUrl: string | null = hovered.type === "image" ? hovered.imageUrl : null;
    const elRect = el.getBoundingClientRect();
    const devContext = extractDevContext(el);
    const preciseSelector = generatePreciseSelector(el);
    const imgEl = el.tagName.toLowerCase() === "img" ? (el as HTMLImageElement) : null;
    const elementInfo: BusElementInfo = {
      tagName: el.tagName.toLowerCase(),
      className: getElementClassName(el),
      id: el.id,
      dataId: devContext?.devId || "",
      textContent: "",
      computedStyles: {},
      rect: { top: elRect.top, left: elRect.left, width: elRect.width, height: elRect.height },
      selector: preciseSelector,
      preciseSelector,
      devContext,
    };
    const deletePayload: BusElementDeletePayload = {
      selector: preciseSelector,
      preciseSelector,
      devContext,
      elementInfo,
      isVideo: capturedIsVideo,
      imageUrl: capturedImageUrl,
      alt: imgEl?.alt || undefined,
      ...(strategy?.type === "container" ? { forceContainer: true } : {}),
    };
    if (backgroundOnly) {
      send({ type: "DELETE_BACKGROUND_IMAGE", data: deletePayload });
    } else if (strategy?.type === "content-image") {
      // A distinct event makes an older builder ignore this operation rather
      // than accidentally interpreting a field deletion as shared AST removal.
      send({ type: "DELETE_CONTENT_IMAGE", data: {
        ...deletePayload,
        contentField: { contentKey: strategy.contentKey, expectedCurrent: strategy.expectedCurrent },
      } });
    } else {
      send({ type: "DELETE_ELEMENT", data: deletePayload });
    }
    setToolbarMode(false);
  }, []);

  // Build the EDIT_WITH_AI payload for the toolbar's captured element
  const buildContextData = useCallback((selectionNumber?: number): BusAiEditContextPayload | null => {
    const el = toolbarElementRef.current;
    const hovered = toolbarHoveredElementRef.current;
    if (!el || !hovered) {
      console.error("[ElementHoverBar] buildContextData called but no element captured");
      return null;
    }

    const elRect = el.getBoundingClientRect();
    const devContext = extractDevContext(el);
    const preciseSelector = generatePreciseSelector(el);
    const isImg = hovered.type === "image";

    const data: BusAiEditContextPayload = {
      elementInfo: {
        tagName: el.tagName.toLowerCase(),
        className: getElementClassName(el),
        id: el.id,
        dataId: devContext?.devId || '', // Maps to DOM data-dev-id; named dataId for ElementInfo API compat
        textContent: isImg ? "" : (el.textContent || "").substring(0, 500),
        computedStyles: {},
        rect: { top: elRect.top, left: elRect.left, width: elRect.width, height: elRect.height },
        selector: preciseSelector,
        preciseSelector,
        devContext,
      },
      selector: preciseSelector,
      devContext,
      selectionNumber,
    };

    if (hovered.type === "image") {
      const imgEl = el.tagName.toLowerCase() === "img" ? (el as HTMLImageElement) : null;
      data.imageInfo = {
        type: imgEl ? "img" : "background",
        currentUrl: hovered.imageUrl,
        alt: imgEl?.alt || "",
      };
    }

    return data;
  }, []);

  // Reference: immediately show selection overlay and send context to chat
  const handleReference = useCallback(() => {
    const el = toolbarElementRef.current;
    if (!el) return;
    trackEventBus.click("devtools.toolbar.multi_select_add");
    trackEventBus.click("devtools.toolbar.add_as_reference");

    let selectionNumber: number | undefined;
    if (isMultiSelectActive) {
      if (el.hasAttribute("data-ai-selected-num")) return;
      selectionNumber = getNextSelectionNumber();
      const num = selectionNumber;
      addNumberedOverlay(el, num, () => {
        trackEventBus.click("devtools.toolbar.multi_select_remove");
        removeNumberedOverlay(num);
        send({ type: "REMOVE_SELECTION_FROM_PREVIEW", data: { number: num } });
      });
    } else {
      showSelectionOverlay(el);
    }
    const contextData = buildContextData(selectionNumber);
    if (contextData) send({ type: "EDIT_WITH_AI", data: contextData });
    setToolbarMode(false);
  }, [isMultiSelectActive, buildContextData]);

  // Sparkles: build context locally and open Quick Edit — no selection overlay,
  // no postMessage until the user submits the prompt
  const handleEditWithAI = useCallback((): void => {
    if (isCommerceMutationBlocked) return;

    trackEventBus.click("devtools.toolbar.sparkles");
    pendingContextRef.current = buildContextData();
    setToolbarMode(false);
    setQuickEditMode(true);
  }, [buildContextData, isCommerceMutationBlocked, setToolbarMode]);

  const handleShowProperties = useCallback((): void => {
    trackEventBus.click("devtools.toolbar.properties");
    focusPropertiesOnSwitchRef.current = true;
    setOpenMenu(null);
    setQuickEditMode(false);
  }, []);

  const handleBackToAiro = useCallback((): void => {
    trackEventBus.click("devtools.toolbar.back_to_airo");
    askAiroSourceRef.current = "back";
    setOpenMenu(null);
    setQuickEditMode(true);
  }, []);

  // AIROBUILD-1556: same context-capture pattern as Sparkles, opens popover.
  const handleEditClickAction = useCallback(() => {
    trackEventBus.click("devtools.toolbar.image_click_action");
    pendingContextRef.current = buildContextData();
    setToolbarMode(false);
    setClickActionMode(true);
  }, [buildContextData]);

  // Reposition: button-based pan/zoom on the media element.
  // Keep toolbarMode true so the toolbar stays visible with directional controls.
  const repositionStateRef = useRef<MediaRepositionState>(DEFAULT_REPOSITION_STATE);
  const repositionOriginalRef = useRef<MediaRepositionState>(DEFAULT_REPOSITION_STATE);
  const repositionParentOverflowRef = useRef<string>("");
  const zoomBeforeFullImageRef = useRef<number>(MIN_ZOOM);
  const [repoUi, setRepoUi] = useState<MediaRepositionState>(DEFAULT_REPOSITION_STATE);
  // Which reposition button to briefly highlight when its keyboard shortcut fires
  const [activeRepoButton, setActiveRepoButton] = useState<string | null>(null);
  const activeRepoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashRepoButton = useCallback((id: string) => {
    if (activeRepoTimerRef.current) clearTimeout(activeRepoTimerRef.current);
    setActiveRepoButton(id);
    activeRepoTimerRef.current = setTimeout(() => setActiveRepoButton(null), 150);
  }, []);

  const handleReposition = useCallback(() => {
    trackEventBus.click("devtools.toolbar.reposition_media");
    const el = toolbarElementRef.current;
    if (el) {
      const s = readRepositionState(el);
      repositionStateRef.current = s;
      repositionOriginalRef.current = { ...s };
      zoomBeforeFullImageRef.current = s.zoom;
      // Capture parent's original overflow so cancel can restore it
      repositionParentOverflowRef.current = el.parentElement?.style.overflow ?? "";
      setRepoUi(s);
    }
    setRepositionMode(true);
  }, []);

  const applyRepositionNudge = useCallback((dx: number, dy: number, dz: number) => {
    const el = toolbarElementRef.current;
    if (!el) return;
    const prev: MediaRepositionState = repositionStateRef.current;
    const panAvailability: MediaPanAvailability = getMediaPanAvailability(el, prev.zoom, prev.showFullImage);
    if ((dx !== 0 && !panAvailability.horizontal) || (dy !== 0 && !panAvailability.vertical)) return;
    // Per-direction tracking — each direction is a separate EID for FS funnels
    if (dz > 0) trackEventBus.click("devtools.toolbar.reposition_zoom_in");
    else if (dz < 0) trackEventBus.click("devtools.toolbar.reposition_zoom_out");
    else if (dx < 0) trackEventBus.click("devtools.toolbar.reposition_move_left");
    else if (dx > 0) trackEventBus.click("devtools.toolbar.reposition_move_right");
    else if (dy < 0) trackEventBus.click("devtools.toolbar.reposition_move_up");
    else if (dy > 0) trackEventBus.click("devtools.toolbar.reposition_move_down");
    const newZoom: number = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom + dz));
    const newState: MediaRepositionState = {
      panX: clampPan(prev.panX + dx),
      panY: clampPan(prev.panY + dy),
      zoom: newZoom,
      showFullImage: prev.showFullImage,
    };
    repositionStateRef.current = newState;
    setRepoUi(newState);
    applyRepositionStyles(el, newState);
  }, []);

  const toggleShowFullImage = useCallback(() => {
    const el = toolbarElementRef.current;
    if (!el) return;
    const prev: MediaRepositionState = repositionStateRef.current;
    const showFullImage: boolean = !prev.showFullImage;
    trackEventBus.click(showFullImage
      ? "devtools.toolbar.reposition_show_full_image"
      : "devtools.toolbar.reposition_fill_frame");
    if (showFullImage) zoomBeforeFullImageRef.current = prev.zoom;
    const newState: MediaRepositionState = {
      ...prev,
      zoom: showFullImage ? MIN_ZOOM : zoomBeforeFullImageRef.current,
      showFullImage,
    };
    repositionStateRef.current = newState;
    setRepoUi(newState);
    applyRepositionStyles(el, newState);
  }, []);

  const handleRepositionSave = useCallback(() => {
    const el = toolbarElementRef.current;
    if (!el) return;
    const repoState: MediaRepositionState = repositionStateRef.current;
    trackEventBus.click("devtools.toolbar.reposition_media_save");
    const elRect = el.getBoundingClientRect();
    const devContext = extractDevContext(el);
    const preciseSelector = generatePreciseSelector(el);
    const tag = el.tagName.toLowerCase();
    let mediaSrc = "";
    if (tag === "img") {
      mediaSrc = (el as HTMLImageElement).getAttribute("src") || "";
    } else if (tag === "video") {
      mediaSrc = (el as HTMLVideoElement).getAttribute("src")
        || el.querySelector("source")?.getAttribute("src")
        || "";
    }
    const elementInfo: BusElementInfo = {
      tagName: el.tagName.toLowerCase(),
      className: getElementClassName(el),
      id: el.id,
      dataId: devContext?.devId || "",
      textContent: "",
      computedStyles: {},
      rect: { top: elRect.top, left: elRect.left, width: elRect.width, height: elRect.height },
      selector: preciseSelector,
      preciseSelector,
      devContext,
    };
    send({
      type: "REPOSITION_MEDIA_ELEMENT",
      data: {
        selector: preciseSelector,
        preciseSelector,
        devContext,
        elementInfo,
        imageSrc: mediaSrc,
        panX: repoState.panX,
        panY: repoState.panY,
        zoom: repoState.zoom,
        showFullImage: repoState.showFullImage,
      },
    });
    setRepositionMode(false);
  }, []);

  const handleRepositionCancel = useCallback(() => {
    trackEventBus.click("devtools.toolbar.reposition_media_cancel");
    // Revert to the state captured when reposition mode was entered
    const el = toolbarElementRef.current;
    if (el) {
      const orig = repositionOriginalRef.current;
      repositionStateRef.current = orig;
      setRepoUi(orig);
      applyRepositionStyles(el, orig);
      // Restore the parent's original overflow style
      if (el.parentElement) {
        el.parentElement.style.overflow = repositionParentOverflowRef.current;
      }
    }
    setRepositionMode(false);
  }, []);

  // Keyboard shortcuts while reposition mode is active:
  // Arrow keys → pan, +/= → zoom in, - → zoom out, Enter → save, Escape → cancel
  useEffect(() => {
    if (!repositionMode) return;
    const handleKey = (e: KeyboardEvent): void => {
      // Ignore if user is typing in an input/textarea
      const tag = (e.target as HTMLElement).tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          flashRepoButton("left");
          applyRepositionNudge(-PAN_STEP, 0, 0);
          break;
        case "ArrowRight":
          e.preventDefault();
          flashRepoButton("right");
          applyRepositionNudge(PAN_STEP, 0, 0);
          break;
        case "ArrowUp":
          e.preventDefault();
          flashRepoButton("up");
          applyRepositionNudge(0, -PAN_STEP, 0);
          break;
        case "ArrowDown":
          e.preventDefault();
          flashRepoButton("down");
          applyRepositionNudge(0, PAN_STEP, 0);
          break;
        case "+":
        case "=":
          e.preventDefault();
          flashRepoButton("zoomIn");
          applyRepositionNudge(0, 0, ZOOM_STEP);
          break;
        case "-":
          e.preventDefault();
          flashRepoButton("zoomOut");
          applyRepositionNudge(0, 0, -ZOOM_STEP);
          break;
        case "Enter":
          e.preventDefault();
          handleRepositionSave();
          break;
        case "Escape":
          e.preventDefault();
          handleRepositionCancel();
          break;
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      if (activeRepoTimerRef.current) {
        clearTimeout(activeRepoTimerRef.current);
        activeRepoTimerRef.current = null;
      }
    };
  }, [repositionMode, applyRepositionNudge, handleRepositionSave, handleRepositionCancel, flashRepoButton]);

  const handleQuickEditSubmit = useCallback((prompt: string) => {
    if (isCommerceMutationBlocked) return;
    trackEventBus.click("devtools.toolbar.quick_edit_submit");
    const contextData: BusAiEditContextPayload | null = pendingContextRef.current ?? buildContextData();
    if (contextData) send({ type: "EDIT_WITH_AI", data: contextData });
    pendingContextRef.current = null;
    send({ type: "QUICK_EDIT_SEND", data: { prompt } });
    setQuickEditDraft("");
    setQuickEditMode(false);
    if (askAiroToolbarEnabled || isNonTextBarMode) setToolbarMode(false);
  }, [buildContextData, setToolbarMode, askAiroToolbarEnabled, isNonTextBarMode, isCommerceMutationBlocked]);

  const handleQuickEditDismiss = useCallback(() => {
    trackEventBus.click("devtools.toolbar.quick_edit_dismiss");
    setQuickEditDraft("");
    setQuickEditMode(false);
    if (!askAiroToolbarEnabled) {
      if (isNonTextBarMode) setToolbarMode(false);
      return;
    }
    setToolbarMode(false);
    pendingContextRef.current = null;
    clearSelectionOverlay();
    onDismiss?.();
  }, [setToolbarMode, onDismiss, askAiroToolbarEnabled, isNonTextBarMode]);

  const handleClickActionSubmit = useCallback(
    (prompt: string, source?: string, action?: BusManualEditActionPayload, embedsPageDetails?: boolean) => {
      trackEventBus.click("devtools.toolbar.image_click_action_submit");
      if (pendingContextRef.current) {
        send({ type: "EDIT_WITH_AI", data: pendingContextRef.current });
        pendingContextRef.current = null;
      }
      send({
        type: "QUICK_EDIT_SEND",
        data: {
          prompt,
          ...(source ? { source } : {}),
          ...(action ? { action } : {}),
          ...(embedsPageDetails ? { embedsPageDetails: true } : {}),
        },
      });
      setClickActionMode(false);
    },
    [],
  );

  const handleClickActionDismiss = useCallback(() => {
    trackEventBus.click("devtools.toolbar.image_click_action_dismiss");
    setClickActionMode(false);
    pendingContextRef.current = null;
  }, []);

  const elementIsClickable = isClickable(element);
  const followTarget = elementIsClickable
    ? resolveFollowTarget(toolbarElementRef.current || element)
    : null;
  const handleFollow = useCallback(() => {
    const el = toolbarElementRef.current;
    if (!el) return;
    trackEventBus.click("devtools.link_follow.open");
    followClickableElement(el);
  }, []);

  // Fix (proofread): see useTextFix for the request lifecycle. We capture the
  // toolbar's element ref at click time so the action targets the element the
  // user clicked, not whatever the cursor has since hovered onto.
  const handleFix = useCallback(() => {
    const el = toolbarElementRef.current;
    if (!el) return;
    fix.request(el);
  }, [fix.request]);

  const handleFixAccept = useCallback(() => {
    const el = toolbarElementRef.current;
    if (!el) return;
    trackEventBus.click("devtools.toolbar.text_fix_accept");
    fix.accept(el);
    setToolbarMode(false);
  }, [fix.accept]);

  const handleFixReject = useCallback(() => {
    trackEventBus.click("devtools.toolbar.text_fix_reject");
    fix.reject();
  }, [fix.reject]);

  const anchorIsItselfASelectableContainer: boolean =
    hoveredElement.type !== "container" && isSelectableContainer(element);
  const parentContainer: HTMLElement | null = useMemo((): HTMLElement | null => {
    if (!onSelectParent) return null;
    if (anchorIsItselfASelectableContainer) return element;
    return findSelectableContainerAncestor(element);
  }, [element, anchorIsItselfASelectableContainer, onSelectParent]);
  const handleSelectParent = useCallback(() => {
    if (!parentContainer || !onSelectParent) return;
    trackEventBus.click("devtools.toolbar.select_parent");
    onSelectParent(parentContainer);
  }, [parentContainer, onSelectParent]);
  const handleDismiss = useCallback(() => {
    if (!onDismiss) return;
    trackEventBus.click("devtools.toolbar.dismiss_selection");
    onDismiss();
  }, [onDismiss]);

  if (!askAiroToolbarEnabled && quickEditMode) {
    return (
      <QuickEditBar
        style={barStyle}
        onSubmit={handleQuickEditSubmit}
        onDismiss={handleQuickEditDismiss}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        speech={speech}
      />
    );
  }

  if (clickActionMode) {
    const imgEl = element.tagName.toLowerCase() === "img" ? (element as HTMLImageElement) : null;
    return (
      <ImageActionPopover
        style={barStyle}
        onSubmit={handleClickActionSubmit}
        onDismiss={handleClickActionDismiss}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        existingLink={existingLink}
        isLoopRendered={isImageLoopRendered}
        targetAlt={imgEl?.alt || ""}
        targetSrc={imgEl?.getAttribute("src") || ""}
      />
    );
  }

  // The Fix-flow diff popover replaces the toolbar at the same anchor point —
  // same pattern as QuickEditBar — so the user's eye doesn't have to track to
  // a different spot to choose Accept/Reject. Both share `barStyle`, which
  // uses the popover's clearance threshold so they always agree on placement.
  if (fix.state.status === "preview") {
    // The popover diffs the human-readable text view of each HTML string —
    // tags would be noise in the diff. `htmlStringToDisplayText` parses the
    // HTML and recursively flattens, treating `<br>` as `\n`.
    const oldDisplay = htmlStringToDisplayText(fix.state.oldHtml);
    const newDisplay = htmlStringToDisplayText(fix.state.newHtml);
    return (
      <TextFixPopover
        style={barStyle}
        oldText={oldDisplay}
        newText={newDisplay}
        onAccept={handleFixAccept}
        onReject={handleFixReject}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      />
    );
  }

  if (!toolbarMode) return null;

  const repositionElement: HTMLElement = toolbarElementRef.current ?? element;
  const panAvailability: MediaPanAvailability = getMediaPanAvailability(repositionElement, repoUi.zoom, repoUi.showFullImage);
  const canLeft: boolean = panAvailability.horizontal && repoUi.panX > 0;
  const canRight: boolean = panAvailability.horizontal && repoUi.panX < 100;
  const canUp: boolean = panAvailability.vertical && repoUi.panY > 0;
  const canDown: boolean = panAvailability.vertical && repoUi.panY < 100;
  const canZoomIn: boolean = repoUi.zoom < MAX_ZOOM - 0.001;
  const canZoomOut: boolean = repoUi.zoom > MIN_ZOOM + 0.001;

  const deleteButton: React.ReactNode = showDeleteAction ? (
    <HoverBarButton
      onClick={handleDelete}
      title={t("devtools_delete_media_title", "Delete")}
      icon={<Trash2 width={15} height={15} />}
      testId="element-delete-button"
    />
  ) : null;

  const referenceButton: React.ReactNode = (
    <HoverBarButton
      onClick={handleReference}
      title={t("devtools_reference_title", "Add as reference")}
      icon={<MessageSquarePlus width={15} height={15} />}
    />
  );

  const linkFollowBar: React.ReactNode = followTarget ? (
    <LinkFollowBar
      style={linkBarStyle}
      placement={linkBarPlacement}
      target={followTarget}
      onFollow={handleFollow}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    />
  ) : null;

  if (isNonTextBarMode && !repositionMode) {
    return (
      <>
        {linkFollowBar}
        <div
          data-airo-dev-tools
          style={{ ...barStyle, ...NON_TEXT_BAR_GROUP_STYLES }}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        >
          <HoverBar style={{ flexShrink: 0 }} appearance="solid">
            {deleteButton}
            {referenceButton}
          </HoverBar>
          <QuickEditBar
            style={{ flex: 1, minWidth: 0 }}
            draft={quickEditDraft}
            onDraftChange={setQuickEditDraft}
            onSubmit={handleQuickEditSubmit}
            onDismiss={handleQuickEditDismiss}
            speech={speech}
            showDismiss={false}
          />
        </div>
      </>
    );
  }


  return (
    <>
      {linkFollowBar}
      <HoverBar style={barStyle} appearance="solid" ariaLabel={quickEditMode && !repositionMode ? t("devtools_ask_airo", "Ask Airo") : repositionMode ? t("devtools_reposition_toolbar_label", "Reposition image") : isImage ? t("devtools_image_toolbar_label", "Image tools") : elementIsText ? t("devtools_text_toolbar_label", "Text formatting") : t("devtools_element_toolbar_label", "Element tools")} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
        <div
          key={quickEditMode && !repositionMode ? "ask" : "properties"}
          ref={toolbarViewRef}
          tabIndex={-1}
          data-airo-toolbar-view={askAiroToolbarEnabled ? (quickEditMode && !repositionMode ? "ask" : "properties") : undefined}
          style={{ display: "flex", alignItems: "center", gap: "4px", outline: "none", minWidth: quickEditMode && !repositionMode ? "min(400px, calc(90vw - 12px))" : undefined }}
        >
        {quickEditMode && !repositionMode ? (
          <QuickEditBar
            embedded
            autoFocus={!element.ownerDocument.activeElement?.closest('[contenteditable]:not([contenteditable="false"])')}
            draft={quickEditDraft}
            onDraftChange={setQuickEditDraft}
            onSubmit={handleQuickEditSubmit}
            onDismiss={handleQuickEditDismiss}
            onProperties={handleShowProperties}
            speech={speech}
          />
        ) : repositionMode ? (
          <>
                  <HoverBarButton
                    onClick={() => applyRepositionNudge(-PAN_STEP, 0, 0)}
                    title={t("devtools_reposition_move_left", "Move left")}
                    icon={<ChevronLeft width={15} height={15} />}
                    disabled={!canLeft}
                    active={activeRepoButton === "left"}
                  />
                  <HoverBarButton
                    onClick={() => applyRepositionNudge(PAN_STEP, 0, 0)}
                    title={t("devtools_reposition_move_right", "Move right")}
                    icon={<ChevronRight width={15} height={15} />}
                    disabled={!canRight}
                    active={activeRepoButton === "right"}
                  />
                  <HoverBarButton
                    onClick={() => applyRepositionNudge(0, -PAN_STEP, 0)}
                    title={t("devtools_reposition_move_up", "Move up")}
                    icon={<ChevronUp width={15} height={15} />}
                    disabled={!canUp}
                    active={activeRepoButton === "up"}
                  />
                  <HoverBarButton
                    onClick={() => applyRepositionNudge(0, PAN_STEP, 0)}
                    title={t("devtools_reposition_move_down", "Move down")}
                    icon={<ChevronDown width={15} height={15} />}
                    disabled={!canDown}
                    active={activeRepoButton === "down"}
                  />
                  <HoverBarDivider />
                  <HoverBarButton
                    onClick={() => applyRepositionNudge(0, 0, ZOOM_STEP)}
                    title={t("devtools_reposition_zoom_in", "Zoom in")}
                    icon={<ZoomIn width={15} height={15} />}
                    disabled={!canZoomIn}
                    active={activeRepoButton === "zoomIn"}
                  />
                  <HoverBarButton
                    onClick={() => applyRepositionNudge(0, 0, -ZOOM_STEP)}
                    title={t("devtools_reposition_zoom_out", "Zoom out")}
                    icon={<ZoomOut width={15} height={15} />}
                    disabled={!canZoomOut}
                    active={activeRepoButton === "zoomOut"}
                  />
                  {!isBackdrop && (
                    <HoverBarButton
                      onClick={toggleShowFullImage}
                      title={t("devtools_reposition_show_full_image", "Show full image")}
                      icon={<Expand width={15} height={15} />}
                      active={repoUi.showFullImage}
                      pressed={repoUi.showFullImage}
                      testId="reposition-show-full-image-button"
                    />
                  )}
            <HoverBarDivider />
            <HoverBarButton
              onClick={handleRepositionSave}
              title={t("devtools_reposition_done", "Done")}
              icon={<Check width={15} height={15} />}
              label={t("devtools_reposition_done", "Done")}
            />
            <HoverBarButton
              onClick={handleRepositionCancel}
              title={t("devtools_reposition_cancel", "Cancel")}
              icon={<X width={15} height={15} />}
            />
          </>
        ) : (
          <>
            {askAiroToolbarEnabled && !isCommerceMutationBlocked && (
              <>
                <HoverBarButton
                  onClick={handleBackToAiro}
                  title={t("devtools_back_to_airo", "Back to Ask Airo")}
                  icon={<ChevronLeft width={20} height={20} />}
                  testId="element-back-to-airo"
                />
                <HoverBarDivider />
              </>
            )}
            {parentContainer && (
              <HoverBarButton
                onClick={handleSelectParent}
                title={t("devtools_select_parent_title", "Select the section around this")}
                icon={<ChevronUp width={15} height={15} />}
                testId="element-select-parent"
              />
            )}
            {showImageActions && (
              <>
                <HoverBarButton
                  testId="element-replace-media"
                  onClick={handleReplace}
                  disabled={mediaEditLocked}
                  title={mediaEditLocked ? mediaEditLockedHint : t("devtools_image_replace_title", "Replace image")}
                  icon={<Image width={15} height={15} />}
                  label={t("devtools_image_replace", "Replace")}
                />
                {!isVideo && (
                  <HoverBarButton
                    onClick={handleModify}
                    disabled={mediaEditLocked}
                    title={mediaEditLocked ? mediaEditLockedHint : t("devtools_image_modify_title", "Modify image")}
                    icon={<Pencil width={15} height={15} />}
                    label={t("devtools_image_modify", "Modify")}
                  />
                )}
                {showClickActionAction && (
                  <HoverBarButton
                    onClick={handleEditClickAction}
                    title={t("devtools_image_click_action_title", "Set click action")}
                    icon={<MousePointerClick width={15} height={15} />}
                    label={t("devtools_image_click_action", "On click")}
                  />
                )}
                <HoverBarButton
                  onClick={handleReposition}
                  title={t("devtools_reposition_title", "Reposition")}
                  icon={<Move width={15} height={15} />}
                />
              </>
            )}
            {deleteButton}
            {(elementIsText || isBoundTextFormatEligible) && (
              <>
                {/* Font styles belong to the source element, including when its text is bound. */}
                <FontFamilyButton selectedElement={isBoundTextFormatEligible ? boundFormatElement : targetEl} {...menuController("font")} popoverPlacement={fontPickerPlacement} />
                <HoverBarDivider />
              </>
            )}
            {isBoundTextFormatEligible && (
              <FormatOverrideControls selectedElement={boundFormatElement} colorMenu={menuController("color")} popoverPlacement={colorPickerPlacement} />
            )}
            {elementIsText && (
              <>
                <BoldButton selectedElement={targetEl} />
                <ItalicButton selectedElement={targetEl} />
                <TextColorButton selectedElement={targetEl} {...menuController("color")} popoverPlacement={colorPickerPlacement} />
                <TextSizeStepperButton selectedElement={targetEl} {...menuController("size")} />
                {isTextBlockElement(element) && (
                  <TextAlignButton selectedElement={targetEl} {...menuController("align")} />
                )}
                {fixEligible && <TextFixButton state={fix.state} onFix={handleFix} />}
              </>
            )}
            {showListControl && <ListTypeButton selectedElement={targetEl} {...menuController("list")} />}
            {(hasEditingControls || showDeleteAction) && <HoverBarDivider />}
            {referenceButton}
            {!askAiroToolbarEnabled && !isCommerceMutationBlocked && (
              <HoverBarButton
                onClick={handleEditWithAI}
                title={t("devtools_ask_airo", "Ask Airo")}
                label={t("devtools_ask_airo", "Ask Airo")}
                icon={<Sparkles width={15} height={15} />}
              />
            )}
            {onDismiss && (
              <>
                <span style={{ width: "1px", height: "20px", background: "rgba(0,0,0,0.15)", alignSelf: "center" }} />
                <HoverBarButton
                  onClick={handleDismiss}
                  title={t("devtools_dismiss_selection_title", "Dismiss selection")}
                  icon={<X width={15} height={15} />}
                  testId="element-dismiss-selection"
                />
              </>
            )}
          </>
        )}
        </div>
      </HoverBar>
    </>
  );
}
