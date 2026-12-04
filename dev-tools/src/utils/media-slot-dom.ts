import { getMediaSlotPath } from "./element-detection";
import { BG_VIDEO_FILL_STYLE, configureAutoplayVideo, prepareBackgroundVideoHost, restoreBackgroundVideoHost } from "./autoplay-video";

/** Extract individual URLs from a srcset attribute value. */
function extractSrcsetUrls(srcset: string): string[] {
  return srcset
    .split(",")
    .map((entry: string): string => entry.trim().split(/\s+/)[0] ?? "")
    .filter(Boolean);
}

/** URL path prefixes for the two slot-media kinds; see extractSlotPath. */
export const SLOT_URL_PREFIX_IMAGES: string = "/airo-assets/images/";
export const SLOT_URL_PREFIX_VIDEOS: string = "/airo-assets/videos/";

const previewImageSources: WeakMap<HTMLElement, { source: string; rendered: string }> = new WeakMap();

export function getOriginalMediaSlotImageSource(image: HTMLElement): string | null {
  const rendered: string | null = image.getAttribute("src");
  const previous = previewImageSources.get(image);
  return previous?.rendered === rendered ? previous.source : rendered;
}

/** Keep source identity across preview-only URL rewrites without trusting later DOM edits. */
export function setVersionedMediaSlotImageSource(image: HTMLElement, versionedSource: string): void {
  const source: string | null = getOriginalMediaSlotImageSource(image);
  image.setAttribute("src", versionedSource);
  if (source !== null) previewImageSources.set(image, { source, rendered: image.getAttribute("src") ?? versionedSource });
  else previewImageSources.delete(image);
}

/** Extract the slot path from an /airo-assets/images/ or /airo-assets/videos/ URL. */
export function extractSlotPath(url: string): { slotPath: string; prefix: string } | null {
  for (const prefix of [SLOT_URL_PREFIX_IMAGES, SLOT_URL_PREFIX_VIDEOS]) {
    const prefixIdx: number = url.indexOf(prefix);
    if (prefixIdx !== -1) {
      const afterPrefix: string = url.substring(prefixIdx + prefix.length);
      return { slotPath: afterPrefix.split("?")[0], prefix };
    }
  }
  return null;
}

/** Resolve a <picture>'s slot. Prefers the browser's actually-selected candidate
 *  (fallbackImg.currentSrc), since that already accounts for source.media, the active
 *  viewport, and srcset density/width descriptors. Falls back to the first <source>
 *  whose media query is inactive-or-absent (skipping one the browser wouldn't render),
 *  then to the fallback <img> itself. Without this, a responsive picture could be
 *  upgraded using an inactive source and resolve to the wrong slot. */
export function extractPictureSlotPath(
  picture: HTMLElement,
  fallbackImg: HTMLImageElement,
): { slotPath: string; prefix: string } | null {
  const fromCurrentSrc: { slotPath: string; prefix: string } | null = extractSlotPath(fallbackImg.currentSrc || "");
  if (fromCurrentSrc) {
    return fromCurrentSrc;
  }

  const sources: NodeListOf<HTMLSourceElement> = picture.querySelectorAll<HTMLSourceElement>("source");
  for (const source of sources) {
    const media: string = source.media || source.getAttribute("media") || "";
    if (media && typeof window.matchMedia === "function" && !window.matchMedia(media).matches) {
      continue;
    }
    const srcset: string = source.srcset || source.getAttribute("srcset") || "";
    for (const entry of srcset.split(",")) {
      const url: string | undefined = entry.trim().split(/\s+/)[0];
      if (!url) continue;
      const extracted: { slotPath: string; prefix: string } | null = extractSlotPath(url);
      if (extracted) return extracted;
    }
  }
  return extractSlotPath(fallbackImg.src);
}

