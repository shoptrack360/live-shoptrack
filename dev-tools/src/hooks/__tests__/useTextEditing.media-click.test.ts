/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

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

const { trackNonEditableTextAttempt }: { trackNonEditableTextAttempt: ReturnType<typeof vi.fn> } = vi.hoisted(
  (): { trackNonEditableTextAttempt: ReturnType<typeof vi.fn> } => ({ trackNonEditableTextAttempt: vi.fn() }),
);
const { isDevToolsElement }: { isDevToolsElement: ReturnType<typeof vi.fn> } = vi.hoisted(
  (): { isDevToolsElement: ReturnType<typeof vi.fn> } => ({ isDevToolsElement: vi.fn((): boolean => false) }),
);
const { isInsideNavSurface }: { isInsideNavSurface: ReturnType<typeof vi.fn> } = vi.hoisted(
  (): { isInsideNavSurface: ReturnType<typeof vi.fn> } => ({ isInsideNavSurface: vi.fn((): boolean => false) }),
);
const { resolveConformTarget }: { resolveConformTarget: ReturnType<typeof vi.fn> } = vi.hoisted(
  (): { resolveConformTarget: ReturnType<typeof vi.fn> } => ({ resolveConformTarget: vi.fn((): null => null) }),
);
const { renderEditor }: { renderEditor: ReturnType<typeof vi.fn> } = vi.hoisted(
  (): { renderEditor: ReturnType<typeof vi.fn> } => ({ renderEditor: vi.fn() }),
);
vi.mock("../../utils/inline-edit-tracking", () => ({
  trackInlineEdit: vi.fn(),
  trackNonEditableTextAttempt,
}));

vi.mock("../../utils/translations", () => ({
  t: (_key: string, fallback: string) => fallback,
}));

vi.mock("../../utils/element-helpers", () => ({
  generatePreciseSelector: () => "img.hero",
  extractDevContext: () => ({}),
}));

// Keep real detection so a real <img> resolves as media; stub only the bail-out guards.
vi.mock("../../utils/element-detection", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/element-detection")>();
  return {
    ...actual,
    isDevToolsElement,
    isInsideNavSurface,
    resolveConformTarget,
  };
});

vi.mock("../../utils/content-edit-payload", () => ({
  buildContentUpdatePayload: () => ({}),
}));

vi.mock("react-dom/client", () => ({
  createRoot: () => ({ render: renderEditor, unmount: vi.fn() }),
}));

vi.mock("../../components/InlineLexicalEditor", () => ({
  default: () => null,
}));

import { useTextEditing } from "../useTextEditing";

function captureClickHandler(): (e: MouseEvent) => void {
  const capturedHandlers: Array<(e: MouseEvent) => void> = [];
  const origAdd = document.addEventListener.bind(document);
  const addSpy = vi.spyOn(document, "addEventListener").mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void => {
      if (type === "click") capturedHandlers.push(listener as (e: MouseEvent) => void);
      origAdd(type, listener, options);
    },
  );
  renderHook(({ active }: { active: boolean }) => useTextEditing(active, true), {
    initialProps: { active: true },
  });
  addSpy.mockRestore();
  expect(capturedHandlers.length).toBeGreaterThan(0);
  return capturedHandlers[capturedHandlers.length - 1];
}

function clickOn(handler: (e: MouseEvent) => void, target: HTMLElement): {
  preventDefault: ReturnType<typeof vi.fn>;
  stopPropagation: ReturnType<typeof vi.fn>;
} {
  const preventDefault = vi.fn();
  const stopPropagation = vi.fn();
  act(() => {
    handler({ isTrusted: true, target, clientX: 5, clientY: 5, preventDefault, stopPropagation } as unknown as MouseEvent);
  });
  return { preventDefault, stopPropagation };
}

