import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { SOLID_SHELL_MAX_WIDTH_RATIO } from "../utils/hover-bar-placement";
import { Tooltip } from "./Tooltip";

export type HoverBarAppearance = "glass" | "solid";

const HoverBarAppearanceContext = createContext<HoverBarAppearance>("glass");

/** Shared glass-morphism pill — kept for carousel nav and any non-solid callers. */
export const HOVER_BAR_CONTAINER_STYLES: React.CSSProperties = {
  display: "flex",
  gap: "4px",
  background: "rgba(255, 255, 255, 0.85)",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)",
  padding: "4px",
  borderRadius: "10px",
  boxShadow: "0 2px 12px rgba(0,0,0,0.15), 0 0 0 1px rgba(255,255,255,0.2)",
  zIndex: 10000,
  pointerEvents: "auto",
  fontFamily: "system-ui, sans-serif",
  animation: "editBarFadeIn 0.15s ease-out",
};

const SOLID_BORDER_RADIUS = "16px";
const SOLID_EDGE_FADE_WIDTH_PX = 40;
const SCROLL_END_EPSILON_PX = 1;

/** Outer chrome for the solid bar — positioning + shadow live here so overflow does not clip the shadow. */
const HOVER_BAR_SOLID_SHELL_STYLES: React.CSSProperties = {
  position: "relative",
  maxWidth: `${SOLID_SHELL_MAX_WIDTH_RATIO * 100}%`,
  borderRadius: SOLID_BORDER_RADIUS,
  boxShadow: "0 8px 24px rgba(15, 23, 42, 0.12), 0 1px 2px rgba(15, 23, 42, 0.06)",
  zIndex: 10000,
  pointerEvents: "auto",
  fontFamily: "system-ui, sans-serif",
  animation: "editBarFadeIn 0.15s ease-out",
};

/**
 * Scrollable row inside the solid shell. Caps width on narrow viewports so
 * controls stay reachable via horizontal scroll.
 */
const HOVER_BAR_SOLID_SCROLL_STYLES: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "nowrap",
  gap: "4px",
  background: "#ffffff",
  padding: "6px",
  borderRadius: SOLID_BORDER_RADIUS,
  overflowX: "auto",
  overflowY: "hidden",
  WebkitOverflowScrolling: "touch",
  overscrollBehaviorX: "contain",
};

const HOVER_BAR_SOLID_EDGE_FADE_BASE: React.CSSProperties = {
  position: "absolute",
  top: 0,
  bottom: 0,
  width: `${SOLID_EDGE_FADE_WIDTH_PX}px`,
  pointerEvents: "none",
};

const HOVER_BAR_SOLID_LEFT_FADE_STYLES: React.CSSProperties = {
  ...HOVER_BAR_SOLID_EDGE_FADE_BASE,
  left: 0,
  borderRadius: `${SOLID_BORDER_RADIUS} 0 0 ${SOLID_BORDER_RADIUS}`,
  background: "linear-gradient(to left, rgba(255, 255, 255, 0), #ffffff)",
};

const HOVER_BAR_SOLID_RIGHT_FADE_STYLES: React.CSSProperties = {
  ...HOVER_BAR_SOLID_EDGE_FADE_BASE,
  right: 0,
  borderRadius: `0 ${SOLID_BORDER_RADIUS} ${SOLID_BORDER_RADIUS} 0`,
  background: "linear-gradient(to right, rgba(255, 255, 255, 0), #ffffff)",
};

/** Icon size for solid text-toolbar controls. */
const SOLID_ICON_SIZE_PX = 20;

/** Button padding so icon + pad ≈ dock Button sm height (~32px). */
const SOLID_BUTTON_PADDING = "8px";

/** Label type matches UXCore Button `size="sm"` (`ux-text-size-1`). */
const SOLID_LABEL_FONT_SIZE = "14px";

interface HoverBarProps {
  style: React.CSSProperties;
  /** `solid` is the default element-toolbar look. `glass` is for carousel nav. */
  appearance?: HoverBarAppearance;
  /** Accessible name for the solid control group. */
  ariaLabel?: string;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  children: React.ReactNode;
}

function canScrollFurtherLeft(el: HTMLElement): boolean {
  return el.scrollLeft > SCROLL_END_EPSILON_PX;
}

function canScrollFurtherRight(el: HTMLElement): boolean {
  return el.scrollLeft + el.clientWidth < el.scrollWidth - SCROLL_END_EPSILON_PX;
}

/**
 * Solid toolbar shell: scrollable row + edge white fades while more controls
 * remain off-screen (mobile / narrow viewport affordance).
 */
