/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import type { RenderHookResult } from "@testing-library/react";

// ── Mocks (must be declared before importing the hook) ──

vi.mock("../../utils/postMessage", () => ({
  isOriginAllowed: () => true,
  safePostMessage: vi.fn(),
}));

const sendSpy = vi.fn();
vi.mock("../../utils/eventBus", () => ({
  send: (...args: unknown[]) => sendSpy(...args),
  TextEditErrorCode: {},
}));

vi.mock("../../utils/inline-edit-tracking", () => ({ trackInlineEdit: vi.fn() }));
vi.mock("../../utils/translations", () => ({ t: (_k: string, f: string) => f }));
vi.mock("../../utils/element-helpers", () => ({
  generatePreciseSelector: () => "p.body",
  extractDevContext: () => ({ devId: "dev-1", fileName: "Page.tsx", componentName: "Page", lineNumber: 1 }),
  getElementClassName: () => "body",
}));
vi.mock("../../utils/content-edit-payload", () => ({ buildContentUpdatePayload: () => ({}) }));

vi.mock("../../utils/text-editing-helpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/text-editing-helpers")>();
  return { ...actual, findEditableContainer: (el: HTMLElement) => el, findBrSegment: () => null };
});

vi.mock("../../utils/element-detection", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/element-detection")>();
  return { ...actual, isDevToolsElement: () => false, isInsideNavSurface: () => false, resolveContentKey: () => null };
});

// Capture the per-session callbacks the hook wires into the editor so the test can replay
// them later as if an outgoing (deferred-unmount) editor instance fired them.
type EditorCallbacks = { onCommit: (t: string, h: string | null) => void; onCancel: () => void };
const capturedSessions: EditorCallbacks[] = [];
vi.mock("../../components/InlineLexicalEditor", () => ({
  default: (props: EditorCallbacks) => {
    capturedSessions.push({ onCommit: props.onCommit, onCancel: props.onCancel });
    return null;
  },
}));

const unmountSpy = vi.fn();
vi.mock("react-dom/client", () => ({
  createRoot: () => ({
    render: (el: { type: (p: unknown) => unknown; props: unknown }) => el.type(el.props),
    unmount: unmountSpy,
  }),
}));

import { useTextEditing } from "../useTextEditing";

type HookResult = ReturnType<typeof useTextEditing>;

function renderHookWithClickHandler(): { result: RenderHookResult<HookResult, unknown>["result"]; click: (el: HTMLElement) => void } {
  const captured: Array<(e: MouseEvent) => void> = [];
  const origAdd = document.addEventListener.bind(document);
  const addSpy = vi.spyOn(document, "addEventListener").mockImplementation(
    (...args: Parameters<typeof document.addEventListener>): void => {
      const [type, listener, options] = args;
      if (type === "click") captured.push(listener as (e: MouseEvent) => void);
      origAdd(type, listener, options);
    },
  );
  const { result } = renderHook(() => useTextEditing(true, true));
  addSpy.mockRestore();
  expect(captured.length).toBeGreaterThan(0);
  const handler = captured[captured.length - 1];
  const click = (el: HTMLElement): void => {
    act(() => {
      handler({ isTrusted: true, target: el, clientX: 5, clientY: 5, preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as MouseEvent);
    });
  };
  return { result, click };
}

function makeParagraph(text: string): HTMLElement {
  const el = document.createElement("p");
  el.textContent = text;
  el.setAttribute("data-dev-file", "Page.tsx");
  document.body.appendChild(el);
  return el;
}

const sentTypes = (): string[] => sendSpy.mock.calls.map((c) => (c[0] as { type: string }).type);

describe("useTextEditing — callbacks from a replaced editor session are ignored", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_ENABLE_LEXICAL_EDITOR", "true");
    sendSpy.mockClear();
    unmountSpy.mockClear();
    capturedSessions.length = 0;
    document.body.replaceChildren();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
    document.body.innerHTML = "";
  });

  it("a late onCancel from the previous session does not tear down the replacement session", () => {
    const { result, click } = renderHookWithClickHandler();
    const a = makeParagraph("first");
    const b = makeParagraph("second");

    // Session A opens, then is cancelled (e.g. outside mousedown / empty-text delete cancel).
    click(a);
    expect(capturedSessions).toHaveLength(1);
    const sessionA = capturedSessions[0];
    expect(result.current.editingElement).toBe(a);
    act(() => sessionA.onCancel());
    expect(result.current.editingElement).toBeNull();

    // Session B opens on a different element.
    click(b);
    expect(capturedSessions).toHaveLength(2);
    expect(result.current.editingElement).toBe(b);
    const unmountsAfterBOpened: number = unmountSpy.mock.calls.length;

    // Editor A's deferred-unmount listener fires its onCancel late — it must be a no-op.
    act(() => sessionA.onCancel());

    expect(result.current.editingElement).toBe(b);
    expect(unmountSpy.mock.calls.length).toBe(unmountsAfterBOpened);
    expect(document.getElementById("__airo-lexical-editor")).not.toBeNull();
    expect(b.style.visibility).toBe("hidden");
  });

  it("a late onCommit from the previous session neither saves nor closes the replacement session", () => {
    const { result, click } = renderHookWithClickHandler();
    const a = makeParagraph("first");
    const b = makeParagraph("second");

    click(a);
    const sessionA = capturedSessions[0];
    act(() => sessionA.onCancel());
    click(b);
    expect(result.current.editingElement).toBe(b);
    sendSpy.mockClear();

    act(() => sessionA.onCommit("stale text from A", null));

    expect(sentTypes()).not.toContain("TEXT_UPDATED");
    expect(sentTypes()).not.toContain("CONTENT_UPDATED");
    expect(result.current.editingElement).toBe(b);
    expect(result.current.saveStatus).not.toBe("saving");
  });

  it("a second edit after a failed delegated save leaves the first element visible", () => {
    const { click } = renderHookWithClickHandler();
    const a = makeParagraph("first");
    const b = makeParagraph("second");
    const post = (data: Record<string, unknown>): void => {
      act(() => { window.dispatchEvent(new MessageEvent("message", { data, origin: window.location.origin })); });
    };

    click(a);
    act(() => capturedSessions[0].onCommit("first edited", null));
    post({ type: "TEXT_EDIT_DELEGATED", fallbackTurnId: "turn-1" });
    post({ type: "TEXT_EDIT_FAILED", fallbackTurnId: "turn-1" });
    expect(a.style.visibility).toBe("hidden");

    click(b);
    act(() => capturedSessions[1].onCommit("second edited", null));

    expect(a.style.visibility).toBe("");
  });

  it("the current session's own onCommit still saves", () => {
    const { result, click } = renderHookWithClickHandler();
    const a = makeParagraph("first");
    const b = makeParagraph("second");

    click(a);
    act(() => capturedSessions[0].onCancel());
    click(b);
    const sessionB = capturedSessions[1];

    act(() => sessionB.onCommit("second edited", null));

    expect(sentTypes()).toContain("TEXT_UPDATED");
    expect(result.current.saveStatus).toBe("saving");
  });
});
