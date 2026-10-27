/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import BuildPageDialog from '../BuildPageDialog';

function mockParentAvailable(): void {
  Object.defineProperty(window, 'parent', {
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

describe('BuildPageDialog', () => {
  beforeEach(() => {
    mockParentAvailable();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the page name formatted from the path', () => {
    render(<BuildPageDialog path="/services/detailing" onDismiss={vi.fn()} />);
    const body = screen.getByText(/Detailing is planned for your project/);
    expect(body).not.toBeNull();
    expect(body.tagName).toBe('P');
  });

  it('formats the root path as "This page"', () => {
    render(<BuildPageDialog path="/" onDismiss={vi.fn()} />);
    expect(screen.getByText(/This page is planned for your project/)).not.toBeNull();
  });

  it('sends build-page-request with the path from props on "Build this page" click', () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    render(<BuildPageDialog path="/about" onDismiss={vi.fn()} />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    const request = getBuildRequest(postSpy);
    expect(request.pathToBuild).toBe('/about');
    expect(request.requestId).toEqual(expect.any(String));
  });

  it('calls onDismiss on "Close" click', () => {
    const onDismiss = vi.fn();
    render(<BuildPageDialog path="/about" onDismiss={onDismiss} />);

    act(() => {
      fireEvent.click(screen.getByText('Close'));
    });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('calls onDismiss on Escape key', () => {
    const onDismiss = vi.fn();
    render(<BuildPageDialog path="/about" onDismiss={onDismiss} />);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('disables the build button and shows busy copy while the agent is processing', () => {
    render(<BuildPageDialog path="/about" onDismiss={vi.fn()} />);

    dispatchAgentProcessing(true);

    expect(screen.getByText('Processing...')).not.toBeNull();
    expect(screen.queryByText('Build this page')).toBeNull();
    expect(screen.getByText(/finishing another task/)).not.toBeNull();

    dispatchAgentProcessing(false);

    expect(screen.getByText('Build this page')).not.toBeNull();
  });

  it('dismisses itself only after the Builder accepts the request', () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const onDismiss = vi.fn();
    render(<BuildPageDialog path="/hours" onDismiss={onDismiss} />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    expect(onDismiss).not.toHaveBeenCalled();

    dispatchBuildPageResult(getBuildRequest(postSpy).requestId, true);

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('accepts the submission before dismissing so the parent skips the teaser scroll', () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const onDismiss = vi.fn();
    const onAccept = vi.fn();
    render(<BuildPageDialog path="/hours" onDismiss={onDismiss} onAccept={onAccept} />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    dispatchBuildPageResult(getBuildRequest(postSpy).requestId, true);

    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onAccept.mock.invocationCallOrder[0]).toBeLessThan(onDismiss.mock.invocationCallOrder[0]);
  });

  it('restores the build action after the Builder rejects the request', () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const onDismiss = vi.fn();
    render(<BuildPageDialog path="/hours" onDismiss={onDismiss} />);

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    expect(screen.getByText('Processing...')).not.toBeNull();

    dispatchBuildPageResult(getBuildRequest(postSpy).requestId, false);

    expect(screen.getByText('Build this page')).not.toBeNull();
    expect(screen.queryByText('Processing...')).toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('sends nothing when the build button is clicked while the agent is mid-turn', () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    const onDismiss = vi.fn();
    render(<BuildPageDialog path="/about" onDismiss={onDismiss} />);

    dispatchAgentProcessing(true);
    act(() => {
      fireEvent.click(screen.getByText('Processing...'));
    });

    const buildCalls = postSpy.mock.calls.filter(
      (call) => (call[0] as { type?: string })?.type === 'build-page-request',
    );
    expect(buildCalls.length).toBe(0);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('requests initial processing state on mount', () => {
    const postSpy = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: postSpy } as unknown as Window,
    });
    render(<BuildPageDialog path="/about" onDismiss={vi.fn()} />);

    const requestCall = postSpy.mock.calls.find(
      (call) => (call[0] as { type?: string })?.type === 'request-processing-state',
    );
    expect(requestCall).not.toBeUndefined();
  });
});