function elementDisplaysSlot(element: HTMLElement, slotPath: string): boolean {
  const tag: string = element.tagName.toLowerCase();

  if (tag === "img") {
    const img: HTMLImageElement = element as HTMLImageElement;
    const src: string = img.src || img.getAttribute("src") || "";
    return getMediaSlotPath(src) === slotPath;
  }

  if (tag === "video") {
    const video: HTMLVideoElement = element as HTMLVideoElement;
    const src: string = video.src || video.getAttribute("src") || "";
    if (getMediaSlotPath(src) === slotPath || video.getAttribute("data-slot") === slotPath) {
      return true;
    }
    const sources: NodeListOf<HTMLSourceElement> = video.querySelectorAll("source");
    for (const source of sources) {
      if (elementDisplaysSlot(source as HTMLElement, slotPath)) {
        return true;
      }
    }
    const poster: string = video.poster || video.getAttribute("poster") || "";
    return getMediaSlotPath(poster) === slotPath;
  }

  if (tag === "source") {
    const source: HTMLSourceElement = element as HTMLSourceElement;
    const srcset: string = source.srcset || source.getAttribute("srcset") || "";
    if (srcset) {
      return extractSrcsetUrls(srcset).some((url: string): boolean => getMediaSlotPath(url) === slotPath);
    }
    const src: string = source.src || source.getAttribute("src") || "";
    return getMediaSlotPath(src) === slotPath;
  }

  if (tag === "picture") {
    const fallbackImg: HTMLImageElement | null = element.querySelector("img");
    if (fallbackImg) {
      // Resolve the effective responsive candidate (currentSrc, else the active
      // <source>, else the fallback img) rather than matching any <source> —
      // a <picture> can carry sources for different slots at different
      // breakpoints, and only the one actually rendered at the current viewport
      // should be treated as displaying that slot for a renderer swap. A
      // <source> whose media query is inactive still gets its URL kept in sync
      // separately (applyVersionToPictureSources), independent of this match.
      const effective: { slotPath: string; prefix: string } | null = extractPictureSlotPath(element, fallbackImg);
      return effective !== null && effective.slotPath === slotPath;
    }
    const sources: NodeListOf<HTMLSourceElement> = element.querySelectorAll("source");
    for (const source of sources) {
      if (elementDisplaysSlot(source as HTMLElement, slotPath)) {
        return true;
      }
    }
    return false;
  }

  if (element.getAttribute("data-airo-video-bg-patched") === slotPath) {
    return true;
  }

  const bgImage: string = window.getComputedStyle(element).backgroundImage;
  if (bgImage && bgImage !== "none") {
    const imagePattern: string = `/airo-assets/images/${slotPath}`;
    const videoPattern: string = `/airo-assets/videos/${slotPath}`;
    return bgImage.includes(imagePattern) || bgImage.includes(videoPattern);
  }

  return false;
}

/** Selector covering container types that may carry a CSS-class background-image. */
export const COMPUTED_BG_CANDIDATES: string =
  "section, div, header, main, a, figure, article, aside, footer, li, span";

/** Selector for the class-naming convention CMS templates use for background hosts, regardless of tag. */
const CLASS_PATTERN_BG_CANDIDATES: string = '[class*="hero"], [class*="banner"], [class*="background"]';

/** Ascending document-order comparator, so callers that index into matches by
 *  DOM position (e.g. occurrenceIndex) see them in the order they appear on the page,
 *  regardless of which per-tag querySelectorAll pass first collected each element. */
function compareDocumentOrder(a: HTMLElement, b: HTMLElement): number {
  const position: number = a.compareDocumentPosition(b);
  if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
  if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
  return 0;
}

/** True when a patched host's video sibling is still live and represents it in the DOM. */
function hasLiveVideoSibling(el: HTMLElement): boolean {
  const sibling: Element | null = el.nextElementSibling;
  return sibling !== null && sibling.hasAttribute("data-airo-video");
}

/** True when `img` is the fallback <img> inside a <picture> — callers that also handle
 *  <picture> as a host should skip it here to avoid double-processing the same occurrence. */
export function isPictureFallbackImg(img: HTMLImageElement): boolean {
  const picture: HTMLElement | null = img.closest("picture");
  return picture !== null && picture.querySelector("img") === img;
}

