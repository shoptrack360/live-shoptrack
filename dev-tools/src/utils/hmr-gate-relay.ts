// Relays agent-processing state to the Vite HMR gate, deferring the gate's
// turn-end full-reload while an inline edit is open (AIROBUILD-7781).
//
// Background: the gate plugin suppresses HMR updates while a turn is active and,
// when it clears after suppressing at least one update, sends a `full-reload` so
// the preview catches up to the settled filesystem. A full-reload tears down the
// iframe, discarding any in-progress inline edit. The gate clears when this
// relay forwards `{ active: false }`.
//
// So: while an inline edit is open, we HOLD a `{ active: false }` clear instead
// of forwarding it. The gate stays shut (updates keep being suppressed, the
// preview is not yanked), and we flush the held clear once the edit is fully
// settled. "Settled" is decided by the caller (useTextEditing), which keeps the
// edit-active signal true until the editor is closed AND any pending save has
// been acknowledged — so the resulting reload lands on written files, not stale
// disk text mid-save. A subsequent `{ active: true }` (the next turn starting)
// cancels a held clear, since the gate is wanted active again anyway.
//
// The gate plugin's 5-minute safety timer cannot use this path (it clears
// server-side without a client `{ active: false }`). That case is handled by
// `hmr-catchup-reload.ts` via the `airo:hmr-catchup-reload` custom event.

import { isOriginAllowed } from './postMessage';

declare global {
  interface Window {
    /** Session policy is separate from the server's immutable checkpoint capability. */
    __airoLiveHmr?: boolean;
  }
}

export function isCheckpointHmrEnabled(): boolean {
  return window.__airoHmrCheckpointSupported === true && window.__airoLiveHmr !== true;
}

/** Missing or unrecognized identity retains the legacy Develop policy. */
export function hmrGateMessagePayload(event: MessageEvent): HmrGatePayload | null {
  if (!event.origin || !isOriginAllowed(event)) return null;
  if (event.data?.type !== 'AGENT_PROCESSING_STATE') return null;
  const liveHmr = event.data.isAiroSession === true;
  return {
    active: !liveHmr && Boolean(event.data.isProcessing),
    ...(liveHmr ? { liveHmr: true } : {}),
  };
}

export interface HmrGatePayload {
  active: boolean;
  liveHmr?: boolean;
}

export interface HmrGateRelay {
  /** Forward (or hold) a gate payload. Null payloads are ignored. */
  handlePayload(payload: HmrGatePayload | null): void;
  /** React to the inline-edit session opening/closing; flushes a held clear on close. */
  handleEditActiveChange(active: boolean): void;
}

export function createHmrGateRelay(deps: {
  send: (payload: HmrGatePayload) => void;
  isEditActive: () => boolean;
}): HmrGateRelay {
  const { send, isEditActive } = deps;
  let pendingClear = false;

  function handlePayload(payload: HmrGatePayload | null): void {
    if (payload === null) return;
    window.__airoLiveHmr = payload.liveHmr === true;
    if (payload.liveHmr === true || payload.active) {
      // Airo bypasses batching; its server-side inline-edit hold still protects reloads.
      // Active Develop turns also cancel a held clear.
      pendingClear = false;
      send(payload);
      return;
    }
    if (isEditActive()) {
      // Defer the clear (and its full-reload) until the edit closes.
      pendingClear = true;
      return;
    }
    send(payload);
  }

  function handleEditActiveChange(active: boolean): void {
    if (active) return;
    if (!pendingClear) return;
    pendingClear = false;
    send({ active: false });
  }

  return { handlePayload, handleEditActiveChange };
}
