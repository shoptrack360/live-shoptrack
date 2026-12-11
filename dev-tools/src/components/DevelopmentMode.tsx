import { isCheckpointHmrEnabled } from '../utils/hmr-gate-relay';
import { installVisualReceiver, refreshSource } from '../visual-edit/install';
import {
  applyCheckpoint,
  prepareCheckpointReload,
  revealRouteAfterCheckpoint,
} from '../visual-edit/checkpoint-client';
import { getMountedRouteRegistry } from '../router-contract';
import { useState, useEffect, useCallback, useRef, type Dispatch, type SetStateAction } from 'react';
import { getTextEditSessionId, receiveTextEditCapabilityState } from '../utils/text-edit-decision';
import { safePostMessage, isOriginAllowed } from '../utils/postMessage';
import { send } from '../utils/eventBus';
import { captureAndResizeScreenshot, captureViewportScreenshot } from '../utils/screenshot';
import {
  buildVisitList,
  captureDomSnapshot,
  createDomSnapshotWalkCoordinator,
  type DetachedNode,
  raceOrSuperseded,
  restoreInjectedNodes,
  stripInjectedNodes,
  waitForHmrSettle,
  waitForRouteSettle,
} from '../utils/dom-snapshot';
import type { RouteSnapshot } from '../utils/eventBus';
import { showSelectionOverlay } from '../utils/selection-overlay';
import { useEditMode } from '../hooks/useEditMode';
import { useComplianceFieldEditor } from '../hooks/useComplianceFieldEditor';
import { usePendingEditTarget } from '../hooks/usePendingEditTarget';
import { usePreviewEditInteraction } from '../hooks/usePreviewEditInteraction';
import AnnotationMode from './AnnotationMode';
import { EditHoverElementTag } from './EditHoverElementTag';
import { SelectionHoverPreview } from './SelectionHoverPreview';
import ElementHoverBar from './ElementHoverBar';
import { PreviewEditAffordance } from './PreviewEditAffordance';
import { setTranslations } from '../utils/translations';
import { discoverRoutes, resolveRouteForModule } from '../route-discovery';
import { handleMediaReplaceParentMessage } from '../utils/media-replace-messages';
import {
  collectMediaSlotDomMatches,
  COMPUTED_BG_CANDIDATES,
  insertVideoSiblingForSlot,
  insertBackgroundVideoForSlot,
  reconcileMediaSlotElement,
  isPictureFallbackImg,
  SLOT_URL_PREFIX_IMAGES as SLOT_URL_PREFIX,
  SLOT_URL_PREFIX_VIDEOS,
  extractSlotPath,
  extractPictureSlotPath,
  applyVersionToPictureSources,
  applyVersionToVideoPoster,
  videoOwnSrcMatchesSlot,
  holdPosterPlayback,
  releasePosterPlayback,
  removeOrphanedVideoSiblingForSlot,
  removeOrphanedInjectedVideosForRenderedVideo,
  setVersionedMediaSlotImageSource,
} from '../utils/media-slot-dom';
import { discardMediaSlotPreviewStash, revertMediaSlotPreview } from '../utils/media-slot-preview';
import {
  isInteractiveTapTarget,
  isManagedPath,
  hasManagedDocMarkup,
} from '../utils/element-detection';
import { getSectionName, setContainerSelectEnabled } from '../utils/container-selection';
import { getHoverElementLabel } from '../utils/hover-element-label';
import type { HoveredElement } from '../hooks/useImageHoverDetection';
import CarouselSlotEditNav from './CarouselSlotEditNav';
import { setCarouselSlotEdit, setCarouselToolbarPause } from '../utils/carousel-slot-edit';
import {
  bindCarouselSlotPanelSync,
  findCarouselGroupImage,
  findElementMatchingMediaPattern,
} from '../utils/carousel-slot-panel-sync';
import {
  resumeEditModeTimers,
  advancePausedCarouselTimers,
  getPausedCarouselTimerCount,
} from '../utils/edit-mode-timer-pause';
import {
  installHoverScopedFreeze,
  uninstallHoverScopedFreeze,
} from '../utils/edit-mode-hover-freeze';
import { HOVER_BAR_VIEWPORT_CHANGE_EVENT } from '../utils/hover-bar-placement';
import { applyThemePreview, revertThemePreview } from '../utils/theme-preview';
import { applyFontPreview, revertFontPreview } from '../utils/font-preview';

const ROUTE_REVEAL_STATUS = {
  navigated: 'navigated',
  reloading: 'reloading',
  failed: 'reveal_failed',
  checkpointBlocked: 'checkpoint_blocked',
  checkpointBusy: 'checkpoint_busy',
  checkpointSuperseded: 'checkpoint_superseded',
  revealSuperseded: 'reveal_superseded',
  revealTimeout: 'reveal_timeout',
} as const;
type RouteRevealStatus = (typeof ROUTE_REVEAL_STATUS)[keyof typeof ROUTE_REVEAL_STATUS];

