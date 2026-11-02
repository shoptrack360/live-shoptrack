/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, fireEvent, cleanup, screen } from "@testing-library/react";
import { createElement } from "react";
import { Bold } from "lucide-react";

import { HoverBar, HoverBarButton } from "../HoverBar";

describe("HoverBarButton", function hoverBarButtonTests() {
  beforeEach(function setup() {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", class ResizeObserver {
      observe = vi.fn();
      disconnect = vi.fn();
    });
  });

  afterEach(function teardown() {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  for (const focusVisible of [false, true]) {
    it(`shows the solid focus outline only for keyboard focus (focus-visible=${focusVisible})`, () => {
      render(createElement(HoverBar, {
        appearance: "solid",
        style: {},
        children: createElement(HoverBarButton, {
          onClick: vi.fn(),
          title: "Back to Ask Airo",
          icon: createElement(Bold),
        }),
      }));
      const button: HTMLButtonElement = document.querySelector("button")!;
      vi.spyOn(button, "matches").mockReturnValue(focusVisible);
      fireEvent.focus(button);
      expect(button.style.outline).toBe(focusVisible ? "2px solid #1a1a1a" : "2px solid transparent");
      fireEvent.blur(button);
      expect(button.style.outline).toBe("2px solid transparent");
    });
  }

  it("does not set a native title on the trigger button", function noNativeTitle() {
    render(
      createElement(HoverBarButton, {
        onClick: vi.fn(),
        title: "Text color",
        icon: createElement(Bold, { width: 15, height: 15 }),
      }),
    );

    const button = document.querySelector("button");
    expect(button).not.toBeNull();
    expect(button).not.toHaveAttribute("title");
  });

  it("exposes the label via aria-label for icon-only buttons", function ariaLabel() {
    render(
      createElement(HoverBarButton, {
        onClick: vi.fn(),
        title: "Toggle bold",
        icon: createElement(Bold, { width: 15, height: 15 }),
      }),
    );

    expect(document.querySelector("button")).toHaveAttribute("aria-label", "Toggle bold");
  });

  it("omits aria-pressed when pressed is not provided", function noAriaPressed() {
    render(
      createElement(HoverBarButton, {
        onClick: vi.fn(),
        title: "Move left",
        icon: createElement(Bold, { width: 15, height: 15 }),
        active: true,
      }),
    );

    expect(document.querySelector("button")).not.toHaveAttribute("aria-pressed");
  });

  it("sets aria-pressed true when pressed is true", function ariaPressedTrue() {
    render(
      createElement(HoverBarButton, {
        onClick: vi.fn(),
        title: "Show full image",
        icon: createElement(Bold, { width: 15, height: 15 }),
        pressed: true,
      }),
    );

    expect(document.querySelector("button")).toHaveAttribute("aria-pressed", "true");
  });

  it("sets aria-pressed false when pressed is false", function ariaPressedFalse() {
    render(
      createElement(HoverBarButton, {
        onClick: vi.fn(),
        title: "Show full image",
        icon: createElement(Bold, { width: 15, height: 15 }),
        pressed: false,
      }),
    );

    expect(document.querySelector("button")).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the custom tooltip bubble on hover without a native title", async function customTooltipOnly() {
    render(
      createElement(HoverBarButton, {
        onClick: vi.fn(),
        title: "Text color",
        icon: createElement(Bold, { width: 15, height: 15 }),
      }),
    );

    fireEvent.mouseMove(document.querySelector(".airo-tooltip-root")!);
    await act(async () => {
      vi.runAllTimers();
      await Promise.resolve();
    });

    const bubble = document.body.querySelector(".airo-tooltip-bubble");
    expect(bubble).not.toBeNull();
    expect(bubble?.textContent).toContain("Text color");
    expect(document.querySelector("button")).not.toHaveAttribute("title");
  });

  it("uses a flat white capsule for the text toolbar", function solidAppearance() {
    render(
      createElement(HoverBar, {
        appearance: "solid",
        ariaLabel: "Text properties",
        style: {},
        children: createElement(HoverBarButton, {
          onClick: vi.fn(),
          title: "Bold",
          icon: createElement(Bold, { width: 15, height: 15 }),
        }),
      }),
    );

    const bar = document.querySelector(".edit-mode-hover-bar") as HTMLElement;
    expect(screen.getByRole("group", { name: "Text properties" })).toBe(bar);
    expect(screen.queryByRole("toolbar")).toBeNull();
    const shell = bar.parentElement as HTMLElement;
    const button = document.querySelector("button") as HTMLElement;
    const icon = button.querySelector("svg");
    expect(bar.getAttribute("data-appearance")).toBe("solid");
    expect(bar.style.background).toBe("rgb(255, 255, 255)");
    expect(bar.style.borderRadius).toBe("16px");
    expect(bar.style.padding).toBe("6px");
    expect(bar.style.overflowX).toBe("auto");
    expect(shell.style.maxWidth).toBe("90%");
    expect(shell.style.borderRadius).toBe("16px");
    expect(button.style.boxShadow).toBe("none");
    expect(button.style.background).toBe("transparent");
    expect(button.style.padding).toBe("8px");
    expect(button.style.borderRadius).toBe("8px");
    expect(button.style.flexShrink).toBe("0");
    expect(icon?.getAttribute("width")).toBe("20");
    expect(icon?.getAttribute("height")).toBe("20");
  });

  it("shows a right-edge fade while the solid bar can scroll further", function rightFadeWhenOverflow() {
    render(
      createElement(HoverBar, {
        appearance: "solid",
        style: {},
        children: createElement(HoverBarButton, {
          onClick: vi.fn(),
          title: "Ask Airo",
          label: "Ask Airo",
          icon: createElement(Bold, { width: 15, height: 15 }),
        }),
      }),
    );

    const bar = document.querySelector(".edit-mode-hover-bar") as HTMLElement;
    Object.defineProperty(bar, "scrollWidth", { configurable: true, get: () => 400 });
    Object.defineProperty(bar, "clientWidth", { configurable: true, get: () => 200 });
    Object.defineProperty(bar, "scrollLeft", { configurable: true, get: () => 0 });
    fireEvent.scroll(bar);

    expect(document.querySelector("[data-testid=\"hover-bar-right-fade\"]")).not.toBeNull();
    expect(document.querySelector("[data-testid=\"hover-bar-left-fade\"]")).toBeNull();
  });

  it("shows a left-edge fade once scrolled away from the start", function leftFadeWhenScrolled() {
    let scrollLeft = 0;
    render(
      createElement(HoverBar, {
        appearance: "solid",
        style: {},
        children: createElement(HoverBarButton, {
          onClick: vi.fn(),
          title: "Ask Airo",
          label: "Ask Airo",
          icon: createElement(Bold, { width: 15, height: 15 }),
        }),
      }),
    );

    const bar = document.querySelector(".edit-mode-hover-bar") as HTMLElement;
    Object.defineProperty(bar, "scrollWidth", { configurable: true, get: () => 400 });
    Object.defineProperty(bar, "clientWidth", { configurable: true, get: () => 200 });
    Object.defineProperty(bar, "scrollLeft", { configurable: true, get: () => scrollLeft });

    fireEvent.scroll(bar);
    expect(document.querySelector("[data-testid=\"hover-bar-left-fade\"]")).toBeNull();

    scrollLeft = 80;
    fireEvent.scroll(bar);
    expect(document.querySelector("[data-testid=\"hover-bar-left-fade\"]")).not.toBeNull();
    expect(document.querySelector("[data-testid=\"hover-bar-right-fade\"]")).not.toBeNull();
  });

  it("hides the right-edge fade once scrolled to the end", function hideFadeAtScrollEnd() {
    let scrollLeft = 0;
    render(
      createElement(HoverBar, {
        appearance: "solid",
        style: {},
        children: createElement(HoverBarButton, {
          onClick: vi.fn(),
          title: "Ask Airo",
          label: "Ask Airo",
          icon: createElement(Bold, { width: 15, height: 15 }),
        }),
      }),
    );

    const bar = document.querySelector(".edit-mode-hover-bar") as HTMLElement;
    Object.defineProperty(bar, "scrollWidth", { configurable: true, get: () => 400 });
    Object.defineProperty(bar, "clientWidth", { configurable: true, get: () => 200 });
    Object.defineProperty(bar, "scrollLeft", { configurable: true, get: () => scrollLeft });

    fireEvent.scroll(bar);
    expect(document.querySelector("[data-testid=\"hover-bar-right-fade\"]")).not.toBeNull();

    scrollLeft = 200;
    fireEvent.scroll(bar);
    expect(document.querySelector("[data-testid=\"hover-bar-right-fade\"]")).toBeNull();
    expect(document.querySelector("[data-testid=\"hover-bar-left-fade\"]")).not.toBeNull();
  });

  it("sizes labeled solid buttons like canvas-dock Button sm", function solidLabeledButton() {
    render(
      createElement(HoverBar, {
        appearance: "solid",
        style: {},
        children: createElement(HoverBarButton, {
          onClick: vi.fn(),
          title: "Ask Airo",
          label: "Ask Airo",
          icon: createElement(Bold, { width: 15, height: 15 }),
        }),
      }),
    );

    const button = document.querySelector("button") as HTMLElement;
    expect(button.style.padding).toBe("8px 12px");
    expect(button.style.fontSize).toBe("14px");
    expect(button.style.fontWeight).toBe("500");
    expect(button.querySelector("svg")?.getAttribute("width")).toBe("20");
  });

  it("keeps the larger glass icon size outside the text toolbar", function glassKeepsCallerIconSize() {
    render(
      createElement(HoverBarButton, {
        onClick: vi.fn(),
        title: "Replace",
        icon: createElement(Bold, { width: 15, height: 15 }),
      }),
    );

    const icon = document.querySelector("svg");
    expect(icon?.getAttribute("width")).toBe("15");
    expect(icon?.getAttribute("height")).toBe("15");
  });
});
