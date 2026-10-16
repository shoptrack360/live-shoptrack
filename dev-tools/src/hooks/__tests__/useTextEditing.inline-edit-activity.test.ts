/**
 * Covers the wiring that turns the AIROBUILD-7781 fix on: useTextEditing must
 * publish the edit-active signal (consumed by error-client's gate relay) as the
 * session opens, through the save-pending window, and clear it on unmount.
 * The relay/observable unit tests don't exercise this — deleting or inverting
 * the effect in useTextEditing would pass them, but reintroduce the bug.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import { renderHook, act, cleanup, type RenderHookResult } from "@testing-library/react";

vi.mock("../../utils/postMessage", () => ({
  isOriginAllowed: (): boolean => true,
  safePostMessage: vi.fn(),
}));

vi.mock("../../utils/eventBus", () => ({
  send: vi.fn(),
  TextEditErrorCode: {},
  trackEventBus: { click: vi.fn(), impression: vi.fn() },
}));

vi.mock("../../utils/inline-edit-tracking", () => ({
  trackInlineEdit: vi.fn(),
  trackNonEditableTextAttempt: vi.fn(),
}));

vi.mock("../../utils/translations", () => ({
  t: (_key: string, fallback: string): string => fallback,
}));

vi.mock("../../utils/element-helpers", () => ({
  generatePreciseSelector: (): string => "p.test",
  extractDevContext: (): Record<string, unknown> => ({}),
}));

type ImportOriginal = <T>() => Promise<T>;

vi.mock(
  "../../utils/element-detection",
  async (importOriginal: ImportOriginal): Promise<Record<string, unknown>> => {
    const actual: Record<string, unknown> = await importOriginal<Record<string, unknown>>();
    return {
      ...actual,
      isDevToolsElement: (): boolean => false,
      generateSelector: (): string => "p",
      isBodyTextElement: (): boolean => false,
      resolveContentKey: (): string | null => null,
      resolveConformTarget: (): null => null,
      isInsideNavSurface: (): boolean => false,
    };
  },
);

vi.mock("react-dom/client", () => ({
  createRoot: (): { render: () => void; unmount: () => void } => ({
    render: vi.fn(),
    unmount: vi.fn(),
  }),
}));

vi.mock("../../components/InlineLexicalEditor", () => ({
  default: (): null => null,
}));

import { useTextEditing } from "../useTextEditing";
import {
  isInlineEditActive,
  resetInlineEditActivityForTest,
} from "../../utils/inline-edit-activity";

type TextEditingResult = ReturnType<typeof useTextEditing>;

function makeEditableParagraph(text: string): HTMLElement {
  const paragraph: HTMLElement = document.createElement("p");
  paragraph.setAttribute("data-dev-editable", "text");
  paragraph.setAttribute("data-dev-file", "src/pages/Home.tsx");
  paragraph.textContent = text;
  return paragraph;
}

function mount(): {
  click: (target: HTMLElement) => void;
  result: { current: TextEditingResult };
  unmount: () => void;
} {
  const handlers: Array<(e: MouseEvent) => void> = [];
  const originalAdd: typeof document.addEventListener = document.addEventListener.bind(document);
  const addSpy: MockInstance<typeof document.addEventListener> = vi
    .spyOn(document, "addEventListener")
    .mockImplementation(
      (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void => {
        if (type === "click") handlers.push(listener as (e: MouseEvent) => void);
        originalAdd(type, listener, options);
      },
    );
  const { result, unmount }: RenderHookResult<TextEditingResult, unknown> = renderHook(() =>
    useTextEditing(true, false),
  );
  addSpy.mockRestore();
  const clickHandler: (e: MouseEvent) => void = handlers[handlers.length - 1];
  return {
    click: (target: HTMLElement): void =>
      act(() => {
        clickHandler({
          isTrusted: true,
          target,
          clientX: 0,
          clientY: 0,
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
        } as unknown as MouseEvent);
      }),
    result,
    unmount,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VITE_ENABLE_LEXICAL_EDITOR", "");
  resetInlineEditActivityForTest();
  try {
    sessionStorage.clear();
  } catch {
    /* jsdom storage; ignore */
  }
  document.body.replaceChildren();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("useTextEditing → inline-edit-activity wiring", () => {
  it("is inactive before any edit", () => {
    mount();
    expect(isInlineEditActive()).toBe(false);
  });

  it("goes active when an edit opens and inactive after an unchanged blur", () => {
    const session = mount();
    const p: HTMLElement = makeEditableParagraph("Hello");
    document.body.appendChild(p);

    session.click(p);
    expect(isInlineEditActive()).toBe(true);

    // Blur with the text unchanged → silentCleanup, nothing to save.
    act(() => {
      p.textContent = "Hello";
      p.dispatchEvent(new FocusEvent("blur"));
    });
    expect(isInlineEditActive()).toBe(false);
  });

  it("stays active through the save-pending window after committing a change", () => {
    const session = mount();
    const p: HTMLElement = makeEditableParagraph("Hello");
    document.body.appendChild(p);

    session.click(p);
    expect(isInlineEditActive()).toBe(true);

    // Commit a real change: the editor closes but the save is still in flight,
    // so the signal must remain active (prevents flushing a reload mid-save).
    act(() => {
      p.textContent = "Hello world";
      p.dispatchEvent(new FocusEvent("blur"));
    });
    expect(session.result.current.editingElement).toBeNull();
    expect(session.result.current.saveStatus).toBe("saving");
    expect(isInlineEditActive()).toBe(true);
  });

  it("is inactive after the hook unmounts mid-edit", () => {
    const session = mount();
    const p: HTMLElement = makeEditableParagraph("Hello");
    document.body.appendChild(p);

    session.click(p);
    expect(isInlineEditActive()).toBe(true);

    act(() => session.unmount());
    expect(isInlineEditActive()).toBe(false);
  });
});
