/**
 * @vitest-environment jsdom
 */
/* global MessageEvent, MessageEventSource, Window */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import BuildPageDialog from '../BuildPageDialog';
import PageNotFound from '../PageNotFound';
import { requestBuildPage, type BuildPageRequestOutcome } from '../build-page-request';

interface BuildRequest {
  type: 'build-page-request';
  pathToBuild: string;
  requestId: string;
}

function reply(data: unknown, source: MessageEventSource | null = window.parent): void {
  window.dispatchEvent(new MessageEvent('message', {
    data,
    origin: 'http://localhost:3000',
    source,
  }));
}

describe('build-page requests across Builder versions', (): void => {
  const delivered: BuildRequest[] = [];
  const postMessage: Mock<(data: { type: string }) => void> = vi.fn();

  beforeEach((): void => {
    vi.useFakeTimers();
    delivered.length = 0;
    postMessage.mockReset();
    // The preceding Builder consumes this request without returning a result.
    postMessage.mockImplementation((data: { type: string }): void => {
      if (data.type === 'build-page-request') delivered.push(data as BuildRequest);
    });
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage } as unknown as Window,
    });
    Object.defineProperty(window, 'top', {
      configurable: true,
      value: window.parent,
    });
  });

  afterEach((): void => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reports a legacy delivery as unconfirmed without resending or claiming acceptance', (): void => {
    const onResult: Mock<(outcome: BuildPageRequestOutcome) => void> = vi.fn();
    const cancel: () => void = requestBuildPage({ pathToBuild: '/hours' }, onResult);

    expect(delivered.map((request: BuildRequest): string => request.pathToBuild)).toEqual(['/hours']);
    vi.advanceTimersByTime(4_999);
    expect(onResult).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onResult).toHaveBeenCalledExactlyOnceWith('unconfirmed');
    vi.advanceTimersByTime(60_000);
    expect(delivered).toHaveLength(1);
    expect(onResult).toHaveBeenCalledTimes(1);
    cancel();
  });

  it.each([true, false])('handles a late acknowledgment with accepted=%s', (accepted: boolean): void => {
    const onResult: Mock<(outcome: BuildPageRequestOutcome) => void> = vi.fn();
    requestBuildPage({ pathToBuild: '/hours' }, onResult);
    const result: object = { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: delivered[0].requestId, accepted };

    vi.advanceTimersByTime(5_000);
    reply(result);
    expect(onResult.mock.calls).toEqual([['unconfirmed'], [accepted ? 'accepted' : 'rejected']]);
    reply(result);
    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it('keeps validating the sender and request after the fallback', (): void => {
    const onResult: Mock<(outcome: BuildPageRequestOutcome) => void> = vi.fn();
    const cancel: () => void = requestBuildPage({ pathToBuild: '/hours' }, onResult);
    const result: object = { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: delivered[0].requestId, accepted: true };

    vi.advanceTimersByTime(5_000);
    reply(result, null);
    reply({ type: 'BUILD_PAGE_REQUEST_RESULT', requestId: 'another-request', accepted: true });
    window.dispatchEvent(new MessageEvent('message', {
      data: result,
      source: window.parent,
      origin: 'https://attacker.example',
    }));
    expect(onResult).toHaveBeenCalledExactlyOnceWith('unconfirmed');
    cancel();
    reply(result);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('cancels both the fallback and acknowledgment when the surface closes early', (): void => {
    const onResult: Mock<(outcome: BuildPageRequestOutcome) => void> = vi.fn();
    const cancel: () => void = requestBuildPage({ pathToBuild: '/hours' }, onResult);

    cancel();
    vi.advanceTimersByTime(5_000);
    reply({ type: 'BUILD_PAGE_REQUEST_RESULT', requestId: delivered[0].requestId, accepted: true });
    expect(onResult).not.toHaveBeenCalled();
  });

  it('clears an unconfirmed request when navigating to another missing page', (): void => {
    render(
      <MemoryRouter initialEntries={['/hours']}>
        <Link to="/menu">Menu</Link>
        <PageNotFound />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Build this page' }));
    act((): void => {
      vi.advanceTimersByTime(5_000);
    });

    fireEvent.click(screen.getByRole('link', { name: 'Menu' }));
    act((): void => reply({ type: 'BUILD_PAGE_REQUEST_RESULT', requestId: delivered[0].requestId, accepted: true }));
    expect(screen.queryByText(/could not confirm it/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Build this page' }));
    expect(delivered.map((request: BuildRequest): string => request.pathToBuild)).toEqual(['/hours', '/menu']);
  });

  describe.each(['dialog', 'missing-page'] as const)('%s surface', (surface: 'dialog' | 'missing-page'): void => {
    const onDismiss: Mock<() => void> = vi.fn();
    const onAccept: Mock<() => void> = vi.fn();

    beforeEach((): void => {
      onDismiss.mockClear();
      onAccept.mockClear();
      if (surface === 'dialog') {
        render(<BuildPageDialog path="/hours" onDismiss={onDismiss} onAccept={onAccept} />);
      } else {
        render(<MemoryRouter initialEntries={['/hours']}><PageNotFound /></MemoryRouter>);
      }
    });

    function submitAndWait(): void {
      fireEvent.click(screen.getByRole('button', { name: 'Build this page' }));
      act((): void => {
        vi.advanceTimersByTime(5_000);
      });
    }

    it('directs legacy users to chat without offering a duplicate request', (): void => {
      submitAndWait();
      expect(screen.getByText(/could not confirm it/)).toBeDefined();
      expect(screen.getByRole('status').textContent).toContain('could not confirm it');
      expect(screen.queryByRole('button', { name: 'Build this page' })).toBeNull();
      expect(screen.queryByText('Processing...')).toBeNull();
      expect(onAccept).not.toHaveBeenCalled();
      expect(onDismiss).not.toHaveBeenCalled();

      act((): void => {
        reply({ type: 'AGENT_PROCESSING_STATE', isProcessing: true });
        reply({ type: 'AGENT_PROCESSING_STATE', isProcessing: false });
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.queryByRole('button', { name: 'Build this page' })).toBeNull();
      expect(delivered).toHaveLength(1);
    });

    it('allows retry only when a late response confirms rejection', (): void => {
      submitAndWait();
      act((): void => reply({ type: 'BUILD_PAGE_REQUEST_RESULT', requestId: delivered[0].requestId, accepted: false }));

      expect(screen.queryByText(/could not confirm it/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Build this page' }));
      expect(delivered).toHaveLength(2);
      expect(delivered[1].requestId).not.toBe(delivered[0].requestId);
    });

    it('handles late acceptance as a confirmed submission', (): void => {
      submitAndWait();
      act((): void => reply({ type: 'BUILD_PAGE_REQUEST_RESULT', requestId: delivered[0].requestId, accepted: true }));

      expect(screen.queryByText(/could not confirm it/)).toBeNull();
      if (surface === 'dialog') {
        expect(onAccept).toHaveBeenCalledTimes(1);
        expect(onDismiss).toHaveBeenCalledTimes(1);
      } else {
        expect(screen.getByText(/Airo is on it/)).toBeDefined();
        expect(screen.queryByRole('button', { name: 'Build this page' })).toBeNull();
      }
    });

    it('removes the pending listener when the surface unmounts', (): void => {
      submitAndWait();
      cleanup();
      act((): void => reply({ type: 'BUILD_PAGE_REQUEST_RESULT', requestId: delivered[0].requestId, accepted: true }));
      expect(onAccept).not.toHaveBeenCalled();
      expect(onDismiss).not.toHaveBeenCalled();
    });
  });
});
