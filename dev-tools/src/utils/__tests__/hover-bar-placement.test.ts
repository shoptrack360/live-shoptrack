/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, it, expect } from 'vitest';

import {
  clipBoundsToParent,
  computeHoverBarStyle,
  computeLinkFollowBarStyle,
  ESTIMATED_NON_TEXT_BAR_WIDTH,
  getHoverBarViewport,
  type Bounds,
  type PlacedBarStyle,
  type Viewport,
} from '../hover-bar-placement.js';

const GAP = 8;
const OUTLINE_PAD = 8;
const ESTIMATED_TOOLBAR_HEIGHT = 48;
const BAR_STACK_GAP = 6;
const EDGE_MARGIN = 16;
const ESTIMATED_LINK_BAR_HEIGHT = 32;

const viewport: Viewport = { width: 1200, height: 800 };

afterEach(function cleanupBodyPadding() {
  document.body.style.paddingBottom = '';
});

function bounds(overrides: Partial<Bounds> & Pick<Bounds, 'top' | 'bottom'>): Bounds {
  const top = overrides.top;
  const bottom = overrides.bottom;
  const left = overrides.left ?? 100;
  const width = overrides.width ?? 120;
  return {
    top,
    left,
    right: overrides.right ?? left + width,
    bottom,
    width,
  };
}

