import { describe, it, expect, vi } from "vitest";
import { createHmrGateRelay } from "../hmr-gate-relay";

function setup(editActive: { value: boolean }) {
  const send = vi.fn<(payload: { active: boolean }) => void>();
  const relay = createHmrGateRelay({ send, isEditActive: () => editActive.value });
  return { send, relay };
}

describe("createHmrGateRelay", () => {
  it("forwards an activate immediately, editing or not", () => {
    const edit = { value: true };
    const { send, relay } = setup(edit);
    relay.handlePayload({ active: true });
    expect(send).toHaveBeenCalledExactlyOnceWith({ active: true });
  });

  it("forwards a clear immediately when no edit is open", () => {
    const edit = { value: false };
    const { send, relay } = setup(edit);
    relay.handlePayload({ active: false });
    expect(send).toHaveBeenCalledExactlyOnceWith({ active: false });
  });

  it("ignores a null payload", () => {
    const edit = { value: false };
    const { send, relay } = setup(edit);
    relay.handlePayload(null);
    expect(send).not.toHaveBeenCalled();
  });

  // This is the AIROBUILD-7781 contract. The pre-fix relay forwarded every
  // payload straight to the gate, which would fail this test: the clear would
  // reach the gate and trigger the turn-end full-reload mid-edit.
  it("holds a clear while an edit is open, then flushes exactly one on close", () => {
    const edit = { value: true };
    const { send, relay } = setup(edit);

    relay.handlePayload({ active: false });
    expect(send).not.toHaveBeenCalled(); // deferred — reload must not fire mid-edit

    edit.value = false;
    relay.handleEditActiveChange(false);
    expect(send).toHaveBeenCalledExactlyOnceWith({ active: false });
  });

  it("does not flush when nothing was held", () => {
    const edit = { value: false };
    const { send, relay } = setup(edit);
    relay.handleEditActiveChange(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("drops a held clear when the gate re-activates (next turn), so no stale clear flushes later", () => {
    const edit = { value: true };
    const { send, relay } = setup(edit);

    relay.handlePayload({ active: false }); // held
    relay.handlePayload({ active: true }); // next turn starts; cancels the held clear
    expect(send).toHaveBeenCalledExactlyOnceWith({ active: true });

    send.mockClear();
    edit.value = false;
    relay.handleEditActiveChange(false);
    expect(send).not.toHaveBeenCalled(); // the earlier clear was superseded, not resurrected
  });
});
