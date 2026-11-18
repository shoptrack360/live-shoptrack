import { generateUniqueId } from './utils/crypto-utils';
import { send, type BusDevContext } from './utils/eventBus';
import { isOriginAllowed } from './utils/postMessage';

/**
 * How long the preview waits for the Builder's reply before it shows "we could not confirm it". The
 * Builder replies after its chat send returns, and that send can take several seconds on a cold agent
 * or while it reopens the chat stream, so a short wait showed that state for requests that went through.
 */
const BUILD_PAGE_REQUEST_TIMEOUT_MS: number = 20_000;

export type BuildPageRequestOutcome = 'accepted' | 'rejected' | 'unconfirmed';

interface BuildPageRequestPayload {
  pathToBuild: string;
  sourceHref?: string;
  sourceDevContext?: BusDevContext;
}

interface BuilderRequestResult {
  type: string;
  requestId: string;
  accepted: boolean;
}

function isBuilderRequestResult(value: unknown, resultType: string): value is BuilderRequestResult {
  if (typeof value !== 'object' || value === null) return false;
  const result: Partial<BuilderRequestResult> = value;
  return result.type === resultType &&
    typeof result.requestId === 'string' &&
    typeof result.accepted === 'boolean';
}

/**
 * Sends one correlated request to the Builder and reports its reply.
 * An older Builder may not reply because it predates the result message or does
 * not register the request type. A missing reply leaves acceptance unknown, so
 * keep listening for a late result without resending.
 * The returned cleanup function cancels the listener without reporting a
 * failure, which lets unmounting surfaces avoid stale state updates.
 */
function requestWithBuilderResult(
  resultType: string,
  sendRequest: (requestId: string) => void,
  onResult: (outcome: BuildPageRequestOutcome) => void,
): () => void {
  const requestId: string = generateUniqueId();
  let active: boolean = true;

  const cleanup = (): void => {
    active = false;
    window.clearTimeout(timeoutId);
    window.removeEventListener('message', handleMessage);
  };

  const settle = (accepted: boolean): void => {
    if (!active) return;
    cleanup();
    onResult(accepted ? 'accepted' : 'rejected');
  };

  const handleMessage = (event: MessageEvent): void => {
    if (event.source !== window.parent) return;
    if (!event.origin || !isOriginAllowed(event)) return;
    if (!isBuilderRequestResult(event.data, resultType) || event.data.requestId !== requestId) return;
    settle(event.data.accepted);
  };

  window.addEventListener('message', handleMessage);
  const timeoutId: number = window.setTimeout(
    (): void => onResult('unconfirmed'),
    BUILD_PAGE_REQUEST_TIMEOUT_MS,
  );

  try {
    sendRequest(requestId);
  } catch {
    // Report failure to the caller without logging customer text or browser error details.
    settle(false);
  }

  return cleanup;
}

export function requestBuildPage(
  payload: BuildPageRequestPayload,
  onResult: (outcome: BuildPageRequestOutcome) => void,
): () => void {
  return requestWithBuilderResult(
    'BUILD_PAGE_REQUEST_RESULT',
    (requestId: string): void => send({ type: 'build-page-request', ...payload, requestId }),
    onResult,
  );
}

interface FeaturePromptRequestPayload {
  route: string;
  featureName: string;
  prompt: string;
}

/** A Builder that predates feature prompts never replies, so the outcome is `unconfirmed`. */
export function requestFeaturePrompt(
  payload: FeaturePromptRequestPayload,
  onResult: (outcome: BuildPageRequestOutcome) => void,
): () => void {
  return requestWithBuilderResult(
    'FEATURE_PROMPT_REQUEST_RESULT',
    (requestId: string): void => send({ type: 'feature-prompt-request', ...payload, requestId }),
    onResult,
  );
}

export const FeaturePromptDelivery = {
  Ready: 'ready',
  Pending: 'pending',
  Unconfirmed: 'unconfirmed',
  Accepted: 'accepted',
} as const;

export type FeaturePromptSubmissionState = (typeof FeaturePromptDelivery)[keyof typeof FeaturePromptDelivery];

export interface FeaturePromptSubmission {
  getSnapshot(): FeaturePromptSubmissionState;
  subscribe(listener: () => void): () => void;
  submit(payload: FeaturePromptRequestPayload): void;
  dispose(): void;
}

/** Preview-owned delivery state. Dismissing a dialog must not cancel an ambiguous request. */
export function createFeaturePromptSubmission(): FeaturePromptSubmission {
  const state: {
    value: FeaturePromptSubmissionState;
    cancel: (() => void) | null;
    disposed: boolean;
  } = { value: FeaturePromptDelivery.Ready, cancel: null, disposed: false };
  const listeners = new Set<() => void>();

  function update(value: FeaturePromptSubmissionState): void {
    state.value = value;
    listeners.forEach((listener): void => listener());
  }

  return {
    getSnapshot: (): FeaturePromptSubmissionState => state.value,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    submit(payload: FeaturePromptRequestPayload): void {
      if (state.disposed || state.value !== FeaturePromptDelivery.Ready) return;
      update(FeaturePromptDelivery.Pending);
      state.cancel = requestFeaturePrompt(payload, (outcome): void => {
        update(outcome === 'rejected' ? FeaturePromptDelivery.Ready : outcome);
      });
    },
    dispose(): void {
      state.disposed = true;
      state.cancel?.();
      listeners.clear();
    },
  };
}
