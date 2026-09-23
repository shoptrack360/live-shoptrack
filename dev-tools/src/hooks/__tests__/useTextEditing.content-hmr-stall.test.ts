/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup } from "@testing-library/react";
import { renderEditingWith, clickOn, editAndBlur, dispatchAck } from "./textEditingTestHarness";

// ── Mocks (must be declared before importing the hook) ──

vi.mock("../../utils/postMessage", () => ({
  isOriginAllowed: () => true,
  safePostMessage: vi.fn(),
}));

const sendSpy = vi.fn();
const impressionSpy = vi.fn();
vi.mock("../../utils/eventBus", () => ({
  send: (...args: unknown[]) => sendSpy(...args),
  trackEventBus: { impression: (...args: unknown[]) => impressionSpy(...args), click: vi.fn() },
  TextEditErrorCode: {},
}));

vi.mock("../../utils/inline-edit-tracking", () => ({
  trackInlineEdit: vi.fn(),
}));

vi.mock("../../utils/translations", () => ({
  t: (_key: string, fallback: string) => fallback,
}));

vi.mock("../../utils/element-helpers", () => ({
  generatePreciseSelector: () => "p.test",
  extractDevContext: () => ({}),
}));

vi.mock("../../utils/element-detection", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/element-detection")>();
  return {
    ...actual,
    isDevToolsElement: () => false,
    isInsideNavSurface: () => false,
    resolveConformTarget: vi.fn(() => null),
  };
});

vi.mock("../../utils/content-edit-payload", () => ({
  buildContentUpdatePayload: () => ({}),
}));

vi.mock("react-dom/client", () => ({
  createRoot: () => ({ render: vi.fn(), unmount: vi.fn() }),
}));

vi.mock("../../components/InlineLexicalEditor", () => ({
  default: () => null,
}));

let commitIdCounter = 0;
vi.mock("../../utils/crypto-utils", () => ({
  generateUniqueId: vi.fn((): string => `commit-${++commitIdCounter}`),
}));

import { useTextEditing } from "../useTextEditing";

function renderEditing(): ReturnType<typeof renderEditingWith<ReturnType<typeof useTextEditing>>> {
  return renderEditingWith(() => useTextEditing(true, true));
}