/** Collect DOM elements that currently display a given media slot path. */
export function collectMediaSlotDomMatches(slotPath: string): HTMLElement[] {
  const matches: HTMLElement[] = [];

  document.querySelectorAll<HTMLImageElement>("img").forEach((img: HTMLImageElement): void => {
    if (img.getAttribute("data-airo-video-patched") && hasLiveVideoSibling(img)) {
      return;
    }
    if (isPictureFallbackImg(img)) {
      // This img is a <picture>'s fallback — the picture pass below matches it as
      // one occurrence via the picture, so it isn't a separate slot occurrence.
      return;
    }
    const src: string = img.currentSrc || img.src || img.getAttribute("src") || "";
    if (getMediaSlotPath(src) === slotPath) {
      matches.push(img);
    }
  });

  document.querySelectorAll<HTMLVideoElement>("video").forEach((video: HTMLVideoElement): void => {
    if (video.getAttribute("data-airo-video-patched") && hasLiveVideoSibling(video)) {
      return;
    }
    if (elementDisplaysSlot(video, slotPath)) {
      matches.push(video);
    }
  });

  document.querySelectorAll<HTMLElement>("picture").forEach((picture: HTMLElement): void => {
    if (picture.getAttribute("data-airo-video-patched") && hasLiveVideoSibling(picture)) {
      return;
    }
    if (elementDisplaysSlot(picture, slotPath)) {
      matches.push(picture);
    }
  });

  document.querySelectorAll<HTMLElement>('[style*="background"], [data-airo-video-bg-patched]').forEach((el: HTMLElement): void => {
    if (matches.includes(el)) {
      return;
    }
    if (elementDisplaysSlot(el, slotPath)) {
      matches.push(el);
    }
  });

  document.querySelectorAll<HTMLElement>(COMPUTED_BG_CANDIDATES).forEach((el: HTMLElement): void => {
    if (matches.includes(el)) {
      return;
    }
    if (elementDisplaysSlot(el, slotPath)) {
      matches.push(el);
    }
  });

  document.querySelectorAll<HTMLElement>(CLASS_PATTERN_BG_CANDIDATES).forEach((el: HTMLElement): void => {
    if (matches.includes(el)) {
      return;
    }
    if (elementDisplaysSlot(el, slotPath)) {
      matches.push(el);
    }
  });

  return matches.sort(compareDocumentOrder);
}

/** Remove an injected video for `slotPath` left orphaned elsewhere in `host`'s parent —
 *  a remount leftover whose previous sibling is no longer a patched host. A video still
 *  owned by its own (still-patched) host is left alone, so two poster-only hosts sharing
 *  one parent and one slot don't clobber each other. `host` is the poster-only video being
 *  upgraded, or a source-rendered video that replaced an img/picture host. */
export function removeOrphanedVideoSiblingForSlot(host: HTMLElement, slotPath: string): void {
  const parent: (Node & ParentNode) | null = host.parentNode;
  if (!parent) return;
  let child: Element | null = parent.firstElementChild;
  while (child) {
    const next: Element | null = child.nextElementSibling;
    const previous: Element | null = child.previousElementSibling;
    const ownedByPatchedHost: boolean = previous !== null && previous.getAttribute("data-airo-video-patched") !== null;
    if (
      child !== host &&
      child instanceof HTMLVideoElement &&
      child.hasAttribute("data-airo-video") &&
      child.getAttribute("data-slot") === slotPath &&
      !ownedByPatchedHost
    ) {
      child.remove();
    }
    child = next;
  }
}

/** Marks provisional preview nodes so MutationObserver media patching ignores them. */
export const MEDIA_PREVIEW_ATTR: string = "data-airo-media-preview";

/** Remove injected videos for the slot a rendered video now shows, once no patched host directly precedes them. */
export function removeOrphanedInjectedVideosForRenderedVideo(rendered: HTMLVideoElement): void {
  if (
    rendered.hasAttribute("data-airo-video") ||
    rendered.hasAttribute("data-airo-bg-video") ||
    rendered.hasAttribute(MEDIA_PREVIEW_ATTR)
  ) {
    return;
  }
  const slotPath: string | null = renderedVideoSlotPath(rendered);
  if (slotPath !== null) removeOrphanedVideoSiblingForSlot(rendered, slotPath);
}

function renderedVideoSlotPath(video: HTMLVideoElement): string | null {
  const own: string | null = getMediaSlotPath(video.src || video.getAttribute("src") || "");
  if (own !== null) return own;
  for (const source of video.querySelectorAll("source")) {
    const fromSource: string | null = getMediaSlotPath(source.src || source.getAttribute("src") || "");
    if (fromSource !== null) return fromSource;
  }
  return null;
}

