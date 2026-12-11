import { useTextEditing, type TextEditingOptions } from "./useTextEditing";
import { useHoverHint } from "./useHoverHint";
import { useImageHoverDetection } from "./useImageHoverDetection";

/**
 * Orchestrator hook for edit mode. Composes three focused hooks:
 *
 * - useTextEditing — inline click-to-edit with contentEditable
 * - useHoverHint — selection overlay and scroll tracking
 * - useImageHoverDetection — image hover state for ImageHoverBar
 */
export function useEditMode(
  isEditModeActive: boolean,
  cmsInlineEditEnabled: boolean,
  isMultiSelectActive: boolean = false,
  textOptions: TextEditingOptions = {},
) {
  const { editingElement, saveStatus, stateRef, stopEditing, startEditing } =
    useTextEditing(isEditModeActive, cmsInlineEditEnabled, textOptions);

  useHoverHint(isEditModeActive, isMultiSelectActive);

  const {
    hoveredImage,
    hoveredElement,
    pointerPosition,
    toolbarMode,
    setToolbarMode,
    handleBarMouseEnter,
    handleBarMouseLeave,
    openToolbarFor,
    clearToolbarAnchor,
  } = useImageHoverDetection(isEditModeActive, stateRef);

  return {
    isEditModeActive,
    editingElement,
    saveStatus,
    hoveredImage,
    hoveredElement,
    pointerPosition,
    toolbarMode,
    setToolbarMode,
    handleBarMouseEnter,
    handleBarMouseLeave,
    stopEditing,
    startEditing,
    openToolbarFor,
    clearToolbarAnchor,
  };
}