export default function DevelopmentMode() {
  const [isEditModeActive, setIsEditModeActive] = useState(false); // off by default, parent enables via EDIT_MODE_ENABLED message
  const [queuedTextSaves, setQueuedTextSaves]: [boolean, Dispatch<SetStateAction<boolean>>] = useState<boolean>(false);
  const [cmsInlineEditEnabled, setCmsInlineEditEnabled] = useState(false); // off by default, parent sets via EDIT_MODE_ENABLED message payload
  const [isMultiSelectActive, setIsMultiSelectActive] = useState(false); // off by default, parent enables via MULTI_SELECT_ENABLED message
  const [isContainerSelectActive, setIsContainerSelectActive] = useState(false); // off by default, parent sets via EDIT_MODE_ENABLED message payload
  const [isPreviewDoubleClickEditEnabled, setIsPreviewDoubleClickEditEnabled] =
    useState<boolean>(false);
  const [isPreviewContainerSelectEnabled, setIsPreviewContainerSelectEnabled] =
    useState<boolean>(false); // off until the builder says so; an older builder never sends it
  const [isAskAiroToolbarEnabled, setIsAskAiroToolbarEnabled] = useState<boolean>(false);
  const [isNonTextBarEnabled, setIsNonTextBarEnabled] = useState<boolean>(false); // off by default, parent enables via NON_TEXT_BAR_ENABLED message
  const [isAnnotationModeActive, setIsAnnotationModeActive] = useState(false); // off by default, parent enables via ANNOTATION_MODE_ENABLED message
  const [pausedCarouselCount, setPausedCarouselCount] = useState(0); // count of paused carousel-shaped timers — drives the edit-mode "Next slide" overlay
  const [, setTranslationsLoaded] = useState(0); // counter that always changes to force re-render
  const [pathname, setPathname] = useState(() => window.location.pathname); // updated synchronously on SPA navigation (see onNavigate)
  const [hasManagedMarkup, setHasManagedMarkup] = useState(false); // true once compliance markup is detected on the page (see effect below)

  // A "managed doc" is a /privacy or /terms page that actually carries the
  // compliance markup (data-editable / data-section). On those, the only editable
  // content is the annotated compliance fields (handled by useComplianceFieldEditor),
  // so the general inline editor must stand down. A plain pre-existing privacy/terms
  // page without the markup is NOT managed and keeps full inline editing.
  const isManagedDoc = isManagedPath(pathname) && hasManagedMarkup;

  const {
    hoveredElement,
    editingElement,
    toolbarMode,
    setToolbarMode,
    handleBarMouseEnter,
    handleBarMouseLeave,
    startEditing,
    openToolbarFor,
    saveStatus,
    pointerPosition,
    clearToolbarAnchor,
  } = useEditMode(isEditModeActive && !isManagedDoc, cmsInlineEditEnabled, isMultiSelectActive, { queuedSaves: queuedTextSaves })

  const { affordance } = usePreviewEditInteraction({
    previewActive: !isEditModeActive,
    editInteractionEnabled: isPreviewDoubleClickEditEnabled,
    cmsInlineEditEnabled,
  });

  usePendingEditTarget(isEditModeActive && !isManagedDoc, {
    startEditing,
    openToolbarFor,
  });

  // Compliance docs: highlight + inline-edit field values and toggle boolean
  // sections, gated to edit mode like every other inline-editing affordance.
  // Self-managing; only acts on /privacy and /terms pages with the annotated
  // markup, and tears its affordances down when edit mode is switched off.
  useComplianceFieldEditor(isEditModeActive);
  const [quickEditActive, setQuickEditActive] = useState(false);

  // Hover alone is not a selection. Chat references also stay separate from
  // the element toolbar and inline editor so they can keep driving chat.
  const isElementSelected: boolean =
    isEditModeActive && (toolbarMode || quickEditActive || Boolean(editingElement));
  useEffect(function reportElementSelection(): void {
    send({ type: 'PREVIEW_ELEMENT_SELECTION_CHANGED', selected: isElementSelected });
  }, [isElementSelected]);
  useEffect(function clearElementSelectionOnUnmount(): () => void {
    return (): void => send({ type: 'PREVIEW_ELEMENT_SELECTION_CHANGED', selected: false });
  }, []);

  useEffect(
    function mirrorContainerSelectFlagToModuleScope() {
      setContainerSelectEnabled(
        isEditModeActive ? isContainerSelectActive : isPreviewContainerSelectEnabled
      );
    },
    [isEditModeActive, isContainerSelectActive, isPreviewContainerSelectEnabled]
  );

  const frozenElementRef = useRef(hoveredElement);

  const handleSelectParent = useCallback(
    (container: HTMLElement) => {
      const anchor: HoveredElement = { type: 'container', element: container };
      // Parent selection explicitly moves the toolbar, including during quick edit.
      frozenElementRef.current = anchor;
      openToolbarFor(anchor);
    },
    [openToolbarFor]
  );

  // Toolbar mode blocks hover drift in useImageHoverDetection, so a new anchor
  // there is an explicit selection. Auxiliary inputs keep their frozen anchor.
  if ((!quickEditActive || toolbarMode) && hoveredElement) {
    frozenElementRef.current = hoveredElement;
  }

  // Keep the toolbar pinned during hover; explicit selection updates the ref above.
  const effectiveElement =
    toolbarMode || quickEditActive ? frozenElementRef.current : hoveredElement;

  // Visual context capture for AI assistance
  useEffect(() => {
    let activeSection = 'unknown';
    let visibleSections: { name: string; id?: string; visible_area: number }[] = [];
    let sectionsObserver: IntersectionObserver | null = null;
    let isScriptReady = false;

    // Cached visual context for instant responses
    let cachedContext = {
      page: window.location.pathname + window.location.search + window.location.hash,
      scroll_position: { x: 0, y: 0 },
      active_section: 'unknown',
      visible_sections: [] as { name: string; id?: string; visible_area: number }[],
      viewport: { width: window.innerWidth, height: window.innerHeight },
      timestamp: Date.now(),
      script_ready: false,
    };

    // Update cached context
    const updateCachedContext = () => {
      cachedContext = {
        page: window.location.pathname + window.location.search + window.location.hash,
        scroll_position: {
          x: window.scrollX || window.pageXOffset || 0,
          y: window.scrollY || window.pageYOffset || 0,
        },
        active_section: activeSection,
        visible_sections: visibleSections,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
        },
        timestamp: Date.now(),
        script_ready: isScriptReady,
      };
    };

    const emitScrollPositionUpdate = () => {
      send({
        type: 'SCROLL_POSITION_UPDATE',
        scrollX: window.scrollX,
        scrollY: window.scrollY,
      });
    };

    function clearStalePreviewStorage(): void {
      localStorage.removeItem('airo-dev-original-theme');
      localStorage.removeItem('airo-dev-preview-theme');
      localStorage.removeItem('airo-dev-original-font');
    }

    clearStalePreviewStorage();

    // Media version cache-busting via MutationObserver
    // Watches for dynamically added/changed images and applies version params
    // Use a single mutable state object to avoid closure-capture drift when async callbacks update values
    const mediaState = {
      versions: {} as Record<string, string>,
      types: {} as Record<string, string>,
      captions: {} as Record<string, string>,
    };
    // Track slots recently updated by RELOAD_MEDIA_SLOT to prevent HMR-driven patchAllImages
    // from reverting them with stale manifest data (race between postMessage and file-watcher)
    const recentSlotOverrides: Record<string, number> = {};
    const RECENT_OVERRIDE_WINDOW_MS: number = 5000;

    function isRecentlyOverridden(slot: string): boolean {
      const overrideTime: number | undefined = recentSlotOverrides[slot];
      return overrideTime !== undefined && Date.now() - overrideTime < RECENT_OVERRIDE_WINDOW_MS;
    }

    // A committed mediaType stays protected until the manifest reports that same type
    // back — not just for a fixed window — so a slow-resolving manifest fetch can never
    // outlast the protection and revert a commit. Mirrors public/airo-video-slots.js's
    // committedSlots guard.
    const committedSlotTypes: Record<string, string> = {};

    function ingestSlotType(slot: string, mediaType: string): void {
      const committed: string | undefined = committedSlotTypes[slot];
      if (committed !== undefined) {
        if (committed !== mediaType) return;
        delete committedSlotTypes[slot];
      }
      mediaState.types[slot] = mediaType;
    }

    let mediaObserver: MutationObserver | null = null;

    function applyVersionToUrl(url: string): string | null {
      const extracted = extractSlotPath(url);
      if (!extracted) return null;

      const version = mediaState.versions[extracted.slotPath];
      if (!version) return null;

      try {
        const parsed = new URL(url, window.location.origin);
        if (parsed.searchParams.get('_v') === version) return null; // already correct
        parsed.searchParams.set('_v', version);
        return parsed.toString();
      } catch {
        return null;
      }
    }

    /** Version-bust `srcImg`'s src, apply its caption as alt text, and — if the slot is
     *  mediaType 'video' — upgrade `host` to a <video> sibling. `host` and `srcImg` are the
     *  same element for a bare <img>; for a <picture>, `host` is the <picture> (so it, not
     *  just its fallback img, gets hidden/patched) and `srcImg` is its fallback <img>.
     *  `slotOverride`, when given, is used instead of re-deriving the slot from `srcImg.src`
     *  — a <picture> resolves it via `extractPictureSlotPath` since the slot may live only
     *  in a <source srcset>, not the fallback img. */
    function patchMediaHost(
      host: HTMLElement,
      srcImg: HTMLImageElement,
      slotOverride?: { slotPath: string; prefix: string } | null
    ): void {
      if (!srcImg.src) return;
      const patched: string | null = applyVersionToUrl(srcImg.src);
      if (patched) setVersionedMediaSlotImageSource(srcImg, patched);

      // Apply caption as alt text if the image doesn't already have meaningful alt
      const extracted: { slotPath: string; prefix: string } | null =
        slotOverride !== undefined ? slotOverride : extractSlotPath(srcImg.src);
      if (extracted) {
        const caption: string | undefined = mediaState.captions[extracted.slotPath];
        if (caption && (!srcImg.alt || srcImg.alt === '' || srcImg.alt === 'image')) {
          srcImg.alt = caption;
        }
      }

      // Check if this slot has mediaType 'video' — if so, add a <video> sibling
      if (extracted && mediaState.types[extracted.slotPath] === 'video') {
        if (host.getAttribute('data-airo-video-patched')) return;
        const videoUrl: URL = new URL(
          window.location.origin + SLOT_URL_PREFIX_VIDEOS + extracted.slotPath
        );
        const version: string | undefined = mediaState.versions[extracted.slotPath];
        if (version) videoUrl.searchParams.set('_v', version);
        videoUrl.searchParams.set('_t', String(Date.now()));
        insertVideoSibling(host, videoUrl.toString(), extracted.slotPath, srcImg);
      }
    }

    function patchImageElement(img: HTMLImageElement): void {
      // A <picture>'s fallback img is patched as part of its picture host below, so
      // the video-upgrade check runs against the picture, not just the hidden fallback.
      if (isPictureFallbackImg(img)) {
        const picture: HTMLElement | null = img.closest('picture');
        if (picture) patchPictureElement(picture);
        return;
      }
      patchMediaHost(img, img);
    }

    /** Patch a <picture> host: the <picture> analog of patchImageElement, using its
     *  fallback <img> for src/slot lookup but the <picture> itself as the upgrade host. */
    function patchPictureElement(picture: HTMLElement): void {
      const fallbackImg: HTMLImageElement | null = picture.querySelector<HTMLImageElement>('img');
      if (!fallbackImg) return;
      const slotOverride: { slotPath: string; prefix: string } | null = extractPictureSlotPath(
        picture,
        fallbackImg
      );
      if (slotOverride)
        applyVersionToPictureSources(picture, slotOverride.slotPath, applyVersionToUrl);
      patchMediaHost(picture, fallbackImg, slotOverride);
    }

    /** Create a <video> element and insert it after the given <img> or <picture>, hiding
     *  the host. Removes any existing sibling video for this slot first to prevent
     *  orphans if React re-renders the host without removing the previous <video>.
     *  `styleSource` (the fallback <img> for a <picture> host) supplies sizing/classes. */
    function insertVideoSibling(
      host: HTMLElement,
      videoSrc: string,
      slotPath: string,
      styleSource?: HTMLElement
    ) {
      insertVideoSiblingForSlot(
        host,
        videoSrc,
        slotPath,
        mediaState.captions[slotPath],
        styleSource
      );
    }

    /** Upgrade a poster-only video host (not one of our injected siblings) to a video
     *  sibling if its poster's slot is mediaType 'video'. A host React reused already
     *  carries the patch flag; retarget that host's injected sibling to the current
     *  poster slot instead of leaving the previous slot's video in place. */
    function patchVideoPosterHost(video: HTMLVideoElement): void {
      if (
        video.hasAttribute('data-airo-video') ||
        video.hasAttribute('data-airo-bg-video') ||
        video.hasAttribute('data-airo-media-preview')
      )
        return;
      const posterSlot: { slotPath: string; prefix: string } | null = extractSlotPath(
        video.poster || video.getAttribute('poster') || ''
      );
      const posterPath: string | null = posterSlot?.slotPath ?? null;
      const posterIsVideo: boolean =
        posterPath !== null && mediaState.types[posterPath] === 'video';
      const ownMatches: boolean = posterPath !== null && videoOwnSrcMatchesSlot(video, posterPath);
      const sibling: Element | null = video.nextElementSibling;
      const injectedSibling: HTMLVideoElement | null =
        sibling instanceof HTMLVideoElement && sibling.hasAttribute('data-airo-video')
          ? sibling
          : null;

      if (video.getAttribute('data-airo-video-patched')) {
        if (
          posterIsVideo &&
          !ownMatches &&
          injectedSibling?.getAttribute('data-slot') === posterPath
        )
          return;
        if (injectedSibling) injectedSibling.remove();
        video.removeAttribute('data-airo-video-patched');
        video.style.display = '';
        if (posterSlot && slotTypeIsImage(posterSlot.slotPath) && !ownMatches)
          holdPosterPlayback(video);
      }

      if (!posterSlot || !posterIsVideo || ownMatches) return;
      if (!video.parentNode) return;
      removeOrphanedVideoSiblingForSlot(video, posterSlot.slotPath);
      const videoUrl: URL = new URL(
        window.location.origin + SLOT_URL_PREFIX_VIDEOS + posterSlot.slotPath
      );
      const version: string | undefined = mediaState.versions[posterSlot.slotPath];
      if (version) videoUrl.searchParams.set('_v', version);
      videoUrl.searchParams.set('_t', String(Date.now()));
      insertVideoSibling(video, videoUrl.toString(), posterSlot.slotPath);
    }

    /** A manifest slot is an image when it is present and not video. Matches the
     *  runtime isImageSlot rule, so generated and logo slots hold the same way. */
    function slotTypeIsImage(slotPath: string): boolean {
      return (
        Object.prototype.hasOwnProperty.call(mediaState.types, slotPath) &&
        mediaState.types[slotPath] !== 'video'
      );
    }

    /** Page load and observer passes must not pause an ordinary video that uses an
     *  image slot as its poster. A hold starts only when this code reveals a host it
     *  upgraded. This releases that hold once the poster is no longer an image.
     *  A provisional preview is marked and left held. */
    function holdImagePosterHost(video: HTMLVideoElement): void {
      if (
        video.hasAttribute('data-airo-video') ||
        video.hasAttribute('data-airo-bg-video') ||
        video.hasAttribute('data-airo-media-preview')
      )
        return;
      const posterSlot: { slotPath: string; prefix: string } | null = extractSlotPath(
        video.poster || video.getAttribute('poster') || ''
      );
      const shouldHold: boolean =
        !!posterSlot &&
        slotTypeIsImage(posterSlot.slotPath) &&
        !videoOwnSrcMatchesSlot(video, posterSlot.slotPath);
      if (!shouldHold) {
        if (video.style.display === 'none') return;
        releasePosterPlayback(video);
      }
    }

    /** Patch <video> elements: apply version params, remove if slot changed to image, or
     *  upgrade or retarget a poster-only host (see patchVideoPosterHost). */
    function patchVideoElement(video: HTMLVideoElement) {
      // Skip our own injected video siblings
      if (!video.hasAttribute('data-airo-video')) {
        patchVideoPosterHost(video);
        holdImagePosterHost(video);
        return;
      }
      if (!video.src) return;
      const slotPath = video.getAttribute('data-slot');
      if (!slotPath) return;
      if (slotTypeIsImage(slotPath)) {
        // Slot reverted to image — remove video, un-hide the patched img or picture host
        const prevHost = video.previousElementSibling as HTMLElement | null;
        if (prevHost?.getAttribute('data-airo-video-patched')) {
          prevHost.removeAttribute('data-airo-video-patched');
          prevHost.style.display = '';
          if (prevHost instanceof HTMLVideoElement) holdPosterPlayback(prevHost);
        }
        video.remove();
        return;
      }
      const version = mediaState.versions[slotPath];
      if (!version) return;
      try {
        const parsed = new URL(video.src, window.location.origin);
        if (parsed.searchParams.get('_v') === version) return;
        parsed.searchParams.set('_v', version);
        video.src = parsed.toString();
      } catch {
        // ignore
      }
    }

    function patchBackgroundImage(el: HTMLElement) {
      // Check inline style first, then fall back to computed style for CSS-class backgrounds
      let bgImage = el.style.backgroundImage;
      if (
        !bgImage ||
        bgImage === 'none' ||
        (!bgImage.includes(SLOT_URL_PREFIX) && !bgImage.includes(SLOT_URL_PREFIX_VIDEOS))
      ) {
        bgImage = window.getComputedStyle(el).backgroundImage;
      }
      if (!bgImage || bgImage === 'none') return;
      if (!bgImage.includes(SLOT_URL_PREFIX) && !bgImage.includes(SLOT_URL_PREFIX_VIDEOS)) return;
      const urlMatch = bgImage.match(/url\(["']?([^"')]+)["']?\)/);
      if (!urlMatch?.[1]) return;

      // Check if this background slot is a video — if so, insert a video element
      const extracted = extractSlotPath(urlMatch[1]);
      if (extracted && mediaState.types[extracted.slotPath] === 'video') {
        if (el.getAttribute('data-airo-video-bg-patched') === extracted.slotPath) return;
        const videoUrl = new URL(
          window.location.origin + SLOT_URL_PREFIX_VIDEOS + extracted.slotPath
        );
        const version = mediaState.versions[extracted.slotPath];
        if (version) videoUrl.searchParams.set('_v', version);
        videoUrl.searchParams.set('_t', String(Date.now()));
        insertBackgroundVideoForSlot(el, videoUrl.toString(), extracted.slotPath);
        return;
      }

      const patched = applyVersionToUrl(urlMatch[1]);
      if (patched) el.style.backgroundImage = `url("${patched}")`;
    }

    function patchAllImages() {
      document.querySelectorAll<HTMLImageElement>('img').forEach(patchImageElement);
      document
        .querySelectorAll<HTMLVideoElement>('video')
        .forEach((video: HTMLVideoElement): void => {
          patchVideoElement(video);
          applyVersionToVideoPoster(video, applyVersionToUrl);
        });
      // Use getComputedStyle for full scan to catch CSS-applied backgrounds,
      // not just inline styles (the MutationObserver can only detect inline changes)
      document.querySelectorAll<HTMLElement>('*').forEach((el) => {
        const bgImage = window.getComputedStyle(el).backgroundImage;
        if (
          !bgImage ||
          bgImage === 'none' ||
          (!bgImage.includes(SLOT_URL_PREFIX) && !bgImage.includes(SLOT_URL_PREFIX_VIDEOS))
        )
          return;
        const urlMatch = bgImage.match(/url\(["']?([^"')]+)["']?\)/);
        if (!urlMatch?.[1]) return;

        // Check if this background slot is a video — if so, insert a video element
        const extracted = extractSlotPath(urlMatch[1]);
        if (extracted && mediaState.types[extracted.slotPath] === 'video') {
          if (el.getAttribute('data-airo-video-bg-patched') === extracted.slotPath) return;
          const videoUrl = new URL(
            window.location.origin + SLOT_URL_PREFIX_VIDEOS + extracted.slotPath
          );
          const version = mediaState.versions[extracted.slotPath];
          if (version) videoUrl.searchParams.set('_v', version);
          videoUrl.searchParams.set('_t', String(Date.now()));
          insertBackgroundVideoForSlot(el, videoUrl.toString(), extracted.slotPath);
          return;
        }

        const patched = applyVersionToUrl(urlMatch[1]);
        if (patched) el.style.backgroundImage = `url("${patched}")`;
      });
    }

    // Set up the MutationObserver to catch dynamically rendered images
    mediaObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          if (mutation.target instanceof HTMLVideoElement) {
            const sourceChildChanged: boolean =
              Array.from(mutation.addedNodes).some(
                (n: Node): boolean => n instanceof HTMLSourceElement
              ) ||
              Array.from(mutation.removedNodes).some(
                (n: Node): boolean => n instanceof HTMLSourceElement
              );
            if (sourceChildChanged) {
              // A <source> inserted, removed, or replaced under this video changes
              // what videoOwnSrcMatchesSlot sees — reconcile the host, not just its
              // own src/poster attributes.
              removeOrphanedInjectedVideosForRenderedVideo(mutation.target);
              patchVideoPosterHost(mutation.target);
              holdImagePosterHost(mutation.target);
            }
          }
          for (const node of mutation.addedNodes) {
            if (!(node instanceof HTMLElement)) continue;
            if (node instanceof HTMLImageElement) {
              patchImageElement(node);
            } else if (node instanceof HTMLVideoElement) {
              removeOrphanedInjectedVideosForRenderedVideo(node);
              patchVideoPosterHost(node);
              holdImagePosterHost(node);
            }
            // Check descendants of added nodes
            node.querySelectorAll<HTMLImageElement>('img').forEach(patchImageElement);
            node
              .querySelectorAll<HTMLVideoElement>('video')
              .forEach((addedVideo: HTMLVideoElement): void => {
                patchVideoPosterHost(addedVideo);
                holdImagePosterHost(addedVideo);
              });
            // Check added element and descendants for background-images (inline or CSS-class)
            patchBackgroundImage(node);
            node
              .querySelectorAll<HTMLElement>(`[style*="background"], ${COMPUTED_BG_CANDIDATES}`)
              .forEach(patchBackgroundImage);
          }
        } else if (mutation.type === 'attributes') {
          const target = mutation.target as HTMLElement;
          if (mutation.attributeName === 'src' && target instanceof HTMLImageElement) {
            patchImageElement(target);
          } else if (mutation.attributeName === 'style') {
            patchBackgroundImage(target);
          } else if (
            target instanceof HTMLSourceElement &&
            (mutation.attributeName === 'srcset' || mutation.attributeName === 'src')
          ) {
            // A <source>'s own attributes changed — re-resolve and re-patch the
            // owning <picture>, since the slot the picture represents may have moved.
            // A bare <video><source> (no <picture> wrapper) reconciles via the video
            // host instead, since its own content — not a picture — represents the slot.
            const picture: HTMLElement | null = target.closest('picture');
            if (picture) {
              patchPictureElement(picture);
            } else {
              const video: HTMLVideoElement | null = target.closest('video');
              if (video) {
                removeOrphanedInjectedVideosForRenderedVideo(video);
                patchVideoPosterHost(video);
                holdImagePosterHost(video);
              }
            }
          } else if (target instanceof HTMLVideoElement && mutation.attributeName === 'poster') {
            applyVersionToVideoPoster(target, applyVersionToUrl);
            patchVideoPosterHost(target);
            holdImagePosterHost(target);
          } else if (target instanceof HTMLVideoElement && mutation.attributeName === 'src') {
            // The video's own content, not just its poster, decides whether it's a
            // poster-only match — re-evaluate when that content's src changes too.
            removeOrphanedInjectedVideosForRenderedVideo(target);
            patchVideoPosterHost(target);
            holdImagePosterHost(target);
          }
        }
      }
    });

    mediaObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'style', 'srcset', 'poster'],
    });

    // Load initial media state from manifest and subscribe to live HMR updates.
    // Uses fetch + import.meta.hot directly instead of the virtual module (which
    // never resolved through the dev-supervisor proxy, always hitting a CORS error).
    if (import.meta.env.MODE === 'development') {
      fetch('/airo-media.json')
        .then((r) => (r.ok ? r.json() : {}))
        .then(
          (
            manifest: Record<string, { lastUpdated?: string; mediaType?: string; caption?: string }>
          ) => {
            for (const [slot, data] of Object.entries(manifest)) {
              if (data.lastUpdated)
                mediaState.versions[slot] = String(new Date(data.lastUpdated).getTime());
              if (data.mediaType) ingestSlotType(slot, data.mediaType);
              if (data.caption && !isRecentlyOverridden(slot))
                mediaState.captions[slot] = data.caption;
            }
            patchAllImages();
          }
        )
        .catch((err) => {
          console.warn('[DevTools] media manifest fetch failed', err);
        });

      if (import.meta.hot) {
        const handleMediaVersionsUpdate = (data: {
          versions: Record<string, string>;
          mediaTypes: Record<string, string>;
          captions?: Record<string, string>;
        }) => {
          mediaState.versions = data.versions;
          // Apply new captions but preserve recent RELOAD_MEDIA_SLOT overrides
          if (data.captions) {
            for (const [slot, cap] of Object.entries(data.captions)) {
              if (isRecentlyOverridden(slot)) continue;
              mediaState.captions[slot] = cap;
            }
            for (const slot of Object.keys(mediaState.captions)) {
              if (!(slot in data.captions!) && !isRecentlyOverridden(slot)) {
                delete mediaState.captions[slot];
              }
            }
          }
          // Apply new mediaTypes but preserve a still-unacknowledged commit
          if (data.mediaTypes) {
            for (const [slot, type] of Object.entries(data.mediaTypes)) {
              ingestSlotType(slot, type);
            }
            for (const slot of Object.keys(mediaState.types)) {
              if (!(slot in data.mediaTypes) && committedSlotTypes[slot] === undefined) {
                delete mediaState.types[slot];
              }
            }
          }
          patchAllImages();
        };
        import.meta.hot.on('media-versions-update', handleMediaVersionsUpdate);
        import.meta.hot.dispose(() => {
          import.meta.hot!.off('media-versions-update', handleMediaVersionsUpdate);
        });
      }
    }

    function reloadMediaSlot(
      slotPath: string,
      isVideo?: boolean,
      request?: { requestId?: string; source?: string; previousSlotPath?: string }
    ): void {
      revertMediaSlotPreview(slotPath, isVideo ? undefined : request?.previousSlotPath);
      discardMediaSlotPreviewStash();

      const timestamp: number = Date.now();
      recentSlotOverrides[slotPath] = timestamp;

      if (isVideo) {
        mediaState.types[slotPath] = 'video';
      } else if (mediaState.types[slotPath] === 'video') {
        mediaState.types[slotPath] = 'image';
      }
      const committedType: string | undefined = mediaState.types[slotPath];
      if (committedType !== undefined) {
        committedSlotTypes[slotPath] = committedType;
      }
      window.airoSetMediaSlotType?.(slotPath, committedType);

      const matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath);
      let matchedElementCount: number = 0;
      for (const el of matches) {
        if (!document.body.contains(el)) continue;
        reconcileMediaSlotElement(el, slotPath, isVideo, timestamp, mediaState.captions[slotPath]);
        matchedElementCount += 1;
      }
      send({
        type: 'MEDIA_SLOT_RELOAD_RESULT',
        slotPath,
        matchedElementCount,
        ...(request?.requestId ? { requestId: request.requestId } : {}),
        ...(request?.source ? { source: request.source } : {}),
      });
    }

    // ── Scroll-to-media timing ────────────────────────────────────────────────
    // Single animation-settle constant used for all carousel/scroll waits.
    const ANIMATION_SETTLE_MS = 400;

    // Generation token: incremented on every new scrollToMediaSlot call.
    // In-flight timers check this to avoid highlighting for a stale request.
    let scrollGeneration = 0;

    /**
     * For state-driven carousels (React state + AnimatePresence) that only render
     * the active slide's image: find a sibling image from the same directory, locate
     * nearby navigation dots/buttons, and click through them until our target appears.
     * Returns true if a carousel was found and navigation was attempted.
     */
    function navigateStateDrivenCarousel(
      slotPath: string,
      imagePattern: string,
      videoPattern: string,
      gen: number
    ): boolean {
      // Determine the "group prefix" — e.g. "pages/about/portrait-2" → "/airo-assets/images/pages/about/"
      const parts = slotPath.split('/');
      const groupPrefix = `/airo-assets/images/${parts.slice(0, -1).join('/')}/`;

      // A picture-hosted sibling stores its slot on <source srcset>, not img.src.
      const siblingImg: HTMLImageElement | null = findCarouselGroupImage(groupPrefix, imagePattern);

      if (!siblingImg) {
        return false;
      }

      // Walk up from the sibling to find the carousel container (look for navigation buttons)
      let carouselContainer: HTMLElement | null = null;
      let ancestor: HTMLElement | null = siblingImg.parentElement;
      for (let depth = 0; depth < 10 && ancestor && ancestor !== document.body; depth++) {
        // Look for a container that has slide-navigation buttons
        const dots = ancestor.querySelectorAll('button[aria-label^="Slide"]');
        if (dots.length > 1) {
          carouselContainer = ancestor;
          break;
        }
        // Also look for "Previous"/"Next" button patterns
        const prevNext = ancestor.querySelectorAll(
          'button[aria-label="Previous"], button[aria-label="Next"]'
        );
        if (prevNext.length >= 2) {
          carouselContainer = ancestor;
          break;
        }
        ancestor = ancestor.parentElement;
      }

      if (!carouselContainer) {
        return false;
      }

      // Find dot buttons (prefer aria-label="Slide N" pattern)
      const dots = Array.from(
        carouselContainer.querySelectorAll<HTMLButtonElement>('button[aria-label^="Slide"]')
      );

      if (dots.length > 0) {
        // Click each dot sequentially until our target image appears
        clickDotsSequentially(dots, 0, imagePattern, videoPattern, slotPath, gen);
        return true;
      }

      // Fallback: use Next button repeatedly
      const nextBtn = carouselContainer.querySelector<HTMLButtonElement>(
        'button[aria-label="Next"]'
      );
      if (nextBtn) {
        clickNextRepeatedly(nextBtn, 0, 10, imagePattern, videoPattern, slotPath, gen);
        return true;
      }

      return false;
    }

    /** Click dot buttons one by one until the target image appears in the DOM */
    function clickDotsSequentially(
      dots: HTMLButtonElement[],
      dotIndex: number,
      imagePattern: string,
      videoPattern: string,
      slotPath: string,
      gen: number
    ) {
      if (dotIndex >= dots.length) {
        // Exhausted all dots without finding target — send terminal result
        if (window.parent !== window) {
          send({ type: 'MEDIA_SLOT_SCROLL_RESULT', slotPath, totalMatches: 0, currentIndex: -1 });
        }
        return;
      }

      dots[dotIndex].click();

      // Wait for animation, then check if target appeared
      setTimeout(() => {
        if (gen !== scrollGeneration) return;
        const found = findTargetElement(imagePattern, videoPattern);
        if (found) {
          highlightElement(found, slotPath, 1, 0, gen);
        } else {
          clickDotsSequentially(dots, dotIndex + 1, imagePattern, videoPattern, slotPath, gen);
        }
      }, ANIMATION_SETTLE_MS);
    }

    /** Click Next button repeatedly until target appears or max attempts reached */
    function clickNextRepeatedly(
      btn: HTMLButtonElement,
      attempt: number,
      maxAttempts: number,
      imagePattern: string,
      videoPattern: string,
      slotPath: string,
      gen: number
    ) {
      if (attempt >= maxAttempts) {
        // Exhausted max attempts without finding target — send terminal result
        if (window.parent !== window) {
          send({ type: 'MEDIA_SLOT_SCROLL_RESULT', slotPath, totalMatches: 0, currentIndex: -1 });
        }
        return;
      }

      btn.click();
      setTimeout(() => {
        if (gen !== scrollGeneration) return;
        const found = findTargetElement(imagePattern, videoPattern);
        if (found) {
          highlightElement(found, slotPath, 1, 0, gen);
        } else {
          clickNextRepeatedly(
            btn,
            attempt + 1,
            maxAttempts,
            imagePattern,
            videoPattern,
            slotPath,
            gen
          );
        }
      }, ANIMATION_SETTLE_MS);
    }

    /** Check if the target image/video is currently in the DOM */
    function findTargetElement(imagePattern: string, videoPattern: string): HTMLElement | null {
      return findElementMatchingMediaPattern(imagePattern, videoPattern);
    }

    /** Scroll to element, show overlay and toolbar */
    function highlightElement(
      el: HTMLElement,
      slotPath: string,
      totalMatches = 1,
      currentIndex = 0,
      gen?: number
    ) {
      // Stale request guard: if a newer scroll was triggered, bail out
      if (gen !== undefined && gen !== scrollGeneration) return;
      // Report to parent
      if (window.parent !== window) {
        send({ type: 'MEDIA_SLOT_SCROLL_RESULT', slotPath, totalMatches, currentIndex });
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => {
        if (gen !== undefined && gen !== scrollGeneration) return;
        showSelectionOverlay(el);
        // Synthetic click triggers ElementHoverBar via useImageHoverDetection.
        // bubbles:false prevents the event from reaching <a> wrappers (SPA navigation),
        // but document capture-phase listeners (useImageHoverDetection) still fire.
        el.dispatchEvent(new MouseEvent('click', { bubbles: false, cancelable: true }));
      }, ANIMATION_SETTLE_MS);
    }

    /**
     * Scroll to a media slot element in the preview and highlight it.
     * Handles: <img>, <video>, data-slot video siblings, background-image elements,
     * and elements inside carousels (navigates to the correct slide first).
     */
    function scrollToMediaSlot(slotPath: string, index: number) {
      // Increment generation to invalidate any in-flight timers from prior calls
      const gen = ++scrollGeneration;
      const imagePattern = `/airo-assets/images/${slotPath}`;
      const videoPattern = `/airo-assets/videos/${slotPath}`;

      const matches = collectMediaSlotDomMatches(slotPath);

      if (matches.length === 0) {
        // The element isn't in the DOM. Two possible reasons:
        // 1. Page still loading after navigation (retry once)
        // 2. State-driven carousel (AnimatePresence) only renders the active slide
        //
        // Don't send MEDIA_SLOT_SCROLL_RESULT yet — async carousel/retry will
        // send the definitive result (avoids a brief "0 of 0" flash).
        //
        // For case 2: find a "sibling" image from the same directory (e.g. another
        // pages/about/* image) and click carousel navigation dots near it until
        // our target appears.
        if (index >= 0) {
          // First retry: try navigating a state-driven carousel
          const navigated = navigateStateDrivenCarousel(slotPath, imagePattern, videoPattern, gen);
          if (!navigated) {
            // No sibling carousel found — just retry after delay (case 1)
            setTimeout(() => {
              if (gen !== scrollGeneration) return;
              scrollToMediaSlot(slotPath, -1);
            }, ANIMATION_SETTLE_MS);
          }
        } else {
          // Final retry also found nothing — send terminal "not found" result
          if (window.parent !== window) {
            send({ type: 'MEDIA_SLOT_SCROLL_RESULT', slotPath, totalMatches: 0, currentIndex: -1 });
          }
        }
        return;
      }

      // Report count back to parent (only when we found matches —
      // the 0-match case is handled by carousel exhaustion or retry)
      if (window.parent !== window) {
        send({
          type: 'MEDIA_SLOT_SCROLL_RESULT',
          slotPath,
          totalMatches: matches.length,
          currentIndex: index,
        });
      }

      // Clamp index to valid range (use 0 for retry attempts where index is -1)
      const targetIndex = Math.max(0, Math.min(index < 0 ? 0 : index, matches.length - 1));
      const targetEl = matches[targetIndex];

      // Handle carousel: if the element is inside an Embla carousel, navigate to its slide
      const isInCarousel = activateCarouselSlide(targetEl);

      // Scroll into view after a delay (longer for carousels to let animation settle)
      setTimeout(
        () => {
          if (gen !== scrollGeneration) return;
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

          // Apply the selection overlay and trigger toolbar after scrolling settles
          setTimeout(() => {
            if (gen !== scrollGeneration) return;
            showSelectionOverlay(targetEl);
            // Synthetic click triggers ElementHoverBar via useImageHoverDetection.
            // bubbles:false prevents the event from reaching <a> wrappers (SPA navigation),
            // but document capture-phase listeners (useImageHoverDetection) still fire.
            targetEl.dispatchEvent(new MouseEvent('click', { bubbles: false, cancelable: true }));
          }, ANIMATION_SETTLE_MS);
        },
        isInCarousel ? ANIMATION_SETTLE_MS : 100
      );
    }

    /**
     * If the target element is inside an Embla carousel, programmatically
     * navigate the carousel to the slide containing this element.
     * Returns true if the element was inside a carousel.
     * Uses direct transform manipulation — no click simulation.
     */
    function activateCarouselSlide(el: HTMLElement): boolean {
      // DOM structure (from carousel.tsx):
      //   <div role="region" aria-roledescription="carousel">  ← root
      //     <div class="overflow-hidden" ref={carouselRef}>    ← viewport (Embla attaches here)
      //       <div class="flex">                               ← container (slides parent)
      //         <div>slide 1</div>                             ← CarouselItem (direct child)
      //           <div><img .../></div>                        ← nested content

      // Find the carousel viewport by walking UP from the element looking for
      // overflow:hidden that has a direct flex child (Embla's structure)
      let viewport: HTMLElement | null = null;
      let container: HTMLElement | null = null;
      let ancestor: HTMLElement | null = el.parentElement;

      while (ancestor && ancestor !== document.body) {
        const style = window.getComputedStyle(ancestor);
        const overflow = style.overflow;
        const overflowX = style.overflowX;
        if (overflow === 'hidden' || overflowX === 'hidden') {
          // Check if first child element is a flex container (Embla's scroll container)
          const firstChild = ancestor.firstElementChild as HTMLElement | null;
          if (firstChild && window.getComputedStyle(firstChild).display === 'flex') {
            viewport = ancestor;
            container = firstChild;
            break;
          }
        }
        ancestor = ancestor.parentElement;
      }

      if (!viewport || !container) {
        return false;
      }

      // Find which DIRECT child of the container holds our target element
      const slides = Array.from(container.children) as HTMLElement[];
      let slideIndex = -1;
      for (let i = 0; i < slides.length; i++) {
        if (slides[i] === el || slides[i].contains(el)) {
          slideIndex = i;
          break;
        }
      }

      if (slideIndex < 0) {
        return false;
      }

      const targetSlide = slides[slideIndex];
      const viewportRect = viewport.getBoundingClientRect();
      const slideRect = targetSlide.getBoundingClientRect();
      const slideCenter = slideRect.left + slideRect.width / 2;
      const viewportCenter = viewportRect.left + viewportRect.width / 2;
      // Already showing this slide — skip transform reset (avoids a visible jump to slide 0).
      if (Math.abs(slideCenter - viewportCenter) <= Math.max(2, slideRect.width * 0.05)) {
        return true;
      }

      // Calculate transform by measuring actual slide positions.
      // Reset transform momentarily to get accurate measurements,
      // since getBoundingClientRect is affected by the current transform.
      // Note: we don't restore previous values — Embla's JS will reclaim
      // transform control on the next user interaction (drag, resize).
      container.style.transition = 'none';
      container.style.transform = 'translate3d(0px, 0px, 0px)';
      // Force reflow so measurements are accurate
      void container.offsetHeight;

      // Now measure the target slide's offset from the container's left edge
      const containerRect = container.getBoundingClientRect();
      const measuredSlideRect = targetSlide.getBoundingClientRect();
      const targetX = -(measuredSlideRect.left - containerRect.left);

      // Apply transform with smooth transition (Embla uses CSS transforms internally)
      container.style.transition = `transform ${ANIMATION_SETTLE_MS}ms ease-out`;
      container.style.transform = `translate3d(${targetX}px, 0px, 0px)`;

      // Clean up transition property after animation
      setTimeout(() => {
        if (container) container.style.transition = '';
      }, ANIMATION_SETTLE_MS);

      return true;
    }

    // Track visible area of all observed sections for accurate detection
    const sectionVisibility = new Map<Element, { ratio: number; visibleArea: number }>();

    // Debug overlay for visualizing section detection (Ctrl+Shift+D to toggle)
    let debugVisible = false;
    const debugOverlay = document.createElement('div');
    debugOverlay.setAttribute('data-airo-dev-tools', '');
    debugOverlay.style.cssText =
      'position:fixed;bottom:8px;right:8px;z-index:999999;background:rgba(0,0,0,0.85);color:#0f0;font-family:monospace;font-size:11px;padding:8px 10px;border-radius:6px;pointer-events:none;max-width:300px;line-height:1.4;display:none;';
    document.body.appendChild(debugOverlay);

    const handleDebugToggle = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'D') {
        e.preventDefault();
        debugVisible = !debugVisible;
        debugOverlay.style.display = debugVisible ? 'block' : 'none';
        if (debugVisible) {
          updateDebugOverlay();
        } else if (prevHighlighted) {
          prevHighlighted.style.outline = '';
          prevHighlighted = null;
        }
      }
    };
    window.addEventListener('keydown', handleDebugToggle);

    let prevHighlighted: HTMLElement | null = null;
    function addLine(parent: HTMLElement, text: string, color?: string) {
      const span = document.createElement('span');
      span.textContent = text;
      if (color) span.style.color = color;
      parent.appendChild(span);
      parent.appendChild(document.createElement('br'));
    }

    function updateDebugOverlay() {
      if (!debugVisible) return;

      // Build ranked list of visible sections
      const ranked: { name: string; area: number; ratio: number; el: Element }[] = [];
      sectionVisibility.forEach((info, el) => {
        const name = getSectionName(el as HTMLElement);
        ranked.push({ name, area: info.visibleArea, ratio: info.ratio, el });
      });
      ranked.sort((a, b) => b.area - a.area);

      const scrollY = Math.round(window.scrollY || 0);

      // Clear and rebuild with DOM APIs (no innerHTML)
      debugOverlay.textContent = '';
      addLine(debugOverlay, `active: ${activeSection}`, '#ff0');
      addLine(debugOverlay, `scroll: ${scrollY}px`);
      addLine(
        debugOverlay,
        `page: ${(window.location.pathname + window.location.search + window.location.hash).substring(0, 40)}`
      );
      addLine(debugOverlay, '---');
      ranked.slice(0, 8).forEach((r, i) => {
        addLine(
          debugOverlay,
          `${i === 0 ? '>' : ' '} ${r.name} (${Math.round(r.area)}px\u00B2 ${Math.round(r.ratio * 100)}%)`
        );
      });

      // Highlight the winning section
      if (prevHighlighted) {
        prevHighlighted.style.outline = '';
        prevHighlighted = null;
      }
      if (ranked.length > 0) {
        const winner = ranked[0].el as HTMLElement;
        winner.style.outline = '2px dashed rgba(0,255,0,0.6)';
        prevHighlighted = winner;
      }
    }

    // Set up intersection observer for section detection
    function setupSectionObserver() {
      try {
        // Query content sections and page boundaries only.
        // Structural containers (main, nav, aside) are excluded — they wrap
        // content sections and always win area-based ranking, defeating detection.
        // Class-based selectors ([class*="hero"] etc.) are excluded — they cause
        // nested elements to inflate parent rankings. Templates use <section> tags;
        // data-section is the escape hatch for non-section layouts.
        const candidates = Array.from(
          new Set(document.querySelectorAll('[data-section], section, header, footer'))
        );

        // Filter out descendant elements: if a <section> contains a <header>,
        // keep the outer <section> to avoid understating its visible area.
        const sections = candidates.filter(
          (el) => !candidates.some((other) => other !== el && other.contains(el))
        );

        if (sections.length === 0) {
          activeSection = 'main-content';
          isScriptReady = true;
          return;
        }

        sectionsObserver = new IntersectionObserver(
          (entries) => {
            // Update visibility map with changed entries
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                sectionVisibility.set(entry.target, {
                  ratio: entry.intersectionRatio,
                  visibleArea: entry.intersectionRect.width * entry.intersectionRect.height,
                });
              } else {
                sectionVisibility.delete(entry.target);
              }
            });

            // Find section with largest visible area from ALL tracked sections
            let bestMatch: Element | null = null;
            let bestArea = 0;

            sectionVisibility.forEach((info, element) => {
              if (info.visibleArea > bestArea) {
                bestArea = info.visibleArea;
                bestMatch = element;
              }
            });

            // Build ranked list of visible sections (capped to limit payload size)
            const ranked: { name: string; id?: string; visible_area: number }[] = [];
            sectionVisibility.forEach((info, element) => {
              const htmlEl = element as HTMLElement;
              const entry: { name: string; id?: string; visible_area: number } = {
                name: getSectionName(htmlEl),
                visible_area: info.visibleArea,
              };
              const id = htmlEl.getAttribute('id');
              if (id) entry.id = id;
              ranked.push(entry);
            });
            ranked.sort((a, b) => b.visible_area - a.visible_area);
            visibleSections = ranked.slice(0, 5);

            if (bestMatch && bestArea > 0) {
              const sectionName = getSectionName(bestMatch as HTMLElement);

              if (sectionName && sectionName !== activeSection) {
                activeSection = sectionName;
                updateCachedContext();
              }
            }
            updateDebugOverlay();
          },
          {
            threshold: [0, 0.1, 0.3, 0.5, 0.7, 1],
            rootMargin: '-10% 0px -10% 0px',
          }
        );

        sections.forEach((section) => sectionsObserver?.observe(section));
        isScriptReady = true;
        updateCachedContext();
        emitScrollPositionUpdate();
      } catch {
        activeSection = 'content';
        isScriptReady = true;
        updateCachedContext();
        emitScrollPositionUpdate();
      }
    }

    // Update cache on scroll (throttled to avoid performance issues)
    let scrollTimeout: ReturnType<typeof setTimeout> | null = null;
    const handleScroll = () => {
      if (scrollTimeout) return;
      scrollTimeout = setTimeout(() => {
        updateCachedContext();
        updateDebugOverlay();
        emitScrollPositionUpdate();
        scrollTimeout = null;
      }, 150); // Throttle to every 150ms
    };

    // Update cache on resize
    let resizeTimeout: ReturnType<typeof setTimeout> | null = null;
    const handleResize = () => {
      if (resizeTimeout) return;
      resizeTimeout = setTimeout(() => {
        updateCachedContext();
        resizeTimeout = null;
      }, 150);
    };

    // Re-initialize section observer on SPA navigation
    let navigationTimeout: ReturnType<typeof setTimeout> | null = null;
    const handleNavigation = () => {
      // Debounce rapid navigation events
      if (navigationTimeout) clearTimeout(navigationTimeout);
      navigationTimeout = setTimeout(() => {
        if (sectionsObserver) {
          sectionsObserver.disconnect();
        }
        sectionVisibility.clear();
        activeSection = 'unknown';
        visibleSections = [];
        setupSectionObserver();
        updateCachedContext();
        emitScrollPositionUpdate();
        navigationTimeout = null;
      }, 150);
    };

    // Sync the compliance-page gate immediately on navigation (NOT inside the
    // debounce): if it lagged, navigating into /privacy or /terms while in edit
    // mode would leave a window where isManagedDoc is still false and the general
    // editor could fire on the surrounding prose. The markup half (hasManagedMarkup)
    // is updated by its own MutationObserver as the new page renders.
    const onNavigate = () => {
      setPathname(window.location.pathname);
      send({ type: 'URL_CHANGE', url: window.location.pathname });
      handleNavigation();
    };

    // Intercept pushState/replaceState for SPA navigation detection
    // React Router uses pushState for <Link> clicks, which doesn't fire popstate
    const originalPushState = history.pushState.bind(history);
    const originalReplaceState = history.replaceState.bind(history);
    history.pushState = (...args: Parameters<typeof history.pushState>) => {
      originalPushState(...args);
      onNavigate();
    };
    history.replaceState = (...args: Parameters<typeof history.replaceState>) => {
      originalReplaceState(...args);
      onNavigate();
    };

    // Multi-route walks are serialized via createDomSnapshotWalkCoordinator:
    // a newer REQUEST_DOM_SNAPSHOT (commit B while A walks) supersedes A — A
    // stops at the next settle check and does not deliver; B then runs so the
    // builder's pending B requestId gets a correctly labeled response instead
    // of being ignored until the 90s timeout.
    const navigateToRoute = (route: string): void => {
      // Use the un-patched pushState so we don't recurse through onNavigate;
      // popstate notifies React Router of the change.
      originalPushState(null, '', route);
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    };

    const domSnapshotWalkCoordinator = createDomSnapshotWalkCoordinator({
      executeWalk: async ({ isSuperseded }) => {
        const originalPath: string =
          window.location.pathname + window.location.search + window.location.hash;
        const originalScroll: { x: number; y: number } = { x: window.scrollX, y: window.scrollY };
        const routes: RouteSnapshot[] = [];

        try {
          if (isSuperseded()) return { routes };

          const hmrOutcome: 'settled' | 'superseded' = await raceOrSuperseded(
            waitForHmrSettle(),
            isSuperseded
          );
          if (hmrOutcome === 'superseded' || isSuperseded()) return { routes };

          let discoveredRoutes: { path: string }[] = [];
          try {
            let manifest: Awaited<ReturnType<typeof discoverRoutes>> | undefined;
            const discoverSettle: Promise<void> = discoverRoutes().then(
              (result: Awaited<ReturnType<typeof discoverRoutes>>): void => {
                manifest = result;
              }
            );
            const discoverOutcome: 'settled' | 'superseded' = await raceOrSuperseded(
              discoverSettle,
              isSuperseded
            );
            if (discoverOutcome === 'superseded' || isSuperseded()) return { routes };
            if (manifest) {
              discoveredRoutes = manifest.routes.map((r: { path: string }): { path: string } => ({
                path: r.path,
              }));
            }
          } catch (error: unknown) {
            console.error('DOM snapshot: route discovery failed', error);
          }

          if (isSuperseded()) return { routes };

          const registered: Set<string> = new Set(
            discoveredRoutes.map((r: { path: string }): string => r.path)
          );
          const visitList: string[] = buildVisitList(window.location.pathname, discoveredRoutes);

          for (const route of visitList) {
            if (isSuperseded()) break;
            try {
              navigateToRoute(route);
              const settleOutcome: 'settled' | 'superseded' = await raceOrSuperseded(
                waitForRouteSettle(),
                isSuperseded
              );
              if (settleOutcome === 'superseded' || isSuperseded()) break;

              // Detach dev-tools/preview chrome, capture the rrweb blob from the
              // stripped view, then restore. The strip → capture → restore runs
              // synchronously (no paint in between) so the live preview never
              // visibly flashes.
              const detached: DetachedNode[] = stripInjectedNodes(document);
              try {
                const domSnapshot: unknown = captureDomSnapshot(document);
                // Routes we visit come from discoverRoutes() → registered → 200.
                // Only the always-included current route can fall outside the
                // registry (e.g. a stale/404 URL).
                const status: number = registered.has(route) ? 200 : 404;
                routes.push({ route, status, snapshot: domSnapshot });
              } finally {
                restoreInjectedNodes(detached);
              }
            } catch (error: unknown) {
              console.error('DOM snapshot: failed to capture route', route, error);
            }
          }
        } catch (error: unknown) {
          console.error('DOM snapshot: walk failed', error);
        } finally {
          try {
            navigateToRoute(originalPath);
            window.scrollTo(originalScroll.x, originalScroll.y);
          } catch (error: unknown) {
            console.error('DOM snapshot: failed to restore route after walk', error);
          }
        }

        return { routes };
      },
      deliver: (requestId: string, routes: RouteSnapshot[]): void => {
        if (window.parent !== window) {
          send({ type: 'DOM_SNAPSHOT_RESPONSE', requestId, routes });
        }
      },
    });

    // Lightweight single-route capture of the CURRENT page. No route discovery,
    // no navigation, no walk — so it runs safely on the visible preview while a
    // user is present (and on Safari, where the offscreen full-site walk can't
    // authenticate). Reuses the same strip → capture → restore triple as the
    // walk's loop body; the response reuses DOM_SNAPSHOT_RESPONSE with a
    // single-element routes[].
    const captureCurrentPage = (requestId: string): void => {
      const route: string =
        window.location.pathname + window.location.search + window.location.hash;
      const routes: RouteSnapshot[] = [];
      const detached: DetachedNode[] = stripInjectedNodes(document);
      try {
        const domSnapshot: unknown = captureDomSnapshot(document);
        routes.push({ route, status: 200, snapshot: domSnapshot });
      } catch (error: unknown) {
        console.error('DOM snapshot: current-page capture failed', route, error);
      } finally {
        restoreInjectedNodes(detached);
      }
      if (window.parent !== window) {
        send({ type: 'DOM_SNAPSHOT_RESPONSE', requestId, routes });
      }
    };

    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', setupSectionObserver);
    } else {
      setupSectionObserver();
    }

    const handlePreviewTap = (e: MouseEvent): void => {
      if (window.parent === window) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (isInteractiveTapTarget(target)) return;
      send({ type: 'PREVIEW_TAP' });
    };

    // Listen for scroll and resize to keep cache fresh
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    document.addEventListener('click', handlePreviewTap, true);
    // Listen for browser back/forward (popstate covers hash changes in modern browsers)
    window.addEventListener('popstate', onNavigate);

    // Listen for visual context requests from parent window
    const revealGeneration = { current: 0 };
    const handleMessage = (event: MessageEvent) => {
      try {
        // Validate origin for security
        if (!isOriginAllowed(event)) {
          console.warn(
            '[DevTools] Message rejected - origin not allowed:',
            event.origin,
            'VITE_PARENT_ORIGIN:',
            import.meta.env.VITE_PARENT_ORIGIN
          );
          return;
        }

        if (event.source === window.parent && event.data?.type === 'TEXT_EDIT_CAPABILITY_STATE') {
          receiveTextEditCapabilityState(event.data)
          return
        }
        if (event.source === window.parent && event.data?.type === 'TEXT_EDIT_STATE') {
          setQueuedTextSaves(event.data.queuedSaves === true);
          return;
        }
        if (event.data && event.data.type === 'DEVTOOLS_TRANSLATIONS') {
          // Receive devtools_* translations from parent window (AAB app)
          if (event.data.translations && typeof event.data.translations === 'object') {
            setTranslations(event.data.translations);
            setTranslationsLoaded((v) => v + 1); // Increment counter to force re-render
          }
          return;
        }
        if (event.data && event.data.type === 'EDIT_MODE_ENABLED') {
          setCmsInlineEditEnabled(event.data.cmsInlineEditEnabled === true);
          setIsContainerSelectActive(event.data.containerSelectEnabled === true);
          setIsEditModeActive(true);
          setIsAnnotationModeActive(false);
          window.__airoEditModeActive = true;
          document.documentElement.dataset.airoEditMode = 'true';
          window.dispatchEvent(
            new CustomEvent('airo:edit-mode-change', { detail: { active: true } })
          );
          if (event.data.motionFreezeEnabled === true) {
            installHoverScopedFreeze();
          } else {
            uninstallHoverScopedFreeze();
          }
          return;
        }
        if (event.data && event.data.type === 'EDIT_MODE_DISABLED') {
          setIsEditModeActive(false);
          setIsContainerSelectActive(false);
          window.__airoEditModeActive = false;
          delete document.documentElement.dataset.airoEditMode;
          window.dispatchEvent(
            new CustomEvent('airo:edit-mode-change', { detail: { active: false } })
          );
          setCarouselSlotEdit(false);
          setCarouselToolbarPause(false);
          resumeEditModeTimers();
          uninstallHoverScopedFreeze();
          setPausedCarouselCount(0);
          return;
        }
        if (event.data?.type === 'CAROUSEL_SLOT_EDIT') {
          setCarouselSlotEdit(event.data.active === true);
          return;
        }
        if (event.data && event.data.type === 'ANNOTATION_MODE_ENABLED') {
          setIsAnnotationModeActive(true);
          setIsEditModeActive(false);
          window.__airoEditModeActive = false;
          delete document.documentElement.dataset.airoEditMode;
          window.dispatchEvent(
            new CustomEvent('airo:edit-mode-change', { detail: { active: false } })
          );
          setCarouselSlotEdit(false);
          setCarouselToolbarPause(false);
          resumeEditModeTimers();
          uninstallHoverScopedFreeze();
          setPausedCarouselCount(0);
          return;
        }
        if (event.data && event.data.type === 'ANNOTATION_MODE_DISABLED') {
          setIsAnnotationModeActive(false);
          return;
        }
        if (event.data && event.data.type === 'MULTI_SELECT_ENABLED') {
          setIsMultiSelectActive(true);
          return;
        }
        if (event.data && event.data.type === 'MULTI_SELECT_DISABLED') {
          setIsMultiSelectActive(false);
          return;
        }
        if (event.data && event.data.type === 'PREVIEW_DOUBLE_CLICK_EDIT_ENABLED') {
          setIsPreviewDoubleClickEditEnabled(true);
          return;
        }
        if (event.data && event.data.type === 'PREVIEW_DOUBLE_CLICK_EDIT_DISABLED') {
          setIsPreviewDoubleClickEditEnabled(false);
          return;
        }
        if (event.data && event.data.type === 'PREVIEW_CONTAINER_SELECT_ENABLED') {
          setIsPreviewContainerSelectEnabled(true);
          return;
        }
        if (event.data && event.data.type === 'PREVIEW_CONTAINER_SELECT_DISABLED') {
          setIsPreviewContainerSelectEnabled(false);
          return;
        }
        if (event.data && event.data.type === 'NON_TEXT_BAR_ENABLED') {
          setIsNonTextBarEnabled(true);
          return;
        }
        if (event.data && event.data.type === 'NON_TEXT_BAR_DISABLED') {
          setIsNonTextBarEnabled(false);
          return;
        }
        if (event.data && event.data.type === 'ASK_AIRO_TOOLBAR_ENABLED') {
          setIsAskAiroToolbarEnabled(true);
          return;
        }
        if (event.data && event.data.type === 'ASK_AIRO_TOOLBAR_DISABLED') {
          setIsAskAiroToolbarEnabled(false);
          return;
        }
        // Must match SET_SCROLL_GUTTER_MESSAGE_TYPE and coerceScrollGutterPaddingBottom in
        // app/src/app/[market]/commander/components/commanderMobileScroll.ts
        // (dev-tools cannot import from the builder app).
        if (event.data && event.data.type === 'SET_SCROLL_GUTTER') {
          const paddingBottom =
            typeof event.data.paddingBottom === 'number' ? event.data.paddingBottom : 0;
          document.body.style.paddingBottom = paddingBottom > 0 ? `${paddingBottom}px` : '';
          window.dispatchEvent(new Event(HOVER_BAR_VIEWPORT_CHANGE_EVENT));
          return;
        }
        if (event.data && event.data.type === 'RESTORE_SCROLL_POSITION') {
          if (event.data.scrollPosition) {
            try {
              window.scrollTo(event.data.scrollPosition.x, event.data.scrollPosition.y);
            } catch (error) {
              console.error('Failed to restore scroll position:', error);
            }
          }
        } else if (event.data && event.data.type === 'RESTORE_STATE_AFTER_REFRESH') {
          const generation = ++revealGeneration.current;
          // `modulePath`, when present, is the source file the parent wants
          // us to land on the registered route for. We resolve it against the
          // live route registry so skill-installed pages (mounted at
          // non-filename paths) navigate correctly. Falls back to the raw
          // `url` when the registry can't help.
          //
          // When only `url` is provided (no modulePath), navigate synchronously
          // — no registry fetch needed. This is the common case for direct-URL
          // navigation (campaign landing-page previews, scroll restores, etc.)
          // and avoids an async fetch that caused the preview to flash the old
          // page while the route manifest was being downloaded.
          const url: string | null = typeof event.data.url === 'string' ? event.data.url : null;
          const modulePath: string | null =
            typeof event.data.modulePath === 'string' ? event.data.modulePath : null;
          const currentPath =
            window.location.pathname + window.location.search + window.location.hash;

          const applyNavigation = (target: string | null, rematch = false): void => {
            if (!target || (!rematch && target === currentPath)) return;
            try {
              // Use original pushState to avoid triggering our monkey-patched navigation handler
              originalPushState(null, '', target);
              // Dispatch a popstate event to notify React Router of the navigation
              window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
            } catch (error) {
              if (rematch) throw new Error('reveal_navigation_failed', { cause: error });
              console.error('Failed to restore URL:', error);
            }
          };

          const requestId: string | undefined =
            typeof event.data.revealRequestId === 'string' &&
            /^[0-9a-f-]{36}$/i.test(event.data.revealRequestId)
              ? event.data.revealRequestId
              : undefined;
          const report = (status: RouteRevealStatus): void => {
            if (!requestId) return;
            safePostMessage(window.parent, {
              type: 'PREVIEW_ROUTE_REVEAL_RESULT',
              requestId,
              status,
            });
          };
          const reportFailure = (cause: unknown): void => {
            const code = cause instanceof Error ? cause.message : '';
            const status = [
              ROUTE_REVEAL_STATUS.checkpointBlocked,
              ROUTE_REVEAL_STATUS.checkpointBusy,
              ROUTE_REVEAL_STATUS.checkpointSuperseded,
              ROUTE_REVEAL_STATUS.revealSuperseded,
              ROUTE_REVEAL_STATUS.revealTimeout,
            ].find((value) => value === code);
            report(status ?? ROUTE_REVEAL_STATUS.failed);
          };
          if (url && !modulePath) {
            try {
              const target = new URL(url, window.location.href);
              if (target.origin !== window.location.origin) {
                report(ROUTE_REVEAL_STATUS.failed);
              } else if (
                event.data.waitForRoute === true &&
                import.meta.hot &&
                isCheckpointHmrEnabled()
              ) {
                const hot = import.meta.hot;
                void revealRouteAfterCheckpoint({
                  checkpoint: (check) => applyCheckpoint(hot, refreshSource, check),
                  matchesRoute: () => getMountedRouteRegistry()?.matches(target.pathname) ?? null,
                  prepareReload: () => prepareCheckpointReload(hot),
                  navigate: () => applyNavigation(url, true),
                  reload: () => {
                    report(ROUTE_REVEAL_STATUS.reloading);
                    window.location.replace(target.href);
                  },
                  isCurrent: () =>
                    revealGeneration.current === generation &&
                    window.location.pathname + window.location.search + window.location.hash ===
                      currentPath,
                })
                  .then((status) => {
                    if (status === ROUTE_REVEAL_STATUS.navigated) report(status);
                  })
                  .catch(reportFailure);
              } else if (window.__airoLiveHmr === true) {
                // Native Airo HMR can replace the not-found route at the current URL.
                applyNavigation(url, event.data.waitForRoute === true);
                if (event.data.waitForRoute === true) report(ROUTE_REVEAL_STATUS.navigated);
              } else {
                // Older parents and ordinary Develop restores retain synchronous navigation.
                applyNavigation(url !== currentPath ? url : null);
              }
            } catch (cause: unknown) {
              reportFailure(cause);
            }
          } else {
            // modulePath present (agent checkout hint): resolve against registry
            // to map source files to their registered route paths.
            const resolvePromise: Promise<string | null> =
              url || modulePath
                ? resolveRouteForModule({ url, modulePath }, currentPath).catch((error) => {
                    console.error('Failed to resolve route for checkout hint:', error);
                    return url && url !== currentPath ? url : null;
                  })
                : Promise.resolve(null);

            resolvePromise.then(applyNavigation);
          }

          // Then restore scroll position after a delay to ensure page has updated
          if (event.data.scrollPosition) {
            setTimeout(() => {
              try {
                window.scrollTo(event.data.scrollPosition.x, event.data.scrollPosition.y);
              } catch (error) {
                console.error('Failed to restore scroll position:', error);
              }
            }, 100);
          }
        } else if (event.data && event.data.type === 'NAVIGATE_FULL_RELOAD') {
          const reloadUrl: string | null =
            typeof event.data.url === 'string' ? event.data.url : null;
          if (reloadUrl) {
            window.location.replace(reloadUrl);
          }
        } else if (event.data && event.data.type === 'REQUEST_VISUAL_CONTEXT') {
          // Update cache one final time to ensure freshness, then send immediately
          updateCachedContext();

          // Send cached response back to parent (near-instant response)
          if (window.parent !== window) {
            send({
              type: 'VISUAL_CONTEXT_RESPONSE',
              context: cachedContext,
            });
          }
        } else if (event.data && event.data.type === 'REQUEST_SCREENSHOT') {
          // Capture and resize screenshot
          captureAndResizeScreenshot()
            .then((screenshot) => {
              if (screenshot && window.parent !== window) {
                send({
                  type: 'SCREENSHOT_RESPONSE',
                  screenshot: screenshot,
                });
              }
            })
            .catch((error) => {
              console.error('Screenshot: Error capturing:', error);
            });
        } else if (event.data && event.data.type === 'REQUEST_VIEWPORT_SCREENSHOT') {
          captureViewportScreenshot()
            .then((screenshot) => {
              if (screenshot && window.parent !== window) {
                send({
                  type: 'VIEWPORT_SCREENSHOT_RESPONSE',
                  screenshot: screenshot,
                });
              }
            })
            .catch((error) => {
              console.error('Viewport eval screenshot: Error capturing:', error);
            });
        } else if (event.data && event.data.type === 'REQUEST_DOM_SNAPSHOT') {
          const requestId: string = event.data.requestId;
          domSnapshotWalkCoordinator.enqueue(requestId);
        } else if (event.data && event.data.type === 'REQUEST_CURRENT_PAGE_SNAPSHOT') {
          const requestId: string = event.data.requestId;
          captureCurrentPage(requestId);
        } else if (event.data?.type === 'REQUEST_AUDIT') {
          const auditRequestId: string | undefined =
            typeof event.data.requestId === 'string' ? event.data.requestId : undefined;
          import('../utils/domAudit')
            .then(({ runDomAudit }) => {
              const validRoutes: string[] = Array.isArray(event.data.validRoutes)
                ? (event.data.validRoutes as string[])
                : [];
              const expectedSlotUrls: string[] | undefined = Array.isArray(
                event.data.expectedSlotUrls
              )
                ? (event.data.expectedSlotUrls as string[])
                : undefined;
              const issues = runDomAudit(validRoutes, expectedSlotUrls);
              // scopedMode: true signals to the Builder that this container honours
              // expectedSlotUrls. Older containers that don't include this field ran
              // whole-page mode, and the Builder filters results defensively.
              const scopedMode: boolean = !!(expectedSlotUrls && expectedSlotUrls.length > 0);
              if (window.parent !== window) {
                send({
                  type: 'AUDIT_RESPONSE',
                  issues,
                  scopedMode,
                  ...(auditRequestId ? { requestId: auditRequestId } : {}),
                });
              }
            })
            .catch((error) => {
              console.error('Audit: Error running:', error);
              if (window.parent !== window) {
                send({
                  type: 'AUDIT_RESPONSE',
                  issues: [],
                  scopedMode: false,
                  ...(auditRequestId ? { requestId: auditRequestId } : {}),
                });
              }
            });
        } else if (event.data?.type === 'REQUEST_MEDIA_AUDIT') {
          const requestId: string | undefined =
            typeof event.data.requestId === 'string' ? event.data.requestId : undefined;
          import('../utils/domAudit')
            .then(async ({ runMediaAudit }) => {
              const result = await runMediaAudit();
              if (window.parent !== window) {
                send({ type: 'MEDIA_AUDIT_RESPONSE', requestId, result });
              }
            })
            .catch((error) => {
              console.error('Media audit: Error running:', error);
              if (window.parent !== window) {
                send({
                  type: 'MEDIA_AUDIT_RESPONSE',
                  requestId,
                  result: { eligibleCount: 1, checkedCount: 0, failures: [] },
                });
              }
            });
        } else if (
          event.data?.type === 'RELOAD_MEDIA_SLOT' &&
          typeof event.data.slotPath === 'string' &&
          event.data.slotPath.length > 0
        ) {
          reloadMediaSlot(event.data.slotPath, event.data.isVideo === true, {
            requestId: typeof event.data.requestId === 'string' ? event.data.requestId : undefined,
            source: typeof event.data.source === 'string' ? event.data.source : undefined,
            previousSlotPath:
              typeof event.data.previousSlotPath === 'string'
                ? event.data.previousSlotPath
                : undefined,
          });
        } else if (
          event.data?.type === 'PREVIEW_MEDIA_SLOT' ||
          event.data?.type === 'REVERT_MEDIA_SLOT' ||
          event.data?.type === 'MEDIA_REPLACE_SESSION_START' ||
          event.data?.type === 'MEDIA_REPLACE_SESSION_END' ||
          event.data?.type === 'MEDIA_SLOT_SAVING'
        ) {
          handleMediaReplaceParentMessage(event.data);
        } else if (event.data?.type === 'PREVIEW_THEME' && event.data.palette) {
          applyThemePreview(event.data.palette);
        } else if (
          event.data?.type === 'REVERT_THEME' ||
          event.data?.type === 'CLEAR_THEME_PREVIEW'
        ) {
          revertThemePreview();
        } else if (
          event.data?.type === 'PREVIEW_FONT' &&
          event.data.headerFont &&
          event.data.bodyFont
        ) {
          try {
            applyFontPreview({
              bodyFont: event.data.bodyFont as { name: string; weights: string[] },
              headerFont: event.data.headerFont as { name: string; weights: string[] },
            });
          } catch (fontError) {
            console.error('[DevTools] Font preview failed:', fontError);
          }
        } else if (
          event.data?.type === 'REVERT_FONT' ||
          event.data?.type === 'CLEAR_FONT_PREVIEW'
        ) {
          try {
            revertFontPreview();
          } catch (fontError) {
            console.error('[DevTools] Font revert failed:', fontError);
          }
        } else if (event.data?.type === 'SCROLL_TO_MEDIA_SLOT' && event.data.slotPath) {
          scrollToMediaSlot(event.data.slotPath, event.data.index ?? 0);
        }
      } catch (error) {
        console.error(
          '[DevTools] Message handler error:',
          error,
          'Message type:',
          event.data?.type
        );

        // Send error response only for visual context requests (not font/theme preview errors)
        if (window.parent !== window && event.data?.type === 'REQUEST_VISUAL_CONTEXT') {
          send({
            type: 'VISUAL_CONTEXT_RESPONSE',
            context: {
              page: '/',
              scroll_position: { x: 0, y: 0 },
              active_section: 'error',
              viewport: { width: 0, height: 0 },
              timestamp: Date.now(),
              error: error instanceof Error ? error.message : 'Unknown error',
            },
          });
        }
      }
    };

    window.addEventListener('message', handleMessage);
    const disposeVisualReceiver: () => void = installVisualReceiver();

    // Notify parent that iframe is ready for state restoration
    if (window.parent !== window) {
      safePostMessage(window.parent, {
        type: 'IFRAME_READY',
        agentPrimaryTextEditSupported: true,
        textEditSessionId: getTextEditSessionId()
      })
    }

    return () => {
      if (mediaObserver) mediaObserver.disconnect();
      if (sectionsObserver) {
        sectionsObserver.disconnect();
      }
      sectionVisibility.clear();
      if (prevHighlighted) prevHighlighted.style.outline = '';
      debugOverlay.remove();
      window.removeEventListener('keydown', handleDebugToggle);
      history.pushState = originalPushState;
      history.replaceState = originalReplaceState;
      revealGeneration.current++;
      window.removeEventListener('message', handleMessage);
      disposeVisualReceiver();
      // Safety net: an iframe unmount/reload mid-freeze must never leave the page stuck paused.
      uninstallHoverScopedFreeze();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('click', handlePreviewTap, true);
      window.removeEventListener('popstate', onNavigate);
      document.removeEventListener('DOMContentLoaded', setupSectionObserver);
      if (scrollTimeout) clearTimeout(scrollTimeout);
      if (resizeTimeout) clearTimeout(resizeTimeout);
      if (navigationTimeout) clearTimeout(navigationTimeout);
    };
  }, []);

  // Track whether the current page is a real managed compliance doc (carries the
  // compliance markup). Re-checked on every DOM mutation so it stays correct
  // across SPA navigation and async/HMR renders.
  useEffect(() => {
    const check = () => setHasManagedMarkup(hasManagedDocMarkup());
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(function syncPausedCarouselCountOnSlotEdit() {
    const refresh = (): void => {
      setPausedCarouselCount(getPausedCarouselTimerCount());
    };
    window.addEventListener('airo:carousel-slot-edit', refresh);
    return () => window.removeEventListener('airo:carousel-slot-edit', refresh);
  }, []);

  useEffect(function bindCarouselSlotPanelSyncOnMount() {
    return bindCarouselSlotPanelSync();
  }, []);

  return (
    <div data-airo-dev-tools>
      {isEditModeActive &&
        !isManagedDoc &&
        effectiveElement &&
        !(isMultiSelectActive && effectiveElement.element.hasAttribute('data-ai-selected-num')) && (
          <ElementHoverBar
            hoveredElement={effectiveElement}
            isMultiSelectActive={isMultiSelectActive}
            toolbarMode={toolbarMode}
            setToolbarMode={setToolbarMode}
            onMouseEnter={handleBarMouseEnter}
            onMouseLeave={handleBarMouseLeave}
            onQuickEditModeChange={setQuickEditActive}
            onSelectParent={isContainerSelectActive ? handleSelectParent : undefined}
            onDismiss={isContainerSelectActive ? clearToolbarAnchor : undefined}
            saveStatus={saveStatus}
            nonTextBarEnabled={isNonTextBarEnabled}
            askAiroToolbarEnabled={isAskAiroToolbarEnabled}
            cmsInlineEditEnabled={cmsInlineEditEnabled}
          />
        )}
      {isContainerSelectActive && isEditModeActive && !isManagedDoc && toolbarMode && effectiveElement && (
        <SelectionHoverPreview selectedElement={effectiveElement.element} />
      )}
      {isContainerSelectActive &&
      isEditModeActive &&
      !isManagedDoc &&
      !toolbarMode &&
      effectiveElement &&
      pointerPosition &&
      !(isMultiSelectActive && effectiveElement.element.hasAttribute('data-ai-selected-num')) ? (
        <EditHoverElementTag
          x={pointerPosition.x}
          y={pointerPosition.y}
          label={getHoverElementLabel(effectiveElement)}
        />
      ) : null}
      {affordance ? <PreviewEditAffordance x={affordance.x} y={affordance.y} /> : null}
      <AnnotationMode isActive={isAnnotationModeActive} />
      {isEditModeActive && <CarouselSlotEditNav />}
      {isEditModeActive && pausedCarouselCount > 0 && (
        <button
          type="button"
          data-airo-non-editable=""
          onClick={() => advancePausedCarouselTimers()}
          aria-label="Advance auto-rotating carousels by one slide"
          style={{
            position: 'fixed',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 2147483647,
            pointerEvents: 'auto',
            padding: '8px 16px',
            borderRadius: 9999,
            background: 'rgba(0, 0, 0, 0.78)',
            color: '#fff',
            border: 'none',
            font: '500 13px system-ui, -apple-system, sans-serif',
            boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span>Next slide</span>
          <span aria-hidden="true">›</span>
        </button>
      )}
    </div>
  );
}
