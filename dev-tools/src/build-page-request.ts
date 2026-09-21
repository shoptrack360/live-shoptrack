import { generateUniqueId } from './utils/crypto-utils';
import { send, type BusDevContext } from './utils/eventBus';
import { isOriginAllowed } from './utils/postMessage';

const BUILD_PAGE_REQUEST_TIMEOUT_MS: number = 5_000;

export type BuildPageRequestOutcome = 'accepted' | 'rejected' | 'unconfirmed';

interface BuildPageRequestPayload {
  pathToBuild: string;
  sourceHref?: string;
  sourceDevContext?: BusDevContext;
}

interface BuildPageRequestResult {
  type: 'BUILD_PAGE_REQUEST_RESULT';
  requestId: string;
  accepted: boolean;
}

function isBuildPageRequestResult(value: unknown): value is BuildPageRequestResult {
  if (typeof value !== 'object' || value === null) return false;
  const result: Partial<BuildPageRequestResult> = value;
  return result.type === 'BUILD_PAGE_REQUEST_RESULT' &&
    typeof result.requestId === 'string' &&
    typeof result.accepted === 'boolean';
}

/**
 * Older Builders accept the one-way request without replying. A missing reply
 * leaves acceptance unknown, so keep listening for a late result without resending.
 * The returned cleanup function cancels the listener without reporting a
 * failure, which lets unmounting surfaces avoid stale state updates.
 */
export function requestBuildPage(
  payload: BuildPageRequestPayload,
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
    if (!isBuildPageRequestResult(event.data) || event.data.requestId !== requestId) return;
    settle(event.data.accepted);
  };

  window.addEventListener('message', handleMessage);
  const timeoutId: number = window.setTimeout(
    (): void => onResult('unconfirmed'),
    BUILD_PAGE_REQUEST_TIMEOUT_MS,
  );

  try {
    send({ type: 'build-page-request', ...payload, requestId });
  } catch (error: unknown) {
    console.warn('[dev-tools] build-page-request send failed', payload.pathToBuild, error);
    settle(false);
  }

  return cleanup;
}