/** Create a <video> for a slot, insert it after `host`, and hide `host`. Removes any
 *  existing sibling video for this slot first to prevent orphans. `host` may be an
 *  <img> or a <picture> — this upgrades whichever renderer currently matches the slot.
 *  `styleSource` supplies the className/style/size to copy onto the video; it defaults
 *  to `host`, but callers should pass the fallback <img> for a <picture> host, since
 *  sizing/positioning classes usually live on the img rather than the bare <picture>. */
export function insertVideoSiblingForSlot(
  host: HTMLElement,
  videoSrc: string,
  slotPath: string,
  caption?: string,
  styleSource?: HTMLElement,
): HTMLVideoElement {
  const existingSibling: Element | null = host.nextElementSibling;
  if (existingSibling instanceof HTMLVideoElement && existingSibling.getAttribute("data-slot") === slotPath) {
    existingSibling.remove();
  }

  const sizingSource: HTMLElement = styleSource ?? host;
  const video: HTMLVideoElement = document.createElement("video");
  video.className = sizingSource.className;
  video.style.cssText = sizingSource.style.cssText;
  if (sizingSource instanceof HTMLImageElement || sizingSource instanceof HTMLVideoElement) {
    if (sizingSource.width) video.width = sizingSource.width;
    if (sizingSource.height) video.height = sizingSource.height;
  }
  if (caption) video.setAttribute("aria-label", caption);
  video.setAttribute("data-airo-video", "");
  video.setAttribute("data-slot", slotPath);
  configureAutoplayVideo(video);
  video.src = videoSrc;
  host.setAttribute("data-airo-video-patched", "true");
  // A <video> host (poster-only upgrade) keeps playing — possibly with audio —
  // once hidden unless its playback is suspended first; an <img>/<picture> host
  // has no playback to suspend, so this is a no-op for those.
  if (host instanceof HTMLVideoElement) {
    holdPosterPlayback(host);
  }
  host.style.display = "none";
  host.parentNode?.insertBefore(video, host.nextSibling);
  return video;
}

/** Insert an absolute-fill background video into `el`; Safari-safe (clears the host's
 *  own background and sets the muted-autoplay attrs). */
export function insertBackgroundVideoForSlot(el: HTMLElement, videoSrc: string, slotPath: string): void {
  const existingBgVideo: HTMLVideoElement | null = el.querySelector<HTMLVideoElement>("video[data-airo-bg-video]");
  if (existingBgVideo) existingBgVideo.remove();
  el.style.backgroundImage = "none";
  el.setAttribute("data-airo-video-bg-patched", slotPath);
  const video: HTMLVideoElement = document.createElement("video");
  video.setAttribute("data-airo-bg-video", "");
  video.setAttribute("data-slot", slotPath);
  video.style.cssText = BG_VIDEO_FILL_STYLE;
  configureAutoplayVideo(video);
  video.src = videoSrc;
  prepareBackgroundVideoHost(el);
  el.insertBefore(video, el.firstChild);
}

/** Rewrite a <picture>'s matching <source srcset> entries and fallback <img> to bypass cache for a slot. */
export function cacheBustPictureForSlot(picture: HTMLElement, slotPath: string, timestamp: number): void {
  picture.querySelectorAll<HTMLSourceElement>("source").forEach((source: HTMLSourceElement): void => {
    const srcset: string = source.srcset || source.getAttribute("srcset") || "";
    if (!srcset) return;
    const newSrcset: string = srcset
      .split(",")
      .map((entry: string): string => {
        const parts: string[] = entry.trim().split(/\s+/);
        const url: string | undefined = parts[0];
        if (url && getMediaSlotPath(url) === slotPath) {
          try {
            const parsed: URL = new URL(url, window.location.origin);
            parsed.searchParams.delete("src");
            parsed.searchParams.set("_t", String(timestamp));
            parts[0] = parsed.toString();
          } catch (error) {
            console.warn("[DevTools] cacheBustPictureForSlot: skipping malformed srcset URL", { url, slotPath, cause: error });
          }
        }
        return parts.join(" ");
      })
      .join(", ");
    source.srcset = newSrcset;
  });

  const fallbackImg: HTMLImageElement | null = picture.querySelector<HTMLImageElement>("img");
  if (fallbackImg && getMediaSlotPath(fallbackImg.src || fallbackImg.getAttribute("src") || "") === slotPath) {
    const url: URL = new URL(fallbackImg.src, window.location.origin);
    url.searchParams.delete("src");
    url.searchParams.set("_t", String(timestamp));
    setVersionedMediaSlotImageSource(fallbackImg, url.toString());
  }
}

