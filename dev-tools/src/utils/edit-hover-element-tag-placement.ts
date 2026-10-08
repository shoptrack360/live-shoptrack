/**
 * Places the Edit Mode hover type-tag relative to the pointer so the full
 * label stays inside the viewport. Prefers below-right of the hot-spot;
 * flips to the opposite side when that preferred origin would clip the tag.
 */

export const EDIT_HOVER_TAG_OFFSET_X_PX = 10;
export const EDIT_HOVER_TAG_OFFSET_Y_PX = 12;
export const EDIT_HOVER_TAG_VIEWPORT_MARGIN_PX = 8;

export interface EditHoverElementTagPlacementInput {
  pointerX: number;
  pointerY: number;
  tagWidth: number;
  tagHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface EditHoverElementTagPlacement {
  left: number;
  top: number;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

/**
 * Compute a fixed-position origin for a measured tag box.
 * `tagWidth` / `tagHeight` must be the rendered size (including padding).
 */
export function computeEditHoverElementTagPlacement(
  input: EditHoverElementTagPlacementInput,
): EditHoverElementTagPlacement {
  const {
    pointerX,
    pointerY,
    tagWidth,
    tagHeight,
    viewportWidth,
    viewportHeight,
  } = input;
  const margin: number = EDIT_HOVER_TAG_VIEWPORT_MARGIN_PX;

  let left: number = pointerX + EDIT_HOVER_TAG_OFFSET_X_PX;
  let top: number = pointerY + EDIT_HOVER_TAG_OFFSET_Y_PX;

  if (left + tagWidth > viewportWidth - margin) {
    left = pointerX - EDIT_HOVER_TAG_OFFSET_X_PX - tagWidth;
  }
  if (top + tagHeight > viewportHeight - margin) {
    top = pointerY - EDIT_HOVER_TAG_OFFSET_Y_PX - tagHeight;
  }

  left = clamp(left, margin, viewportWidth - margin - tagWidth);
  top = clamp(top, margin, viewportHeight - margin - tagHeight);

  return { left, top };
}
