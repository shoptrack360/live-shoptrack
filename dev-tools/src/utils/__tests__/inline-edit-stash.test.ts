import { describe, it, expect } from "vitest";
import {
  buildInlineEditSnapshot,
  saveInlineEditSnapshot,
  readInlineEditSnapshot,
  clearInlineEditSnapshot,
} from "../inline-edit-stash";

describe("inline-edit-stash stub (AIROBUILD-7781)", () => {
  it("never builds a snapshot — stash/restore is retired", () => {
    expect(
      buildInlineEditSnapshot({
        selector: "p",
        pathname: "/",
        originalText: "a",
        typedText: "b",
      }),
    ).toBeNull();
  });

  it("save/read/clear are no-ops", () => {
    const snap = {
      selector: "p",
      pathname: "/",
      originalText: "a",
      typedText: "b",
      savedAt: 1,
    };
    expect(saveInlineEditSnapshot(snap)).toBe(false);
    expect(readInlineEditSnapshot()).toEqual({ status: "empty" });
    expect(clearInlineEditSnapshot()).toBe(true);
  });
});
