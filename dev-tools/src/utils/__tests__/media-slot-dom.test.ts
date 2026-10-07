/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { collectMediaSlotDomMatches, findMediaSlotDomIndex, cacheBustPictureForSlot, cacheBustVideoPosterForSlot, videoOwnSrcMatchesSlot, insertVideoSiblingForSlot, reconcileMediaSlotElement, restorePatchedHostBeforeVideo, isPictureFallbackImg, extractSlotPath, extractPictureSlotPath, applyVersionToPictureSources, applyVersionToVideoPoster, holdPosterPlayback, releasePosterPlayback } from "../media-slot-dom";

describe("media-slot-dom", function packageTests() {
  let container: HTMLDivElement;

  beforeEach(function setup() {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(function teardown() {
    container.remove();
  });

  describe("#findMediaSlotDomIndex", function findMediaSlotDomIndexTests() {
    it("returns index among cards when img wrapper is always first child", function cardGrid() {
      const slotPath: string = "pages/trucks/featured";
      const url: string = `/airo-assets/images/${slotPath}`;

      for (let i: number = 0; i < 3; i++) {
        const card: HTMLDivElement = document.createElement("div");
        const wrapper: HTMLDivElement = document.createElement("div");
        const img: HTMLImageElement = document.createElement("img");
        img.src = url;
        wrapper.appendChild(img);
        card.appendChild(wrapper);
        container.appendChild(card);
      }

      const clicked: HTMLImageElement = container.children[2]?.querySelector("img") as HTMLImageElement;
      expect(findMediaSlotDomIndex(clicked, slotPath)).toBe(2);
      expect(collectMediaSlotDomMatches(slotPath)).toHaveLength(3);
    });

    it("returns null when element is not part of the slot", function unrelated() {
      const img: HTMLImageElement = document.createElement("img");
      img.src = "/airo-assets/images/pages/other/hero";
      container.appendChild(img);
      expect(findMediaSlotDomIndex(img, "pages/trucks/featured")).toBeNull();
    });
  });

  describe("#collectMediaSlotDomMatches", function collectTests() {
    const slotPath: string = "pages/home/hero";
    const imageUrl: string = `/airo-assets/images/${slotPath}`;
    const videoUrl: string = `/airo-assets/videos/${slotPath}`;

    describe("img elements", function imgTests() {
      it("matches an img whose src contains the slot path", function imgSrc() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        container.appendChild(img);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([img]);
      });

      it("skips a patched image whose video sibling is still live", function skipsPatchedWithLiveSibling() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        img.setAttribute("data-airo-video-patched", "true");
        img.style.display = "none";
        container.appendChild(img);
        const video: HTMLVideoElement = document.createElement("video");
        video.setAttribute("data-airo-video", "");
        video.src = videoUrl;
        container.appendChild(video);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([video]);
      });

      it("recovers a patched image whose video sibling has disappeared", function recoversOrphanedPatched() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        img.setAttribute("data-airo-video-patched", "true");
        img.style.display = "none";
        container.appendChild(img);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([img]);
      });
    });

    describe("video elements", function videoTests() {
      it("matches a video whose src contains the slot path", function videoSrc() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = videoUrl;
        container.appendChild(video);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([video]);
      });

      it("matches a video with data-slot attribute", function dataSlot() {
        const video: HTMLVideoElement = document.createElement("video");
        video.setAttribute("data-slot", slotPath);
        container.appendChild(video);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([video]);
      });

      it("matches a video whose poster contains the slot path", function videoPoster() {
        const video: HTMLVideoElement = document.createElement("video");
        video.poster = imageUrl;
        container.appendChild(video);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([video]);
      });

      it("matches a bare video whose source child contains the slot path", function videoSourceChild() {
        const video: HTMLVideoElement = document.createElement("video");
        const source: HTMLSourceElement = document.createElement("source");
        source.src = videoUrl;
        video.appendChild(source);
        container.appendChild(video);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([video]);
      });

      it("skips a poster-only video that has been upgraded to a live sibling video", function skipsUpgradedPosterOnlyVideo() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = "/airo-assets/videos/pages/home/unrelated";
        video.poster = imageUrl;
        video.setAttribute("data-airo-video-patched", "true");
        video.style.display = "none";
        container.appendChild(video);
        const sibling: HTMLVideoElement = document.createElement("video");
        sibling.setAttribute("data-airo-video", "true");
        sibling.src = videoUrl;
        container.appendChild(sibling);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([sibling]);
      });
    });

    describe("picture elements", function pictureTests() {
      it("matches a picture with source srcset containing the slot path", function pictureSrcset() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = `${imageUrl} 800w, /other.jpg 400w`;
        picture.appendChild(source);
        container.appendChild(picture);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([picture]);
      });

      it("matches a picture with fallback img containing the slot path as a single occurrence", function pictureFallbackImg() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = "/other.webp 800w";
        picture.appendChild(source);
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        picture.appendChild(img);
        container.appendChild(picture);

        expect(collectMediaSlotDomMatches(slotPath)).toEqual([picture]);
      });

      it("matches a picture whose source and fallback img both contain the slot path as a single occurrence", function pictureSourceAndFallbackBothMatch() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = `${imageUrl} 800w`;
        picture.appendChild(source);
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        picture.appendChild(img);
        container.appendChild(picture);

        expect(collectMediaSlotDomMatches(slotPath)).toEqual([picture]);
      });

      it("does not match a picture with unrelated sources", function pictureUnrelated() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = "/other.webp 800w";
        picture.appendChild(source);
        container.appendChild(picture);
        expect(collectMediaSlotDomMatches(slotPath)).toHaveLength(0);
      });

      it("does not match a picture via an inactive mobile-only source for a different slot than the active desktop candidate", function inactiveSourceDifferentSlot() {
        const matchMedia = vi.fn(function fakeMatchMedia(query: string): MediaQueryList {
          return { matches: query === "(min-width: 800px)" } as MediaQueryList;
        });
        vi.stubGlobal("matchMedia", matchMedia);

        const mobileSlotPath: string = "pages/home/hero-mobile";
        const picture: HTMLPictureElement = document.createElement("picture");
        const mobileSource: HTMLSourceElement = document.createElement("source");
        mobileSource.media = "(max-width: 799px)";
        mobileSource.srcset = `/airo-assets/images/${mobileSlotPath} 400w`;
        picture.appendChild(mobileSource);
        const desktopSource: HTMLSourceElement = document.createElement("source");
        desktopSource.media = "(min-width: 800px)";
        desktopSource.srcset = `${imageUrl} 1600w`;
        picture.appendChild(desktopSource);
        const fallbackImg: HTMLImageElement = document.createElement("img");
        fallbackImg.src = imageUrl;
        picture.appendChild(fallbackImg);
        container.appendChild(picture);

        // Desktop is the active viewport, so the picture is displaying `slotPath`,
        // not the inactive mobile-only source's slot — it must not be a match for
        // the mobile slot, or reconciling that reload would hide the active desktop
        // rendering and replace it with mobile content.
        expect(collectMediaSlotDomMatches(mobileSlotPath)).toHaveLength(0);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([picture]);

        vi.unstubAllGlobals();
      });

      it("skips a patched picture whose video sibling is still live", function skipsPatchedPictureWithLiveSibling() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = `${imageUrl} 800w`;
        picture.appendChild(source);
        picture.setAttribute("data-airo-video-patched", "true");
        picture.style.display = "none";
        container.appendChild(picture);
        const video: HTMLVideoElement = document.createElement("video");
        video.setAttribute("data-airo-video", "");
        video.src = videoUrl;
        container.appendChild(video);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([video]);
      });

      it("recovers a patched picture whose video sibling has disappeared", function recoversOrphanedPatchedPicture() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = `${imageUrl} 800w`;
        picture.appendChild(source);
        picture.setAttribute("data-airo-video-patched", "true");
        picture.style.display = "none";
        container.appendChild(picture);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([picture]);
      });
    });

    describe("inline-style background elements", function inlineBgTests() {
      it("matches an element with inline background-image containing the slot path", function inlineBg() {
        const div: HTMLDivElement = document.createElement("div");
        div.style.backgroundImage = `url("${imageUrl}")`;
        container.appendChild(div);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([div]);
      });

      it("matches video-bg-patched elements", function bgPatched() {
        const section: HTMLElement = document.createElement("section");
        section.setAttribute("data-airo-video-bg-patched", slotPath);
        container.appendChild(section);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([section]);
      });

      it("matches inline background with video URL", function inlineBgVideo() {
        const div: HTMLDivElement = document.createElement("div");
        div.style.backgroundImage = `url("${videoUrl}")`;
        container.appendChild(div);
        expect(collectMediaSlotDomMatches(slotPath)).toEqual([div]);
      });
    });

    describe("computed-background container types", function computedBgTests() {
      const containerTypes: string[] = [
        "section", "div", "header", "main",
        "a", "figure", "article", "aside", "footer", "li", "span",
      ];

      for (const tagName of containerTypes) {
        it(`matches <${tagName}> with inline background-image`, function containerBg() {
          const el: HTMLElement = document.createElement(tagName);
          el.style.backgroundImage = `url("${imageUrl}")`;
          container.appendChild(el);
          const matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath);
          expect(matches).toContain(el);
        });
      }
    });

    describe("class-pattern background hosts", function classPatternBgTests() {
      // Uses a real stylesheet rule (not inline style) so the match can only come from
      // CLASS_PATTERN_BG_CANDIDATES widening the query — an inline background on any tag
      // is already caught by the tag-agnostic "[style*=background]" loop above.
      let styleEl: HTMLStyleElement;

      beforeEach(function addStylesheet() {
        styleEl = document.createElement("style");
        styleEl.textContent = `.hero-banner { background-image: url("${imageUrl}"); }`;
        document.head.appendChild(styleEl);
      });

      afterEach(function removeStylesheet() {
        styleEl.remove();
      });

      it("matches a non-listed tag whose class matches the hero/banner/background convention", function classPatternMatch() {
        const nav: HTMLElement = document.createElement("nav");
        nav.className = "hero-banner";
        container.appendChild(nav);
        const matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath);
        expect(matches).toContain(nav);
      });

      it("does not match a non-listed tag without a matching class", function classPatternNoMatch() {
        const nav: HTMLElement = document.createElement("nav");
        container.appendChild(nav);
        expect(collectMediaSlotDomMatches(slotPath)).toHaveLength(0);
      });
    });

    describe("deduplication", function dedupTests() {
      it("does not return the same element twice", function noDupes() {
        const div: HTMLDivElement = document.createElement("div");
        div.style.backgroundImage = `url("${imageUrl}")`;
        container.appendChild(div);
        const matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath);
        expect(matches).toHaveLength(1);
      });
    });

    describe("mixed renderers", function mixedTests() {
      it("finds all renderer types in a single pass", function allTypes() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        container.appendChild(img);

        const video: HTMLVideoElement = document.createElement("video");
        video.src = videoUrl;
        container.appendChild(video);

        const bgDiv: HTMLDivElement = document.createElement("div");
        bgDiv.style.backgroundImage = `url("${imageUrl}")`;
        container.appendChild(bgDiv);

        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = `${imageUrl} 1x`;
        picture.appendChild(source);
        container.appendChild(picture);

        const matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath);
        expect(matches).toContain(img);
        expect(matches).toContain(video);
        expect(matches).toContain(bgDiv);
        expect(matches).toContain(picture);
        expect(matches).toHaveLength(4);
      });

      it("orders mixed renderer types by DOM document position, not by collection pass order", function documentOrder() {
        const bgDiv: HTMLDivElement = document.createElement("div");
        bgDiv.style.backgroundImage = `url("${imageUrl}")`;
        container.appendChild(bgDiv);

        const video: HTMLVideoElement = document.createElement("video");
        video.src = videoUrl;
        container.appendChild(video);

        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        container.appendChild(img);

        expect(collectMediaSlotDomMatches(slotPath)).toEqual([bgDiv, video, img]);
      });
    });
  });

  describe("#isPictureFallbackImg", function isPictureFallbackImgTests() {
    it("returns true for a picture's fallback img", function fallback() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = "/airo-assets/images/pages/home/hero 800w";
      picture.appendChild(source);
      const img: HTMLImageElement = document.createElement("img");
      img.src = "/airo-assets/images/pages/home/hero";
      picture.appendChild(img);
      container.appendChild(picture);

      expect(isPictureFallbackImg(img)).toBe(true);
    });

    it("returns false for a bare img with no enclosing picture", function bare() {
      const img: HTMLImageElement = document.createElement("img");
      img.src = "/airo-assets/images/pages/home/hero";
      container.appendChild(img);

      expect(isPictureFallbackImg(img)).toBe(false);
    });
  });

  describe("#insertVideoSiblingForSlot", function insertVideoSiblingForSlotTests() {
    const slotPath: string = "pages/home/hero";
    const videoUrl: string = `/airo-assets/videos/${slotPath}?_t=12345`;

    beforeEach(function stubPlay() {
      vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function stubbedPlay(): Promise<void> {
        return Promise.resolve();
      });
    });

    afterEach(function restorePlay() {
      vi.restoreAllMocks();
    });

    it("hides a picture host, marks it patched, and inserts an autoplaying video sibling", function swapsPictureToVideo() {
      const picture: HTMLPictureElement = document.createElement("picture");
      picture.className = "hero-picture";
      container.appendChild(picture);

      const video: HTMLVideoElement = insertVideoSiblingForSlot(picture, videoUrl, slotPath, "Hero caption");

      expect(picture.getAttribute("data-airo-video-patched")).toBe("true");
      expect(picture.style.display).toBe("none");
      expect(picture.nextElementSibling).toBe(video);
      expect(video.getAttribute("data-airo-video")).toBe("");
      expect(video.getAttribute("data-slot")).toBe(slotPath);
      expect(video.getAttribute("aria-label")).toBe("Hero caption");
      expect(video.src).toContain(`/airo-assets/videos/${slotPath}`);
    });

    it("sizes and styles the video from styleSource, not the bare picture host", function stylesFromFallbackImg() {
      const picture: HTMLPictureElement = document.createElement("picture");
      container.appendChild(picture);
      const fallbackImg: HTMLImageElement = document.createElement("img");
      fallbackImg.className = "hero-fallback-img";
      fallbackImg.width = 640;
      fallbackImg.height = 360;
      picture.appendChild(fallbackImg);

      const video: HTMLVideoElement = insertVideoSiblingForSlot(picture, videoUrl, slotPath, undefined, fallbackImg);

      expect(video.className).toBe("hero-fallback-img");
      expect(video.width).toBe(640);
      expect(video.height).toBe(360);
    });

    it("sizes the video from a poster-only video host when no styleSource is given", function sizesFromVideoHost() {
      const posterVideo: HTMLVideoElement = document.createElement("video");
      posterVideo.width = 640;
      posterVideo.height = 360;
      container.appendChild(posterVideo);

      const video: HTMLVideoElement = insertVideoSiblingForSlot(posterVideo, videoUrl, slotPath);

      expect(video.width).toBe(640);
      expect(video.height).toBe(360);
    });

    it("suspends a poster-only video host's own playback before hiding it, so its audio doesn't keep playing underneath", function holdsPosterOnlyVideoHostBeforeHiding() {
      const posterVideo: HTMLVideoElement = document.createElement("video");
      posterVideo.autoplay = true;
      posterVideo.src = "/airo-assets/videos/pages/home/unrelated";
      posterVideo.load = vi.fn();
      container.appendChild(posterVideo);

      insertVideoSiblingForSlot(posterVideo, videoUrl, slotPath);

      expect(posterVideo.hasAttribute("data-airo-poster-hold")).toBe(true);
      expect(posterVideo.getAttribute("autoplay")).toBeNull();
      expect(posterVideo.style.display).toBe("none");
    });

    it("does not try to suspend playback on an img or picture host", function doesNotHoldNonVideoHost() {
      const picture: HTMLPictureElement = document.createElement("picture");
      container.appendChild(picture);

      expect(() => insertVideoSiblingForSlot(picture, videoUrl, slotPath)).not.toThrow();
      expect(picture.hasAttribute("data-airo-poster-hold")).toBe(false);
    });

    it("removes an existing video for the same slot before inserting a new one", function dedupesExistingVideo() {
      const picture: HTMLPictureElement = document.createElement("picture");
      container.appendChild(picture);
      const stale: HTMLVideoElement = document.createElement("video");
      stale.setAttribute("data-slot", slotPath);
      stale.setAttribute("data-airo-video", "");
      container.appendChild(stale);

      insertVideoSiblingForSlot(picture, videoUrl, slotPath);

      expect(container.querySelectorAll(`video[data-slot="${slotPath}"]`)).toHaveLength(1);
    });

    it("only removes the video paired with this host, not an earlier host's video for the same slot", function scopedDedupe() {
      const pictureA: HTMLPictureElement = document.createElement("picture");
      container.appendChild(pictureA);
      const videoA: HTMLVideoElement = document.createElement("video");
      videoA.setAttribute("data-slot", slotPath);
      videoA.setAttribute("data-airo-video", "");
      container.appendChild(videoA);

      const pictureB: HTMLPictureElement = document.createElement("picture");
      container.appendChild(pictureB);
      const staleB: HTMLVideoElement = document.createElement("video");
      staleB.setAttribute("data-slot", slotPath);
      staleB.setAttribute("data-airo-video", "");
      container.appendChild(staleB);

      const newVideoB: HTMLVideoElement = insertVideoSiblingForSlot(pictureB, videoUrl, slotPath);

      expect(container.contains(videoA)).toBe(true);
      expect(pictureB.nextElementSibling).toBe(newVideoB);
      expect(container.querySelectorAll(`video[data-slot="${slotPath}"]`)).toHaveLength(2);
    });
  });

  describe("#restorePatchedHostBeforeVideo", function restorePatchedHostBeforeVideoTests() {
    const slotPath: string = "pages/home/hero";
    const imageUrl: string = `/airo-assets/images/${slotPath}`;
    const videoUrl: string = `/airo-assets/videos/${slotPath}`;

    it("restores a patched picture host, cache-busting its sources and fallback img, and removes the video", function pictureRoundTrip() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = `${imageUrl}?src=old 800w`;
      picture.appendChild(source);
      const img: HTMLImageElement = document.createElement("img");
      img.src = `${imageUrl}?src=old`;
      picture.appendChild(img);
      picture.setAttribute("data-airo-video-patched", "true");
      picture.style.display = "none";
      container.appendChild(picture);

      const video: HTMLVideoElement = document.createElement("video");
      video.src = videoUrl;
      video.setAttribute("data-slot", slotPath);
      video.setAttribute("data-airo-video", "");
      container.appendChild(video);

      expect(restorePatchedHostBeforeVideo(video, slotPath, 12345)).toBe(true);
      expect(picture.getAttribute("data-airo-video-patched")).toBeNull();
      expect(picture.style.display).toBe("");
      expect(source.srcset).toContain("_t=12345");
      expect(source.srcset).not.toContain("src=old");
      expect(img.src).toContain("_t=12345");
      expect(img.src).not.toContain("src=old");
      expect(container.contains(video)).toBe(false);
    });

    it("restores a patched img host and removes the video", function imgRoundTrip() {
      const img: HTMLImageElement = document.createElement("img");
      img.src = imageUrl;
      img.setAttribute("data-airo-video-patched", "true");
      img.style.display = "none";
      container.appendChild(img);

      const video: HTMLVideoElement = document.createElement("video");
      video.src = videoUrl;
      video.setAttribute("data-slot", slotPath);
      video.setAttribute("data-airo-video", "");
      container.appendChild(video);

      expect(restorePatchedHostBeforeVideo(video, slotPath, 12345)).toBe(true);
      expect(img.getAttribute("data-airo-video-patched")).toBeNull();
      expect(img.style.display).toBe("");
      expect(img.src).toContain("_t=12345");
      expect(container.contains(video)).toBe(false);
    });

    it("reveals a patched poster video as its poster and keeps the unrelated source", function videoPosterRoundTrip() {
      const host: HTMLVideoElement = document.createElement("video");
      host.setAttribute("autoplay", "");
      host.poster = imageUrl;
      host.setAttribute("data-airo-video-patched", "true");
      host.style.display = "none";
      const source: HTMLSourceElement = document.createElement("source");
      source.setAttribute("src", "/airo-assets/videos/pages/home/unrelated");
      source.setAttribute("type", "video/mp4");
      host.appendChild(source);
      host.load = vi.fn();
      container.appendChild(host);

      const video: HTMLVideoElement = document.createElement("video");
      video.src = videoUrl;
      video.setAttribute("data-slot", slotPath);
      video.setAttribute("data-airo-video", "");
      container.appendChild(video);

      expect(restorePatchedHostBeforeVideo(video, slotPath, 12345)).toBe(true);
      expect(container.contains(video)).toBe(false);
      expect(host.style.display).toBe("");
      expect(host.getAttribute("data-airo-video-patched")).toBeNull();
      expect(host.getAttribute("autoplay")).toBeNull();
      expect(host.getAttribute("preload")).toBe("none");
      expect(source.getAttribute("src")).toBe("/airo-assets/videos/pages/home/unrelated");
      expect(source.getAttribute("type")).toBe("video/mp4");
      expect(host.poster).toContain("_t=12345");
      expect(host.load).toHaveBeenCalled();
    });

    it("returns false and leaves the DOM untouched when there is no live patched predecessor", function noPredecessor() {
      const video: HTMLVideoElement = document.createElement("video");
      video.src = videoUrl;
      video.setAttribute("data-slot", slotPath);
      video.setAttribute("data-airo-video", "");
      container.appendChild(video);

      expect(restorePatchedHostBeforeVideo(video, slotPath, 12345)).toBe(false);
      expect(container.contains(video)).toBe(true);
    });
  });

  describe("#holdPosterPlayback", function holdPosterPlaybackTests() {
    it("keeps sources, and restores autoplay without reloading a hold that is already in place", function reversibleHold() {
      const video: HTMLVideoElement = document.createElement("video");
      video.setAttribute("autoplay", "");
      video.setAttribute("preload", "metadata");
      video.setAttribute("src", "/airo-assets/videos/pages/home/unrelated");
      video.poster = "/airo-assets/images/pages/home/hero";
      const source: HTMLSourceElement = document.createElement("source");
      source.setAttribute("src", "/airo-assets/videos/pages/home/other");
      video.appendChild(source);
      video.load = vi.fn();
      container.appendChild(video);

      holdPosterPlayback(video);
      holdPosterPlayback(video);

      expect(video.getAttribute("src")).toBe("/airo-assets/videos/pages/home/unrelated");
      expect(source.getAttribute("src")).toBe("/airo-assets/videos/pages/home/other");
      expect(video.getAttribute("autoplay")).toBeNull();
      expect(video.getAttribute("preload")).toBe("none");
      expect(video.load).toHaveBeenCalledTimes(1);

      releasePosterPlayback(video);

      expect(video.hasAttribute("data-airo-poster-hold")).toBe(false);
      expect(video.getAttribute("autoplay")).toBe("");
      expect(video.getAttribute("preload")).toBe("metadata");
      expect(video.getAttribute("src")).toBe("/airo-assets/videos/pages/home/unrelated");
      expect(source.getAttribute("src")).toBe("/airo-assets/videos/pages/home/other");
      expect(video.load).toHaveBeenCalledTimes(2);
    });
  });

  describe("#cacheBustPictureForSlot", function cacheBustPictureForSlotTests() {
    const slotPath: string = "pages/home/hero";
    const imageUrl: string = `/airo-assets/images/${slotPath}`;

    it("adds a _t param and drops src on a matching source's srcset entry", function rewritesSrcset() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = `${imageUrl}?src=old 800w, /other.jpg 400w`;
      picture.appendChild(source);
      container.appendChild(picture);

      cacheBustPictureForSlot(picture, slotPath, 12345);

      const [rewritten, untouched]: string[] = source.srcset.split(",").map((entry: string): string => entry.trim());
      expect(rewritten).toContain("_t=12345");
      expect(rewritten).not.toContain("src=old");
      expect(untouched).toBe("/other.jpg 400w");
    });

    it("adds a _t param and drops src on the fallback img", function rewritesFallbackImg() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const img: HTMLImageElement = document.createElement("img");
      img.src = `${imageUrl}?src=old`;
      picture.appendChild(img);
      container.appendChild(picture);

      cacheBustPictureForSlot(picture, slotPath, 12345);

      expect(img.src).toContain("_t=12345");
      expect(img.src).not.toContain("src=old");
    });

    it("leaves an unrelated source and fallback img untouched", function leavesUnrelatedAlone() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = "/other.webp 800w";
      picture.appendChild(source);
      const img: HTMLImageElement = document.createElement("img");
      img.src = "/other.jpg";
      picture.appendChild(img);
      container.appendChild(picture);

      cacheBustPictureForSlot(picture, slotPath, 12345);

      expect(source.srcset).toBe("/other.webp 800w");
      expect(img.src).toContain("/other.jpg");
      expect(img.src).not.toContain("_t=");
    });

    it("skips a malformed srcset URL without throwing, and warns loudly instead of failing silently", function skipsMalformed() {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(function noop(): void {});
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      const malformedSrcset: string = `http://[::1${imageUrl} 800w`;
      source.srcset = malformedSrcset;
      picture.appendChild(source);
      container.appendChild(picture);

      expect(function run(): void {
        cacheBustPictureForSlot(picture, slotPath, 12345);
      }).not.toThrow();
      expect(source.srcset).toBe(malformedSrcset);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]?.[0]).toContain("malformed srcset URL");

      warnSpy.mockRestore();
    });
  });

  describe("#videoOwnSrcMatchesSlot", function videoOwnSrcMatchesSlotTests() {
    const slotPath: string = "pages/home/hero";
    const imageUrl: string = `/airo-assets/images/${slotPath}`;
    const videoUrl: string = `/airo-assets/videos/${slotPath}`;

    it("returns true when the video's own src is the slot's video content", function ownSrc() {
      const video: HTMLVideoElement = document.createElement("video");
      video.src = videoUrl;
      container.appendChild(video);
      expect(videoOwnSrcMatchesSlot(video, slotPath)).toBe(true);
    });

    it("returns true when the video has a matching data-slot attribute", function dataSlot() {
      const video: HTMLVideoElement = document.createElement("video");
      video.setAttribute("data-slot", slotPath);
      container.appendChild(video);
      expect(videoOwnSrcMatchesSlot(video, slotPath)).toBe(true);
    });

    it("returns true when a source child contains the slot's video content", function sourceChild() {
      const video: HTMLVideoElement = document.createElement("video");
      const source: HTMLSourceElement = document.createElement("source");
      source.src = videoUrl;
      video.appendChild(source);
      container.appendChild(video);
      expect(videoOwnSrcMatchesSlot(video, slotPath)).toBe(true);
    });

    it("returns false when the video only matches via its poster", function posterOnly() {
      const video: HTMLVideoElement = document.createElement("video");
      video.src = "/airo-assets/videos/pages/other/unrelated";
      video.poster = imageUrl;
      container.appendChild(video);
      expect(videoOwnSrcMatchesSlot(video, slotPath)).toBe(false);
    });

    it("returns false when neither src, data-slot, nor poster match", function noMatch() {
      const video: HTMLVideoElement = document.createElement("video");
      container.appendChild(video);
      expect(videoOwnSrcMatchesSlot(video, slotPath)).toBe(false);
    });
  });

  describe("#cacheBustVideoPosterForSlot", function cacheBustVideoPosterForSlotTests() {
    const slotPath: string = "pages/home/hero";
    const imageUrl: string = `/airo-assets/images/${slotPath}`;

    it("adds a _t param to a poster that displays the slot", function rewritesPoster() {
      const video: HTMLVideoElement = document.createElement("video");
      video.poster = imageUrl;
      container.appendChild(video);

      cacheBustVideoPosterForSlot(video, slotPath, 12345);

      expect(video.poster).toContain("_t=12345");
    });

    it("drops a stale src param so it cannot override the new _t", function dropsStaleSrcParam() {
      const video: HTMLVideoElement = document.createElement("video");
      video.poster = `${imageUrl}?src=old`;
      container.appendChild(video);

      cacheBustVideoPosterForSlot(video, slotPath, 12345);

      expect(video.poster).toContain("_t=12345");
      expect(video.poster).not.toContain("src=old");
    });

    it("leaves a poster for a different slot untouched", function leavesUnrelatedAlone() {
      const video: HTMLVideoElement = document.createElement("video");
      video.poster = "/airo-assets/images/pages/other/hero";
      container.appendChild(video);

      cacheBustVideoPosterForSlot(video, slotPath, 12345);

      expect(video.poster).not.toContain("_t=");
    });

    it("does nothing when there is no poster", function noPoster() {
      const video: HTMLVideoElement = document.createElement("video");
      container.appendChild(video);

      expect(function run(): void {
        cacheBustVideoPosterForSlot(video, slotPath, 12345);
      }).not.toThrow();
      expect(video.poster).toBe("");
    });

    it("skips a malformed poster URL without throwing, and warns loudly instead of failing silently", function skipsMalformedPoster() {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(function noop(): void {});
      const video: HTMLVideoElement = document.createElement("video");
      const malformedPoster: string = `http://[::1${imageUrl}`;
      video.setAttribute("poster", malformedPoster);
      container.appendChild(video);

      expect(function run(): void {
        cacheBustVideoPosterForSlot(video, slotPath, 12345);
      }).not.toThrow();
      expect(video.getAttribute("poster")).toBe(malformedPoster);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]?.[0]).toContain("malformed poster URL");

      warnSpy.mockRestore();
    });
  });

  describe("#extractSlotPath", function extractSlotPathTests() {
    it("extracts the slot path from an images URL", function imagesUrl() {
      expect(extractSlotPath("/airo-assets/images/pages/home/hero")).toEqual({
        slotPath: "pages/home/hero",
        prefix: "/airo-assets/images/",
      });
    });

    it("extracts the slot path from a videos URL, stripping a query string", function videosUrlWithQuery() {
      expect(extractSlotPath("/airo-assets/videos/pages/home/hero?_t=123")).toEqual({
        slotPath: "pages/home/hero",
        prefix: "/airo-assets/videos/",
      });
    });

    it("returns null for a URL matching neither prefix", function noMatch() {
      expect(extractSlotPath("https://cdn.example.com/unrelated.jpg")).toBeNull();
    });
  });

  describe("#extractPictureSlotPath", function extractPictureSlotPathTests() {
    afterEach(function restoreMatchMedia(): void {
      vi.unstubAllGlobals();
    });

    it("prefers the fallback img's currentSrc over source order", function prefersCurrentSrc() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = "/airo-assets/images/pages/home/wrong 800w";
      picture.appendChild(source);
      const fallbackImg: HTMLImageElement = document.createElement("img");
      fallbackImg.src = "/airo-assets/images/pages/home/wrong";
      Object.defineProperty(fallbackImg, "currentSrc", {
        value: "/airo-assets/images/pages/home/hero",
        configurable: true,
      });
      picture.appendChild(fallbackImg);
      container.appendChild(picture);

      expect(extractPictureSlotPath(picture, fallbackImg)).toEqual({
        slotPath: "pages/home/hero",
        prefix: "/airo-assets/images/",
      });
    });

    it("selects the source whose media query matches the active viewport, not the first source", function respectsSourceMedia() {
      const matchMedia = vi.fn(function fakeMatchMedia(query: string): MediaQueryList {
        return { matches: query === "(min-width: 800px)" } as MediaQueryList;
      });
      vi.stubGlobal("matchMedia", matchMedia);

      const picture: HTMLPictureElement = document.createElement("picture");
      const mobileSource: HTMLSourceElement = document.createElement("source");
      mobileSource.media = "(max-width: 799px)";
      mobileSource.srcset = "/airo-assets/images/pages/home/mobile-hero 400w";
      picture.appendChild(mobileSource);
      const desktopSource: HTMLSourceElement = document.createElement("source");
      desktopSource.media = "(min-width: 800px)";
      desktopSource.srcset = "/airo-assets/images/pages/home/desktop-hero 1600w";
      picture.appendChild(desktopSource);
      const fallbackImg: HTMLImageElement = document.createElement("img");
      fallbackImg.src = "/airo-assets/images/pages/home/desktop-hero";
      picture.appendChild(fallbackImg);
      container.appendChild(picture);

      // Mobile source is listed first, but its media query does not match — the
      // desktop source, which does match, must win instead of "first wins".
      expect(extractPictureSlotPath(picture, fallbackImg)).toEqual({
        slotPath: "pages/home/desktop-hero",
        prefix: "/airo-assets/images/",
      });
    });

    it("falls back to the fallback img's src when no source's media query matches", function noSourceMatches() {
      const matchMedia = vi.fn(function fakeMatchMedia(): MediaQueryList {
        return { matches: false } as MediaQueryList;
      });
      vi.stubGlobal("matchMedia", matchMedia);

      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.media = "(max-width: 799px)";
      source.srcset = "/airo-assets/images/pages/home/mobile-hero 400w";
      picture.appendChild(source);
      const fallbackImg: HTMLImageElement = document.createElement("img");
      fallbackImg.src = "/airo-assets/images/pages/home/hero";
      picture.appendChild(fallbackImg);
      container.appendChild(picture);

      expect(extractPictureSlotPath(picture, fallbackImg)).toEqual({
        slotPath: "pages/home/hero",
        prefix: "/airo-assets/images/",
      });
    });
  });

  describe("#applyVersionToPictureSources", function applyVersionToPictureSourcesTests() {
    const slotPath: string = "pages/home/hero";
    const imageUrl: string = `/airo-assets/images/${slotPath}`;

    it("rewrites a matching source's srcset entry through the resolver", function rewritesMatchingSource() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = `${imageUrl} 800w, /other.jpg 400w`;
      picture.appendChild(source);
      container.appendChild(picture);
      const resolve = vi.fn(function resolveVersionedUrl(url: string): string | null {
        return `${url}?_v=42`;
      });

      applyVersionToPictureSources(picture, slotPath, resolve);

      const [rewritten, untouched]: string[] = source.srcset.split(",").map((entry: string): string => entry.trim());
      expect(rewritten).toBe(`${imageUrl}?_v=42 800w`);
      expect(untouched).toBe("/other.jpg 400w");
      expect(resolve).toHaveBeenCalledWith(imageUrl);
    });

    it("leaves srcset untouched when the resolver returns null (already current)", function leavesCurrentAlone() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      const original: string = `${imageUrl}?_v=42 800w`;
      source.srcset = original;
      picture.appendChild(source);
      container.appendChild(picture);

      applyVersionToPictureSources(picture, slotPath, function resolveVersionedUrl(): null {
        return null;
      });

      expect(source.srcset).toBe(original);
    });

    it("does not touch a source belonging to a different slot", function skipsUnrelatedSlot() {
      const picture: HTMLPictureElement = document.createElement("picture");
      const source: HTMLSourceElement = document.createElement("source");
      source.srcset = "/airo-assets/images/pages/home/other 800w";
      picture.appendChild(source);
      container.appendChild(picture);
      const resolve = vi.fn(function resolveVersionedUrl(url: string): string {
        return `${url}?_v=42`;
      });

      applyVersionToPictureSources(picture, slotPath, resolve);

      expect(source.srcset).toBe("/airo-assets/images/pages/home/other 800w");
      expect(resolve).not.toHaveBeenCalled();
    });
  });

  describe("#applyVersionToVideoPoster", function applyVersionToVideoPosterTests() {
    it("rewrites the poster through the resolver", function rewritesPoster() {
      const video: HTMLVideoElement = document.createElement("video");
      video.poster = "/airo-assets/images/pages/home/hero";
      container.appendChild(video);

      applyVersionToVideoPoster(video, function resolveVersionedUrl(url: string): string {
        return `${url}?_v=42`;
      });

      expect(video.poster).toContain("_v=42");
    });

    it("leaves the poster untouched when the resolver returns null", function leavesCurrentAlone() {
      const video: HTMLVideoElement = document.createElement("video");
      const original: string = "/airo-assets/images/pages/home/hero?_v=42";
      video.poster = original;
      container.appendChild(video);

      applyVersionToVideoPoster(video, function resolveVersionedUrl(): null {
        return null;
      });

      expect(video.poster).toContain(original);
    });

    it("does nothing when the video has no poster", function noPoster() {
      const video: HTMLVideoElement = document.createElement("video");
      container.appendChild(video);
      const resolve = vi.fn();

      applyVersionToVideoPoster(video, resolve);

      expect(resolve).not.toHaveBeenCalled();
      expect(video.poster).toBe("");
    });
  });

  describe("#reconcileMediaSlotElement", function reconcileMediaSlotElementTests() {
    const slotPath: string = "pages/home/hero";
    const imageUrl: string = `/airo-assets/images/${slotPath}`;
    const videoUrl: string = `/airo-assets/videos/${slotPath}`;

    beforeEach(function stubPlay() {
      vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function stubbedPlay(): Promise<void> {
        return Promise.resolve();
      });
    });

    afterEach(function restorePlay() {
      vi.restoreAllMocks();
    });

    describe("img elements", function imgTests() {
      it("bumps the cache-busting _t param on the img src when isVideo is false", function bumpsImgSrc() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = `${imageUrl}?src=old`;
        container.appendChild(img);

        reconcileMediaSlotElement(img, slotPath, false, 12345);

        expect(img.src).toContain("_t=12345");
        expect(img.src).not.toContain("src=old");
      });

      it("recovers an orphaned patched img by clearing the patched attribute and unhiding it", function recoversOrphanedImg() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        img.setAttribute("data-airo-video-patched", "true");
        img.style.display = "none";
        container.appendChild(img);

        reconcileMediaSlotElement(img, slotPath, false, 12345);

        expect(img.getAttribute("data-airo-video-patched")).toBeNull();
        expect(img.style.display).toBe("");
      });

      it("hides the img and inserts an autoplaying video sibling when isVideo is true", function upgradesImgToVideo() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        container.appendChild(img);

        reconcileMediaSlotElement(img, slotPath, true, 12345, "Hero caption");

        expect(img.style.display).toBe("none");
        const video: Element | null = img.nextElementSibling;
        expect(video?.tagName.toLowerCase()).toBe("video");
        expect(video?.getAttribute("data-slot")).toBe(slotPath);
        expect(video?.getAttribute("aria-label")).toBe("Hero caption");
        expect((video as HTMLVideoElement).src).toContain(videoUrl);
      });

      it("removes an existing sibling video for the slot before inserting a new one", function dedupesExistingSiblingVideo() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        container.appendChild(img);
        const stale: HTMLVideoElement = document.createElement("video");
        stale.setAttribute("data-airo-video", "");
        stale.setAttribute("data-slot", slotPath);
        img.parentNode?.insertBefore(stale, img.nextSibling);

        reconcileMediaSlotElement(img, slotPath, true, 12345);

        expect(container.querySelectorAll(`video[data-slot="${slotPath}"]`)).toHaveLength(1);
      });
    });

    describe("video elements", function videoTests() {
      it("replaces the video with an img when isVideo is false and there is no patched predecessor", function downgradesVideoToImg() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = videoUrl;
        video.setAttribute("data-slot", slotPath);
        video.className = "hero-video";
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, false, 12345);

        expect(container.contains(video)).toBe(false);
        const img: HTMLImageElement | null = container.querySelector("img");
        expect(img?.src).toContain(imageUrl);
        expect(img?.src).toContain("_t=12345");
        expect(img?.className).toBe("hero-video");
      });

      it("restores the patched predecessor instead of inserting an img when one is present", function restoresPatchedPredecessor() {
        const img: HTMLImageElement = document.createElement("img");
        img.src = `${imageUrl}?src=old`;
        img.setAttribute("data-airo-video-patched", "true");
        img.style.display = "none";
        container.appendChild(img);
        const video: HTMLVideoElement = document.createElement("video");
        video.src = videoUrl;
        video.setAttribute("data-slot", slotPath);
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, false, 12345);

        expect(container.contains(video)).toBe(false);
        expect(container.querySelectorAll("img")).toHaveLength(1);
        expect(img.getAttribute("data-airo-video-patched")).toBeNull();
        expect(img.style.display).toBe("");
        expect(img.src).toContain("_t=12345");
      });

      it("cache-busts an ordinary autoplay video's poster without pausing it", function posterOnlyMatchImageSide() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = "/airo-assets/videos/pages/home/unrelated";
        video.setAttribute("autoplay", "");
        video.poster = imageUrl;
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, false, 12345);

        expect(video.getAttribute("src")).toContain("unrelated");
        expect(video.getAttribute("autoplay")).toBe("");
        expect(video.hasAttribute("data-airo-poster-hold")).toBe(false);
        expect(video.poster).toContain("_t=12345");
        expect(video.load).not.toHaveBeenCalled();
      });

      it("recovers an orphaned poster-only video whose inserted sibling is gone", function recoversOrphanedPosterOnlyVideo() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = "/airo-assets/videos/pages/home/unrelated";
        video.setAttribute("autoplay", "");
        video.poster = imageUrl;
        video.setAttribute("data-airo-video-patched", "true");
        video.style.display = "none";
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, false, 12345);

        expect(video.getAttribute("data-airo-video-patched")).toBeNull();
        expect(video.style.display).toBe("");
        expect(video.getAttribute("autoplay")).toBeNull();
        expect(video.hasAttribute("data-airo-poster-hold")).toBe(true);
        expect(video.getAttribute("src")).toContain("unrelated");
        expect(video.poster).toContain("_t=12345");
      });

      it("leaves a poster-only video patched when its live video sibling still represents the slot", function leavesLiveSiblingPatched() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = "/airo-assets/videos/pages/home/unrelated";
        video.setAttribute("autoplay", "");
        video.poster = imageUrl;
        video.setAttribute("data-airo-video-patched", "true");
        video.style.display = "none";
        video.load = vi.fn();
        const sibling: HTMLVideoElement = document.createElement("video");
        sibling.setAttribute("data-airo-video", "true");
        container.appendChild(video);
        container.appendChild(sibling);

        reconcileMediaSlotElement(video, slotPath, false, 12345);

        expect(video.getAttribute("data-airo-video-patched")).toBe("true");
        expect(video.style.display).toBe("none");
        expect(video.getAttribute("autoplay")).toBe("");
        expect(video.hasAttribute("data-airo-poster-hold")).toBe(false);
        expect(video.poster).toContain("_t=12345");
      });

      it("swaps the src, reloads, and cache-busts the poster when isVideo is true and the video's own src matches", function upgradesVideoSrc() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = "/airo-assets/videos/pages/home/hero?src=old";
        video.poster = imageUrl;
        video.setAttribute("data-slot", slotPath);
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, true, 12345);

        expect(video.src).toContain(videoUrl);
        expect(video.src).toContain("_t=12345");
        expect(video.load).toHaveBeenCalled();
        expect(video.poster).toContain("_t=12345");
      });

      it("hides the video and inserts a video sibling for the slot when isVideo is true but the video's own src belongs to a different slot", function posterOnlyMatchVideoSide() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = "/airo-assets/videos/pages/home/unrelated";
        video.poster = imageUrl;
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, true, 12345, "Hero caption");

        expect(video.src).toContain("unrelated");
        expect(video.style.display).toBe("none");
        expect(video.getAttribute("data-airo-video-patched")).toBe("true");
        const inserted: Element | null = video.nextElementSibling;
        expect(inserted?.tagName.toLowerCase()).toBe("video");
        expect(inserted?.getAttribute("data-slot")).toBe(slotPath);
        expect(inserted?.getAttribute("aria-label")).toBe("Hero caption");
        expect((inserted as HTMLVideoElement).src).toContain(videoUrl);
      });

      it("resets a stale patched/hidden poster-only video before inserting a sibling, so the new sibling isn't born hidden", function recoversOrphanedPosterOnlyVideoUpgrade() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = "/airo-assets/videos/pages/home/unrelated";
        video.poster = imageUrl;
        // Simulate the orphan: a prior upgrade patched+hid this video, but an app
        // re-render/HMR dropped the inserted sibling before this second upgrade runs.
        video.setAttribute("data-airo-video-patched", "true");
        video.style.display = "none";
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, true, 12345, "Hero caption");

        const inserted: HTMLVideoElement | null = video.nextElementSibling as HTMLVideoElement | null;
        expect(inserted?.tagName.toLowerCase()).toBe("video");
        expect(inserted?.style.display).not.toBe("none");
        expect(inserted?.getAttribute("data-slot")).toBe(slotPath);
      });

      it("drops a remounted host's orphaned sibling without touching another host's still-valid pair for the same slot", function removesOrphanSharedParent() {
        // hostA: a poster-only host already upgraded, with its own live injected sibling.
        const hostA: HTMLVideoElement = document.createElement("video");
        hostA.src = "/airo-assets/videos/pages/home/unrelated";
        hostA.poster = imageUrl;
        hostA.setAttribute("data-airo-video-patched", "true");
        hostA.style.display = "none";
        hostA.load = vi.fn();
        const siblingA: HTMLVideoElement = document.createElement("video");
        siblingA.setAttribute("data-airo-video", "");
        siblingA.setAttribute("data-slot", slotPath);
        container.append(hostA, siblingA);

        // An orphaned leftover: this slot's injected sibling from a host that React
        // has since remounted — not preceded by any patched host.
        const orphan: HTMLVideoElement = document.createElement("video");
        orphan.setAttribute("data-airo-video", "");
        orphan.setAttribute("data-slot", slotPath);
        container.appendChild(orphan);

        // hostB: the fresh, unpatched replacement node being upgraded now.
        const hostB: HTMLVideoElement = document.createElement("video");
        hostB.src = "/airo-assets/videos/pages/home/unrelated";
        hostB.poster = imageUrl;
        hostB.load = vi.fn();
        container.appendChild(hostB);

        reconcileMediaSlotElement(hostB, slotPath, true, 12345);

        expect(container.contains(siblingA)).toBe(true);
        expect(hostA.nextElementSibling).toBe(siblingA);
        expect(container.contains(orphan)).toBe(false);
        const insertedForB: HTMLVideoElement | null = hostB.nextElementSibling as HTMLVideoElement | null;
        expect(insertedForB?.getAttribute("data-slot")).toBe(slotPath);
        expect(container.querySelectorAll(`video[data-slot="${slotPath}"]`)).toHaveLength(2);
      });

      it("skips a devtools-injected background video entirely", function skipsBackgroundVideo() {
        const video: HTMLVideoElement = document.createElement("video");
        video.src = videoUrl;
        video.setAttribute("data-airo-bg-video", "");
        video.setAttribute("data-slot", slotPath);
        video.load = vi.fn();
        container.appendChild(video);

        reconcileMediaSlotElement(video, slotPath, false, 12345);

        expect(container.contains(video)).toBe(true);
        expect(video.src).toContain(videoUrl);
        expect(video.src).not.toContain("_t=12345");
      });
    });

    describe("picture elements", function pictureTests() {
      it("cache-busts the picture's sources and fallback img when isVideo is false", function bumpsPictureSources() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const source: HTMLSourceElement = document.createElement("source");
        source.srcset = `${imageUrl}?src=old 800w`;
        picture.appendChild(source);
        const img: HTMLImageElement = document.createElement("img");
        img.src = `${imageUrl}?src=old`;
        picture.appendChild(img);
        container.appendChild(picture);

        reconcileMediaSlotElement(picture, slotPath, false, 12345);

        expect(source.srcset).toContain("_t=12345");
        expect(img.src).toContain("_t=12345");
      });

      it("recovers an orphaned patched picture by clearing the patched attribute and unhiding it", function recoversOrphanedPicture() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const img: HTMLImageElement = document.createElement("img");
        img.src = imageUrl;
        picture.appendChild(img);
        picture.setAttribute("data-airo-video-patched", "true");
        picture.style.display = "none";
        container.appendChild(picture);

        reconcileMediaSlotElement(picture, slotPath, false, 12345);

        expect(picture.getAttribute("data-airo-video-patched")).toBeNull();
        expect(picture.style.display).toBe("");
      });

      it("hides the picture and inserts a video sibling sized from the fallback img when isVideo is true", function upgradesPictureToVideo() {
        const picture: HTMLPictureElement = document.createElement("picture");
        const fallbackImg: HTMLImageElement = document.createElement("img");
        fallbackImg.width = 640;
        fallbackImg.height = 360;
        picture.appendChild(fallbackImg);
        container.appendChild(picture);

        reconcileMediaSlotElement(picture, slotPath, true, 12345);

        expect(picture.style.display).toBe("none");
        const video: Element | null = picture.nextElementSibling;
        expect(video?.tagName.toLowerCase()).toBe("video");
        expect((video as HTMLVideoElement).width).toBe(640);
        expect((video as HTMLVideoElement).height).toBe(360);
      });
    });

    describe("background elements", function backgroundTests() {
      it("inserts a background video when isVideo is true", function upgradesBackgroundToVideo() {
        const el: HTMLDivElement = document.createElement("div");
        el.style.backgroundImage = `url("${imageUrl}")`;
        container.appendChild(el);

        reconcileMediaSlotElement(el, slotPath, true, 12345);

        expect(el.style.backgroundImage).toBe("none");
        const video: HTMLVideoElement | null = el.querySelector("video[data-airo-bg-video]");
        expect(video?.src).toContain(videoUrl);
        expect(el.getAttribute("data-airo-video-bg-patched")).toBe(slotPath);
      });

      it("removes an existing background video and restores the image background when isVideo is false", function downgradesBackgroundToImage() {
        const el: HTMLDivElement = document.createElement("div");
        el.setAttribute("data-airo-video-bg-patched", slotPath);
        el.setAttribute("data-airo-bg-video-clear-bg", "true");
        el.style.setProperty("background-color", "transparent", "important");
        el.style.backgroundImage = "none";
        const bgVideo: HTMLVideoElement = document.createElement("video");
        bgVideo.setAttribute("data-airo-bg-video", "");
        bgVideo.src = videoUrl;
        el.appendChild(bgVideo);
        container.appendChild(el);

        reconcileMediaSlotElement(el, slotPath, false, 12345);

        expect(el.querySelector("video[data-airo-bg-video]")).toBeNull();
        expect(el.getAttribute("data-airo-video-bg-patched")).toBeNull();
        expect(el.style.getPropertyValue("background-color")).toBe("");
        expect(el.style.backgroundImage).toContain(imageUrl);
        expect(el.style.backgroundImage).toContain("_t=12345");
      });

      it("restores the image background from an orphaned patched attribute when no video child remains", function recoversOrphanedBackground() {
        const el: HTMLDivElement = document.createElement("div");
        el.setAttribute("data-airo-video-bg-patched", slotPath);
        el.setAttribute("data-airo-bg-video-clear-bg", "true");
        el.style.setProperty("background-color", "transparent", "important");
        el.style.backgroundImage = "none";
        container.appendChild(el);

        reconcileMediaSlotElement(el, slotPath, false, 12345);

        expect(el.getAttribute("data-airo-video-bg-patched")).toBeNull();
        expect(el.style.getPropertyValue("background-color")).toBe("");
        expect(el.style.backgroundImage).toContain(imageUrl);
        expect(el.style.backgroundImage).toContain("_t=12345");
      });

      it("bumps the cache-busting _t param on an unpatched background image when isVideo is false", function bumpsPlainBackground() {
        const el: HTMLDivElement = document.createElement("div");
        el.style.backgroundImage = `url("${imageUrl}?src=old")`;
        container.appendChild(el);

        reconcileMediaSlotElement(el, slotPath, false, 12345);

        expect(el.style.backgroundImage).toContain("_t=12345");
        expect(el.style.backgroundImage).not.toContain("src=old");
      });
    });
  });
});
