/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  findCarouselGroupImage,
  findElementMatchingMediaPattern,
  findMediaSlotElementInSlide,
  getCarouselSlideAtIndex,
  syncMediaPanelToCarouselSlide,
} from "../carousel-slot-panel-sync";
import { send } from "../eventBus";

vi.mock("../eventBus", () => ({
  send: vi.fn(),
}));

describe("carousel-slot-panel-sync", function carouselSlotPanelSyncTests() {
  beforeEach(function setup() {
    vi.clearAllMocks();
    delete (window as Window & { __airoCarouselSlotEditActive?: boolean }).__airoCarouselSlotEditActive;
    delete (window as Window & { __airoCarouselSlotEditRoot?: HTMLElement | null }).__airoCarouselSlotEditRoot;
  });

  afterEach(function teardown() {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  describe("getCarouselSlideAtIndex", function getCarouselSlideAtIndexTests() {
    it("returns the slide at the requested index", function indexedSlide() {
      const carousel = document.createElement("div");
      carousel.setAttribute("aria-roledescription", "carousel");
      const slide0 = document.createElement("div");
      slide0.setAttribute("aria-roledescription", "slide");
      const slide1 = document.createElement("div");
      slide1.setAttribute("aria-roledescription", "slide");
      carousel.append(slide0, slide1);
      document.body.appendChild(carousel);

      expect(getCarouselSlideAtIndex(carousel, 1)).toBe(slide1);
    });
  });

  describe("findMediaSlotElementInSlide", function findMediaSlotElementInSlideTests() {
    it("finds an img bound to an airo media slot", function imgSlot() {
      const slide = document.createElement("div");
      const img = document.createElement("img");
      img.src = "/airo-assets/images/pages/home/hero-2?v=1";
      slide.appendChild(img);

      expect(findMediaSlotElementInSlide(slide)).toBe(img);
    });

    it("finds the video, not the hidden fallback img, for a video-patched picture slot", function pictureUpgradedToVideo() {
      const slide = document.createElement("div");
      const picture = document.createElement("picture");
      picture.setAttribute("data-airo-video-patched", "true");
      picture.style.display = "none";
      const img = document.createElement("img");
      img.src = "/airo-assets/images/pages/home/hero-2";
      picture.appendChild(img);
      slide.appendChild(picture);
      const video = document.createElement("video");
      video.setAttribute("data-airo-video", "");
      video.src = "/airo-assets/videos/pages/home/hero-2";
      slide.appendChild(video);

      expect(findMediaSlotElementInSlide(slide)).toBe(video);
    });

    it("opens the selected source slot through its rendered fallback image instead of the unrelated placeholder", function pictureSourceOnlySlot(): void {
      const carousel: HTMLDivElement = document.createElement("div");
      carousel.setAttribute("aria-roledescription", "carousel");
      const slide: HTMLDivElement = document.createElement("div");
      slide.setAttribute("aria-roledescription", "slide");
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = "/airo-assets/images/pages/home/hero-2?v=1";
      const fallbackImg: HTMLImageElement = document.createElement("img");
      fallbackImg.src = "/static/placeholder.png";
      picture.append(source, fallbackImg);
      slide.appendChild(picture);
      carousel.append(slide);
      document.body.append(carousel);
      (window as Window & { __airoCarouselSlotEditActive?: boolean }).__airoCarouselSlotEditActive = true;
      (window as Window & { __airoCarouselSlotEditRoot?: HTMLElement | null }).__airoCarouselSlotEditRoot = carousel;

      expect(findMediaSlotElementInSlide(slide)).toBe(fallbackImg);
      syncMediaPanelToCarouselSlide(0);

      expect(vi.mocked(send)).toHaveBeenCalledWith(expect.objectContaining({
        type: "OPEN_MEDIA_SLOT_DIALOG",
        slotName: "pages/home/hero-2",
        occurrenceIndex: 0,
        skipPreviewScroll: true,
        forkContext: expect.objectContaining({
          imageInfo: expect.objectContaining({
            type: "img",
            currentUrl: "/airo-assets/images/pages/home/hero-2?v=1",
          }),
        }),
      }));
    });
  });

  describe("findElementMatchingMediaPattern", function findElementMatchingMediaPatternTests() {
    it("finds an img whose src matches the image pattern", function imgMatch() {
      const img = document.createElement("img");
      img.src = "/airo-assets/images/pages/home/hero-2?v=1";
      document.body.appendChild(img);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBe(img);
    });

    it("finds a video whose src matches the video pattern", function videoMatch() {
      const video = document.createElement("video");
      video.src = "/airo-assets/videos/pages/home/hero-2?v=1";
      document.body.appendChild(video);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBe(video);
    });

    it("skips a video-patched video host even when its own (unrelated) src matches the pattern", function skipsVideoPatchedVideoHost() {
      // A poster-slot upgrade hides the original video but leaves its own src
      // untouched — it must not be returned as if it were the visible target.
      const patchedHost = document.createElement("video");
      patchedHost.src = "/airo-assets/videos/pages/home/hero-2?v=1";
      patchedHost.setAttribute("data-airo-video-patched", "true");
      patchedHost.style.display = "none";
      document.body.appendChild(patchedHost);

      const visibleVideo = document.createElement("video");
      visibleVideo.src = "/airo-assets/videos/pages/home/hero-2?v=2";
      document.body.appendChild(visibleVideo);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBe(visibleVideo);
    });

    it("finds the fallback img of a picture whose slot lives only in a source srcset", function pictureSourceOnlyMatch() {
      const picture = document.createElement("picture");
      const source = document.createElement("source");
      source.srcset = "/airo-assets/images/pages/home/hero-2?v=1";
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/static/placeholder.png";
      picture.append(source, fallbackImg);
      document.body.appendChild(picture);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBe(fallbackImg);
    });

    it("skips a video-patched picture and returns null when no other element matches", function skipsVideoPatchedPicture() {
      const picture = document.createElement("picture");
      picture.setAttribute("data-airo-video-patched", "true");
      const source = document.createElement("source");
      source.srcset = "/airo-assets/images/pages/home/hero-2?v=1";
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/static/placeholder.png";
      picture.append(source, fallbackImg);
      document.body.appendChild(picture);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBeNull();
    });

    it("does not match a picture via an inactive mobile-only source when the desktop viewport is active", function inactiveSourceNotMatched() {
      const matchMedia = vi.fn(function fakeMatchMedia(query: string): MediaQueryList {
        return { matches: query === "(min-width: 800px)" } as MediaQueryList;
      });
      vi.stubGlobal("matchMedia", matchMedia);

      const picture = document.createElement("picture");
      const mobileSource = document.createElement("source");
      mobileSource.media = "(max-width: 799px)";
      mobileSource.srcset = "/airo-assets/images/pages/home/hero-2?v=1";
      const desktopSource = document.createElement("source");
      desktopSource.media = "(min-width: 800px)";
      desktopSource.srcset = "/airo-assets/images/pages/home/hero-1?v=1";
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/static/placeholder.png";
      picture.append(mobileSource, desktopSource, fallbackImg);
      document.body.appendChild(picture);

      // Desktop is the active viewport, so the picture is rendering hero-1, not
      // the inactive mobile-only source's hero-2 — it must not be reported as a
      // match for hero-2, or the carousel retry loop would stop on the wrong slide.
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBeNull();
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-1", "/airo-assets/videos/pages/home/hero-1"),
      ).toBe(fallbackImg);
    });

    it("skips a video-patched picture even when its fallback img's own src matches the pattern", function skipsVideoPatchedPictureFallbackSrcMatch() {
      const picture = document.createElement("picture");
      picture.setAttribute("data-airo-video-patched", "true");
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/airo-assets/images/pages/home/hero-2?v=1";
      picture.appendChild(fallbackImg);
      document.body.appendChild(picture);

      // The fallback img's own src matches the pattern directly, so only the
      // img loop's patched-host skip (not the picture loop's) stands between
      // this and a false match.
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBeNull();
    });

    it("does not match a later eligible source's slot when currentSrc identifies an earlier one", function currentSrcOverridesLaterEligibleSource() {
      const picture = document.createElement("picture");
      const firstSource = document.createElement("source");
      firstSource.srcset = "/airo-assets/images/pages/home/hero-1?v=1";
      const secondSource = document.createElement("source");
      secondSource.srcset = "/airo-assets/images/pages/home/hero-2?v=1";
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/static/placeholder.png";
      Object.defineProperty(fallbackImg, "currentSrc", {
        value: "/airo-assets/images/pages/home/hero-1?v=1",
        configurable: true,
      });
      picture.append(firstSource, secondSource, fallbackImg);
      document.body.appendChild(picture);

      // The browser rendered hero-1 (per currentSrc), so a query for hero-2 must
      // not match even though its srcset is present on an eligible second source —
      // otherwise the carousel retry loop would stop on the wrong slide.
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBeNull();
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-1", "/airo-assets/videos/pages/home/hero-1"),
      ).toBe(fallbackImg);
    });

    it("does not match a picture fallback src when currentSrc is a different slot", function fallbackSrcLosesToCurrentSrc() {
      const picture = document.createElement("picture");
      const source = document.createElement("source");
      source.srcset = "/airo-assets/images/pages/home/hero-1?v=1";
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/airo-assets/images/pages/home/hero-2?v=1";
      Object.defineProperty(fallbackImg, "currentSrc", {
        value: "/airo-assets/images/pages/home/hero-1?v=1",
        configurable: true,
      });
      picture.append(source, fallbackImg);
      document.body.appendChild(picture);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBeNull();
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-1", "/airo-assets/videos/pages/home/hero-1"),
      ).toBe(fallbackImg);
    });

    it("does not match a picture fallback src when an eligible source selected a different slot", function fallbackSrcLosesToSelectedSource() {
      const matchMedia = vi.fn(function fakeMatchMedia(query: string): MediaQueryList {
        return { matches: query === "(min-width: 800px)" } as MediaQueryList;
      });
      vi.stubGlobal("matchMedia", matchMedia);

      const picture = document.createElement("picture");
      const desktopSource = document.createElement("source");
      desktopSource.media = "(min-width: 800px)";
      desktopSource.srcset = "/airo-assets/images/pages/home/hero-1?v=1";
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/airo-assets/images/pages/home/hero-2?v=1";
      picture.append(desktopSource, fallbackImg);
      document.body.appendChild(picture);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBeNull();
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-1", "/airo-assets/videos/pages/home/hero-1"),
      ).toBe(fallbackImg);
    });

    it("matches a picture via currentSrc when no source srcset carries the pattern", function currentSrcMatch() {
      const picture = document.createElement("picture");
      const fallbackImg = document.createElement("img");
      fallbackImg.src = "/static/placeholder.png";
      Object.defineProperty(fallbackImg, "currentSrc", {
        value: "/airo-assets/images/pages/home/hero-2?v=1",
        configurable: true,
      });
      picture.appendChild(fallbackImg);
      document.body.appendChild(picture);

      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBe(fallbackImg);
    });

    it("does not match a slot whose name is only a prefix of the rendered one", function prefixCollisionNotMatched() {
      const img = document.createElement("img");
      img.src = "/airo-assets/images/pages/home/hero-20?v=1";
      document.body.appendChild(img);

      // "hero-2" is a string-prefix of "hero-20" but a different slot — a
      // substring check would wrongly treat this img as the hero-2 target.
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-2", "/airo-assets/videos/pages/home/hero-2"),
      ).toBeNull();
      expect(
        findElementMatchingMediaPattern("/airo-assets/images/pages/home/hero-20", "/airo-assets/videos/pages/home/hero-20"),
      ).toBe(img);
    });
  });

  describe("findCarouselGroupImage", function findCarouselGroupImageTests() {
    it("finds a sibling image in the group directory that is not the target", function findsSibling() {
      const target = document.createElement("img");
      target.src = "/airo-assets/images/pages/home/hero-1?v=1";
      const sibling = document.createElement("img");
      sibling.src = "/airo-assets/images/pages/home/hero-2?v=1";
      document.body.append(target, sibling);

      expect(
        findCarouselGroupImage("/airo-assets/images/pages/home/", "/airo-assets/images/pages/home/hero-1"),
      ).toBe(sibling);
    });

    it("does not exclude a sibling whose slot name is only a prefix of the target's", function prefixCollisionNotExcluded() {
      const target = document.createElement("img");
      target.src = "/airo-assets/images/pages/home/hero-2?v=1";
      const sibling = document.createElement("img");
      sibling.src = "/airo-assets/images/pages/home/hero-20?v=1";
      document.body.append(target, sibling);

      // "hero-2" is a string-prefix of "hero-20" — a substring exclusion check
      // would wrongly skip this legitimate sibling slide as if it were the target.
      expect(
        findCarouselGroupImage("/airo-assets/images/pages/home/", "/airo-assets/images/pages/home/hero-2"),
      ).toBe(sibling);
    });
  });

  describe("syncMediaPanelToCarouselSlide", function syncMediaPanelToCarouselSlideTests() {
    it("opens the media panel for the selected slide slot", function opensPanel() {
      const carousel = document.createElement("div");
      carousel.setAttribute("aria-roledescription", "carousel");

      const slide0 = document.createElement("div");
      slide0.setAttribute("aria-roledescription", "slide");
      const img0 = document.createElement("img");
      img0.src = "/airo-assets/images/pages/home/hero-1";
      slide0.appendChild(img0);

      const slide1 = document.createElement("div");
      slide1.setAttribute("aria-roledescription", "slide");
      const img1 = document.createElement("img");
      img1.src = "/airo-assets/images/pages/home/hero-2";
      slide1.appendChild(img1);

      carousel.append(slide0, slide1);
      document.body.appendChild(carousel);

      (window as Window & { __airoCarouselSlotEditActive?: boolean }).__airoCarouselSlotEditActive = true;
      (window as Window & { __airoCarouselSlotEditRoot?: HTMLElement | null }).__airoCarouselSlotEditRoot = carousel;

      syncMediaPanelToCarouselSlide(1);

      expect(vi.mocked(send)).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "OPEN_MEDIA_SLOT_DIALOG",
          slotName: "pages/home/hero-2",
          skipPreviewScroll: true,
        }),
      );
    });
  });
});
