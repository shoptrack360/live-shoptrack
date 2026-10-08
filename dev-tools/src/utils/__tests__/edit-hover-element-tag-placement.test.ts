/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from 'vitest';
import {
  computeEditHoverElementTagPlacement,
  EDIT_HOVER_TAG_OFFSET_X_PX,
  EDIT_HOVER_TAG_OFFSET_Y_PX,
  EDIT_HOVER_TAG_VIEWPORT_MARGIN_PX,
} from '../edit-hover-element-tag-placement';

const TAG_W = 80;
const TAG_H = 20;
const VIEWPORT_W = 1000;
const VIEWPORT_H = 800;
const MARGIN = EDIT_HOVER_TAG_VIEWPORT_MARGIN_PX;

describe('computeEditHoverElementTagPlacement', () => {
  it('places the tag below-right of the pointer when there is room', () => {
    const result = computeEditHoverElementTagPlacement({
      pointerX: 100,
      pointerY: 200,
      tagWidth: TAG_W,
      tagHeight: TAG_H,
      viewportWidth: VIEWPORT_W,
      viewportHeight: VIEWPORT_H,
    });

    expect(result).toEqual({
      left: 100 + EDIT_HOVER_TAG_OFFSET_X_PX,
      top: 200 + EDIT_HOVER_TAG_OFFSET_Y_PX,
    });
  });

  it('flips to the left of the pointer when the preferred origin would clip on the right edge', () => {
    const pointerX = VIEWPORT_W - 20;
    const result = computeEditHoverElementTagPlacement({
      pointerX,
      pointerY: 200,
      tagWidth: TAG_W,
      tagHeight: TAG_H,
      viewportWidth: VIEWPORT_W,
      viewportHeight: VIEWPORT_H,
    });

    expect(result.left).toBe(pointerX - EDIT_HOVER_TAG_OFFSET_X_PX - TAG_W);
    expect(result.left + TAG_W).toBeLessThanOrEqual(VIEWPORT_W - MARGIN);
    expect(result.left).toBeGreaterThanOrEqual(MARGIN);
  });

  it('flips above the pointer when the preferred origin would clip on the bottom edge', () => {
    const pointerY = VIEWPORT_H - 15;
    const result = computeEditHoverElementTagPlacement({
      pointerX: 100,
      pointerY,
      tagWidth: TAG_W,
      tagHeight: TAG_H,
      viewportWidth: VIEWPORT_W,
      viewportHeight: VIEWPORT_H,
    });

    expect(result.top).toBe(pointerY - EDIT_HOVER_TAG_OFFSET_Y_PX - TAG_H);
    expect(result.top + TAG_H).toBeLessThanOrEqual(VIEWPORT_H - MARGIN);
    expect(result.top).toBeGreaterThanOrEqual(MARGIN);
  });

  it('flips both axes near the bottom-right corner so the full tag stays on screen', () => {
    const pointerX = VIEWPORT_W - 10;
    const pointerY = VIEWPORT_H - 10;
    const result = computeEditHoverElementTagPlacement({
      pointerX,
      pointerY,
      tagWidth: TAG_W,
      tagHeight: TAG_H,
      viewportWidth: VIEWPORT_W,
      viewportHeight: VIEWPORT_H,
    });

    expect(result.left + TAG_W).toBeLessThanOrEqual(VIEWPORT_W - MARGIN);
    expect(result.top + TAG_H).toBeLessThanOrEqual(VIEWPORT_H - MARGIN);
    expect(result.left).toBeGreaterThanOrEqual(MARGIN);
    expect(result.top).toBeGreaterThanOrEqual(MARGIN);
  });

  it('clamps into the margin when a flip still cannot fit the full tag', () => {
    const viewportWidth = 200;
    const viewportHeight = 150;
    const tagWidth = 160;
    const tagHeight = 120;
    const result = computeEditHoverElementTagPlacement({
      pointerX: 50,
      pointerY: 40,
      tagWidth,
      tagHeight,
      viewportWidth,
      viewportHeight,
    });

    // Preferred and flipped origins both leave the box past an edge; park at the margin.
    expect(result.left).toBe(MARGIN);
    expect(result.top).toBe(MARGIN);
  });
});
