import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, SlidersHorizontal, X } from "lucide-react";
import { SOLID_SHELL_MAX_WIDTH_RATIO } from "../utils/hover-bar-placement";
import { t } from "../utils/translations";
import { trackEventBus } from "../utils/eventBus";
import { HoverBar, HoverBarButton } from "./HoverBar";

interface SpeechController {
  isSupported: boolean;
  isListening: boolean;
  transcript: string;
  toggle: () => void;
}

const INPUT_STYLES: React.CSSProperties = {
  flex: "1",
  minWidth: "0",
  border: "none",
  outline: "none",
  background: "transparent",
  fontSize: "14px",
  lineHeight: "1.25",
  color: "#1a1a1a",
  fontFamily: "system-ui, sans-serif",
};

const SEND_BTN_STYLES: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "36px",
  height: "36px",
  padding: "0",
  background: "#111827",
  border: "none",
  borderRadius: "8px",
  cursor: "pointer",
  color: "#fff",
  flexShrink: 0,
};

const MIC_BTN_BASE_STYLES: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "36px",
  height: "36px",
  padding: "0",
  border: "1px solid #e5e7eb",
  borderRadius: "8px",
  cursor: "pointer",
  flexShrink: 0,
};

interface QuickEditBarProps {
  onSubmit: (prompt: string) => void;
  onDismiss: () => void;
  /** Positioning styles (`position`, `top`/`bottom`/`left`/`right`). */
  style?: React.CSSProperties;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  /** Optional speech-to-text controller. When omitted or `isSupported` is
   *  false, the mic button is not rendered. */
  speech?: SpeechController;
  showDismiss?: boolean;
  embedded?: boolean;
  autoFocus?: boolean;
  onProperties?: () => void;
  draft?: string;
  onDraftChange?: (value: string) => void;
}

export function QuickEditBar({
  onSubmit,
  onDismiss,
  style,
  onMouseEnter,
  onMouseLeave,
  speech,
  showDismiss = true,
  embedded = false,
  autoFocus = true,
  onProperties,
  draft,
  onDraftChange,
}: QuickEditBarProps): React.ReactElement {
  const [localValue, setLocalValue] = useState<string>("");
  const value: string = draft ?? localValue;
  const setValue: (next: string) => void = useCallback((next: string): void => {
    setLocalValue(next);
    onDraftChange?.(next);
  }, [onDraftChange]);
  const inputRef = useRef<HTMLInputElement>(null);
  const baseTextRef = useRef<string>("");

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  // Append speech transcript to whatever the user had typed before starting.
  // Mirrors ChatInput's textBeforeListeningRef behavior.
  useEffect(function captureBaseTextOnListenStart() {
    if (speech?.isListening) baseTextRef.current = value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech?.isListening]);

  useEffect(function applyTranscriptToInput() {
    if (!speech?.isListening || !speech.transcript) return;
    const base = baseTextRef.current;
    const separator = base && !base.endsWith(" ") ? " " : "";
    setValue(base + separator + speech.transcript);
  }, [speech?.isListening, speech?.transcript, setValue]);

  // Stop speech on every unmount path (mic UI lives here, so unmount = no
  // off-switch). Ref so the cleanup reads the latest controller.
  const speechRef = useRef(speech);
  speechRef.current = speech;
  useEffect(function stopSpeechOnUnmount() {
    return () => {
      if (speechRef.current?.isListening) speechRef.current.toggle();
    };
  }, []);

  const handleSubmit = (): void => {
    if (speech?.isListening) speech.toggle();
    if (value.trim()) onSubmit(value.trim());
  };

  const handleDismiss = (): void => {
    if (speech?.isListening) speech.toggle();
    onDismiss();
  };

  const showMic = Boolean(speech?.isSupported);
  const isListening = Boolean(speech?.isListening);

  const controls: React.ReactNode = (
    <>
      {showDismiss && (
        <HoverBarButton
          title={t("devtools_quick_edit_dismiss", "Dismiss")}
          icon={<X width={20} height={20} />}
          onClick={handleDismiss}
        />
      )}
      <input
        ref={inputRef}
        data-airo-dev-tools=""
        type="text"
        aria-label={t("devtools_quick_edit_placeholder", "Tell me how to change this...")}
        value={value}
        onChange={(e) => { setValue(e.target.value); }}
        placeholder={t("devtools_quick_edit_placeholder", "Tell me how to change this...")}
        style={INPUT_STYLES}
        onKeyDown={(e) => {
          // The bar renders into the host app's document. Keep keystrokes from
          // reaching the app's global key handlers — e.g. a slide deck that
          // advances on spacebar / arrow keys. React's stopPropagation also
          // stops the native event, so document/window listeners never fire.
          e.stopPropagation();
          if (e.key === "Enter" && value.trim()) handleSubmit();
          if (e.key === "Escape") handleDismiss();
        }}
        onKeyUp={(e) => { e.stopPropagation(); }}
      />
      {showMic && (
        <button
          type="button"
          data-airo-dev-tools=""
          aria-pressed={isListening}
          title={
            isListening
              ? t("devtools_quick_edit_mic_stop", "Stop listening")
              : t("devtools_quick_edit_mic_start", "Start listening")
          }
          style={{
            ...MIC_BTN_BASE_STYLES,
            background: isListening ? "#dc2626" : "transparent",
            color: isListening ? "#fff" : "#6b7280",
          }}
          onClick={(e) => { e.stopPropagation(); trackEventBus.click("devtools.toolbar.microphone"); speech!.toggle(); }}
        >
          <Mic width={20} height={20} />
        </button>
      )}
      <button
        type="button"
        data-airo-dev-tools=""
        title={t("devtools_quick_edit_send", "Send")}
        style={SEND_BTN_STYLES}
        onClick={(e) => { e.stopPropagation(); handleSubmit(); }}
      >
        <ArrowUp width={20} height={20} />
      </button>
      {onProperties && (
        <HoverBarButton
          testId="element-properties-button"
          title={t("devtools_properties_title", "Properties")}
          icon={<SlidersHorizontal width={20} height={20} />}
          onClick={onProperties}
        />
      )}
    </>
  );

  if (embedded) return <>{controls}</>;

  return (
    <HoverBar
      appearance="solid"
      ariaLabel={t("devtools_quick_edit_toolbar_label", "Quick edit")}
      style={{ alignItems: "center", minWidth: `min(320px, ${SOLID_SHELL_MAX_WIDTH_RATIO * 100}%)`, animation: "none", ...style }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {controls}
    </HoverBar>
  );
}
