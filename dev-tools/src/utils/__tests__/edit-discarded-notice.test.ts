/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { shouldNotifyDroppedEdit, showEditDiscardedNotice } from "../text-editing-helpers";

describe("shouldNotifyDroppedEdit", () => {
  it("warns when the typed text diverged from the original", () => {
    expect(shouldNotifyDroppedEdit("my new footer copy", "Expert-guided treks")).toBe(true);
  });

  it("stays silent when nothing was typed (text unchanged)", () => {
    expect(shouldNotifyDroppedEdit("Expert-guided treks", "Expert-guided treks")).toBe(false);
  });

  it("ignores whitespace-only differences", () => {
    expect(shouldNotifyDroppedEdit("  Expert-guided treks  ", "Expert-guided treks")).toBe(false);
  });

  it("treats null as empty", () => {
    expect(shouldNotifyDroppedEdit(null, null)).toBe(false);
    expect(shouldNotifyDroppedEdit("typed", null)).toBe(true);
  });
});

describe("showEditDiscardedNotice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.replaceChildren();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders a single dismissible notice into the document", () => {
    showEditDiscardedNotice();
    const notice = document.getElementById("airo-edit-discarded-notice");
    expect(notice).not.toBeNull();
    expect(notice?.textContent).toMatch(/discarded/i);
    // Marked as dev-tools UI so it is not treated as editable page content.
    expect(notice?.getAttribute("data-dev-tools")).toBe("true");
  });

  it("exposes the notice to assistive technology as an atomic alert", () => {
    // The edited element is already detached, so the notice never receives
    // focus; without live-region semantics a screen reader stays silent about
    // the lost edit (AIROBUILD-7781 — Helmsman P2). role="alert" announces it
    // on insertion; aria-atomic reads the whole sentence.
    showEditDiscardedNotice();
    const notice = document.getElementById("airo-edit-discarded-notice");
    expect(notice?.getAttribute("role")).toBe("alert");
    expect(notice?.getAttribute("aria-atomic")).toBe("true");
  });

  it("replaces a prior notice instead of stacking", () => {
    showEditDiscardedNotice();
    showEditDiscardedNotice();
    expect(document.querySelectorAll("#airo-edit-discarded-notice")).toHaveLength(1);
  });

  it("auto-dismisses after its lifetime", () => {
    showEditDiscardedNotice();
    expect(document.getElementById("airo-edit-discarded-notice")).not.toBeNull();
    vi.advanceTimersByTime(4000 + 200);
    expect(document.getElementById("airo-edit-discarded-notice")).toBeNull();
  });
});