/** Restore the patched <img> or <picture> that precedes a committed video sibling — undoing
 *  insertVideoSiblingForSlot — and remove the video. Returns false when there is no live
 *  patched predecessor, so the caller can fall back to another recovery strategy. */
export function restorePatchedHostBeforeVideo(video: HTMLVideoElement, slotPath: string, timestamp: number): boolean {
  const prevHost: Element | null = video.previousElementSibling;
  if (!(prevHost instanceof HTMLElement) || !prevHost.getAttribute("data-airo-video-patched")) {
    return false;
  }

  prevHost.removeAttribute("data-airo-video-patched");
  prevHost.style.display = "";

  if (prevHost instanceof HTMLImageElement) {
    const url: URL = new URL(prevHost.src || `/airo-assets/images/${slotPath}`, window.location.origin);
    url.searchParams.delete("src");
    url.searchParams.set("_t", String(timestamp));
    setVersionedMediaSlotImageSource(prevHost, url.toString());
  } else if (prevHost.tagName === "PICTURE") {
    cacheBustPictureForSlot(prevHost, slotPath, timestamp);
  } else if (prevHost instanceof HTMLVideoElement) {
    cacheBustVideoPosterForSlot(prevHost, slotPath, timestamp);
    holdPosterPlayback(prevHost);
  }

  video.remove();
  return true;
}

/** True when a video's own src/data-slot/source children (not just its poster) is this slot's video content. */
export function videoOwnSrcMatchesSlot(video: HTMLVideoElement, slotPath: string): boolean {
  const src: string = video.src || video.getAttribute("src") || "";
  if (getMediaSlotPath(src) === slotPath || video.getAttribute("data-slot") === slotPath) {
    return true;
  }
  const sources: NodeListOf<HTMLSourceElement> = video.querySelectorAll("source");
  for (const source of sources) {
    if (elementDisplaysSlot(source as HTMLElement, slotPath)) {
      return true;
    }
  }
  return false;
}

const POSTER_HOLD_ATTR: string = "data-airo-poster-hold";
const PRESERVED_AUTOPLAY_ATTR: string = "data-airo-preserved-autoplay";
const PRESERVED_PRELOAD_ATTR: string = "data-airo-preserved-preload";

/** Show the poster instead of an autoplaying frame. The host keeps its src and
 *  <source> children so controls can still play them. A repeat call does not reload. */
export function holdPosterPlayback(video: HTMLVideoElement): void {
  if (video.hasAttribute(POSTER_HOLD_ATTR)) return;
  if (video.hasAttribute("autoplay") || video.autoplay) {
    video.setAttribute(PRESERVED_AUTOPLAY_ATTR, video.getAttribute("autoplay") ?? "");
  }
  video.setAttribute(PRESERVED_PRELOAD_ATTR, video.getAttribute("preload") ?? "");
  video.setAttribute(POSTER_HOLD_ATTR, "");
  video.removeAttribute("autoplay");
  video.autoplay = false;
  video.preload = "none";
  video.pause();
  video.load();
}

/** Put back the autoplay and preload a poster hold suspended. */
export function releasePosterPlayback(video: HTMLVideoElement): void {
  if (!video.hasAttribute(POSTER_HOLD_ATTR)) return;
  video.removeAttribute(POSTER_HOLD_ATTR);
  const preload: string | null = video.getAttribute(PRESERVED_PRELOAD_ATTR);
  video.removeAttribute(PRESERVED_PRELOAD_ATTR);
  if (preload) video.setAttribute("preload", preload);
  else video.removeAttribute("preload");
  const restoreAutoplay: boolean = video.hasAttribute(PRESERVED_AUTOPLAY_ATTR);
  if (restoreAutoplay) {
    const autoplayValue: string | null = video.getAttribute(PRESERVED_AUTOPLAY_ATTR);
    video.removeAttribute(PRESERVED_AUTOPLAY_ATTR);
    video.setAttribute("autoplay", autoplayValue ?? "");
    video.autoplay = true;
  }
  if (restoreAutoplay && video.style.display !== "none") video.load();
}

