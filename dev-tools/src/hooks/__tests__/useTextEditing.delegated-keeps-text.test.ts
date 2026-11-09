/**
 * @vitest-environment jsdom
 *
 * AIROBUILD-8154 PR-2: once the Builder reports TEXT_EDIT_DELEGATED, the canvas keeps the
 * customer's text until the Develop turn's result arrives; it never reverts on a timer, says what
 * is happening, and on failure keeps the text and offers a retry. Real hook, fake timers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup } from "@testing-library/react";
import { renderEditingWith, clickOn, editAndBlur } from "./textEditingTestHarness";

vi.mock("../../utils/postMessage", () => ({
  isOriginAllowed: () => true,
  safePostMessage: vi.fn(),
}));

const sendSpy = vi.fn();
vi.mock("../../utils/eventBus", () => ({
  send: (...args: unknown[]) => sendSpy(...args),
  trackEventBus: { impression: vi.fn(), click: vi.fn() },
  TextEditErrorCode: {},
}));
vi.mock("../../utils/inline-edit-tracking", () => ({ trackInlineEdit: vi.fn(), trackNonEditableTextAttempt: vi.fn() }));
vi.mock("../../utils/translations", () => ({ t: (_key: string, fallback: string) => fallback }));
vi.mock("../../utils/element-helpers", () => ({
  generatePreciseSelector: () => "p.test",
  extractDevContext: () => ({ fileName: "src/pages/index.tsx", componentName: "Hero", lineNumber: 10 }),
}));
vi.mock("../../utils/element-detection", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/element-detection")>();
  return { ...actual, isDevToolsElement: () => false, isInsideNavSurface: () => false, resolveConformTarget: vi.fn(() => null) };
});
vi.mock("../../utils/content-edit-payload", () => ({ buildContentUpdatePayload: () => ({}) }));
vi.mock("react-dom/client", () => ({ createRoot: () => ({ render: vi.fn(), unmount: vi.fn() }) }));
vi.mock("../../components/InlineLexicalEditor", () => ({ default: () => null }));
let commitIdCounter = 0;
vi.mock("../../utils/crypto-utils", () => ({ generateUniqueId: vi.fn((): string => `commit-${++commitIdCounter}`) }));

import { useTextEditing } from "../useTextEditing";

function renderEditing(): ReturnType<typeof renderEditingWith<ReturnType<typeof useTextEditing>>> {
  return renderEditingWith(() => useTextEditing(true, true));
}

function post(data: Record<string, unknown>): void {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data, origin: window.location.origin }));
  });
}

/** What the customer sees for `element`: the optimistic overlay when one is up, else the element itself. */
function visibleText(): string {
  const overlay: HTMLElement | null = document.querySelector("[data-airo-overlay]");
  return (overlay ?? document.querySelector("p")!).textContent ?? "";
}

function indicator(): HTMLElement | null {
  return document.getElementById("edit-mode-save-indicator");
}

