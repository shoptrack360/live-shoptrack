/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, useState, type ReactElement } from "react";

import { HoverBar, HoverBarButton } from "../HoverBar";
import { ToolbarPopover } from "../ToolbarPopover";
import ElementHoverBar from "../ElementHoverBar";
import TextSizeStepperButton from "../TextSizeStepperButton";
import {
  HOVER_BAR_REPOSITIONED_EVENT,
  HOVER_BAR_VIEWPORT_CHANGE_EVENT,
} from "../../utils/hover-bar-placement";

const POPOVER_GAP_PX = 4;
const ANCHOR_HEIGHT_PX = 32;
const VIEWPORT_EDGE_PX = 8;

function mockRect(top: number, left = 40, width = 32): DOMRect {
  return {
    top,
    left,
    width,
    height: ANCHOR_HEIGHT_PX,
    right: left + width,
    bottom: top + ANCHOR_HEIGHT_PX,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function expectedPopoverTop(anchorTop: number): string {
  return `${anchorTop + ANCHOR_HEIGHT_PX + POPOVER_GAP_PX}px`;
}

function zeroRect(): DOMRect {
  return {
    top: 0,
    left: 0,
    width: 0,
    height: 0,
    right: 0,
    bottom: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

// React runs a child useLayoutEffect before it attaches the parent host ref.
// Installing the rect mock in that ref is too late: the popover has already
// measured jsdom's zero rect (top = gap only). The attribute is on the node
// before layout effects, so the prototype spy is visible on the first measure.
let measuredAnchorTop: number = 100;
let measuredAnchorLeft: number = 40;
let measuredMenuWidth: number = 0;
let measuredMenuHeight: number = ANCHOR_HEIGHT_PX;

function AnchorWithPopover({
  open,
  onItemClick,
  anchorTop = 100,
  anchorLeft = 40,
  align = "start",
}: {
  open: boolean;
  onItemClick?: () => void;
  anchorTop?: number;
  anchorLeft?: number;
  align?: "start" | "center";
}): ReactElement {
  measuredAnchorTop = anchorTop;
  measuredAnchorLeft = anchorLeft;

  return createElement(
    HoverBar,
    {
      appearance: "solid",
      style: {},
      children: createElement(
        "div",
        {
          "data-toolbar-anchor": "true",
          style: { position: "relative", display: "flex" },
        },
        createElement("button", { type: "button" }, "Color"),
        createElement(
          ToolbarPopover,
          {
            open,
            align,
            children: createElement(
              "button",
              {
                type: "button",
                "data-testid": "popover-item",
                onClick: onItemClick,
              },
              "Picker",
            ),
          },
        ),
      ),
    },
  );
}

function KeyboardPopover({ disabledChoiceFirst = false }: { disabledChoiceFirst?: boolean } = {}): ReactElement {
  const [open, setOpen]: [boolean, (open: boolean) => void] = useState(false);
  return <div>
    <div data-toolbar-anchor="true">
      <HoverBarButton title="Formatting" icon={null} expanded={open} controls="keyboard-formatting" onClick={() => setOpen(!open)} />
      <ToolbarPopover id="keyboard-formatting" open={open} onClose={() => setOpen(false)}>
        <button disabled>Unavailable</button>
        {disabledChoiceFirst && <button aria-disabled="true">Unavailable formatting choice</button>}
        <button onClick={() => setOpen(false)}>First choice</button>
        <button>Last choice</button>
      </ToolbarPopover>
    </div>
    <button onClick={() => setOpen(false)}>Following toolbar action</button>
  </div>;
}

function KeyboardSizePopover({ selectedElement }: { selectedElement: HTMLElement }): ReactElement {
  const [open, setOpen] = useState<boolean>(false);
  return <div>
    <TextSizeStepperButton selectedElement={selectedElement} isOpen={open} onOpenChange={setOpen} />
    <button>Following toolbar action</button>
  </div>;
}

describe("ToolbarPopover", function toolbarPopoverTests() {
  let devToolsRoot: HTMLDivElement;
  let originalPaddingBottom: string;

  beforeEach(function setupDevToolsRoot() {
    originalPaddingBottom = document.body.style.paddingBottom;
    document.body.style.paddingBottom = "0px";
    measuredMenuHeight = ANCHOR_HEIGHT_PX;
    vi.stubGlobal("innerHeight", 768);
    measuredAnchorTop = 100;
    measuredAnchorLeft = 40;
    measuredMenuWidth = 0;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element): DOMRect {
        if (this.getAttribute("data-toolbar-anchor") === "true") {
          return mockRect(measuredAnchorTop, measuredAnchorLeft);
        }
        if (this.getAttribute("data-airo-toolbar-popover") === "") {
          return { ...mockRect(0, 0, measuredMenuWidth), height: measuredMenuHeight, bottom: measuredMenuHeight } as DOMRect;
        }
        return zeroRect();
      },
    );
    devToolsRoot = document.createElement("div");
    devToolsRoot.id = "airo-dev-tools-injected";
    // Mirror production: the inject root blocks pointer events so only
    // explicit `pointer-events: auto` descendants remain interactive.
    devToolsRoot.style.pointerEvents = "none";
    document.body.appendChild(devToolsRoot);
  });

  afterEach(function teardown() {
    cleanup();
    devToolsRoot.remove();
    document.body.style.paddingBottom = originalPaddingBottom;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("portals open content into the dev-tools root above the overflow bar", async function portalsIntoDevToolsRoot() {
    render(createElement(AnchorWithPopover, { open: true }));

    const popover = await waitFor(() => {
      const node = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(node).not.toBeNull();
      expect(node?.style.position).toBe("fixed");
      return node!;
    });
    const bar = document.querySelector(".edit-mode-hover-bar") as HTMLElement;

    expect(popover.hasAttribute("data-airo-dev-tools")).toBe(true);
    expect(bar.contains(popover)).toBe(false);
    expect(devToolsRoot.contains(popover)).toBe(true);
    expect(Number(popover.style.zIndex)).toBeGreaterThan(10000);
    expect(popover.style.top).toBe(expectedPopoverTop(100));
    // Required: #airo-dev-tools-injected sets pointer-events:none; without
    // this override, font/color/size/alignment/list menus cannot receive input.
    expect(popover.style.pointerEvents).toBe("auto");
  });

  it("receives pointer input while the inject root has pointer-events none", async function receivesClicksThroughPointerEventsNoneRoot() {
    const onItemClick = vi.fn();
    render(createElement(AnchorWithPopover, { open: true, onItemClick }));

    const item = await waitFor(() => {
      const node = document.querySelector("[data-testid=\"popover-item\"]") as HTMLElement | null;
      expect(node).not.toBeNull();
      return node!;
    });

    fireEvent.click(item);

    expect(onItemClick).toHaveBeenCalledTimes(1);
  });

  it("remeasures an open menu when the hover bar is repositioned", async function remeasuresAfterHoverBarRepositioned() {
    render(createElement(AnchorWithPopover, { open: true, anchorTop: 100 }));

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.top).toBe(expectedPopoverTop(100));
    });

    measuredAnchorTop = 220;

    // Mirrors ElementHoverBar's post-commit signal after barStyle top/left change.
    act(() => {
      window.dispatchEvent(new Event(HOVER_BAR_REPOSITIONED_EVENT));
    });

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.top).toBe(expectedPopoverTop(220));
    });
  });

  it("remeasures an open menu after the custom hover-bar viewport event", async function remeasuresAfterViewportChangeEvent() {
    render(createElement(AnchorWithPopover, { open: true, anchorTop: 100 }));

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.top).toBe(expectedPopoverTop(100));
    });

    measuredAnchorTop = 180;

    act(() => {
      window.dispatchEvent(new Event(HOVER_BAR_VIEWPORT_CHANGE_EVENT));
    });

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.top).toBe(expectedPopoverTop(180));
    });
  });

  it("keeps a menu that fits at the anchor's left edge", async function keepsFittingMenuAtAnchorLeft() {
    measuredMenuWidth = 100;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });

    render(createElement(AnchorWithPopover, { open: true, anchorLeft: 40 }));

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.left).toBe("40px");
    });
  });

  it("shifts a menu that would extend past the right edge back inside the viewport", async function clampsMenuInsideRightEdge() {
    measuredMenuWidth = 252;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });

    render(createElement(AnchorWithPopover, { open: true, anchorLeft: 250 }));

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.left).toBe(`${375 - 252 - VIEWPORT_EDGE_PX}px`);
    });
  });

  it("shifts a menu that would start past the left edge back inside the viewport", async function clampsMenuInsideLeftEdge() {
    measuredMenuWidth = 100;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });

    render(createElement(AnchorWithPopover, { open: true, anchorLeft: 0 }));

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.left).toBe(`${VIEWPORT_EDGE_PX}px`);
    });
  });

  it("centers a menu that fits on the anchor", async function centersFittingMenuOnAnchor() {
    measuredMenuWidth = 100;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });

    render(createElement(AnchorWithPopover, { open: true, anchorLeft: 100, align: "center" }));

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.left).toBe("66px");
    });
  });

  it("shifts a centered menu that would extend past the right edge back inside the viewport", async function clampsCenteredMenuInsideRightEdge() {
    measuredMenuWidth = 252;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });

    render(createElement(AnchorWithPopover, { open: true, anchorLeft: 250, align: "center" }));

    await waitFor(() => {
      const popover = document.querySelector("[data-airo-toolbar-popover]") as HTMLElement | null;
      expect(popover?.style.left).toBe(`${375 - 252 - VIEWPORT_EDGE_PX}px`);
      expect(popover?.style.transform).toBe("");
    });
  });

  it("keeps the toolbar mounted when pressing a portaled alignment item and applies the edit", async function portaledAlignmentPress() {
    vi.stubGlobal("ResizeObserver", class {
      observe(): void {}
      disconnect(): void {}
    });
    const paragraph: HTMLParagraphElement = document.createElement("p");
    paragraph.textContent = "Editable paragraph";
    paragraph.className = "text-left";
    document.body.appendChild(paragraph);

    function ControlledToolbar(): ReactElement {
      const [toolbarMode, setToolbarMode] = useState<boolean>(true);
      return createElement(ElementHoverBar, {
        hoveredElement: { type: "content", element: paragraph },
        isMultiSelectActive: false,
        toolbarMode,
        setToolbarMode,
        onMouseEnter: (): void => {},
        onMouseLeave: (): void => {},
        saveStatus: "idle",
      });
    }

    try {
      render(createElement(ControlledToolbar));
      fireEvent.click(screen.getByRole("button", { name: "Text alignment" }));
      const center: HTMLElement = await screen.findByRole("button", { name: "Align center" });
      const shell: Element | null = document.querySelector(".edit-mode-hover-bar");
      expect(shell).not.toBeNull();
      expect(shell?.contains(center)).toBe(false);

      fireEvent.mouseDown(center);
      expect(document.querySelector(".edit-mode-hover-bar")).toBe(shell);
      expect(center.isConnected).toBe(true);
      fireEvent.click(center);

      expect(document.querySelector(".edit-mode-hover-bar")).toBe(shell);
      expect(paragraph.classList.contains("text-center")).toBe(true);
      expect(paragraph.classList.contains("text-left")).toBe(false);

      fireEvent.mouseDown(document.body);
      expect(document.querySelector(".edit-mode-hover-bar")).toBeNull();
    } finally {
      paragraph.remove();
    }
  });

  it("focuses the first enabled choice and exposes the expanded trigger relationship", () => {
    render(<KeyboardPopover disabledChoiceFirst />);
    const trigger: HTMLElement = screen.getByRole('button', { name: 'Formatting' });
    trigger.focus();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(trigger.getAttribute('aria-controls')!)?.contains(screen.getByRole('button', { name: 'First choice' }))).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First choice' }));
  });

  it("closes on Escape and restores trigger focus without bubbling Escape", () => {
    const onKeyDown = vi.fn();
    render(<div onKeyDown={onKeyDown}><KeyboardPopover /></div>);
    const trigger: HTMLElement = screen.getByRole('button', { name: 'Formatting' });
    fireEvent.click(trigger);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'First choice' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it("restores trigger focus after choosing a formatting action", () => {
    render(<KeyboardPopover />);
    const trigger: HTMLElement = screen.getByRole('button', { name: 'Formatting' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'First choice' }));
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByRole('button', { name: 'First choice' })).toBeNull();
  });

  it("does not steal focus back when closing through another control", () => {
    render(<KeyboardPopover />);
    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }));
    const outside: HTMLElement = screen.getByRole('button', { name: 'Following toolbar action' });
    outside.focus();
    fireEvent.click(outside);
    expect(document.activeElement).toBe(outside);
    expect(screen.queryByRole('button', { name: 'First choice' })).toBeNull();
  });

  it("returns Shift+Tab to the trigger and Tab from the last choice to the following toolbar action", () => {
    render(<KeyboardPopover />);
    const trigger: HTMLElement = screen.getByRole('button', { name: 'Formatting' });
    fireEvent.click(trigger);
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    screen.getByRole('button', { name: 'Last choice' }).focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Following toolbar action' }));
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it.each([
    { initialClass: 'text-5xl', finalClass: 'text-6xl', action: 'Increase text size', shiftKey: false },
    { initialClass: 'text-sm', finalClass: 'text-xs', action: 'Decrease text size', shiftKey: true },
  ])('closes and preserves toolbar tab order when $action becomes aria-disabled', ({ initialClass, finalClass, action, shiftKey }) => {
    const styles: HTMLStyleElement = document.createElement('style');
    styles.textContent = '.text-5xl { font-size: 48px; } .text-6xl { font-size: 60px; } .text-sm { font-size: 14px; } .text-xs { font-size: 12px; }';
    document.head.appendChild(styles);
    const paragraph: HTMLParagraphElement = document.createElement('p');
    paragraph.className = initialClass;
    paragraph.textContent = 'Editable text';
    document.body.appendChild(paragraph);
    try {
      render(<KeyboardSizePopover selectedElement={paragraph} />);
      const trigger: HTMLElement = screen.getByRole('button', { name: 'Text size' });
      fireEvent.click(trigger);
      const step: HTMLElement = screen.getByRole('button', { name: action });
      expect(step.getAttribute('aria-disabled')).toBeNull();
      step.focus();
      fireEvent.click(step);
      expect(paragraph.classList.contains(finalClass)).toBe(true);
      expect(step.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(step);
      fireEvent.keyDown(step, { key: 'Tab', shiftKey });
      expect(screen.queryByRole('button', { name: action })).toBeNull();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(shiftKey ? trigger : screen.getByRole('button', { name: 'Following toolbar action' }));
    } finally {
      styles.remove();
      paragraph.remove();
    }
  });

  it("flips a compact menu above a near-bottom anchor", () => {
    measuredMenuHeight = 60;
    render(createElement(AnchorWithPopover, { open: true, anchorTop: 700 }));
    const popover: HTMLElement = document.querySelector("[data-airo-toolbar-popover]")!;
    expect(popover.style.bottom).toBe("72px");
    expect(popover.style.top).toBe("");
    expect(768 - Number.parseFloat(popover.style.bottom) - measuredMenuHeight).toBeGreaterThanOrEqual(VIEWPORT_EDGE_PX);
  });

  it("clamps and scrolls a menu taller than the viewport", () => {
    measuredMenuHeight = 900;
    render(createElement(AnchorWithPopover, { open: true, anchorTop: 400 }));
    const popover: HTMLElement = document.querySelector("[data-airo-toolbar-popover]")!;
    expect(popover.style.top).toBe("8px");
    expect(popover.style.maxHeight).toBe("752px");
    expect(popover.style.overflowY).toBe("auto");
  });

  it("flips above the dock reserve and returns below when the reserve is removed", async function followsDockReserve(): Promise<void> {
    measuredMenuHeight = 60;
    render(createElement(AnchorWithPopover, { open: true, anchorTop: 600 }));
    const popover: HTMLElement = document.querySelector("[data-airo-toolbar-popover]")!;
    expect(popover.style.top).toBe("636px");

    document.body.style.paddingBottom = "112px";
    act((): void => {
      window.dispatchEvent(new Event(HOVER_BAR_VIEWPORT_CHANGE_EVENT));
    });

    await waitFor((): void => {
      expect(popover.style.top).toBe("");
      expect(popover.style.bottom).toBe("172px");
    });
    expect(768 - Number.parseFloat(popover.style.bottom)).toBeLessThanOrEqual(768 - 112 - VIEWPORT_EDGE_PX);

    document.body.style.paddingBottom = "0px";
    act((): void => {
      window.dispatchEvent(new Event(HOVER_BAR_VIEWPORT_CHANGE_EVENT));
    });

    await waitFor((): void => {
      expect(popover.style.top).toBe("636px");
      expect(popover.style.bottom).toBe("");
    });
  });

  it("limits an oversized menu to the viewport above the dock reserve", function scrollsAboveDockReserve(): void {
    document.body.style.paddingBottom = "112px";
    measuredMenuHeight = 900;
    render(createElement(AnchorWithPopover, { open: true, anchorTop: 400 }));
    const popover: HTMLElement = document.querySelector("[data-airo-toolbar-popover]")!;

    expect(popover.style.top).toBe("8px");
    expect(popover.style.maxHeight).toBe("640px");
    expect(popover.style.overflowY).toBe("auto");
  });

  it("clamps a menu whose anchor is inside the dock reserve", function clampsAnchorInsideDockReserve(): void {
    document.body.style.paddingBottom = "112px";
    measuredMenuHeight = 60;
    render(createElement(AnchorWithPopover, { open: true, anchorTop: 720 }));
    const popover: HTMLElement = document.querySelector("[data-airo-toolbar-popover]")!;

    expect(popover.style.top).toBe("588px");
    expect(popover.style.bottom).toBe("");
    expect(Number.parseFloat(popover.style.top) + measuredMenuHeight).toBe(768 - 112 - VIEWPORT_EDGE_PX);
  });

  it("renders nothing when closed", function closedRendersNothing() {
    render(createElement(AnchorWithPopover, { open: false }));
    expect(document.querySelector("[data-airo-toolbar-popover]")).toBeNull();
  });
});
