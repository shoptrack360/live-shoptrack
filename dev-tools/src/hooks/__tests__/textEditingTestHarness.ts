import { vi, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";

export function renderEditingWith<T>(useHook: () => T): {
  handler: (e: MouseEvent) => void;
  result: { current: T };
  unmount: () => void;
} {
  const capturedHandlers: Array<(e: MouseEvent) => void> = [];
  const origAdd: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => void =
    document.addEventListener.bind(document);
  const addSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(document, "addEventListener").mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void => {
      if (type === "click") capturedHandlers.push(listener as (e: MouseEvent) => void);
      origAdd(type, listener, options);
    },
  );
  const { result, unmount } = renderHook(useHook);
  addSpy.mockRestore();
  expect(capturedHandlers.length).toBeGreaterThan(0);
  return { handler: capturedHandlers[capturedHandlers.length - 1], result, unmount };
}

export function clickOn(handler: (e: MouseEvent) => void, target: HTMLElement): void {
  act(() => {
    handler({
      isTrusted: true,
      target,
      clientX: 5,
      clientY: 5,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as MouseEvent);
  });
}

export function editAndBlur(element: HTMLElement, newText: string): void {
  act(() => {
    element.textContent = newText;
    element.dispatchEvent(new FocusEvent("blur"));
  });
}

export function dispatchAck(type: string, commitId: string): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type, commitId },
        origin: window.location.origin,
      }),
    );
  });
}
