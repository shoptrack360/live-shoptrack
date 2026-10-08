import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackEventBus } from "../../utils/eventBus";
import { useTextEditing } from "../useTextEditing";

function captureEditor(cmsInlineEditEnabled: boolean): {
  click: (element: HTMLElement) => void;
  result: { current: ReturnType<typeof useTextEditing> };
} {
  const handlers: globalThis.EventListener[] = [];
  const addEventListener: typeof document.addEventListener = document.addEventListener.bind(document);
  const listenerSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(document, "addEventListener").mockImplementation(
    (type: string, listener: globalThis.EventListenerOrEventListenerObject, options?: boolean | globalThis.AddEventListenerOptions): void => {
      if (type === "click") handlers.push(listener as globalThis.EventListener);
      addEventListener(type, listener, options);
    },
  );
  const { result }: { result: { current: ReturnType<typeof useTextEditing> } } =
    renderHook((): ReturnType<typeof useTextEditing> => useTextEditing(true, cmsInlineEditEnabled));
  listenerSpy.mockRestore();
  expect(handlers).toHaveLength(1);
  return {
    result,
    click: (element: HTMLElement): void => {
      act((): void => {
        handlers[0]({
          isTrusted: true,
          target: element,
          clientX: 5,
          clientY: 5,
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
        } as unknown as MouseEvent);
      });
    },
  };
}

function setCaretAt(element: HTMLElement): void {
  const range: globalThis.Range = document.createRange();
  range.setStart(element.firstChild!, 0);
  document.caretRangeFromPoint = vi.fn((): globalThis.Range => range);
}

beforeEach((): void => {
  document.body.replaceChildren();
  sessionStorage.clear();
  document.elementsFromPoint = vi.fn((): Element[] => []);
  Range.prototype.getClientRects = vi.fn((): DOMRectList => [new DOMRect(0, 0, 100, 20)] as unknown as DOMRectList);
  vi.spyOn(trackEventBus, "click").mockImplementation((): void => {});
  vi.stubEnv("VITE_ENABLE_LEXICAL_EDITOR", "");
});

afterEach((): void => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  delete (Range.prototype as Partial<Range>).getClientRects;
});