/** Rewrite a <video poster> to bypass cache for a slot, if the poster currently displays it. */
export function cacheBustVideoPosterForSlot(video: HTMLVideoElement, slotPath: string, timestamp: number): void {
  const poster: string = video.poster || video.getAttribute("poster") || "";
  if (!poster || getMediaSlotPath(poster) !== slotPath) return;
  try {
    const posterUrl: URL = new URL(poster, window.location.origin);
    posterUrl.searchParams.delete("src");
    posterUrl.searchParams.set("_t", String(timestamp));
    video.poster = posterUrl.toString();
  } catch (error) {
    console.warn("[DevTools] cacheBustVideoPosterForSlot: skipping malformed poster URL", { poster, slotPath, cause: error });
  }
}

/** Rewrite a <picture>'s <source srcset> entries matching `slotPath` through
 *  `resolveVersionedUrl`, the caller's version-param resolver. Used for the ongoing
 *  HMR/dynamic-render reconciliation the MutationObserver drives — the <picture> analog
 *  of the version-bust the caller already applies to a bare <img src>, since without it
 *  a source's cached URL never picks up a new manifest version. */
export function applyVersionToPictureSources(
  picture: HTMLElement,
  slotPath: string,
  resolveVersionedUrl: (url: string) => string | null,
): void {
  picture.querySelectorAll<HTMLSourceElement>("source").forEach((source: HTMLSourceElement): void => {
    const srcset: string = source.srcset || source.getAttribute("srcset") || "";
    if (!srcset) return;
    const newSrcset: string = srcset
      .split(",")
      .map((entry: string): string => {
        const parts: string[] = entry.trim().split(/\s+/);
        const url: string | undefined = parts[0];
        if (url) {
          const extracted: { slotPath: string; prefix: string } | null = extractSlotPath(url);
          if (extracted && extracted.slotPath === slotPath) {
            const patched: string | null = resolveVersionedUrl(url);
            if (patched) parts[0] = patched;
          }
        }
        return parts.join(" ");
      })
      .join(", ");
    if (newSrcset !== srcset) source.srcset = newSrcset;
  });
}

/** Rewrite a <video poster> through `resolveVersionedUrl`, mirroring the src-side
 *  version-bust already applied to the video's own src — otherwise a poster's cached
 *  URL never picks up a new manifest version. Applies to every video's poster, not just
 *  devtools-injected siblings, since the poster attribute is independent of the video's
 *  own content. */
export function applyVersionToVideoPoster(video: HTMLVideoElement, resolveVersionedUrl: (url: string) => string | null): void {
  const poster: string = video.poster || video.getAttribute("poster") || "";
  if (!poster) return;
  const patched: string | null = resolveVersionedUrl(poster);
  if (patched) video.poster = patched;
}

/** Reconcile one DOM match of a media slot with a RELOAD_MEDIA_SLOT request: cache-bust
 *  it for `timestamp`, and upgrade/downgrade between image and video representations as
 *  `isVideo` requires. `el` may be an <img>, a <picture>, a <video>, or a background host
 *  (`collectMediaSlotDomMatches`'s remaining tags) — this is the single dispatcher for
 *  every element kind reloadMediaSlot's caller reconciles, so tests exercise the actual
 *  per-tag branches rather than only the shared cache-bust/upgrade helpers. */