function SolidHoverBar({
  style,
  ariaLabel,
  onMouseEnter,
  onMouseLeave,
  children,
}: Omit<HoverBarProps, "appearance">): React.ReactElement {
  const scrollRef: React.RefObject<HTMLDivElement | null> = useRef<HTMLDivElement>(null);
  const [showLeftFade, setShowLeftFade]: [boolean, React.Dispatch<React.SetStateAction<boolean>>] = useState(false);
  const [showRightFade, setShowRightFade]: [boolean, React.Dispatch<React.SetStateAction<boolean>>] = useState(false);

  const syncEdgeFades = useCallback((): void => {
    const el: HTMLDivElement | null = scrollRef.current;
    if (!el) {
      setShowLeftFade(false);
      setShowRightFade(false);
      return;
    }
    setShowLeftFade(canScrollFurtherLeft(el));
    setShowRightFade(canScrollFurtherRight(el));
  }, []);

  useLayoutEffect(() => {
    const el: HTMLDivElement | null = scrollRef.current;
    if (!el) return;

    syncEdgeFades();
    el.addEventListener("scroll", syncEdgeFades, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver === "function") {
      try {
        resizeObserver = new ResizeObserver(syncEdgeFades);
        resizeObserver.observe(el);
      } catch {
        resizeObserver = null;
      }
    }

    return () => {
      el.removeEventListener("scroll", syncEdgeFades);
      resizeObserver?.disconnect();
    };
  }, [syncEdgeFades, children]);

  return (
    <div
      data-airo-dev-tools
      style={{ ...HOVER_BAR_SOLID_SHELL_STYLES, ...style }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div
        ref={scrollRef}
        className="edit-mode-hover-bar"
        data-appearance="solid"
        {...(ariaLabel ? { role: "group", "aria-label": ariaLabel } : {})}
        style={HOVER_BAR_SOLID_SCROLL_STYLES}
      >
        {children}
      </div>
      {showLeftFade ? (
        <div
          aria-hidden="true"
          data-testid="hover-bar-left-fade"
          style={HOVER_BAR_SOLID_LEFT_FADE_STYLES}
        />
      ) : null}
      {showRightFade ? (
        <div
          aria-hidden="true"
          data-testid="hover-bar-right-fade"
          style={HOVER_BAR_SOLID_RIGHT_FADE_STYLES}
        />
      ) : null}
    </div>
  );
}

export function HoverBar({ style, appearance = "glass", ariaLabel, onMouseEnter, onMouseLeave, children }: HoverBarProps): React.ReactElement {
  return (
    <HoverBarAppearanceContext.Provider value={appearance}>
      {appearance === "solid" ? (
        <SolidHoverBar
          style={style}
          ariaLabel={ariaLabel}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        >
          {children}
        </SolidHoverBar>
      ) : (
        <div
          data-airo-dev-tools
          className="edit-mode-hover-bar"
          data-appearance={appearance}
          style={{ ...HOVER_BAR_CONTAINER_STYLES, ...style }}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        >
          {children}
        </div>
      )}
    </HoverBarAppearanceContext.Provider>
  );
}
/** Divider sized to the taller solid control row. */
export function HoverBarDivider(): React.ReactElement {
  return (
    <span
      aria-hidden="true"
      style={{ width: "1px", height: "20px", margin: "0 4px", background: "rgba(0, 0, 0, 0.12)", alignSelf: "center", flexShrink: 0 }}
    />
  );
}

/**
 * Size lucide icons and the color swatch for the solid text toolbar.
 * Glass bars keep caller-supplied sizes.
 */
function sizeIconForSolidAppearance(icon: React.ReactNode): React.ReactNode {
  if (!React.isValidElement(icon)) return icon;
  const element: React.ReactElement<{
    width?: number | string;
    height?: number | string;
    style?: React.CSSProperties;
  }> = icon as React.ReactElement<{
    width?: number | string;
    height?: number | string;
    style?: React.CSSProperties;
  }>;
  if (element.props.width !== undefined || element.props.height !== undefined) {
    return React.cloneElement(element, { width: SOLID_ICON_SIZE_PX, height: SOLID_ICON_SIZE_PX });
  }
  if (element.props.style?.width !== undefined || element.props.style?.height !== undefined) {
    return React.cloneElement(element, {
      style: {
        ...element.props.style,
        width: SOLID_ICON_SIZE_PX,
        height: SOLID_ICON_SIZE_PX,
      },
    });
  }
  return icon;
}

interface HoverBarButtonProps {
  onClick: () => void;
  title: string;
  /** Icon element — pass with explicit size, e.g. `<Image width={15} height={15} />` */
  icon: React.ReactNode;
  /** When provided, renders a labeled button; omit for icon-only. */
  label?: string;
  /** When true, renders with active/toggled styling (blue tint). */
  active?: boolean;
  pressed?: boolean;
  expanded?: boolean;
  controls?: string;
  /** When true, renders dimmed and ignores clicks. */
  disabled?: boolean;
  /** When true, suppress the hover tooltip (e.g. nested popover is open). */
  suppressTooltip?: boolean;
  /** Optional `data-testid` for E2E selectors. */
  testId?: string;
}

function resolveAriaLabel(props: HoverBarButtonProps): string | undefined {
  if (!props.label) return props.title;
  if (props.disabled) return `${props.label}, ${props.title}`;
  return undefined;
}

/**
 * Toolbar button for use inside a HoverBar.
 * Labeled (with text + icon) or icon-only depending on whether `label` is provided.
 */
export function HoverBarButton(props: HoverBarButtonProps): React.ReactElement {
  const { onClick, title, icon, label, active, pressed, disabled, suppressTooltip, testId } = props;
  const ariaLabel: string | undefined = resolveAriaLabel(props);
  const appearance: HoverBarAppearance = useContext(HoverBarAppearanceContext);
  const solid: boolean = appearance === "solid";
  const baseBackground: string = solid
    ? (active ? "rgba(0, 0, 0, 0.06)" : "transparent")
    : (active ? "rgba(59, 130, 246, 0.1)" : "rgba(255, 255, 255, 0.9)");
  const hoverBackground: string = solid
    ? "rgba(0, 0, 0, 0.06)"
    : (active ? "rgba(59, 130, 246, 0.18)" : "rgba(245, 245, 245, 0.95)");
  const textColor: string = solid ? "#1a1a1a" : (active ? "#2563eb" : "var(--color-text-secondary)");
  // Solid: match canvas-dock Button sm visual height. Glass keeps prior sizes.
  const buttonPadding: string = solid
    ? (label ? `${SOLID_BUTTON_PADDING} 12px` : SOLID_BUTTON_PADDING)
    : (label ? "6px 10px" : "6px");
  const iconGap: string | undefined = label ? (solid ? "6px" : "5px") : undefined;
  const renderedIcon: React.ReactNode = solid ? sizeIconForSolidAppearance(icon) : icon;

  const handleMouseEnter = useCallback((e: React.MouseEvent<HTMLButtonElement>): void => {
    // Skip the hover-background tint on disabled buttons (no interaction
    // affordance), but DO show the tooltip — when the stepper is disabled
    // because the element has an inline font-size override, the tooltip
    // is the only signal users have for *why* + and − are greyed out.
    if (!disabled) {
      e.currentTarget.style.background = hoverBackground;
    }
  }, [hoverBackground, disabled]);

  const handleMouseLeave = useCallback((e: React.MouseEvent<HTMLButtonElement>): void => {
    e.currentTarget.style.background = baseBackground;
  }, [baseBackground]);

  return (
    <Tooltip content={title} disabled={suppressTooltip}>
      <button
        type="button"
        // Intentionally no native `title`: it produces a delayed browser tooltip
        // that stacks under our instant custom Tooltip bubble above the bar.
        // aria-disabled (not the native `disabled` attribute): some browsers
        // — Firefox most notably — suppress all pointer events on natively-
        // disabled buttons, which means the explanatory tooltip never fires.
        // We gate clicks ourselves below, so aria-disabled is enough for
        // semantics + keyboard behavior while keeping mouseenter/leave alive.
        aria-expanded={props.expanded}
        aria-controls={props.controls}
        aria-disabled={disabled || undefined}
        {...(pressed === undefined ? {} : { "aria-pressed": pressed })}
        {...(ariaLabel ? { "aria-label": ariaLabel } : {})}
        {...(testId ? { "data-testid": testId } : {})}
        style={{
          display: "flex",
          alignItems: "center",
          gap: iconGap,
          padding: buttonPadding,
          background: baseBackground,
          border: "none",
          borderRadius: solid ? "8px" : "6px",
          outline: solid ? "2px solid transparent" : "none",
          outlineOffset: "2px",
          cursor: disabled ? "not-allowed" : "pointer",
          boxShadow: solid ? "none" : "0 1px 3px rgba(0,0,0,0.08)",
          color: textColor,
          whiteSpace: "nowrap",
          flexShrink: 0,
          ...(label ? {
            fontSize: solid ? SOLID_LABEL_FONT_SIZE : "12px",
            fontWeight: solid ? 500 : 600,
            letterSpacing: "-0.01em",
            lineHeight: solid ? "1.25" : undefined,
          } : {}),
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={(e: React.FocusEvent<HTMLButtonElement>) => {
          if (!solid) return;
          e.currentTarget.style.outline = e.currentTarget.matches(":focus-visible")
            ? "2px solid #1a1a1a"
            : "2px solid transparent";
        }}
        onBlur={(e: React.FocusEvent<HTMLButtonElement>) => {
          if (!solid) return;
          e.currentTarget.style.outline = "2px solid transparent";
        }}
        onClick={(e: { stopPropagation: () => void; }) => { e.stopPropagation(); if (!disabled) onClick(); }}
      >
        <span style={{
          display: "flex",
          alignItems: "center",
          gap: iconGap,
          opacity: disabled ? 0.4 : 1,
        }}>
          {renderedIcon}
          {label}
        </span>
      </button>
    </Tooltip>
  );
}
