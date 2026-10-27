/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';

vi.mock('react-router', () => ({
  useLocation: vi.fn(() => ({ pathname: '/hours' })),
  useNavigate: vi.fn(() => vi.fn()),
}));

function mockEmbeddedInBuilder(): void {
  Object.defineProperty(window, 'parent', {
    configurable: true,
    value: { postMessage: vi.fn() } as unknown as Window,
  });
  Object.defineProperty(window, 'top', {
    configurable: true,
    value: { postMessage: vi.fn() } as unknown as Window,
  });
}

function dispatchAgentProcessing(isProcessing: boolean): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'AGENT_PROCESSING_STATE', isProcessing },
        origin: 'http://localhost:3000',
      }),
    );
  });
}

function dispatchBuildPageResult(requestId: string, accepted: boolean): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId, accepted },
        origin: 'http://localhost:3000',
        source: window.parent,
      }),
    );
  });
}

function getBuildRequest(postSpy: ReturnType<typeof vi.fn>): { requestId: string; pathToBuild: string } {
  const call = postSpy.mock.calls.find(
    (candidate) => (candidate[0] as { type?: string })?.type === 'build-page-request',
  );
  if (!call) throw new Error('Expected a build-page-request');
  return call[0] as { requestId: string; pathToBuild: string };
}

describe('PageNotFound — single-shot CTA', () => {
  beforeEach(() => {
    mockEmbeddedInBuilder();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('sends a build request on the first CTA click', async () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const { default: PageNotFound } = await import('../PageNotFound');
    render(<PageNotFound />);

    const body = screen.getByText(/Hours is planned for your project/);
    expect(body.tagName).toBe('P');

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    const request = getBuildRequest(postSpy);
    expect(request.pathToBuild).toBe('/hours');
    expect(request.requestId).toEqual(expect.any(String));
  });

  it('does not re-enable the build CTA after the agent returns to idle', async () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const { default: PageNotFound } = await import('../PageNotFound');
    render(<PageNotFound />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    dispatchBuildPageResult(getBuildRequest(postSpy).requestId, true);

    dispatchAgentProcessing(true);
    dispatchAgentProcessing(false);

    expect(screen.queryByText('Build this page')).toBeNull();
  });

  // This surface is a route, not an overlay — there is nothing behind it to
  // return to, so it stays mounted and has to say where the exchange moved.
  it('points the user at chat once the build request is accepted', async () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const { default: PageNotFound } = await import('../PageNotFound');
    render(<PageNotFound />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    dispatchBuildPageResult(getBuildRequest(postSpy).requestId, true);

    expect(screen.getByText(/Check the chat/)).not.toBeNull();
    expect(screen.queryByText(/finishing another task/)).toBeNull();
    expect(screen.queryByText('Processing...')).toBeNull();
  });

  it('resets to an active CTA on a fresh mount for a different pathname', async () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const { useLocation } = await import('react-router');
    const { default: PageNotFound } = await import('../PageNotFound');

    render(<PageNotFound />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });
    dispatchBuildPageResult(getBuildRequest(postSpy).requestId, true);
    dispatchAgentProcessing(true);
    dispatchAgentProcessing(false);
    expect(screen.queryByText('Build this page')).toBeNull();

    cleanup();
    vi.mocked(useLocation).mockReturnValue({ pathname: '/menu' } as ReturnType<typeof useLocation>);

    render(<PageNotFound />);
    expect(screen.getByText('Build this page')).toBeDefined();
  });

  it('restores the CTA when the Builder rejects the request', async () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const { default: PageNotFound } = await import('../PageNotFound');
    render(<PageNotFound />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    expect(screen.getByText('Processing...')).not.toBeNull();
    dispatchBuildPageResult(getBuildRequest(postSpy).requestId, false);

    expect(screen.getByText('Build this page')).not.toBeNull();
    expect(screen.queryByText(/Check the chat/)).toBeNull();
  });
});
