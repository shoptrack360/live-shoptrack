import {
  HMR_BOOT_PATH,
  HMR_LIVENESS_PING_EVENT,
  HMR_LIVENESS_PONG_EVENT,
} from './hmr-boot-path';
import { type HmrStaleTrigger, send } from './utils/eventBus';
import { isOriginAllowed } from './utils/postMessage';

export const CHECK_HMR_LIVENESS: string = 'CHECK_HMR_LIVENESS';
export const CHECK_HMR_RELOAD_SAFETY: string = 'CHECK_HMR_RELOAD_SAFETY';

const BOOT_PROBE_TIMEOUT_MS: number = 3_000;
const BOOT_PROBE_RETRY_DELAYS_MS: readonly number[] = [1_000, 2_000];
const HMR_HEARTBEAT_TIMEOUT_MS: number = 3_000;

export type BootProbe =
  | { ok: true; bootId: string; heartbeatSupported: boolean }
  | { ok: false; reason: string; retryable: boolean };

export type HeartbeatProbe =
  | { ok: true }
  | { ok: false; reason: string };

export interface HmrLivenessState {
  knownBootId: string | null;
  lastGoodAt: number;
}

interface HmrHotChannel {
  send: (event: string, data?: unknown) => void;
  on: (event: string, callback: (payload: unknown) => void) => void;
  off: (event: string, callback: (payload: unknown) => void) => void;
}

export function createLivenessState(now: number = Date.now()): HmrLivenessState {
  return {
    knownBootId: null,
    lastGoodAt: now,
  };
}

function hasFocusedEditableElement(): boolean {
  const activeElement: Element | null = globalThis.document.activeElement;
  return activeElement instanceof HTMLElement &&
    (
      activeElement.isContentEditable ||
      activeElement.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')
    );
}

