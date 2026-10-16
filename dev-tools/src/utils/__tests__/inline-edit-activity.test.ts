import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  setInlineEditActive,
  isInlineEditActive,
  onInlineEditActiveChange,
  resetInlineEditActivityForTest,
} from "../inline-edit-activity";

describe("inline-edit-activity", () => {
  beforeEach(() => {
    resetInlineEditActivityForTest();
  });

  it("defaults to inactive", () => {
    expect(isInlineEditActive()).toBe(false);
  });

  it("reports a state change and notifies subscribers", () => {
    const listener = vi.fn<(active: boolean) => void>();
    onInlineEditActiveChange(listener);

    setInlineEditActive(true);
    expect(isInlineEditActive()).toBe(true);
    expect(listener).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("does not notify when the value is unchanged", () => {
    const listener = vi.fn<(active: boolean) => void>();
    onInlineEditActiveChange(listener);

    setInlineEditActive(true);
    setInlineEditActive(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("stops notifying after unsubscribe", () => {
    const listener = vi.fn<(active: boolean) => void>();
    const unsubscribe = onInlineEditActiveChange(listener);

    setInlineEditActive(true);
    unsubscribe();
    setInlineEditActive(false);
    expect(listener).toHaveBeenCalledExactlyOnceWith(true);
  });
});
