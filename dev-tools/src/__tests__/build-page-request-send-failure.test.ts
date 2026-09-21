import { afterEach, beforeEach, describe, expect, it, vi, type Mock, type MockInstance } from 'vitest';

import { requestBuildPage, type BuildPageRequestOutcome } from '../build-page-request';

describe('requestBuildPage send diagnostics', (): void => {
  beforeEach((): void => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_PARENT_ORIGIN', 'http://localhost:3000');
  });

  afterEach((): void => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it.each([
    new DOMException('Blocked send', 'SecurityError'),
    new Error('postMessage failed'),
  ])('logs the path and original send error: %s', (error: Error): void => {
    const warn: MockInstance<typeof console.warn> = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const postMessage: MockInstance<Window['postMessage']> = vi.spyOn(window.parent, 'postMessage').mockImplementation((): never => {
      throw error;
    });
    const onResult: Mock<(outcome: BuildPageRequestOutcome) => void> = vi.fn();

    requestBuildPage({ pathToBuild: '/hours' }, onResult);

    expect(warn).toHaveBeenCalledExactlyOnceWith('[dev-tools] build-page-request send failed', '/hours', error);
    expect(warn.mock.calls[0][2]).toBe(error);
    expect(onResult).toHaveBeenCalledExactlyOnceWith('rejected');
    expect(vi.getTimerCount()).toBe(0);

    const request: { requestId: string } = postMessage.mock.calls[0][0] as { requestId: string };
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: request.requestId, accepted: true },
      origin: 'http://localhost:3000',
      source: window.parent,
    }));
    expect(onResult).toHaveBeenCalledExactlyOnceWith('rejected');
  });

  it.each([true, false])('does not log a send failure for a Builder response: accepted=%s', (accepted: boolean): void => {
    const warn: MockInstance<typeof console.warn> = vi.spyOn(console, 'warn').mockImplementation((): void => {});
    const postMessage: MockInstance<Window['postMessage']> = vi.spyOn(window.parent, 'postMessage').mockImplementation((): void => {});
    const onResult: Mock<(outcome: BuildPageRequestOutcome) => void> = vi.fn();
    const cancel: () => void = requestBuildPage({ pathToBuild: '/hours' }, onResult);
    const request: { requestId: string } = postMessage.mock.calls[0][0] as { requestId: string };

    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: request.requestId, accepted },
      origin: 'http://localhost:3000',
      source: window.parent,
    }));

    expect(onResult).toHaveBeenCalledExactlyOnceWith(accepted ? 'accepted' : 'rejected');
    expect(warn).not.toHaveBeenCalled();
    cancel();
  });
});
