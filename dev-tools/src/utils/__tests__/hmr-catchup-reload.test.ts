import { describe, it, expect, vi } from "vitest";
import { createHmrCatchupReload } from "../hmr-catchup-reload";

function setup(editActive: { value: boolean }) {
  const reload = vi.fn<() => void>();
  const onDiscardWhileEditing = vi.fn<() => void>();
  // Synchronous grace in tests so the reload lands without a timer.
  const schedule = (fn: () => void): void => fn();
  const catchup = createHmrCatchupReload({
    reload,
    isEditActive: () => editActive.value,
    onDiscardWhileEditing,
    reloadGraceMs: 0,
    schedule,
  });
  return { reload, onDiscardWhileEditing, catchup };
}

describe("createHmrCatchupReload", () => {
  it("reloads immediately when no edit is open (vanished-client catchup)", () => {
    const edit = { value: false };
    const { reload, onDiscardWhileEditing, catchup } = setup(edit);
    catchup.handleCatchupRequest();
    expect(reload).toHaveBeenCalledOnce();
    // No edit was open, so nothing is discarded.
    expect(onDiscardWhileEditing).not.toHaveBeenCalled();
  });

  it("force-recovers when an edit is open: discards with notice, then reloads", () => {
    // The gate only emits catchup mid-edit at the MAX_EDIT_HOLD_MS cap
    // (finding #1), so the request IS the force-recovery — it must not be held.
    const edit = { value: true };
    const { reload, onDiscardWhileEditing, catchup } = setup(edit);

    catchup.handleCatchupRequest();

    expect(onDiscardWhileEditing).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("surfaces the discard notice before the reload (ordering)", () => {
    const edit = { value: true };
    const calls: string[] = [];
    const reload = vi.fn<() => void>(() => calls.push("reload"));
    const onDiscardWhileEditing = vi.fn<() => void>(() => calls.push("discard"));
    const catchup = createHmrCatchupReload({
      reload,
      isEditActive: () => edit.value,
      onDiscardWhileEditing,
      reloadGraceMs: 0,
      schedule: (fn: () => void): void => fn(),
    });

    catchup.handleCatchupRequest();

    expect(calls).toEqual(["discard", "reload"]);
  });

  it("delays the reload by the grace so the notice can be seen", () => {
    const edit = { value: true };
    const reload = vi.fn<() => void>();
    const scheduled: Array<{ fn: () => void; ms: number }> = [];
    const catchup = createHmrCatchupReload({
      reload,
      isEditActive: () => edit.value,
      onDiscardWhileEditing: vi.fn(),
      reloadGraceMs: 2500,
      schedule: (fn: () => void, ms: number): void => {
        scheduled.push({ fn, ms });
      },
    });

    catchup.handleCatchupRequest();

    // Reload is deferred by the grace, not fired synchronously.
    expect(reload).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].ms).toBe(2500);
    scheduled[0].fn();
    expect(reload).toHaveBeenCalledOnce();
  });
});