describe("useTextEditing — logging a stalled content-HMR update", () => {
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    sendSpy.mockClear();
    impressionSpy.mockClear();
    commitIdCounter = 0;
    document.body.replaceChildren();
    // jsdom has no elementsFromPoint; the stack-scan fallback needs it callable.
    document.elementsFromPoint = vi.fn(() => []) as typeof document.elementsFromPoint;
    reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload },
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("logs a stall event when the settle window elapses with no observed DOM mutation, and still reveals the content", () => {
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");
    expect(impressionSpy).not.toHaveBeenCalled();

    // No DOM mutation ever happens on the observed subtree — HMR never lands.
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.stall", {
      contentKey: "home.ticker[0]",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it("logs a stall with an empty contentKey for a non-content-backed (AST-path) save", () => {
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-file", "true");
    element.textContent = "Hello";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Hello edited");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("TEXT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.stall", {
      contentKey: "",
      eventType: "TEXT_EDIT_SUCCEEDED",
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not mistake a <br>-segment's own unwrap teardown for its content landing early", async () => {
    const { handler } = renderEditing();

    const parent: HTMLParagraphElement = document.createElement("p");
    parent.setAttribute("data-dev-file", "true");
    const spanA: HTMLSpanElement = document.createElement("span");
    spanA.textContent = "Foo";
    const spanB: HTMLElement = document.createElement("em");
    spanB.textContent = "Bar";
    const br: HTMLBRElement = document.createElement("br");
    const tail: HTMLSpanElement = document.createElement("span");
    tail.textContent = "Tail";
    parent.appendChild(spanA);
    parent.appendChild(spanB);
    parent.appendChild(br);
    parent.appendChild(tail);
    document.body.appendChild(parent);

    // Clicking a multi-sibling run before the <br> wraps it in a [data-airo-segment] span.
    clickOn(handler, spanA);
    const segment: HTMLElement = parent.querySelector("[data-airo-segment]") as HTMLElement;
    editAndBlur(segment, "Baz");

    // Flush the segment-unwrap MutationObserver microtask before the ack arrives.
    await act(async () => {
      await Promise.resolve();
    });

    dispatchAck("TEXT_EDIT_SUCCEEDED", "commit-1");
    expect(impressionSpy).not.toHaveBeenCalled();

    // No real DOM mutation ever happens afterward — HMR never lands for this save.
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.stall", {
      contentKey: "",
      eventType: "TEXT_EDIT_SUCCEEDED",
    });
  });

  it("does not log a stall when the real DOM update lands before the settle window elapses", async () => {
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    // MutationObserver delivers via a microtask; flush one before advancing fake timers.
    act(() => {
      element.textContent = "Flash Sale";
    });
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("logs nothing when the real DOM update lands before the save ack even arrives", async () => {
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    act(() => {
      element.textContent = "Flash Sale";
    });
    await act(async () => {
      await Promise.resolve();
    });

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(impressionSpy).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not mistake a sibling save's own mutation for this save's content landing early", async () => {
    const { handler } = renderEditing();

    const elA: HTMLParagraphElement = document.createElement("p");
    elA.setAttribute("data-dev-content-key", "a");
    elA.textContent = "A1";
    document.body.appendChild(elA);

    const elB: HTMLParagraphElement = document.createElement("p");
    elB.setAttribute("data-dev-content-key", "b");
    elB.textContent = "B1";
    document.body.appendChild(elB);

    clickOn(handler, elA);
    editAndBlur(elA, "A2");
    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      vi.advanceTimersByTime(50);
    });
    clickOn(handler, elB);
    editAndBlur(elB, "B2");

    act(() => {
      elA.textContent = "A2";
    });
    await act(async () => {
      await Promise.resolve();
    });

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-2");

    act(() => {
      vi.advanceTimersByTime(4200);
    });

    const bEvents: unknown[][] = impressionSpy.mock.calls.filter(([, props]) => (props as { contentKey?: string })?.contentKey === "b");
    expect(bEvents.map(([eid]) => eid)).toEqual(["devtools.content_hmr.stall", "devtools.content_hmr.never_recovered"]);
  });

  it("does not cancel stall telemetry for an unrelated mutation before the settle window elapses", async () => {
    const { handler } = renderEditing();

    const elA: HTMLParagraphElement = document.createElement("p");
    elA.setAttribute("data-dev-content-key", "a");
    elA.textContent = "A1";
    document.body.appendChild(elA);

    const elB: HTMLParagraphElement = document.createElement("p");
    elB.setAttribute("data-dev-content-key", "b");
    elB.textContent = "B1";
    document.body.appendChild(elB);

    clickOn(handler, elA);
    editAndBlur(elA, "A2");
    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      elB.textContent = "B2";
    });
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledTimes(1);
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.stall", {
      contentKey: "a",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
  });

  it("logs recovered when the expected text lands within the recovery window after a stall", async () => {
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    // Settle window elapses with no mutation — logs stall and starts the recovery watch.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.stall", {
      contentKey: "home.ticker[0]",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
    impressionSpy.mockClear();

    // HMR lands late, but still within the recovery window.
    act(() => {
      element.textContent = "Flash Sale";
    });
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledTimes(1);
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.recovered", {
      contentKey: "home.ticker[0]",
      eventType: "CONTENT_EDIT_SUCCEEDED",
      delayMs: expect.any(Number),
    });
  });

  it("does not report recovered from a sibling's mutation during the recovery window", async () => {
    const { handler } = renderEditing();

    const elA: HTMLParagraphElement = document.createElement("p");
    elA.setAttribute("data-dev-content-key", "a");
    elA.textContent = "A1";
    document.body.appendChild(elA);

    const elB: HTMLParagraphElement = document.createElement("p");
    elB.setAttribute("data-dev-content-key", "b");
    elB.textContent = "B1";
    document.body.appendChild(elB);

    clickOn(handler, elA);
    editAndBlur(elA, "A2");
    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    impressionSpy.mockClear();

    act(() => {
      elB.textContent = "B2";
    });
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledTimes(1);
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.never_recovered", {
      contentKey: "a",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
  });

  it("logs never_recovered when the expected text never lands within the recovery window", () => {
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    impressionSpy.mockClear();

    // Recovery window elapses with no matching mutation — content-HMR truly never landed.
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledTimes(1);
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.never_recovered", {
      contentKey: "home.ticker[0]",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
  });

  it("swallows a telemetry throw on stall and still arms the recovery watch", () => {
    impressionSpy.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    // The stall impression throws — must not stop the recovery watch from arming.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    impressionSpy.mockClear();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledTimes(1);
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.never_recovered", {
      contentKey: "home.ticker[0]",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
  });

  it("does not log a spurious recovered from its own save indicator landing in the observed subtree", async () => {
    const { handler, result } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element); // el.parentElement === the save indicator's target

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.stall", {
      contentKey: "home.ticker[0]",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
    impressionSpy.mockClear();

    // Flush the MutationObserver microtask for the indicator's own append.
    await act(async () => {
      await Promise.resolve();
    });
    expect(impressionSpy).not.toHaveBeenCalled();

    // No real content-HMR mutation ever lands — the recovery window elapses.
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(impressionSpy).toHaveBeenCalledTimes(1);
    expect(impressionSpy).toHaveBeenCalledWith("devtools.content_hmr.never_recovered", {
      contentKey: "home.ticker[0]",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
  });

  it("does not log stall or never_recovered after the hook unmounts, even though timers still fire", () => {
    const { handler, result, unmount } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    expect(result.current.saveStatus).toBe("saving");

    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      unmount();
    });

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(impressionSpy).not.toHaveBeenCalled();
  });

  it("reveals a still-pending save immediately on unmount instead of leaving it stuck", () => {
    const { handler, unmount } = renderEditing();

    const element: HTMLParagraphElement = document.createElement("p");
    element.setAttribute("data-dev-content-key", "home.ticker[0]");
    element.textContent = "Free Shipping";
    document.body.appendChild(element);

    clickOn(handler, element);
    editAndBlur(element, "Flash Sale");
    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      unmount();
    });

    expect(document.getElementById("edit-mode-save-indicator")?.textContent).toBe("Saved");

    impressionSpy.mockClear();
    act(() => {
      vi.advanceTimersByTime(4200);
    });
    expect(impressionSpy).not.toHaveBeenCalled();
  });

  it("permits telemetry only for the most recent of several rapid saves, even after every earlier save's own timers fire", () => {
    const { handler } = renderEditing();

    const elA: HTMLParagraphElement = document.createElement("p");
    elA.setAttribute("data-dev-content-key", "a");
    elA.textContent = "A1";
    document.body.appendChild(elA);

    const elB: HTMLParagraphElement = document.createElement("p");
    elB.setAttribute("data-dev-content-key", "b");
    elB.textContent = "B1";
    document.body.appendChild(elB);

    const elC: HTMLParagraphElement = document.createElement("p");
    elC.setAttribute("data-dev-content-key", "c");
    elC.textContent = "C1";
    document.body.appendChild(elC);

    // A saves and acks first.
    clickOn(handler, elA);
    editAndBlur(elA, "A2");
    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-1");

    act(() => {
      vi.advanceTimersByTime(50);
    });
    clickOn(handler, elB);
    editAndBlur(elB, "B2");
    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-2");

    act(() => {
      vi.advanceTimersByTime(50);
    });
    clickOn(handler, elC);
    editAndBlur(elC, "C2");
    dispatchAck("CONTENT_EDIT_SUCCEEDED", "commit-3");

    act(() => {
      vi.advanceTimersByTime(4200);
    });

    expect(impressionSpy).toHaveBeenCalledTimes(2);
    expect(impressionSpy).toHaveBeenNthCalledWith(1, "devtools.content_hmr.stall", {
      contentKey: "c",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
    expect(impressionSpy).toHaveBeenNthCalledWith(2, "devtools.content_hmr.never_recovered", {
      contentKey: "c",
      eventType: "CONTENT_EDIT_SUCCEEDED",
    });
  });
});