function commitOpenEditor(newText: string): void {
  const editor: { props: { onCommit: (text: string, html: string | null) => void } } =
    renderEditor.mock.calls[0][0] as { props: { onCommit: (text: string, html: string | null) => void } };
  act((): void => {
    editor.props.onCommit(newText, null);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sendSpy.mockClear();
  document.body.replaceChildren();
  // jsdom has no elementsFromPoint; the stack-scan fallback needs it callable.
  document.elementsFromPoint = vi.fn(() => []) as typeof document.elementsFromPoint;
});

afterEach(() => {
  vi.unstubAllEnvs();
  cleanup();
});

describe("useTextEditing — media clicks suppress the app's own click handler", () => {
  it("stops propagation on an image click so an app lightbox/expand can't also fire", function mediaClick() {
    const handler = captureClickHandler();

    const img: HTMLImageElement = document.createElement("img");
    img.src = "http://localhost/hero.png";
    document.body.appendChild(img);

    const { preventDefault, stopPropagation } = clickOn(handler, img);

    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(trackNonEditableTextAttempt).not.toHaveBeenCalled();
  });

  it("suppresses a click on an image inside a clickable wrapper (the reported lightbox shape)", function wrappedMediaClick() {
    const handler = captureClickHandler();

    const link: HTMLAnchorElement = document.createElement("a");
    link.href = "/detail";
    const img: HTMLImageElement = document.createElement("img");
    img.src = "http://localhost/hero.png";
    link.appendChild(img);
    document.body.appendChild(link);

    const { preventDefault, stopPropagation } = clickOn(handler, img);

    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalled();
  });

  it("leaves a non-media, non-editable click alone (media-only scope)", function nonMediaClick() {
    const handler = captureClickHandler();

    const div: HTMLDivElement = document.createElement("div");
    document.body.appendChild(div);

    const { stopPropagation } = clickOn(handler, div);

    expect(stopPropagation).not.toHaveBeenCalled();
  });

  it("tracks a visible text click only after it cannot resolve an edit target", function nonEditableText(): void {
    const handler: (e: MouseEvent) => void = captureClickHandler();
    const text: HTMLParagraphElement = document.createElement("p");
    text.textContent = "Runtime text";
    text.setAttribute("data-dev-dynamic", "true");
    text.setAttribute("data-dev-file", "src/pages/index.tsx");
    document.body.appendChild(text);

    clickOn(handler, text);

    expect(trackNonEditableTextAttempt).toHaveBeenCalledWith(text, 5, 5, { element: text, reason: "dynamic_content" });
  });

  it("does not track a successful inline-edit open", function successfulEdit(): void {
    const handler: (e: MouseEvent) => void = captureClickHandler();
    const text: HTMLParagraphElement = document.createElement("p");
    text.textContent = "Static text";
    text.setAttribute("data-dev-file", "src/pages/index.tsx");
    text.setAttribute("data-dev-editable", "text");
    document.body.appendChild(text);

    clickOn(handler, text);

    expect(trackNonEditableTextAttempt).not.toHaveBeenCalled();

    const nonEditable: HTMLParagraphElement = document.createElement("p");
    nonEditable.textContent = "Runtime text";
    nonEditable.setAttribute("data-dev-dynamic", "true");
    document.body.appendChild(nonEditable);
    clickOn(handler, nonEditable);

    expect(trackNonEditableTextAttempt).not.toHaveBeenCalled();
  });

  it("does not track while an edit is saving", function savingEdit(): void {
    vi.stubEnv("VITE_ENABLE_LEXICAL_EDITOR", "true");
    const handler: (e: MouseEvent) => void = captureClickHandler();
    const editable: HTMLParagraphElement = document.createElement("p");
    editable.textContent = "Static text";
    editable.setAttribute("data-dev-file", "src/pages/index.tsx");
    editable.setAttribute("data-dev-editable", "text");
    document.body.appendChild(editable);
    clickOn(handler, editable);
    commitOpenEditor("Updated text");

    const nonEditable: HTMLParagraphElement = document.createElement("p");
    nonEditable.textContent = "Runtime text";
    nonEditable.setAttribute("data-dev-dynamic", "true");
    document.body.appendChild(nonEditable);
    clickOn(handler, nonEditable);

    expect(trackNonEditableTextAttempt).not.toHaveBeenCalled();
  });

  it("does not track a click whose intended action is navigation", function navigationClick(): void {
    const handler: (e: MouseEvent) => void = captureClickHandler();
    const text: HTMLAnchorElement = document.createElement("a");
    text.textContent = "Navigate";
    document.body.appendChild(text);
    isInsideNavSurface.mockReturnValueOnce(true);

    clickOn(handler, text);

    expect(trackNonEditableTextAttempt).not.toHaveBeenCalled();
  });

  it("does not track dev-tools chrome", function devToolsChrome(): void {
    const handler: (e: MouseEvent) => void = captureClickHandler();
    const text: HTMLSpanElement = document.createElement("span");
    text.textContent = "Dev-tools chrome";
    document.body.appendChild(text);
    isDevToolsElement.mockReturnValueOnce(true);

    clickOn(handler, text);

    expect(trackNonEditableTextAttempt).not.toHaveBeenCalled();
  });

  it("does not track after a conform failure", function conformFailure(): void {
    const handler: (e: MouseEvent) => void = captureClickHandler();
    const text: HTMLParagraphElement = document.createElement("p");
    text.textContent = "Conformable text";
    document.body.appendChild(text);
    resolveConformTarget.mockReturnValueOnce({ page: "src/pages/index.tsx", arrayName: "items" });

    clickOn(handler, text);
    const conformRequest: { requestId: string } = sendSpy.mock.calls.find(
      (call: unknown[]): boolean => (call[0] as { type?: string })?.type === "CONFORM_REQUEST",
    )?.[0] as { requestId: string };
    act((): void => {
      window.dispatchEvent(new MessageEvent("message", {
        data: { type: "CONFORM_FAILED", requestId: conformRequest.requestId },
        origin: window.location.origin,
      }));
    });

    expect(trackNonEditableTextAttempt).not.toHaveBeenCalled();
  });
});
