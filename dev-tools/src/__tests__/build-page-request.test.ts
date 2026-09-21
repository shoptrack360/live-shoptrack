/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { requestBuildPage } from '../build-page-request';

function dispatchResult(requestId: string, accepted: boolean): void {
  window.dispatchEvent(new MessageEvent('message', {
    data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId, accepted },
    origin: 'http://localhost:3000',
    source: window.parent,
  }));
}

describe('requestBuildPage', (): void => {
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach((): void => {
    vi.useFakeTimers();
    postMessage = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage } as unknown as Window,
    });
  });

  afterEach((): void => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reports a correlated Builder acknowledgment', (): void => {
    const onResult = vi.fn();
    requestBuildPage({ pathToBuild: '/hours' }, onResult);
    const request = postMessage.mock.calls[0][0] as { requestId: string };

    dispatchResult('another-request', true);
    expect(onResult).not.toHaveBeenCalled();

    dispatchResult(request.requestId, true);
    expect(onResult).toHaveBeenCalledExactlyOnceWith('accepted');
  });

  it('reports a missing acknowledgment as unconfirmed', (): void => {
    const onResult = vi.fn();
    const cancel: () => void = requestBuildPage({ pathToBuild: '/hours' }, onResult);

    vi.advanceTimersByTime(4_999);
    expect(onResult).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onResult).toHaveBeenCalledExactlyOnceWith('unconfirmed');
    cancel();
  });

  it('ignores acknowledgments from an untrusted origin', (): void => {
    const onResult = vi.fn();
    const cancel: () => void = requestBuildPage({ pathToBuild: '/hours' }, onResult);
    const request = postMessage.mock.calls[0][0] as { requestId: string };

    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: request.requestId, accepted: true },
      origin: 'https://attacker.example',
      source: window.parent,
    }));

    expect(onResult).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(onResult).toHaveBeenCalledExactlyOnceWith('unconfirmed');
    cancel();
  });

  it('reports an immediate send failure as a rejection', (): void => {
    postMessage.mockImplementation((): never => {
      throw new Error('postMessage failed');
    });
    const onResult = vi.fn();

    requestBuildPage({ pathToBuild: '/hours' }, onResult);

    expect(onResult).toHaveBeenCalledExactlyOnceWith('rejected');
  });
});
