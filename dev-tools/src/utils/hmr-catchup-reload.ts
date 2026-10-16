// Handles the gate's catchup-reload request (AIROBUILD-7781).
//
// The HMR gate plugin cannot send Vite's `full-reload` to recover a suppressed
// turn, because the Vite client always applies that after `vite:beforeFullReload`
// with no way to cancel it. Instead the plugin asks the client to reload via a
// custom event (`airo:hmr-catchup-reload`).
//
// The gate only emits this event when it has genuinely given up holding:
//   - a vanished client (no inline edit) after the 5-minute safety timer, or
//   - the MAX_EDIT_HOLD_MS cap, where an inline edit has held the gate too long
//     (finding #1 — a customer who opened an editor and walked away).
//
// So a catchup request is always a force-recovery: reload now. If an edit is
// still open we are at the cap, so the edit is being discarded — surface the
// notice first (and give it a brief moment to be seen/announced) before the
// reload tears the page down. This replaces the earlier indefinite client-side
// hold, which let an abandoned edit suppress the agent's result forever.

// Grace before the reload so the discard notice is seen/announced. A reload
// after a 20-minute hold is not time-critical; a couple of seconds is fine.
const DEFAULT_RELOAD_GRACE_MS: number = 2500;

export interface HmrCatchupReload {
  /** Handle a catchup request from the gate (safety timer or edit-hold cap). */
  handleCatchupRequest(): void;
}

export function createHmrCatchupReload(deps: {
  reload: () => void;
  isEditActive: () => boolean;
  /**
   * Called just before reloading when an edit is still open (the cap was hit),
   * so the customer is told their unsaved edit was discarded.
   */
  onDiscardWhileEditing?: () => void;
  /** Delay before reload when discarding an edit. Defaults to 2.5s; 0 in tests. */
  reloadGraceMs?: number;
  /** Scheduler for the grace delay. Defaults to setTimeout. */
  schedule?: (fn: () => void, ms: number) => void;
}): HmrCatchupReload {
  const {
    reload,
    isEditActive,
    onDiscardWhileEditing,
    reloadGraceMs = DEFAULT_RELOAD_GRACE_MS,
    schedule = (fn: () => void, ms: number): void => {
      setTimeout(fn, ms);
    },
  } = deps;

  function handleCatchupRequest(): void {
    if (!isEditActive()) {
      reload();
      return;
    }
    // Cap reached with an edit still open: discard it, tell the customer, then
    // reload after a brief grace so the notice is seen.
    onDiscardWhileEditing?.();
    schedule(reload, reloadGraceMs);
  }

  return { handleCatchupRequest };
}
