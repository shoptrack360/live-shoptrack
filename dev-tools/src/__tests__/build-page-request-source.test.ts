/**
 * @vitest-environment jsdom
 */
/* global MessageEvent, MessageEventSource, Window */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { requestBuildPage, type BuildPageRequestOutcome } from '../build-page-request';

function dispatchResult(
  requestId: string,
  accepted: boolean,
  source: MessageEventSource | null,
): void {
  window.dispatchEvent(new MessageEvent('message', {
    data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId, accepted },
    origin: 'http://localhost:3000',
    source,
  }));
}

describe('requestBuildPage response sender', (): void => {
  let parentWindow: Window;
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach((): void => {
    vi.useFakeTimers();
    postMessage = vi.fn();
    parentWindow = { postMessage } as unknown as Window;
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: parentWindow,
    });
  });

  afterEach((): void => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([true, false])(
    'ignores a non-parent response with accepted=%s and retains the listener',
    (accepted: boolean): void => {
      const onResult: ReturnType<typeof vi.fn<(outcome: BuildPageRequestOutcome) => void>> =
        vi.fn<(outcome: BuildPageRequestOutcome) => void>();
      requestBuildPage({ pathToBuild: '/hours' }, onResult);
      const request: { requestId: string } = postMessage.mock.calls[0]?.[0] as { requestId: string };
      const nonParentWindow: Window = { postMessage: vi.fn() } as unknown as Window;

      dispatchResult(request.requestId, accepted, nonParentWindow);
      expect(onResult).not.toHaveBeenCalled();

      dispatchResult(request.requestId, accepted, parentWindow);
      expect(onResult).toHaveBeenCalledExactlyOnceWith(accepted ? 'accepted' : 'rejected');
    },
  );

  it('ignores a null-source response and retains the listener', (): void => {
    const onResult: ReturnType<typeof vi.fn<(outcome: BuildPageRequestOutcome) => void>> =
      vi.fn<(outcome: BuildPageRequestOutcome) => void>();
    requestBuildPage({ pathToBuild: '/hours' }, onResult);
    const request: { requestId: string } = postMessage.mock.calls[0]?.[0] as { requestId: string };

    dispatchResult(request.requestId, true, null);
    expect(onResult).not.toHaveBeenCalled();

    dispatchResult(request.requestId, true, parentWindow);
    expect(onResult).toHaveBeenCalledExactlyOnceWith('accepted');
  });
});
