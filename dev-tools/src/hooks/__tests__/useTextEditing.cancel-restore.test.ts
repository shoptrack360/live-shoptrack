/**
 * AIROBUILD-7781 #1: cancelling a legacy edit must not swap React's own child
 * nodes for clones when nothing changed — doing so orphans the real nodes, so
 * later React updates mutate detached originals while stale clones stay on
 * screen. An unchanged cancel must leave the live nodes untouched; only a
 * genuinely changed cancel rebuilds from the baseline clone.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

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
vi.mock("../../utils/translations", () => ({ t: (_k: string, fb: string): string => fb }));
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
  createRoot: (): { render: () => void; unmount: () => void } => ({ render: vi.fn(), unmount: vi.fn() }),
}));
vi.mock("../../components/InlineLexicalEditor", () => ({ default: (): null => null }));

import { useTextEditing } from "../useTextEditing";
import { isInlineEditActive, resetInlineEditActivityForTest } from "../../utils/inline-edit-activity";

function strongEl(text: string): HTMLElement {
  const s: HTMLElement = document.createElement("strong");
  s.textContent = text;
  return s;
}
function anchorEl(href: string, text: string): HTMLElement {
  const a: HTMLElement = document.createElement("a");
  a.setAttribute("href", href);
  a.textContent = text;
  return a;
}
// Build children with DOM APIs — never innerHTML (Semgrep insecure-document-method;
// production avoids it via cloneNode for the same reason).
function makeEditable(...children: Node[]): HTMLElement {
  const p: HTMLElement = document.createElement("p");
  p.setAttribute("data-dev-editable", "text");
  p.setAttribute("data-dev-file", "src/pages/Home.tsx");
  for (const child of children) p.appendChild(child);
  return p;
}

function mount(): { click: (t: HTMLElement) => void } {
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
  renderHook(() => useTextEditing(true, false));
  addSpy.mockRestore();
  const clickHandler: (e: MouseEvent) => void = handlers[handlers.length - 1];
  return {
    click: (t: HTMLElement): void =>
      act(() => {
        clickHandler({
          isTrusted: true,
          target: t,
          clientX: 0,
          clientY: 0,
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
        } as unknown as MouseEvent);
      }),
  };
}

function pressEscape(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VITE_ENABLE_LEXICAL_EDITOR", "");
  resetInlineEditActivityForTest();
  document.body.replaceChildren();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("useTextEditing — legacy cancel node identity (#1)", () => {
  it("leaves the original child nodes in place on an unchanged cancel", () => {
    const session = mount();
    const p: HTMLElement = makeEditable(strongEl("Hello"));
    document.body.appendChild(p);
    const originalStrong: ChildNode | null = p.firstChild;

    session.click(p); // open edit, no change
    pressEscape(p);

    // Same node object — not a clone — so React keeps ownership.
    expect(p.firstChild).toBe(originalStrong);
    expect(p.innerHTML).toBe("<strong>Hello</strong>");
  });

  it("reverts a text-only change onto the SAME React nodes (no clone swap) (#1)", () => {
    const session = mount();
    const p: HTMLElement = makeEditable(strongEl("Hello"));
    document.body.appendChild(p);
    const originalStrong: HTMLElement = p.querySelector("strong")!;
    const originalText: Text = originalStrong.firstChild as Text;

    session.click(p);
    act(() => {
      originalText.data = "Typed by the customer"; // text-only edit, structure intact
    });
    pressEscape(p);

    // Same <strong> and same text node, reverted in place — React keeps ownership
    // so a later React update still reaches the visible DOM.
    expect(p.querySelector("strong")).toBe(originalStrong);
    expect(originalStrong.firstChild).toBe(originalText);
    expect(p.textContent).toBe("Hello");
  });

  it("reverts a child element's changed attribute in place on cancel (#4)", () => {
    const session = mount();
    const p: HTMLElement = makeEditable(anchorEl("/original", "Link"));
    document.body.appendChild(p);
    const originalAnchor: HTMLElement = p.querySelector("a")!;

    session.click(p);
    act(() => {
      originalAnchor.setAttribute("href", "/edited-by-user"); // attribute-only change
    });
    pressEscape(p);

    // Same <a> node, href reverted to the baseline (not left on the edited value).
    expect(p.querySelector("a")).toBe(originalAnchor);
    expect(originalAnchor.getAttribute("href")).toBe("/original");
  });

  it("falls back to a clone rebuild only when the structure diverged", () => {
    const session = mount();
    const p: HTMLElement = makeEditable(strongEl("Hello"));
    document.body.appendChild(p);
    const originalStrong: ChildNode | null = p.firstChild;

    session.click(p);
    act(() => {
      p.textContent = "Totally restructured"; // replaces the <strong> entirely
    });
    pressEscape(p);

    // Can't preserve identities that no longer exist — rebuild from the baseline.
    expect(p.textContent).toBe("Hello");
    expect(p.firstChild).not.toBe(originalStrong);
  });

  it("releases the edit-active signal and notifies when the target is replaced mid-edit — no click (A)", async () => {
    const session = mount();
    const p: HTMLElement = makeEditable(strongEl("Hello"));
    document.body.appendChild(p);

    session.click(p);
    act(() => {
      (p.querySelector("strong")!.firstChild as Text).data = "typed by the customer"; // dirty
    });
    expect(isInlineEditActive()).toBe(true);

    // Agent replaces the element out of the DOM (surgical re-render). No click.
    await act(async () => {
      p.remove();
      await new Promise<void>((resolve) => setTimeout(resolve, 0)); // let the MutationObserver fire
    });

    // Detach is handled immediately: signal releases (unblocking every hold) and
    // the dirty edit is reported — not frozen until the next click.
    expect(isInlineEditActive()).toBe(false);
    expect(document.getElementById("airo-edit-discarded-notice")).not.toBeNull();
  });
});

describe("useTextEditing — builder-driven discard (DISCARD_INLINE_EDIT, #2)", () => {
  it("drops an open (still-connected) edit without committing, and notifies", () => {
    const session = mount();
    const p: HTMLElement = makeEditable(strongEl("Hello"));
    document.body.appendChild(p);

    session.click(p);
    act(() => {
      (p.querySelector("strong")!.firstChild as Text).data = "typed by the customer"; // dirty, uncommitted
    });
    expect(isInlineEditActive()).toBe(true);

    // Builder (e.g. a Restore) asks the iframe to drop the edit before it
    // reloads the rewritten files. Unlike the detach case the target is still
    // connected, so this exercises the connected-discard path (finding #2).
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "DISCARD_INLINE_EDIT" },
          origin: "http://localhost:3000",
        }),
      );
    });

    // Signal releases (so the restore refresh proceeds) and the customer is
    // told; the typed text was dropped, not committed back to the file. The
    // message is origin-gated by the shared isOriginAllowed, as every inbound
    // dev-tools listener is.
    expect(isInlineEditActive()).toBe(false);
    expect(document.getElementById("airo-edit-discarded-notice")).not.toBeNull();
  });
});