export function reconcileMediaSlotElement(
  el: HTMLElement,
  slotPath: string,
  isVideo: boolean | undefined,
  timestamp: number,
  caption?: string,
): void {
  const imageSlotPattern: string = `${SLOT_URL_PREFIX_IMAGES}${slotPath}`;
  const videoSlotPattern: string = `${SLOT_URL_PREFIX_VIDEOS}${slotPath}`;
  const tag: string = el.tagName.toLowerCase();

  if (tag === "img") {
    const img: HTMLImageElement = el as HTMLImageElement;
    if (isVideo) {
      const existingVideo: Element | null = img.nextElementSibling;
      if (existingVideo?.hasAttribute("data-airo-video")) {
        existingVideo.remove();
      }
      img.removeAttribute("data-airo-video-patched");
      img.style.display = "";
      const videoUrl: URL = new URL(window.location.origin + videoSlotPattern);
      videoUrl.searchParams.set("_t", String(timestamp));
      insertVideoSiblingForSlot(img, videoUrl.toString(), slotPath, caption);
    } else {
      if (img.getAttribute("data-airo-video-patched")) {
        // Orphaned: the video sibling that used to represent this slot is gone
        // (e.g. HMR) — recover by un-hiding the img itself.
        img.removeAttribute("data-airo-video-patched");
        img.style.display = "";
      }
      const url: URL = new URL(img.src);
      url.searchParams.delete("src");
      url.searchParams.set("_t", String(timestamp));
      setVersionedMediaSlotImageSource(img, url.toString());
    }
    return;
  }

  if (tag === "video") {
    const video: HTMLVideoElement = el as HTMLVideoElement;
    if (video.hasAttribute("data-airo-bg-video")) return;

    if (!isVideo) {
      if (!videoOwnSrcMatchesSlot(video, slotPath)) {
        // Matched only via poster. Cache-bust that image. An ordinary autoplay
        // video was never upgraded, so leave its playback alone. Hold only when
        // this reload reveals a host whose injected sibling is gone.
        if (video.getAttribute("data-airo-video-patched") && !hasLiveVideoSibling(video)) {
          video.removeAttribute("data-airo-video-patched");
          video.style.display = "";
          holdPosterPlayback(video);
        }
        cacheBustVideoPosterForSlot(video, slotPath, timestamp);
        return;
      }

      if (!restorePatchedHostBeforeVideo(video, slotPath, timestamp)) {
        const img: HTMLImageElement = document.createElement("img");
        const imgUrl: URL = new URL(window.location.origin + imageSlotPattern);
        imgUrl.searchParams.set("_t", String(timestamp));
        img.src = imgUrl.toString();
        img.className = video.className;
        img.style.cssText = video.style.cssText;
        img.alt = video.getAttribute("aria-label") || "";
        video.parentNode?.replaceChild(img, video);
      }
    } else {
      if (!videoOwnSrcMatchesSlot(video, slotPath)) {
        // Matched only via poster: this video's own content is unrelated to the
        // slot, so commit the same video representation the poster-to-video
        // preview showed by inserting a sibling video, mirroring the img/picture
        // upgrade path — including their orphan reset, so insertVideoSiblingForSlot
        // doesn't copy a stale display:none (left over from a sibling an app
        // re-render/HMR dropped) onto the newly inserted video.
        const existingVideo: Element | null = video.nextElementSibling;
        if (existingVideo?.hasAttribute("data-airo-video")) {
          existingVideo.remove();
        }
        video.removeAttribute("data-airo-video-patched");
        video.style.display = "";
        removeOrphanedVideoSiblingForSlot(video, slotPath);
        const videoUrl: URL = new URL(window.location.origin + videoSlotPattern);
        videoUrl.searchParams.set("_t", String(timestamp));
        insertVideoSiblingForSlot(video, videoUrl.toString(), slotPath, caption);
        return;
      }

      const url: URL = new URL(video.src, window.location.origin);
      url.pathname = videoSlotPattern;
      url.searchParams.set("_t", String(timestamp));
      configureAutoplayVideo(video);
      video.src = url.toString();
      video.load();
      cacheBustVideoPosterForSlot(video, slotPath, timestamp);
    }
    return;
  }

  if (tag === "picture") {
    if (isVideo) {
      const existingVideo: Element | null = el.nextElementSibling;
      if (existingVideo?.hasAttribute("data-airo-video")) {
        existingVideo.remove();
      }
      el.removeAttribute("data-airo-video-patched");
      el.style.display = "";
      const videoUrl: URL = new URL(window.location.origin + videoSlotPattern);
      videoUrl.searchParams.set("_t", String(timestamp));
      const fallbackImg: HTMLImageElement | null = el.querySelector<HTMLImageElement>("img");
      insertVideoSiblingForSlot(el, videoUrl.toString(), slotPath, caption, fallbackImg ?? undefined);
    } else {
      if (el.getAttribute("data-airo-video-patched")) {
        // Orphaned: the video sibling that used to represent this slot is gone
        // (e.g. HMR) — recover by un-hiding the picture itself.
        el.removeAttribute("data-airo-video-patched");
        el.style.display = "";
      }
      cacheBustPictureForSlot(el, slotPath, timestamp);
    }
    return;
  }

  // Background host: everything collectMediaSlotDomMatches matches that is not one
  // of the tags above.
  const bgImage: string = window.getComputedStyle(el).backgroundImage;
  const wasBgPatched: boolean = el.getAttribute("data-airo-video-bg-patched") === slotPath;

  if (isVideo) {
    const videoUrl: URL = new URL(window.location.origin + videoSlotPattern);
    videoUrl.searchParams.set("_t", String(timestamp));
    insertBackgroundVideoForSlot(el, videoUrl.toString(), slotPath);
    return;
  }

  const bgVideo: HTMLVideoElement | null = el.querySelector<HTMLVideoElement>("video[data-airo-bg-video]");
  if (bgVideo) {
    bgVideo.remove();
    el.removeAttribute("data-airo-video-bg-patched");
    restoreBackgroundVideoHost(el);
    const imgUrl: URL = new URL(window.location.origin + imageSlotPattern);
    imgUrl.searchParams.set("_t", String(timestamp));
    el.style.backgroundImage = `url("${imgUrl.toString()}")`;
  } else if (wasBgPatched) {
    el.removeAttribute("data-airo-video-bg-patched");
    restoreBackgroundVideoHost(el);
    const imgUrl: URL = new URL(window.location.origin + imageSlotPattern);
    imgUrl.searchParams.set("_t", String(timestamp));
    el.style.backgroundImage = `url("${imgUrl.toString()}")`;
  } else {
    const urlMatch: RegExpMatchArray | null = bgImage.match(/url\(["']?([^"')]+)["']?\)/);
    if (urlMatch?.[1]) {
      const url: URL = new URL(urlMatch[1], window.location.origin);
      url.searchParams.delete("src");
      url.searchParams.set("_t", String(timestamp));
      el.style.backgroundImage = `url("${url.toString()}")`;
    }
  }
}