describe("useTextEditing non-editable text attempts", (): void => {
  it.each([
    ["div", "unsupported_structure", "text", "generic"],
    ["p", "other", "body_text", "generic"],
    ["ul", "other", "list", "content_list"],
  ])("reports rejected source-mapped %s text when CMS inline editing is off", (
    tagName: string, reason: string, elementType: string, surface: string,
  ): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(false);
    const text: HTMLElement = document.createElement(tagName);
    text.setAttribute("data-dev-file", "Page.tsx");
    text.textContent = "Static text";
    if (tagName === "ul") {
      text.setAttribute("data-dev-content-list", "posts");
      const item: globalThis.HTMLLIElement = document.createElement("li");
      item.textContent = "List item";
      text.appendChild(item);
    }
    document.body.appendChild(text);
    setCaretAt(text);

    editor.click(text);

    expect(editor.result.current.editingElement).toBeNull();
    expect(trackEventBus.click).toHaveBeenCalledWith("devtools.inline_edit.non_editable", {
      reason,
      elementType,
      surface,
      contentType: "static",
      tagName,
    });
  });

  it("reports an unmapped block beneath a mapped wrapper as not source-mapped", (): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(true);
    const wrapper: HTMLDivElement = document.createElement("div");
    wrapper.setAttribute("data-dev-file", "Page.tsx");
    const text: HTMLDivElement = document.createElement("div");
    text.textContent = "Runtime text";
    wrapper.appendChild(text);
    document.body.appendChild(wrapper);
    setCaretAt(text);

    editor.click(text);

    expect(editor.result.current.editingElement).toBeNull();
    expect(trackEventBus.click).toHaveBeenCalledWith("devtools.inline_edit.non_editable", {
      reason: "not_source_mapped",
      elementType: "text",
      surface: "generic",
      contentType: "unknown",
      tagName: "div",
    });
  });

  it("keeps a rejected heading's semantic type through inline formatting", (): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(true);
    const heading: HTMLHeadingElement = document.createElement("h2");
    heading.setAttribute("data-dev-dynamic", "true");
    const strong: HTMLElement = document.createElement("strong");
    strong.textContent = "Title";
    heading.appendChild(strong);
    document.body.appendChild(heading);
    setCaretAt(strong);

    editor.click(strong);

    expect(editor.result.current.editingElement).toBeNull();
    expect(trackEventBus.click).toHaveBeenCalledWith("devtools.inline_edit.non_editable", {
      reason: "dynamic_content",
      elementType: "heading",
      surface: "generic",
      contentType: "dynamic",
      tagName: "strong",
    });
  });

  it("tracks rejected content-keyed text when CMS inline editing is off", (): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(false);
    const text: HTMLSpanElement = document.createElement("span");
    text.setAttribute("data-dev-content-key", "home.title");
    text.textContent = "Content title";
    document.body.appendChild(text);
    setCaretAt(text);

    editor.click(text);

    expect(editor.result.current.editingElement).toBeNull();
    expect(trackEventBus.click).toHaveBeenCalledWith("devtools.inline_edit.non_editable", {
      reason: "other",
      elementType: "text",
      surface: "generic",
      contentType: "content_backed",
      tagName: "span",
    });
  });

  it("opens marked static text without rejection telemetry when CMS inline editing is off", (): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(false);
    const text: HTMLParagraphElement = document.createElement("p");
    text.setAttribute("data-dev-file", "Page.tsx");
    text.setAttribute("data-dev-editable", "text");
    text.textContent = "Static text";
    document.body.appendChild(text);
    setCaretAt(text);

    editor.click(text);

    expect(editor.result.current.editingElement).toBe(text);
    expect(text.contentEditable).toBe("true");
    expect(trackEventBus.click).not.toHaveBeenCalled();
  });

  it.each([
    [false, "span"],
    [true, "span"],
    [false, "a"],
    [true, "a"],
    [true, "div"],
    [true, "p"],
  ])("opens CMS inline editing=%s %s text without rejection telemetry", (cmsInlineEditEnabled: boolean, tagName: string): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(cmsInlineEditEnabled);
    const text: HTMLElement = document.createElement(tagName);
    if (tagName === "div" || tagName === "p") text.setAttribute("data-dev-file", "Page.tsx");
    text.textContent = "Editable text";
    document.body.appendChild(text);
    setCaretAt(text);

    editor.click(text);

    expect(editor.result.current.editingElement).toBe(text);
    expect(text.contentEditable).toBe("true");
    expect(trackEventBus.click).not.toHaveBeenCalled();
  });

  it.each([
    ["a", "link"],
    ["button", "button"],
    ["label", "label"],
    ["span", "button"],
  ])("keeps rejected %s text's semantic type through a nested span", (tagName: string, elementType: string): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(true);
    const commerce: HTMLElement = document.createElement("article");
    commerce.setAttribute("data-dev-source-origin", "commerce");
    const control: HTMLElement = document.createElement(tagName);
    if (tagName === "span") control.setAttribute("role", "button");
    const text: HTMLSpanElement = document.createElement("span");
    text.textContent = "Action";
    control.appendChild(text);
    commerce.appendChild(control);
    document.body.appendChild(commerce);
    setCaretAt(text);

    editor.click(text);

    expect(editor.result.current.editingElement).toBeNull();
    expect(trackEventBus.click).toHaveBeenCalledWith("devtools.inline_edit.non_editable", {
      reason: "commerce_managed",
      elementType,
      surface: "commerce",
      contentType: "unknown",
      tagName: "span",
    });
  });

  it("does not inherit a semantic type from outside the rejected block", (): void => {
    const editor: ReturnType<typeof captureEditor> = captureEditor(true);
    const label: globalThis.HTMLLabelElement = document.createElement("label");
    const text: HTMLDivElement = document.createElement("div");
    text.setAttribute("data-dev-dynamic", "true");
    text.textContent = "Runtime text";
    label.appendChild(text);
    document.body.appendChild(label);
    setCaretAt(text);

    editor.click(text);

    expect(editor.result.current.editingElement).toBeNull();
    expect(trackEventBus.click).toHaveBeenCalledWith("devtools.inline_edit.non_editable", {
      reason: "dynamic_content",
      elementType: "text",
      surface: "generic",
      contentType: "dynamic",
      tagName: "div",
    });
  });
});
