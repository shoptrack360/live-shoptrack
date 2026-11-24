import { clipBoundsToParent } from "./hover-bar-placement";
import { collectMediaSlotDomMatches } from "./media-slot-dom";

const INDICATOR_ID = "airo-media-saving-indicator";
const KEYFRAMES_ID = "airo-media-saving-indicator-keyframes";
const SELECTION_COLOR = "#8b5cf6";
// Upper limit counted from save start, so a lost hide or load event cannot leave the
// indicator up forever. A save that takes longer loses the indicator early.
const MAX_VISIBLE_MS = 20000;

const SVG_NS = "http://www.w3.org/2000/svg";

function svgElement(tag: string, attributes: Record<string, string>): SVGElement {
  const el: SVGElement = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  return el;
}

/** Same glyph as the Builder's "Saving..." spinner (pattern-library ThinkingIndicator). */
function createSpinner(): SVGElement {
  const svg: SVGElement = svgElement("svg", {
    viewBox: "0 0 24 24",
    width: "32",
    height: "32",
    "aria-hidden": "true",
    focusable: "false",
    style: `color:${SELECTION_COLOR};animation:airoMediaSavingSpin 0.9s linear infinite`,
  });
  svg.appendChild(svgElement("circle", {
    cx: "12", cy: "12", r: "10", stroke: "currentColor", "stroke-width": "4", fill: "none", opacity: "0.25",
  }));
  svg.appendChild(svgElement("path", {
    fill: "currentColor",
    opacity: "0.85",
    d: "M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z",
  }));
  return svg;
}

interface SavingIndicatorState {
  slotPath: string;
  target: HTMLElement;
  overlay: HTMLDivElement;
  track: number;
  timeout: ReturnType<typeof setTimeout>;
}

const indicator: { current: SavingIndicatorState | null } = { current: null };

function ensureKeyframes(): void {
  if (document.getElementById(KEYFRAMES_ID)) return;
  const style: HTMLStyleElement = document.createElement("style");
  style.id = KEYFRAMES_ID;
  style.textContent = `
    @keyframes airoMediaSavingSpin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { #${INDICATOR_ID} svg { animation: none !important; } }
  `;
  document.head.appendChild(style);
}

function position(overlay: HTMLDivElement, el: HTMLElement): void {
  const b = clipBoundsToParent(el);
  overlay.style.top = `${b.top}px`;
  overlay.style.left = `${b.left}px`;
  overlay.style.width = `${b.width}px`;
  overlay.style.height = `${Math.max(0, b.bottom - b.top)}px`;
}

/** Grey out the image the Builder is saving and show a spinner over it. */
export function showMediaSlotSavingIndicator(slotPath: string, occurrenceIndex: number): boolean {
  hideMediaSlotSavingIndicator();
  const matches: HTMLElement[] = collectMediaSlotDomMatches(slotPath);
  const target: HTMLElement | undefined = matches[Math.max(0, Math.min(occurrenceIndex, matches.length - 1))];
  if (!target) return false;

  ensureKeyframes();
  const overlay: HTMLDivElement = document.createElement("div");
  overlay.id = INDICATOR_ID;
  overlay.setAttribute("data-airo-dev-tools", "");
  overlay.style.cssText = `
    position: fixed;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255, 255, 255, 0.55);
    border-radius: 4px;
    pointer-events: none;
    z-index: 10000;
  `;
  overlay.appendChild(createSpinner());
  position(overlay, target);
  document.body.appendChild(overlay);

  // Follow the image through scroll, resize, and layout shifts while the save runs.
  const follow = (): void => {
    if (indicator.current?.overlay !== overlay) return;
    position(overlay, indicator.current.target);
    indicator.current.track = requestAnimationFrame(follow);
  };
  indicator.current = {
    slotPath,
    target,
    overlay,
    track: requestAnimationFrame(follow),
    timeout: setTimeout(hideMediaSlotSavingIndicator, MAX_VISIBLE_MS),
  };
  return true;
}

export function hideMediaSlotSavingIndicator(): void {
  const state: SavingIndicatorState | null = indicator.current;
  if (!state) return;
  indicator.current = null;
  cancelAnimationFrame(state.track);
  clearTimeout(state.timeout);
  state.overlay.remove();
}

/**
 * Hide the indicator for `slotPath`. Call this after the reload that follows the save. If the
 * target is or contains an `<img>`, the indicator waits for that image's load or error event,
 * unless the image is already complete; any other target hides at once. After a fork, the
 * clicked image may not show the new path yet, so the indicator can hide before the new image
 * renders. A hide for another slot is ignored, so a late hide from an earlier save cannot
 * clear the next save's indicator.
 */
export function hideMediaSlotSavingIndicatorWhenRendered(slotPath: string): void {
  const state: SavingIndicatorState | null = indicator.current;
  if (!state || state.slotPath !== slotPath) return;
  const img: HTMLImageElement | null = state.target instanceof HTMLImageElement
    ? state.target
    : state.target.querySelector("img");
  if (!img || !document.body.contains(img) || img.complete) {
    hideMediaSlotSavingIndicator();
    return;
  }
  const done = (): void => {
    img.removeEventListener("load", done);
    img.removeEventListener("error", done);
    if (indicator.current === state) hideMediaSlotSavingIndicator();
  };
  img.addEventListener("load", done);
  img.addEventListener("error", done);
}