describe('hover-bar-placement', function packageTests() {
  describe('#clipBoundsToParent', (): void => {
    it.each(['inline', 'contents'])('keeps the rendered image bounds when a %s picture has no width', (display: string): void => {
      const host: HTMLDivElement = document.createElement('div');
      const picture: HTMLPictureElement = document.createElement('picture');
      const image: HTMLImageElement = document.createElement('img');
      host.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 100);
      picture.style.display = display;
      picture.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 0, 20);
      image.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 100);
      picture.append(image);
      host.append(picture);

      expect(clipBoundsToParent(image)).toEqual({ top: 0, left: 0, right: 100, bottom: 100, width: 100 });
    });

    it.each(['block', 'inline-block'])('preserves a zero-height %s picture clipping box', (display: string): void => {
      const host: HTMLDivElement = document.createElement('div');
      const picture: HTMLPictureElement = document.createElement('picture');
      const image: HTMLImageElement = document.createElement('img');
      picture.style.display = display;
      picture.style.overflow = 'hidden';
      host.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 200, 200);
      picture.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 0);
      image.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 100);
      picture.append(image);
      host.append(picture);

      expect(clipBoundsToParent(image)).toEqual({ top: 0, left: 0, right: 100, bottom: 0, width: 100 });
    });

    it('preserves a picture with a real clipping box', (): void => {
      const host: HTMLDivElement = document.createElement('div');
      const picture: HTMLPictureElement = document.createElement('picture');
      const image: HTMLImageElement = document.createElement('img');
      host.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 200, 200);
      picture.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 100, 60);
      image.getBoundingClientRect = (): DOMRect => new DOMRect(-10, -10, 120, 100);
      picture.append(image);
      host.append(picture);

      expect(clipBoundsToParent(image)).toEqual({ top: 0, left: 0, right: 100, bottom: 60, width: 100 });
    });
  });

  describe('#computeHoverBarStyle', function hoverBarStyleTests() {
    it('keeps a left-aligned shell inside a narrow viewport', function narrowViewportShell() {
      const narrow: Viewport = { width: 375, height: 800 };
      const anchorLeft = 100;
      const result = computeHoverBarStyle(
        bounds({ top: 250, bottom: 274, left: anchorLeft, width: 40 }),
        narrow,
      );
      const left = Number.parseFloat(String(result.style.left));
      const boundedWidth = Math.min(350, narrow.width * 0.9);

      expect(left).toBe(narrow.width - EDGE_MARGIN - boundedWidth);
      expect(left).toBeLessThan(anchorLeft);
      expect(left).toBeGreaterThanOrEqual(EDGE_MARGIN);
      expect(left + boundedWidth).toBeLessThanOrEqual(narrow.width - EDGE_MARGIN);
    });

    it('clamps both edges of a full-width toolbar anchored at right 260', function clampsFullWidthShellAnchoredAt260() {
      const narrow: Viewport = { width: 375, height: 800 };
      const shellWidth = Math.min(350, narrow.width * 0.9);
      const anchorRight = 260;
      const result = computeHoverBarStyle(
        bounds({ top: 250, bottom: 274, left: anchorRight - 20, width: 20, right: anchorRight }),
        narrow,
      );
      const anchoredRight = Number.parseFloat(String(result.style.left));

      expect(result.style.transform).toBe('translate(-100%, -100%)');
      expect(anchoredRight - shellWidth).toBe(EDGE_MARGIN);
      expect(anchoredRight).toBeLessThanOrEqual(narrow.width - EDGE_MARGIN);
    });

    it('keeps an overflowing right-anchored shell inside the viewport', function clampsOverflowingRightAnchoredShell() {
      const narrow: Viewport = { width: 375, height: 800 };
      const boundedWidth = Math.min(350, narrow.width * 0.9);
      const result = computeHoverBarStyle(
        bounds({ top: 250, bottom: 274, left: 190, width: 20, right: 210 }),
        narrow,
      );
      const rightEdge = Number.parseFloat(String(result.style.left));

      expect(result.style.transform).toBe('translate(-100%, -100%)');
      expect(rightEdge - boundedWidth).toBeGreaterThanOrEqual(EDGE_MARGIN);
      expect(rightEdge).toBeLessThanOrEqual(narrow.width - EDGE_MARGIN);
      expect(rightEdge).toBe(EDGE_MARGIN + boundedWidth);
    });

    it('pins the left edge when a right-anchored shell is wider than the viewport', function pinsLeftWhenShellExceedsViewport() {
      const tiny: Viewport = { width: 200, height: 800 };
      const result = computeHoverBarStyle(
        bounds({ top: 250, bottom: 274, left: 100, width: 20, right: 120 }),
        tiny,
      );

      expect(result.style.left).toBe(`${EDGE_MARGIN}px`);
      expect(result.style.transform).toBe('translate(0, -100%)');
    });

    it('keeps right anchoring when a narrow target sits near the right edge', function keepsRightAnchorNearRightEdge() {
      const narrow: Viewport = { width: 375, height: 800 };
      const boundedWidth = Math.min(350, narrow.width * 0.9);
      const result = computeHoverBarStyle(
        bounds({ top: 250, bottom: 274, left: 280, width: 40, right: 320 }),
        narrow,
      );
      const rightEdge = Number.parseFloat(String(result.style.left));

      expect(result.style.transform).toBe('translate(-100%, -100%)');
      expect(rightEdge - boundedWidth).toBeGreaterThanOrEqual(EDGE_MARGIN);
      expect(rightEdge).toBeLessThanOrEqual(narrow.width - EDGE_MARGIN);
    });

    it('pulls a right-anchored toolbar back to the viewport edge', function pinsRightAnchorInsideViewport() {
      const narrow: Viewport = { width: 375, height: 800 };
      const result = computeHoverBarStyle(
        bounds({ top: 250, bottom: 274, left: 360, width: 40, right: 400 }),
        narrow,
      );

      expect(result.style.left).toBe(`${narrow.width - EDGE_MARGIN}px`);
      expect(result.style.transform).toBe('translate(-100%, -100%)');
    });

    it('clamps a toolbar wider than 350px near a desktop viewport edge', function wideDesktopToolbarNearEdge() {
      const desktop: Viewport = { width: 1280, height: 800 };
      const shellWidth = 466;
      const center = 220;
      const elementWidth = 40;
      const result = computeHoverBarStyle(
        bounds({
          top: 250,
          bottom: 274,
          left: center - elementWidth / 2,
          width: elementWidth,
        }),
        desktop,
        { width: shellWidth, height: 48 },
      );
      const left = Number.parseFloat(String(result.style.left));
      const transform = String(result.style.transform);
      const visualLeft = transform.includes('-50%')
        ? left - shellWidth / 2
        : transform.includes('translate(-100%') || transform.includes('translateX(-100%)')
          ? left - shellWidth
          : left;

      expect(visualLeft).toBeGreaterThanOrEqual(EDGE_MARGIN);
      expect(visualLeft + shellWidth).toBeLessThanOrEqual(desktop.width - EDGE_MARGIN);
    });

    it('leaves a fitting toolbar on its anchor', function fittingToolbarStaysOnAnchor() {
      const result = computeHoverBarStyle(bounds({ top: 250, bottom: 274, left: 100, width: 40 }), viewport);

      expect(result.style.left).toBe('100px');
    });

    it('places toolbar above when there is clearance', function aboveClearance() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 250, bottom: 274 }), viewport);
      expect(result.placement).toBe('above');
      expect(result.style.top).toBe('234px');
      expect(String(result.style.transform)).toMatch(/-100%/);
    });

    it('places toolbar below when there is not enough clearance above', function belowClearance() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 50, bottom: 74 }), viewport);
      expect(result.placement).toBe('below');
      expect(result.style.top).toBe('90px');
    });

    it('places toolbar below when bottom space exactly fits the toolbar', function exactBottomFit() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 50, bottom: 720 }), viewport);
      expect(result.placement).toBe('below');
      expect(result.style.top).toBe('736px');
    });

    it('places toolbar above when bottom space cannot fit the toolbar', function flipFromClippedBottom() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 100, bottom: 760 }), viewport);
      expect(result.placement).toBe('above');
      expect(result.style.top).toBe('84px');
      expect(String(result.style.transform)).toMatch(/-100%/);
    });

    it('places toolbar inside the element when neither edge can fit it', function insideTopWhenNoEdgeFits() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 20, bottom: 760 }), viewport);
      expect(result.placement).toBe('above');
      expect(result.style.top).toBe('36px');
    });

    it('places toolbar at the top inside the element when it is taller than the viewport', function fullPageHero() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 0, bottom: 1200 }), viewport);
      expect(result.placement).toBe('above');
      expect(result.style.top).toBe('16px'); // 0 + GAP(8) + OUTLINE_PAD(8)
    });

    it('uses full viewport height when body padding is unset', function defaultViewportHeight() {
      expect(getHoverBarViewport()).toEqual({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    });

    it('subtracts commander gutter from available viewport height', function commanderGutterViewport() {
      document.body.style.paddingBottom = '96px';
      expect(getHoverBarViewport()).toEqual({
        width: window.innerWidth,
        height: window.innerHeight - 96,
      });
    });

    it('keeps the non-text bar inside viewport margins at every anchor position in a 375px preview', function nonTextBarFitsNarrowViewport() {
      const narrowViewport: Viewport = { width: 375, height: 700 };
      // The group's own maxWidth caps it here once the estimate exceeds the viewport.
      const cappedGroupWidth: number = Math.min(ESTIMATED_NON_TEXT_BAR_WIDTH, narrowViewport.width - EDGE_MARGIN * 2);

      for (let left: number = 0; left <= narrowViewport.width - 4; left += 1) {
        const result: PlacedBarStyle = computeHoverBarStyle(
          bounds({ top: 300, bottom: 320, left, width: 4 }),
          narrowViewport,
          ESTIMATED_NON_TEXT_BAR_WIDTH,
        );
        const renderedCenter: number = Number.parseFloat(String(result.style.left));

        // The bar renders with translateX(-50%), so its edges sit half a width either side.
        expect(String(result.style.transform)).toMatch(/-50%/);
        expect(renderedCenter - cappedGroupWidth / 2).toBeGreaterThanOrEqual(EDGE_MARGIN);
        expect(renderedCenter + cappedGroupWidth / 2).toBeLessThanOrEqual(narrowViewport.width - EDGE_MARGIN);
      }
    });

    it('centers the bar on the element when the viewport has room on both sides', function centersWhenRoomy() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 300, bottom: 320, left: 540, width: 120 }), viewport, 280);
      expect(result.style.left).toBe('600px'); // centerX
      expect(String(result.style.transform)).toMatch(/-50%/);
    });

    it('centers the default toolbar on the element rather than on its 350px estimate', function defaultEstimateStaysCentered() {
      // Flag-off path: ElementHoverBar passes no estimate, and the real text toolbar is
      // far narrower than 350px. Left-edge math would shift it off the element.
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 300, bottom: 320, left: 540, width: 120 }), viewport);
      expect(result.style.left).toBe('600px');
      expect(String(result.style.transform)).toMatch(/-50%/);
    });

    it('keeps a right-edge element toolbar inside the viewport', function rightEdgeStaysInside() {
      const result: PlacedBarStyle = computeHoverBarStyle(bounds({ top: 300, bottom: 320, left: 1150, width: 40 }), viewport, 350);
      const renderedCenter: number = Number.parseFloat(String(result.style.left));
      expect(renderedCenter + 350 / 2).toBeLessThanOrEqual(viewport.width - EDGE_MARGIN);
    });

    it('keeps a toolbar wider than its estimate inside both viewport edges', function realWidthWiderThanEstimate() {
      // Chromium measured the image toolbar with container selection at 459.625px against
      // the 350px estimate. Clamping on the estimate put Select parent at x=-34.8 on the
      // left and Dismiss at x=1234.8 on the right.
      const realWidth: number = 459.625;

      const atLeft: PlacedBarStyle = computeHoverBarStyle(
        bounds({ top: 300, bottom: 320, left: 4, width: 27 }),
        viewport,
        realWidth,
      );
      expect(Number.parseFloat(String(atLeft.style.left)) - realWidth / 2).toBeGreaterThanOrEqual(EDGE_MARGIN);

      const atRight: PlacedBarStyle = computeHoverBarStyle(
        bounds({ top: 300, bottom: 320, left: 1169, width: 27 }),
        viewport,
        realWidth,
      );
      expect(Number.parseFloat(String(atRight.style.left)) + realWidth / 2)
        .toBeLessThanOrEqual(viewport.width - EDGE_MARGIN);
    });

    it('keeps a link bar at its real maxWidth inside a 375px viewport', function linkBarRealWidthFits() {
      // LinkFollowBar's own maxWidth allows min(360px, 100vw - 32px) = 343px at 375px,
      // against a 280px estimate. Clamping on the estimate spanned x=47.5..390.5.
      const narrowViewport: Viewport = { width: 375, height: 700 };
      const realWidth: number = 343;
      const link: PlacedBarStyle = computeLinkFollowBarStyle(
        bounds({ top: 300, bottom: 320, left: 360, width: 15 }),
        'above',
        narrowViewport,
        realWidth,
      );
      const renderedCenter: number = Number.parseFloat(String(link.style.left));

      expect(renderedCenter - realWidth / 2).toBeGreaterThanOrEqual(EDGE_MARGIN);
      expect(renderedCenter + realWidth / 2).toBeLessThanOrEqual(narrowViewport.width - EDGE_MARGIN);
    });

    it('keeps the link-follow bar inside viewport margins when the element sits at the right edge', function linkBarClampsAtRightEdge() {
      const narrowViewport: Viewport = { width: 375, height: 700 };
      const result = computeLinkFollowBarStyle(
        bounds({ top: 300, bottom: 320, left: 360, width: 15 }),
        'above',
        narrowViewport,
      );
      const renderedCenter: number = Number.parseFloat(String(result.style.left));

      expect(renderedCenter - 280 / 2).toBeGreaterThanOrEqual(EDGE_MARGIN);
      expect(renderedCenter + 280 / 2).toBeLessThanOrEqual(narrowViewport.width - EDGE_MARGIN);
    });

    it('centers the link-follow bar on the element so its caret points at it', function linkBarStaysCentered() {
      const link: PlacedBarStyle = computeLinkFollowBarStyle(bounds({ top: 300, bottom: 320, left: 540, width: 120 }), 'above', viewport);
      expect(link.style.left).toBe('600px');
      expect(String(link.style.transform)).toMatch(/-50%/);
    });
  });

  describe('#computeLinkFollowBarStyle', function linkFollowStyleTests() {
    it('places link bar below the element when toolbar is above', function belowElement() {
      const result = computeLinkFollowBarStyle(bounds({ top: 250, bottom: 274 }), 'above', viewport);
      expect(result.placement).toBe('below');
      expect(result.style.top).toBe('290px');
    });

    it('places link bar above the element when toolbar is below', function aboveElement() {
      const elementBounds = bounds({ top: 150, bottom: 174 });
      const toolbar = computeHoverBarStyle(elementBounds, viewport);
      const link: PlacedBarStyle = computeLinkFollowBarStyle(elementBounds, toolbar.placement, viewport);
      const aboveElementAnchor = elementBounds.top - GAP - OUTLINE_PAD;
      const toolbarTop = elementBounds.bottom + GAP + OUTLINE_PAD;
      const linkTop = Number.parseFloat(String(link.style.top));

      expect(toolbar.placement).toBe('below');
      expect(link.placement).toBe('above');
      expect(linkTop).toBe(aboveElementAnchor);
      expect(linkTop).toBeLessThan(toolbarTop);
      expect(String(link.style.transform)).toMatch(/-100%/);
    });

    it('stacks the link bar using the measured toolbar height', function measuredToolbarHeight() {
      const elementBounds = bounds({ top: 20, bottom: 44 });
      const measuredHeight = 60;
      const toolbar = computeHoverBarStyle(elementBounds, viewport);
      const link = computeLinkFollowBarStyle(elementBounds, toolbar.placement, viewport, undefined, measuredHeight);
      const toolbarTop = elementBounds.bottom + GAP + OUTLINE_PAD;
      const linkTop = Number.parseFloat(String(link.style.top));

      expect(toolbar.placement).toBe('below');
      expect(link.placement).toBe('below');
      expect(linkTop).toBe(toolbarTop + measuredHeight + BAR_STACK_GAP);
    });

    it('stacks link bar below toolbar when toolbar is below and no room above', function stackBelowToolbar() {
      const elementBounds = bounds({ top: 20, bottom: 44 });
      const toolbar = computeHoverBarStyle(elementBounds, viewport);
      const link: PlacedBarStyle = computeLinkFollowBarStyle(elementBounds, toolbar.placement, viewport);
      const toolbarTop = elementBounds.bottom + GAP + OUTLINE_PAD;
      const linkTop = Number.parseFloat(String(link.style.top));

      expect(toolbar.placement).toBe('below');
      expect(link.placement).toBe('below');
      expect(linkTop).toBe(toolbarTop + ESTIMATED_TOOLBAR_HEIGHT + BAR_STACK_GAP);
      expect(linkTop).toBeGreaterThan(toolbarTop);
    });

    it('clamps link bar to the top edge, not the toolbar, when a tall element leaves no non-overlapping room below', function clampAwayFromToolbarWhenStackedOverflows() {
      const elementBounds = bounds({ top: 20, bottom: 720 });
      const toolbar = computeHoverBarStyle(elementBounds, viewport);
      const link: PlacedBarStyle = computeLinkFollowBarStyle(elementBounds, toolbar.placement, viewport);
      const toolbarTop = Number.parseFloat(String(toolbar.style.top));
      const toolbarBottom = toolbarTop + ESTIMATED_TOOLBAR_HEIGHT;
      const linkTop = Number.parseFloat(String(link.style.top));
      const linkBottom = link.placement === 'above' ? linkTop : linkTop + ESTIMATED_LINK_BAR_HEIGHT;
      const linkTopEdge = link.placement === 'above' ? linkTop - ESTIMATED_LINK_BAR_HEIGHT : linkTop;

      expect(toolbar.placement).toBe('below');
      expect(link.placement).toBe('above');
      expect(link.style.top).toBe(`${EDGE_MARGIN + ESTIMATED_LINK_BAR_HEIGHT}px`);
      expect(linkBottom <= toolbarTop || linkTopEdge >= toolbarBottom).toBe(true);
      expect(linkTopEdge).toBeGreaterThanOrEqual(0);
      expect(linkBottom).toBeLessThanOrEqual(viewport.height);
    });

    it('flips link bar above toolbar when toolbar is above and no room below', function flipAboveFooter() {
      const elementBounds = bounds({ top: 760, bottom: 784 });
      const toolbar = computeHoverBarStyle(elementBounds, viewport);
      const link: PlacedBarStyle = computeLinkFollowBarStyle(elementBounds, toolbar.placement, viewport);

      expect(toolbar.placement).toBe('above');
      expect(link.placement).toBe('above');
      // Stacked above toolbar: aboveElementAnchor (744) - toolbar height (48) - BAR_STACK_GAP (6) = 690
      expect(link.style.top).toBe('690px');
      expect(String(link.style.transform)).toMatch(/-100%/);
    });
  });
});
