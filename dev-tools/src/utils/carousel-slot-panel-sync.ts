import { detectImage, getMediaSlotPath, resolvePictureCandidateUrl } from "./element-detection";
import { getCarouselSlotEditRoot, isCarouselSlotEditActive } from "./carousel-slot-edit";
import { openMediaSlotDialogForElement } from "./open-media-slot-dialog";

export function getCarouselSlideAtIndex(
  carouselRoot: HTMLElement,
  index: number,
): HTMLElement | null {
  const slides = carouselRoot.querySelectorAll('[aria-roledescription="slide"]');
  return (slides[index] as HTMLElement | undefined) ?? null;
}

function isPictureFallback(img: HTMLImageElement): boolean {
  const picture: HTMLElement | null = img.closest("picture");
  return picture !== null && picture.querySelector("img") === img;
}

/** URL the browser is showing for this img. A <picture> fallback's own src is
 *  accepted only when no currentSrc and no eligible <source> selected something else. */
function renderedImageUrl(img: HTMLImageElement): string {
  const picture: HTMLElement | null = img.closest("picture");
  if (picture && isPictureFallback(img)) {
    return resolvePictureCandidateUrl(picture, img) || "";
  }
  return img.src || img.getAttribute("src") || "";
}

/** Find the element in the document currently rendering imagePattern or videoPattern
 *  (a slot's `/airo-assets/{images,videos}/{slotPath}` URL prefix), across img, video,
 *  and picture-hosted (source srcset) renderers — used by the carousel scroll-to-slot
 *  retry loop to confirm the target slide has rendered after a dot/next click. */
export function findElementMatchingMediaPattern(imagePattern: string, videoPattern: string): HTMLElement | null {
  const imageSlotPath: string | null = getMediaSlotPath(imagePattern);
  const videoSlotPath: string | null = getMediaSlotPath(videoPattern);
  const matchesSlot = (url: string): boolean => {
    const slotPath: string | null = getMediaSlotPath(url);
    return slotPath !== null && (slotPath === imageSlotPath || slotPath === videoSlotPath);
  };

  for (const img of document.querySelectorAll<HTMLImageElement>("img")) {
    // data-airo-video-patched lives on the <picture> for a picture-hosted slot,
    // not on its fallback img, so check the closest picture ancestor too.
    const patchedHost: HTMLElement = img.closest("picture") ?? img;
    if (patchedHost.getAttribute("data-airo-video-patched")) continue;
    // A responsive picture's fallback src can name a different slot than the
    // source the browser selected. The picture loop below resolves that.
    if (isPictureFallback(img)) continue;
    const src: string = img.src || img.getAttribute("src") || "";
    if (matchesSlot(src)) {
      return img;
    }
  }
  for (const video of document.querySelectorAll<HTMLVideoElement>("video")) {
    // A poster-slot upgrade hides this video but leaves its own (unrelated) src
    // untouched — matching the img/picture skips above, so a hidden, superseded
    // host is never returned as if it were the visibly-rendered target.
    if (video.getAttribute("data-airo-video-patched")) continue;
    const src: string = video.src || video.getAttribute("src") || "";
    if (matchesSlot(src)) {
      return video;
    }
  }
  for (const picture of document.querySelectorAll<HTMLElement>("picture")) {
    if (picture.getAttribute("data-airo-video-patched")) continue;
    const fallbackImg: HTMLImageElement | null = picture.querySelector<HTMLImageElement>("img");
    if (!fallbackImg) continue;
    const selected: string = renderedImageUrl(fallbackImg);
    if (matchesSlot(selected)) {
      return fallbackImg;
    }
  }
  return null;
}

/** An image from the same slot directory that is not the scroll target, including
 *  one whose URL lives only on a <picture> <source>. State-driven carousels use
 *  this to find a visible sibling and start dot/next navigation. */
export function findCarouselGroupImage(groupPrefix: string, targetPattern: string): HTMLImageElement | null {
  const targetSlotPath: string | null = getMediaSlotPath(targetPattern);
  for (const img of document.querySelectorAll<HTMLImageElement>("img")) {
    const src: string = renderedImageUrl(img);
    if (src.includes(groupPrefix) && getMediaSlotPath(src) !== targetSlotPath) {
      return img;
    }
  }
  return null;
}

export function findMediaSlotElementInSlide(slideEl: HTMLElement): HTMLElement | null {
  for (const candidate of slideEl.querySelectorAll("picture, img, video")) {
    if (candidate.tagName.toLowerCase() === "picture") {
      if (candidate.getAttribute("data-airo-video-patched")) {
        continue;
      }
    } else if (candidate instanceof HTMLImageElement) {
      // data-airo-video-patched lives on the <picture> for a picture-hosted slot,
      // not on its fallback img, so check the closest picture ancestor too.
      const patchedHost: HTMLElement = candidate.closest("picture") ?? candidate;
      if (patchedHost.getAttribute("data-airo-video-patched")) {
        continue;
      }
    }
    const info = detectImage(candidate as HTMLElement);
    if (info.isImage && info.imageUrl && getMediaSlotPath(info.imageUrl) && info.imageElement) {
      return info.imageElement;
    }
  }

  for (const candidate of slideEl.querySelectorAll("section, div")) {
    const info = detectImage(candidate as HTMLElement);
    if (info.isImage && info.imageUrl && getMediaSlotPath(info.imageUrl) && info.imageElement) {
      return info.imageElement;
    }
  }

  return null;
}

export function syncMediaPanelToCarouselSlide(selectedIndex: number): void {
  if (!isCarouselSlotEditActive()) {
    return;
  }

  const carouselRoot = getCarouselSlotEditRoot();
  if (!carouselRoot) {
    return;
  }

  const slide = getCarouselSlideAtIndex(carouselRoot, selectedIndex);
  if (!slide) {
    return;
  }

  const mediaEl = findMediaSlotElementInSlide(slide);
  if (!mediaEl) {
    return;
  }

  openMediaSlotDialogForElement(mediaEl, { skipPreviewScroll: true });
}

export function bindCarouselSlotPanelSync(): () => void {
  const onCarouselSlotSelect = (event: Event): void => {
    const detail = (event as CustomEvent<{
      carouselRoot?: HTMLElement
      selectedIndex?: number
    }>).detail;
    if (!detail?.carouselRoot || detail.carouselRoot !== getCarouselSlotEditRoot()) {
      return;
    }
    if (typeof detail.selectedIndex !== "number") {
      return;
    }
    syncMediaPanelToCarouselSlide(detail.selectedIndex);
  };

  window.addEventListener("airo:carousel-slot-select", onCarouselSlotSelect);
  return () => window.removeEventListener("airo:carousel-slot-select", onCarouselSlotSelect);
}