describe("useTextEditing — a delegated Develop turn keeps the customer's text on the canvas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    commitIdCounter = 0;
    document.body.replaceChildren();
    document.elementsFromPoint = vi.fn(() => []) as typeof document.elementsFromPoint;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function commitEdit(): { element: HTMLParagraphElement; result: { current: ReturnType<typeof useTextEditing> } } {
    const { handler, result } = renderEditing();
    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-file", "true"); // a JSX literal (AST path), not a content-keyed field
    element.textContent = "Hello";
    document.body.appendChild(element);
    clickOn(handler, element);
    editAndBlur(element, "World");
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "TEXT_UPDATED", data: expect.objectContaining({ newText: "World" }) }));
    expect(result.current.saveStatus).toBe("saving");
    return { element, result };
  }

  it("says Airo is applying the edit and keeps the text past the old 30 s and 120 s reverts", () => {
    const { result } = commitEdit();
    post({ type: "TEXT_EDIT_DELEGATED", fallbackTurnId: "turn-1" });

    expect(indicator()?.textContent).toContain("Airo is applying your edit");
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(visibleText()).toBe("World");
    act(() => { vi.advanceTimersByTime(90_000); });
    expect(visibleText()).toBe("World");
    expect(result.current.saveStatus).toBe("saving");
  });

  it("lands the edit on TEXT_EDIT_SUCCEEDED as before", () => {
    const { result } = commitEdit();
    post({ type: "TEXT_EDIT_DELEGATED" });
    post({ type: "TEXT_EDIT_SUCCEEDED" });
    expect(result.current.saveStatus).toBe("saved");
  });

  it("on TEXT_EDIT_FAILED after delegation keeps the text, shows the failure and offers a retry that re-sends the same save", () => {
    const { result } = commitEdit();
    post({ type: "TEXT_EDIT_DELEGATED" });
    sendSpy.mockClear();
    post({ type: "TEXT_EDIT_FAILED" });

    expect(visibleText()).toBe("World");
    expect(result.current.saveStatus).toBe("idle");
    const failed: HTMLElement | null = indicator();
    expect(failed?.textContent).toContain("Airo couldn't apply this edit");
    expect(failed?.getAttribute("role")).toBe("button");
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(indicator()).toBe(failed); // persistent: an indicator that offers an action does not auto-dismiss

    act(() => { failed!.click(); });
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "TEXT_UPDATED", data: expect.objectContaining({ oldText: "Hello", newText: "World" }) }));
    expect(result.current.saveStatus).toBe("saving");
    expect(visibleText()).toBe("World");
  });

  // A retry after a settled delegated failure stays a delegated save: while the first Develop turn
  // still runs the server answers `skipped` (a 422 without `delegated`) and the Builder posts a plain
  // TEXT_EDIT_FAILED — that must re-settle with the text kept, not revert it (the reported symptom on
  // the retry path).
  it("a retry that fails without delegation keeps the text and re-offers the button", () => {
    const { result } = commitEdit();
    post({ type: "TEXT_EDIT_DELEGATED", fallbackTurnId: "turn-1" });
    post({ type: "TEXT_EDIT_FAILED", fallbackTurnId: "turn-1" });
    act(() => { indicator()!.click(); });
    expect(result.current.saveStatus).toBe("saving");

    post({ type: "TEXT_EDIT_FAILED", code: "NO_ELEMENT_FOUND" }); // server: skipped (first turn still streaming)

    expect(visibleText()).toBe("World");
    expect(document.querySelector("[data-airo-overlay]")).not.toBeNull();
    expect(result.current.saveStatus).toBe("idle");
    const failed: HTMLElement | null = indicator();
    expect(failed?.textContent).toContain("Airo couldn't apply this edit");
    expect(failed?.getAttribute("role")).toBe("button");

    // ... and the button still works a second time, with the same payload.
    sendSpy.mockClear();
    act(() => { failed!.click(); });
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "TEXT_UPDATED", data: expect.objectContaining({ oldText: "Hello", newText: "World" }) }));
  });

  it("a retry that gets no answer within the 30 s pre-answer window keeps the text and the button", () => {
    const { result } = commitEdit();
    post({ type: "TEXT_EDIT_DELEGATED", fallbackTurnId: "turn-1" });
    post({ type: "TEXT_EDIT_FAILED", fallbackTurnId: "turn-1" });
    act(() => { indicator()!.click(); });
    act(() => { vi.advanceTimersByTime(30_000); });

    expect(visibleText()).toBe("World");
    expect(result.current.saveStatus).toBe("idle");
    expect(indicator()?.textContent).toContain("Airo couldn't apply this edit");
    expect(indicator()?.getAttribute("role")).toBe("button");
  });

  it("still reverts a first attempt that gets no answer within 30 s and was never delegated", () => {
    const { element, result } = commitEdit();
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(element.textContent).toBe("Hello");
    expect(document.querySelector("[data-airo-overlay]")).toBeNull();
    expect(result.current.saveStatus).toBe("idle");
    expect(indicator()?.getAttribute("role")).toBeNull();
  });

  it("marks the save failed, without reverting, when no result ever arrives", () => {
    const { result } = commitEdit();
    post({ type: "TEXT_EDIT_DELEGATED" });
    act(() => { vi.advanceTimersByTime(150_000); });

    expect(visibleText()).toBe("World");
    expect(result.current.saveStatus).toBe("idle");
    expect(indicator()?.textContent).toContain("Airo couldn't apply this edit");
  });

  // The Builder never reports on a delegated turn again after its 120 s timeout, so a TEXT_EDIT_SUCCEEDED
  // that arrives once the save is settled can only be unrelated; it must not touch the kept text or the
  // button (Codex B7). A settled failure is cleared only by the retry button, a new edit or a reload.
  it("a TEXT_EDIT_SUCCEEDED with no pending save changes nothing, whatever id it carries", () => {
    const { result } = commitEdit();
    post({ type: "TEXT_EDIT_DELEGATED", fallbackTurnId: "turn-1" });
    post({ type: "TEXT_EDIT_FAILED", fallbackTurnId: "turn-1" });
    const failed: HTMLElement | null = indicator();

    post({ type: "TEXT_EDIT_SUCCEEDED", fallbackTurnId: "turn-1" }); // same id — the Builder cannot send this after its timeout
    post({ type: "TEXT_EDIT_SUCCEEDED", fallbackTurnId: "turn-2" });
    post({ type: "TEXT_EDIT_SUCCEEDED" });

    expect(indicator()).toBe(failed);
    expect(failed?.textContent).toContain("Airo couldn't apply this edit");
    expect(result.current.saveStatus).toBe("idle");
    expect(visibleText()).toBe("World");
    expect(document.querySelector("[data-airo-overlay]")).not.toBeNull();
  });

  async function failDelegatedSegmentEdit(): Promise<{ parent: HTMLParagraphElement; handler: (e: MouseEvent) => void }> {
    const { handler } = renderEditing();
    const parent: HTMLParagraphElement = document.createElement("p");
    parent.setAttribute("data-dev-file", "true");
    const head: HTMLSpanElement = document.createElement("span");
    head.textContent = "Foo";
    const emphasis: HTMLElement = document.createElement("em");
    emphasis.textContent = "Bar";
    const tail: HTMLSpanElement = document.createElement("span");
    tail.textContent = "Tail";
    parent.append(head, emphasis, document.createElement("br"), tail);
    document.body.appendChild(parent);

    clickOn(handler, head);
    editAndBlur(parent.querySelector("[data-airo-segment]") as HTMLElement, "Baz");
    await act(async () => { await Promise.resolve(); });
    post({ type: "TEXT_EDIT_DELEGATED", fallbackTurnId: "turn-1" });
    post({ type: "TEXT_EDIT_FAILED", fallbackTurnId: "turn-1" });
    return { parent, handler };
  }

  it("a delegated <br>-segment edit that fails offers a retry that re-sends the same save", async () => {
    await failDelegatedSegmentEdit();
    const failed: HTMLElement | null = indicator();
    expect(failed?.getAttribute("role")).toBe("button");

    sendSpy.mockClear();
    act(() => { failed!.click(); });
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "TEXT_UPDATED", data: expect.objectContaining({ newText: expect.stringContaining("Baz") }) }));
  });

  it("an edit on another element after a failed delegated segment edit leaves the segment's paragraph visible", async () => {
    const { parent, handler } = await failDelegatedSegmentEdit();
    expect(parent.style.visibility).toBe("hidden");

    const other: HTMLParagraphElement = document.createElement("p");
    other.setAttribute("data-dev-file", "true");
    other.textContent = "Other";
    document.body.appendChild(other);
    clickOn(handler, other);
    editAndBlur(other, "Changed");

    expect(parent.style.visibility).toBe("");
  });

  it("still reverts a deterministic failure that was never delegated", () => {
    const { element, result } = commitEdit();
    post({ type: "TEXT_EDIT_FAILED" });
    expect(element.textContent).toBe("Hello");
    expect(document.querySelector("[data-airo-overlay]")).toBeNull();
    expect(result.current.saveStatus).toBe("idle");
  });
});
