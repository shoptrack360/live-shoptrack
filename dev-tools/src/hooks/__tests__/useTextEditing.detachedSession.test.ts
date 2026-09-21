import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import { renderHook, act, cleanup, type RenderHookResult } from "@testing-library/react";

vi.mock("../../utils/postMessage", () => ({
  isOriginAllowed: (): boolean => true,
  safePostMessage: vi.fn(),
}));

vi.mock("../../utils/eventBus", () => ({
  send: vi.fn(),
  TextEditErrorCode: {},
}));

vi.mock("../../utils/inline-edit-tracking", () => ({
  trackInlineEdit: vi.fn(),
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

vi.mock("../../utils/content-edit-payload", () => ({
  buildContentUpdatePayload: (): Record<string, unknown> => ({}),
}));

vi.mock("react-dom/client", () => ({
  createRoot: (): { render: () => void; unmount: () => void } => ({
    render: vi.fn(),
    unmount: vi.fn(),
  }),
}));

vi.mock("../../components/InlineLexicalEditor", () => ({
  default: (): null => null,
}));

import { send } from "../../utils/eventBus";
import { safePostMessage } from "../../utils/postMessage";
import { useTextEditing } from "../useTextEditing";

type TextEditingResult = ReturnType<typeof useTextEditing>;

function makeEditableParagraph(text: string): HTMLElement {
  const paragraph: HTMLElement = document.createElement("p");
  paragraph.setAttribute("data-dev-editable", "text");
  paragraph.setAttribute("data-dev-file", "src/pages/Home.tsx");
  paragraph.textContent = text;
  return paragraph;
}

type EditSession = {
  click: (target: HTMLElement) => void;
  editingElement: () => HTMLElement | null;
};

function mountEditSession(): EditSession {
  const handlers: Array<(e: MouseEvent) => void> = [];
  const originalAdd: typeof document.addEventListener = document.addEventListener.bind(document);
  const addSpy: MockInstance<typeof document.addEventListener> = vi
    .spyOn(document, "addEventListener")
    .mockImplementation(
      (
        type: string,
        listener: EventListenerOrEventListenerObject,
        options?: boolean | AddEventListenerOptions,
      ): void => {
        if (type === "click") handlers.push(listener as (e: MouseEvent) => void);
        originalAdd(type, listener, options);
      },
    );
  const { result }: RenderHookResult<TextEditingResult, unknown> = renderHook(() =>
    useTextEditing(true, false),
  );
  addSpy.mockRestore();
  expect(handlers.length).toBeGreaterThan(0);
  const clickHandler: (e: MouseEvent) => void = handlers[handlers.length - 1];
  return {
    click: (target: HTMLElement): void => clickOn(clickHandler, target),
    editingElement: (): HTMLElement | null => result.current.editingElement,
  };
}

function clickOn(handler: (e: MouseEvent) => void, target: HTMLElement): void {
  act(() => {
    handler({
      isTrusted: true,
      target,
      clientX: 0,
      clientY: 0,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as MouseEvent);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VITE_ENABLE_LEXICAL_EDITOR", "");
  document.body.replaceChildren();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("useTextEditing — edit session whose target was detached by a preview re-render", () => {
  it("opens the inline editor on the replacement node after an agent turn replaces the element mid-edit", () => {
    const session: EditSession = mountEditSession();

    const original: HTMLElement = makeEditableParagraph("Email & Productivity");
    document.body.appendChild(original);
    session.click(original);
    expect(session.editingElement()).toBe(original);

    original.remove();
    const rerendered: HTMLElement = makeEditableParagraph("Email & Productivity");
    document.body.appendChild(rerendered);

    session.click(rerendered);

    expect(session.editingElement()).toBe(rerendered);
  });

  it("leaves the replacement session active when the detached node blurs late", () => {
    const session: EditSession = mountEditSession();

    const original: HTMLElement = makeEditableParagraph("Email & Productivity");
    document.body.appendChild(original);
    session.click(original);

    original.remove();
    const rerendered: HTMLElement = makeEditableParagraph("Email & Productivity");
    document.body.appendChild(rerendered);
    session.click(rerendered);

    act(() => {
      original.dispatchEvent(new FocusEvent("blur"));
    });

    expect(session.editingElement()).toBe(rerendered);
    expect(send).not.toHaveBeenCalled();
    expect(safePostMessage).not.toHaveBeenCalled();
  });

  it("leaves a live session alone — a click on another element while still editing is ignored", () => {
    const session: EditSession = mountEditSession();

    const editing: HTMLElement = makeEditableParagraph("Editing this");
    const other: HTMLElement = makeEditableParagraph("Not this");
    document.body.append(editing, other);

    session.click(editing);
    expect(session.editingElement()).toBe(editing);

    session.click(other);

    expect(session.editingElement()).toBe(editing);
  });
});
