/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { waitForElement } from "../text-editing-helpers";

describe("waitForElement", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves immediately when the element already exists", () => {
    const p = document.createElement("p");
    p.id = "target";
    document.body.appendChild(p);

    const onFound = vi.fn<(el: HTMLElement) => void>();
    const onTimeout = vi.fn<() => void>();
    waitForElement("#target", onFound, 5000, onTimeout);

    expect(onFound).toHaveBeenCalledExactlyOnceWith(p);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("calls onTimeout when the element never appears", () => {
    const onFound = vi.fn<(el: HTMLElement) => void>();
    const onTimeout = vi.fn<() => void>();
    waitForElement("#missing", onFound, 5000, onTimeout);

    vi.advanceTimersByTime(5000);
    expect(onFound).not.toHaveBeenCalled();
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it("does not fire onTimeout after being cancelled", () => {
    const onFound = vi.fn<(el: HTMLElement) => void>();
    const onTimeout = vi.fn<() => void>();
    const cancel = waitForElement("#missing", onFound, 5000, onTimeout);

    cancel();
    vi.advanceTimersByTime(5000);
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