/** Every `<file>:<line>:<id>` stamp on the element and its ancestors, outermost first, or null when none is stamped. */
function sourceSiteOf(element: HTMLElement): string | null {
  const stamps: string[] = [];
  let current: HTMLElement | null = element;
  while (current && current !== document.body) {
    const file: string | null = current.getAttribute("data-dev-file");
    const line: string | null = current.getAttribute("data-dev-line");
    const id: string | null = current.getAttribute("data-dev-id");
    if (file && line) stamps.unshift(`${file}:${line}:${id ?? ""}`);
    current = current.parentElement;
  }
  return stamps.length > 0 ? stamps.join(">") : null;
}

/** True when the element or an ancestor has `display: none`, as the unused half of a responsive pair does. */
function isHiddenByDisplay(element: HTMLElement): boolean {
  let current: HTMLElement | null = element;
  while (current && current !== document.body) {
    if (window.getComputedStyle(current).display === "none") return true;
    current = current.parentElement;
  }
  return false;
}

/**
 * How many distinct source places render the slot. A carousel that clones slides, a duplicated marquee,
 * or a responsive pair share the same chain of source stamps and count once. The same photo read by a
 * carousel and by a card has different chains and counts twice, and so do same-line siblings, which
 * differ by `data-dev-id`. A `display: none` image, such as the unused half of a responsive pair, is not
 * counted. An element with no stamp is not counted, so a page without stamps reports 0 and keeps the
 * in-place write.
 */
export function countMediaSlotRenderSites(
  slotPath: string,
  matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath),
): number {
  const sites: Set<string> = new Set();
  for (const element of matches) {
    if (isHiddenByDisplay(element)) continue;
    const site: string | null = sourceSiteOf(element);
    if (site !== null) sites.add(site);
  }
  return sites.size;
}

/** 0-based index of an element among all DOM instances of a media slot. */
export function findMediaSlotDomIndex(
  element: HTMLElement,
  slotPath: string,
  matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath),
): number | null {
  let current: HTMLElement | null = element;
  while (current) {
    const index: number = matches.indexOf(current);
    if (index >= 0) {
      return index;
    }
    current = current.parentElement;
  }
  return null;
}