export async function probeBootId(
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = BOOT_PROBE_TIMEOUT_MS,
): Promise<BootProbe> {
  const controller: AbortController = new AbortController();
  const timeout: ReturnType<typeof setTimeout> = setTimeout((): void => controller.abort(), timeoutMs);

  try {
    const response: Response = await fetchImpl(HMR_BOOT_PATH, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) {
      const retryable: boolean =
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500;
      return { ok: false, reason: `status ${response.status}`, retryable };
    }

    const body: unknown = await response.json();
    const bootId: unknown = (body as { bootId?: unknown } | null)?.bootId;
    if (typeof bootId !== 'string' || bootId.length === 0) {
      return { ok: false, reason: 'malformed payload', retryable: false };
    }
    const heartbeatSupported: boolean =
      (body as { heartbeatSupported?: unknown }).heartbeatSupported === true;
    return { ok: true, bootId, heartbeatSupported };
  } catch (error: unknown) {
    if (error instanceof SyntaxError) {
      return { ok: false, reason: 'malformed payload', retryable: false };
    }
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
      retryable: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function probeHmrHeartbeat(
  hot: HmrHotChannel,
  timeoutMs: number = HMR_HEARTBEAT_TIMEOUT_MS,
  probeId: string = globalThis.crypto.randomUUID(),
  signal?: AbortSignal,
): Promise<HeartbeatProbe> {
  return new Promise<HeartbeatProbe>((resolve: (result: HeartbeatProbe) => void): void => {
    const lifecycle: {
      settled: boolean;
      timeout: ReturnType<typeof setTimeout> | null;
    } = {
      settled: false,
      timeout: null,
    };

    function cleanup(): void {
      if (lifecycle.timeout !== null) clearTimeout(lifecycle.timeout);
      hot.off(HMR_LIVENESS_PONG_EVENT, handlePong);
      signal?.removeEventListener('abort', handleAbort);
    }

    function finish(result: HeartbeatProbe): void {
      if (lifecycle.settled) return;
      lifecycle.settled = true;
      cleanup();
      resolve(result);
    }

    function handlePong(payload: unknown): void {
      const receivedProbeId: unknown = (payload as { probeId?: unknown } | null)?.probeId;
      if (receivedProbeId === probeId) finish({ ok: true });
    }

    function handleAbort(): void {
      finish({ ok: false, reason: 'heartbeat aborted' });
    }

    hot.on(HMR_LIVENESS_PONG_EVENT, handlePong);
    lifecycle.timeout = setTimeout((): void => {
      finish({ ok: false, reason: 'heartbeat timed out' });
    }, timeoutMs);

    if (signal?.aborted === true) {
      handleAbort();
      return;
    }
    signal?.addEventListener('abort', handleAbort, { once: true });

    try {
      hot.send(HMR_LIVENESS_PING_EVENT, { probeId });
    } catch (error: unknown) {
      finish({
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

export async function checkHmrLiveness(
  trigger: HmrStaleTrigger,
  deps: {
    state: HmrLivenessState;
    probe: () => Promise<BootProbe>;
    heartbeat: () => Promise<HeartbeatProbe>;
    report: (payload: { serverChanged: boolean; staleMs: number; trigger: HmrStaleTrigger }) => void;
    now: () => number;
    onProbeFailure: (reason: string, retryable: boolean) => void;
  },
): Promise<void> {
  const result: BootProbe = await deps.probe();
  if (!result.ok) {
    deps.onProbeFailure(result.reason, result.retryable);
    return;
  }

  const checkedAt: number = deps.now();
  if (deps.state.knownBootId === null) {
    deps.state.knownBootId = result.bootId;
  } else {
    const serverChanged: boolean = result.bootId !== deps.state.knownBootId;
    if (serverChanged) {
      deps.report({
        serverChanged,
        staleMs: checkedAt - deps.state.lastGoodAt,
        trigger,
      });
      return;
    }
  }

  if (trigger === 'parent-request' && result.heartbeatSupported) {
    const heartbeat: HeartbeatProbe = await deps.heartbeat();
    if (!heartbeat.ok) {
      const confirmation: HeartbeatProbe = await deps.heartbeat();
      if (!confirmation.ok) {
        deps.report({
          serverChanged: false,
          staleMs: checkedAt - deps.state.lastGoodAt,
          trigger,
        });
        return;
      }
    }
  }

  deps.state.lastGoodAt = checkedAt;
}

export function initHmrLiveness(hot: HmrHotChannel): () => void {
  if (import.meta.env.MODE !== 'development') return (): void => undefined;

  const state: HmrLivenessState = createLivenessState();
  const heartbeatAbortController: AbortController = new AbortController();
  const lifecycle: {
    disposed: boolean;
    checkChain: Promise<void>;
    retryTimer: ReturnType<typeof setTimeout> | null;
    draftExitTimer: ReturnType<typeof setTimeout> | null;
    parentRequestSequence: number;
    deferredStaleCheck: boolean;
    pendingReloadSafetyRequestId: string | null;
  } = {
    disposed: false,
    checkChain: Promise.resolve(),
    retryTimer: null,
    draftExitTimer: null,
    parentRequestSequence: 0,
    deferredStaleCheck: false,
    pendingReloadSafetyRequestId: null,
  };

  const cancelBootRetry = (): void => {
    if (lifecycle.retryTimer === null) return;
    clearTimeout(lifecycle.retryTimer);
    lifecycle.retryTimer = null;
  };

  const runCheck = (
    trigger: HmrStaleTrigger,
    retryAttempt: number,
    parentRequestSequence: number,
  ): void => {
    const isActiveCheck = (): boolean =>
      !lifecycle.disposed &&
      (trigger !== 'parent-request' || parentRequestSequence === lifecycle.parentRequestSequence);
    lifecycle.checkChain = lifecycle.checkChain
      .then(async (): Promise<void> => {
        if (!isActiveCheck()) return;
        await checkHmrLiveness(trigger, {
          state,
          probe: (): Promise<BootProbe> => probeBootId(),
          heartbeat: (): Promise<HeartbeatProbe> =>
            probeHmrHeartbeat(
              hot,
              HMR_HEARTBEAT_TIMEOUT_MS,
              globalThis.crypto.randomUUID(),
              heartbeatAbortController.signal,
            ),
          report: (payload: { serverChanged: boolean; staleMs: number; trigger: HmrStaleTrigger }): void => {
            if (!isActiveCheck()) return;
            if (hasFocusedEditableElement()) {
              lifecycle.deferredStaleCheck = true;
              return;
            }
            lifecycle.deferredStaleCheck = false;
            send({ type: 'HMR_STALE', ...payload });
          },
          now: (): number => Date.now(),
          onProbeFailure: (reason: string, retryable: boolean): void => {
            if (!isActiveCheck()) return;
            const retryDelayMs: number | undefined =
              trigger === 'parent-request' &&
              retryable &&
              isActiveCheck()
                ? BOOT_PROBE_RETRY_DELAYS_MS[retryAttempt]
                : undefined;
            if (retryDelayMs !== undefined) {
              lifecycle.retryTimer = setTimeout((): void => {
                lifecycle.retryTimer = null;
                runCheck(trigger, retryAttempt + 1, parentRequestSequence);
              }, retryDelayMs);
              return;
            }
            send({ type: 'HMR_LIVENESS_PROBE_FAILED', reason, trigger });
          },
        });
      })
      .catch((error: unknown): void => {
        if (!isActiveCheck()) return;
        send({
          type: 'HMR_LIVENESS_PROBE_FAILED',
          reason: error instanceof Error ? error.message : String(error),
          trigger,
        });
      });
  };

  const flushDraftDeferredActions = (): void => {
    if (lifecycle.disposed || hasFocusedEditableElement()) return;

    const reloadSafetyRequestId: string | null = lifecycle.pendingReloadSafetyRequestId;
    if (reloadSafetyRequestId !== null) {
      lifecycle.pendingReloadSafetyRequestId = null;
      send({ type: 'HMR_RELOAD_SAFE', requestId: reloadSafetyRequestId });
    }

    if (lifecycle.deferredStaleCheck) {
      lifecycle.deferredStaleCheck = false;
      cancelBootRetry();
      lifecycle.parentRequestSequence++;
      runCheck('parent-request', 0, lifecycle.parentRequestSequence);
    }
  };

  const handleFocusOut = (): void => {
    if (
      !lifecycle.deferredStaleCheck &&
      lifecycle.pendingReloadSafetyRequestId === null
    ) return;
    if (lifecycle.draftExitTimer !== null) clearTimeout(lifecycle.draftExitTimer);
    lifecycle.draftExitTimer = setTimeout((): void => {
      lifecycle.draftExitTimer = null;
      flushDraftDeferredActions();
    }, 0);
  };

  const handleParentMessage = (event: MessageEvent): void => {
    if (!event.origin || !isOriginAllowed(event)) return;
    const message: { type?: unknown; requestId?: unknown } | null =
      event.data as { type?: unknown; requestId?: unknown } | null;
    if (
      message?.type === CHECK_HMR_RELOAD_SAFETY &&
      typeof message.requestId === 'string' &&
      message.requestId.length > 0
    ) {
      lifecycle.pendingReloadSafetyRequestId = message.requestId;
      flushDraftDeferredActions();
      return;
    }
    if (message?.type !== CHECK_HMR_LIVENESS) return;
    cancelBootRetry();
    lifecycle.parentRequestSequence++;
    runCheck('parent-request', 0, lifecycle.parentRequestSequence);
  };

  window.addEventListener('message', handleParentMessage);
  globalThis.document.addEventListener('focusout', handleFocusOut);
  runCheck('load', 0, 0);

  return (): void => {
    lifecycle.disposed = true;
    cancelBootRetry();
    if (lifecycle.draftExitTimer !== null) clearTimeout(lifecycle.draftExitTimer);
    lifecycle.draftExitTimer = null;
    lifecycle.deferredStaleCheck = false;
    lifecycle.pendingReloadSafetyRequestId = null;
    heartbeatAbortController.abort();
    window.removeEventListener('message', handleParentMessage);
    globalThis.document.removeEventListener('focusout', handleFocusOut);
  };
}
