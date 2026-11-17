import { useId, useCallback, useEffect, useRef, useState } from "react";
import { Bold, Italic, X } from "lucide-react";

import ColorPicker from "./ColorPicker";
import { HoverBarButton } from "./HoverBar";
import TextSizeStepperButton from "./TextSizeStepperButton";
import { ToolbarPopover } from "./ToolbarPopover";
import { applyOptimisticFormatPreview } from "../utils/formatOverridePreview";
import { t } from "../utils/translations";
import { send, trackEventBus } from "../utils/eventBus";
import { extractThemeColors } from "../utils/text-editing-helpers";
import { remForSizeClass, type SizeClass } from "../utils/text-size";
import {
  FormatOverrideMessageEventType,
  addFormatOverrideEditListener,
  readCurrentFormatOverrideMarks,
  readFormatOverrideTarget,
  type FormatOverrideMarks,
  type ResolvedFormatOverrideMarks,
} from "../utils/formatOverrideMessages";
import type { PopoverController } from "../utils/popover-coordinator";
import type { VerticalPlacement } from "../utils/hover-bar-placement";

interface FormatOverrideControlsProps {
  selectedElement: HTMLElement | null;
  colorMenu: PopoverController;
  /** Direction the popover should open relative to the button. Defaults to "below". */
  popoverPlacement?: VerticalPlacement;
}

const DEFAULT_COLOR = "#000000";

function normalizeMarks(marks: FormatOverrideMarks): ResolvedFormatOverrideMarks {
  return {
    bold: !!marks.bold,
    italic: !!marks.italic,
    color: marks.color || null,
    ...(marks.fontSize ? { fontSize: marks.fontSize } : {}),
  };
}

function readInitialMarks(selectedElement: HTMLElement | null): ResolvedFormatOverrideMarks {
  return normalizeMarks(selectedElement ? readCurrentFormatOverrideMarks(selectedElement) : {});
}

export default function FormatOverrideControls({ selectedElement, colorMenu, popoverPlacement = "below" }: FormatOverrideControlsProps) {
  const [marks, setMarks] = useState<ResolvedFormatOverrideMarks>(() => readInitialMarks(selectedElement));
  const marksRef = useRef(marks);
  const latestEditRef = useRef(0);
  const colorAnchorRef = useRef<HTMLDivElement>(null);
  const popoverId: string = useId();
  const [themeColors, setThemeColors] = useState<string[]>([]);
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);

  useEffect(() => {
    const initialMarks = readInitialMarks(selectedElement);
    marksRef.current = initialMarks;
    setMarks(initialMarks);
  }, [selectedElement]);

  const postMarks = useCallback((nextMarks: ResolvedFormatOverrideMarks) => {
    if (!selectedElement) return;

    const formatTarget = readFormatOverrideTarget(selectedElement);
    if (!formatTarget) return;

    const previousMarks = marksRef.current;
    const editId = latestEditRef.current + 1;
    latestEditRef.current = editId;
    marksRef.current = nextMarks;
    setMarks(nextMarks);
    const optimisticPreview = applyOptimisticFormatPreview(selectedElement, nextMarks);

    const rollbackOptimisticEdit = () => {
      optimisticPreview.rollback();
      if (latestEditRef.current !== editId) return;
      marksRef.current = previousMarks;
      setMarks(previousMarks);
    };

    const commitId = addFormatOverrideEditListener((event) => {
      if (event.data.type === FormatOverrideMessageEventType.EDIT_FAILED) {
        rollbackOptimisticEdit();
      }
      // EDIT_SUCCEEDED is intentionally a no-op: the runtime sidecar bundle
      // update owns clearing the optimistic preview and rendering persisted marks.
    }, rollbackOptimisticEdit);

    send({
      type: FormatOverrideMessageEventType.UPDATED,
      data: {
        commitId,
        devId: formatTarget.devId,
        target: formatTarget.target,
        marks: nextMarks,
      },
    });
  }, [selectedElement]);

  const toggleBold = useCallback(() => {
    trackEventBus.click("devtools.toolbar.bold");
    postMarks({ ...marks, bold: !marks.bold });
  }, [marks, postMarks]);

  const toggleItalic = useCallback(() => {
    trackEventBus.click("devtools.toolbar.italic");
    postMarks({ ...marks, italic: !marks.italic });
  }, [marks, postMarks]);

  const changeColor = useCallback((color: string) => {
    trackEventBus.click("devtools.toolbar.text_color");
    postMarks({ ...marks, color });
  }, [marks, postMarks]);

  const clearColor = useCallback(() => {
    trackEventBus.click("devtools.toolbar.text_color");
    postMarks({ ...marks, color: null });
  }, [marks, postMarks]);

  const applySize = useCallback((next: SizeClass) => {
    postMarks({ ...marks, fontSize: remForSizeClass(next) });
  }, [marks, postMarks]);

  const sizeTarget: HTMLElement | null =
    (selectedElement?.querySelector("[data-airo-formatted-bound-text]") as HTMLElement | null) ?? selectedElement;

  const toggleColorMenu = useCallback(() => {
    if (colorMenu.isOpen) {
      setThemeColors([]);
      colorMenu.onOpenChange(false);
      return;
    }

    setThemeColors(extractThemeColors());
    colorMenu.onOpenChange(true);
  }, [colorMenu]);

  const clearColorTitle = t("devtools_clear_text_color_title", "Clear text color");

  return (
    <>
      <HoverBarButton
        onClick={toggleBold}
        title={t("devtools_toggle_bold_title", "Toggle bold")}
        icon={<Bold width={15} height={15} />}
        active={marks.bold}
      />
      <HoverBarButton
        onClick={toggleItalic}
        title={t("devtools_toggle_italic_title", "Toggle italic")}
        icon={<Italic width={15} height={15} />}
        active={marks.italic}
      />
      <div ref={colorAnchorRef} style={{ position: "relative", display: "flex", alignItems: "stretch", flexShrink: 0 }}>
        <HoverBarButton
          expanded={colorMenu.isOpen}
          controls={popoverId}
          onClick={toggleColorMenu}
          title={t("devtools_text_color_title", "Text color")}
          icon={
            <span style={{
              display: "block",
              width: "17px",
              height: "17px",
              borderRadius: "50%",
              background: marks.color || DEFAULT_COLOR,
              border: "1px solid rgba(0,0,0,0.15)",
              boxSizing: "border-box",
            }} />
          }
          active={colorMenu.isOpen}
        />
        <ToolbarPopover id={popoverId} onClose={toggleColorMenu} open={colorMenu.isOpen} anchorRef={colorAnchorRef} placement={popoverPlacement}>
          <ColorPicker
            value={marks.color || DEFAULT_COLOR}
            onChange={() => undefined}
            onChangeEnd={changeColor}
            themeColors={themeColors}
          >
            {marks.color && (
              <button
                type="button"
                aria-label={clearColorTitle}
                title={clearColorTitle}
                onClick={clearColor}
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "4px",
                  border: "1px solid #e5e7eb",
                  background: "#fff",
                  color: "#374151",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X width={14} height={14} />
              </button>
            )}
          </ColorPicker>
        </ToolbarPopover>
      </div>
      <TextSizeStepperButton
        selectedElement={sizeTarget}
        capTagName={selectedElement?.tagName}
        isOpen={sizeMenuOpen}
        onOpenChange={setSizeMenuOpen}
        onApply={applySize}
      />
    </>
  );
}
