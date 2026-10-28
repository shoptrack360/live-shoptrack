// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sendMock } = vi.hoisted((): { sendMock: ReturnType<typeof vi.fn> } => ({
  sendMock: vi.fn(),
}));

vi.mock('../utils/eventBus', async (importOriginal): Promise<object> => ({
  ...(await importOriginal<typeof import('../utils/eventBus')>()),
  send: sendMock,
}));

import {
  type BootProbe,
  checkHmrLiveness,
  createLivenessState,
  type HeartbeatProbe,
  type HmrLivenessState,
  initHmrLiveness,
  probeBootId,
  probeHmrHeartbeat,
} from '../hmr-liveness';
import {
  HMR_LIVENESS_PING_EVENT,
  HMR_LIVENESS_PONG_EVENT,
} from '../hmr-boot-path';

interface HotChannelHarness {
  hot: {
    send: (event: string, data?: unknown) => void;
    on: (event: string, callback: (payload: unknown) => void) => void;
    off: (event: string, callback: (payload: unknown) => void) => void;
  };
  send: ReturnType<typeof vi.fn>;
  emit: (event: string, payload: unknown) => void;
}

function createHotChannel(): HotChannelHarness {
  const listeners: Map<string, Set<(payload: unknown) => void>> =
    new Map<string, Set<(payload: unknown) => void>>();
  const send: ReturnType<typeof vi.fn> = vi.fn();
  return {
    hot: {
      send,
      on: (event: string, callback: (payload: unknown) => void): void => {
        const callbacks: Set<(payload: unknown) => void> =
          listeners.get(event) ?? new Set<(payload: unknown) => void>();
        callbacks.add(callback);
        listeners.set(event, callbacks);
      },
      off: (event: string, callback: (payload: unknown) => void): void => {
        listeners.get(event)?.delete(callback);
      },
    },
    send,
    emit: (event: string, payload: unknown): void => {
      listeners.get(event)?.forEach((callback: (value: unknown) => void): void => {
        callback(payload);
      });
    },
  };
}

function ok(
  bootId: string,
  heartbeatSupported: boolean = false,
): () => Promise<BootProbe> {
  return (): Promise<BootProbe> =>
    Promise.resolve({ ok: true, bootId, heartbeatSupported });
}

function makeDeps(
  state: HmrLivenessState,
  probe: () => Promise<BootProbe>,
  nowMs: number = 1_000,
  heartbeatProbe: () => Promise<HeartbeatProbe> =
    (): Promise<HeartbeatProbe> => Promise.resolve({ ok: true }),
): {
  state: HmrLivenessState;
  probe: () => Promise<BootProbe>;
  heartbeat: ReturnType<typeof vi.fn>;
  report: ReturnType<typeof vi.fn>;
  now: () => number;
  onProbeFailure: ReturnType<typeof vi.fn>;
} {
  return {
    state,
    probe,
    heartbeat: vi.fn(heartbeatProbe),
    report: vi.fn(),
    now: (): number => nowMs,
    onProbeFailure: vi.fn(),
  };
}

describe('probeBootId', () => {
  it('returns the boot ID from a valid response', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({
      ok: true,
      json: (): Promise<{ bootId: string; heartbeatSupported: boolean }> =>
        Promise.resolve({ bootId: 'boot-1', heartbeatSupported: true }),
    });

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: true,
      bootId: 'boot-1',
      heartbeatSupported: true,
    });
  });

  it('treats an older boot endpoint as not supporting heartbeats', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({
      ok: true,
      json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
    });

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: true,
      bootId: 'boot-1',
      heartbeatSupported: false,
    });
  });

  it('fails closed for an unavailable endpoint', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    });

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'status 503',
      retryable: true,
    });
  });

  it('does not retry an endpoint that does not support the boot probe', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
    });

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'status 404',
      retryable: false,
    });
  });

  it('rejects a malformed response', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({
      ok: true,
      json: (): Promise<{ bootId: number }> => Promise.resolve({ bootId: 42 }),
    });

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'malformed payload',
      retryable: false,
    });
  });

  it('rejects a response body that is not JSON without retrying', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({
      ok: true,
      json: (): Promise<never> => Promise.reject(new SyntaxError('invalid JSON')),
    });

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'malformed payload',
      retryable: false,
    });
  });

  it('marks an aborted response body as retryable', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({
      ok: true,
      json: (): Promise<never> =>
        Promise.reject(new DOMException('body read aborted', 'AbortError')),
    });

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'AbortError: body read aborted',
      retryable: true,
    });
  });

  it('fails closed when the boot probe throws', async () => {
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn().mockRejectedValue(
      new Error('network unavailable'),
    );

    await expect(probeBootId(fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'network unavailable',
      retryable: true,
    });
  });

  it('aborts a boot probe that exceeds its timeout', async () => {
    vi.useFakeTimers();
    const fetchImpl: ReturnType<typeof vi.fn> = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        new Promise<Response>(
          (_resolve: (value: Response | PromiseLike<Response>) => void, reject: (reason?: unknown) => void): void => {
            init?.signal?.addEventListener('abort', (): void => {
              reject(new Error('probe aborted'));
            });
          },
        ),
    );

    const result: Promise<BootProbe> = probeBootId(
      fetchImpl as unknown as typeof fetch,
      10,
    );
    await vi.advanceTimersByTimeAsync(10);

    await expect(result).resolves.toEqual({
      ok: false,
      reason: 'probe aborted',
      retryable: true,
    });
    vi.useRealTimers();
  });
});

describe('probeHmrHeartbeat', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('confirms that the existing HMR channel carries a matching pong', async () => {
    const channel: HotChannelHarness = createHotChannel();
    const result: Promise<HeartbeatProbe> = probeHmrHeartbeat(
      channel.hot,
      3_000,
      'probe-1',
    );

    expect(channel.send).toHaveBeenCalledWith(
      HMR_LIVENESS_PING_EVENT,
      { probeId: 'probe-1' },
    );
    channel.emit(HMR_LIVENESS_PONG_EVENT, { probeId: 'another-probe' });
    channel.emit(HMR_LIVENESS_PONG_EVENT, { probeId: 'probe-1' });

    await expect(result).resolves.toEqual({ ok: true });
  });

  it('times out when the existing HMR channel does not return a pong', async () => {
    vi.useFakeTimers();
    const channel: HotChannelHarness = createHotChannel();
    const result: Promise<HeartbeatProbe> = probeHmrHeartbeat(
      channel.hot,
      3_000,
      'probe-1',
    );

    await vi.advanceTimersByTimeAsync(3_000);

    await expect(result).resolves.toEqual({
      ok: false,
      reason: 'heartbeat timed out',
    });
  });

  it('removes the heartbeat listener when the monitor is disposed', async () => {
    const channel: HotChannelHarness = createHotChannel();
    const controller: AbortController = new AbortController();
    const result: Promise<HeartbeatProbe> = probeHmrHeartbeat(
      channel.hot,
      3_000,
      'probe-1',
      controller.signal,
    );

    controller.abort();

    await expect(result).resolves.toEqual({
      ok: false,
      reason: 'heartbeat aborted',
    });
  });

  it('does not send a heartbeat when the monitor is already disposed', async () => {
    const channel: HotChannelHarness = createHotChannel();
    const controller: AbortController = new AbortController();
    controller.abort();

    await expect(
      probeHmrHeartbeat(channel.hot, 3_000, 'probe-1', controller.signal),
    ).resolves.toEqual({
      ok: false,
      reason: 'heartbeat aborted',
    });
    expect(channel.send).not.toHaveBeenCalled();
  });

  it('reports a synchronous HMR send failure', async () => {
    const channel: HotChannelHarness = createHotChannel();
    channel.send.mockImplementation((): never => {
      throw new Error('socket unavailable');
    });

    await expect(
      probeHmrHeartbeat(channel.hot, 3_000, 'probe-1'),
    ).resolves.toEqual({
      ok: false,
      reason: 'socket unavailable',
    });
  });
});

describe('checkHmrLiveness', () => {
  it('records the first boot ID without reporting staleness', async () => {
    const state: HmrLivenessState = createLivenessState(1_000);
    const deps: ReturnType<typeof makeDeps> = makeDeps(state, ok('boot-1'));

    await checkHmrLiveness('load', deps);

    expect(state.knownBootId).toBe('boot-1');
    expect(deps.report).not.toHaveBeenCalled();
    expect(deps.heartbeat).not.toHaveBeenCalled();
  });

  it('reports when the server boot ID changes', async () => {
    const state: HmrLivenessState = {
      knownBootId: 'boot-1',
      lastGoodAt: 1_000,
    };
    const deps: ReturnType<typeof makeDeps> = makeDeps(state, ok('boot-2'), 61_000);

    await checkHmrLiveness('parent-request', deps);

    expect(deps.report).toHaveBeenCalledWith({
      serverChanged: true,
      staleMs: 60_000,
      trigger: 'parent-request',
    });
  });

  it('does not report when the endpoint cannot prove the preview is stale', async () => {
    const state: HmrLivenessState = {
      knownBootId: 'boot-1',
      lastGoodAt: 1_000,
    };
    const deps: ReturnType<typeof makeDeps> = makeDeps(
      state,
      (): Promise<BootProbe> =>
        Promise.resolve({ ok: false, reason: 'offline', retryable: false }),
    );

    await checkHmrLiveness('parent-request', deps);

    expect(deps.report).not.toHaveBeenCalled();
    expect(deps.onProbeFailure).toHaveBeenCalledWith('offline', false);
  });

  it('refreshes the last-good time while the server and websocket stay healthy', async () => {
    const state: HmrLivenessState = {
      knownBootId: 'boot-1',
      lastGoodAt: 1_000,
    };
    const deps: ReturnType<typeof makeDeps> = makeDeps(
      state,
      ok('boot-1', true),
      61_000,
    );

    await checkHmrLiveness('parent-request', deps);

    expect(state.lastGoodAt).toBe(61_000);
    expect(deps.heartbeat).toHaveBeenCalledTimes(1);
    expect(deps.report).not.toHaveBeenCalled();
  });

  it('accepts a delayed HMR connection after a second heartbeat succeeds', async () => {
    const state: HmrLivenessState = {
      knownBootId: 'boot-1',
      lastGoodAt: 1_000,
    };
    const heartbeatResults: HeartbeatProbe[] = [
      { ok: false, reason: 'heartbeat timed out' },
      { ok: true },
    ];
    const deps: ReturnType<typeof makeDeps> = makeDeps(
      state,
      ok('boot-1', true),
      61_000,
      (): Promise<HeartbeatProbe> =>
        Promise.resolve(heartbeatResults.shift() ?? { ok: true }),
    );

    await checkHmrLiveness('parent-request', deps);

    expect(deps.heartbeat).toHaveBeenCalledTimes(2);
    expect(deps.report).not.toHaveBeenCalled();
    expect(state.lastGoodAt).toBe(61_000);
  });

  it('reports staleness when Vite is unchanged and two HMR heartbeats miss their pong', async () => {
    const state: HmrLivenessState = {
      knownBootId: 'boot-1',
      lastGoodAt: 1_000,
    };
    const deps: ReturnType<typeof makeDeps> = makeDeps(
      state,
      ok('boot-1', true),
      61_000,
      (): Promise<HeartbeatProbe> =>
        Promise.resolve({ ok: false, reason: 'heartbeat timed out' }),
    );

    await checkHmrLiveness('parent-request', deps);

    expect(deps.report).toHaveBeenCalledWith({
      serverChanged: false,
      staleMs: 60_000,
      trigger: 'parent-request',
    });
    expect(deps.heartbeat).toHaveBeenCalledTimes(2);
    expect(state.lastGoodAt).toBe(1_000);
  });

  it('keeps boot-ID-only behavior for a server without heartbeat support', async () => {
    const state: HmrLivenessState = {
      knownBootId: 'boot-1',
      lastGoodAt: 1_000,
    };
    const deps: ReturnType<typeof makeDeps> = makeDeps(state, ok('boot-1'), 61_000);

    await checkHmrLiveness('parent-request', deps);

    expect(deps.heartbeat).not.toHaveBeenCalled();
    expect(deps.report).not.toHaveBeenCalled();
    expect(state.lastGoodAt).toBe(61_000);
  });
});

describe('initHmrLiveness', () => {
  beforeEach(() => {
    vi.stubEnv('MODE', 'development');
    sendMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('reports a changed server through the real parent-message listener', async () => {
    const bootIds: string[] = ['boot-1', 'boot-2'];
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> =>
        Promise.resolve({ bootId: bootIds.shift() ?? 'boot-2' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));

    await vi.waitFor((): void => {
      expect(sendMock).toHaveBeenCalledWith({
        type: 'HMR_STALE',
        serverChanged: true,
        staleMs: expect.any(Number),
        trigger: 'parent-request',
      });
    });
    dispose();
  });

  it('rechecks a changed server after the focused editable field loses focus', async () => {
    const bootIds: string[] = ['boot-1', 'boot-2'];
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> =>
        Promise.resolve({ bootId: bootIds.shift() ?? 'boot-2' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const input: HTMLInputElement = document.createElement('input');
    document.body.append(input);
    input.focus();
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(sendMock).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'HMR_STALE' }));
    input.blur();
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(sendMock).toHaveBeenCalledWith({
      type: 'HMR_STALE',
      serverChanged: true,
      staleMs: expect.any(Number),
      trigger: 'parent-request',
    });
    dispose();
    input.remove();
  });

  it('does not replay a stale report when the focus-exit recheck is healthy', async () => {
    const bootIds: string[] = ['boot-1', 'boot-2', 'boot-1'];
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> =>
        Promise.resolve({ bootId: bootIds.shift() ?? 'boot-1' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const input: HTMLInputElement = document.createElement('input');
    document.body.append(input);
    input.focus();
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(2));
    input.blur();
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(3));

    expect(sendMock).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'HMR_STALE' }));
    dispose();
    input.remove();
  });

  it('grants reload safety only after the focused editable field loses focus', async () => {
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const input: HTMLInputElement = document.createElement('input');
    document.body.append(input);
    input.focus();
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_RELOAD_SAFETY', requestId: 'safety-1' },
    }));
    expect(sendMock).not.toHaveBeenCalledWith({
      type: 'HMR_RELOAD_SAFE',
      requestId: 'safety-1',
    });

    input.blur();
    await vi.waitFor((): void => {
      expect(sendMock).toHaveBeenCalledWith({
        type: 'HMR_RELOAD_SAFE',
        requestId: 'safety-1',
      });
    });
    dispose();
    input.remove();
  });

  it('grants reload safety immediately when no editable field has focus', async () => {
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_RELOAD_SAFETY', requestId: 'safety-1' },
    }));

    expect(sendMock).toHaveBeenCalledWith({
      type: 'HMR_RELOAD_SAFE',
      requestId: 'safety-1',
    });
    dispose();
  });

  it('cancels pending reload safety when disposed during focus exit', async () => {
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const input: HTMLInputElement = document.createElement('input');
    document.body.append(input);
    input.focus();
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_RELOAD_SAFETY', requestId: 'safety-1' },
    }));

    input.blur();
    dispose();
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0);
    });

    expect(sendMock).not.toHaveBeenCalledWith({
      type: 'HMR_RELOAD_SAFE',
      requestId: 'safety-1',
    });
    input.remove();
  });

  it('rechecks a transient boot failure and detects the restarted server', async () => {
    vi.useFakeTimers();
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-2' }),
      });
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sendMock).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'HMR_STALE' }));

    await vi.advanceTimersByTimeAsync(1_000);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sendMock).toHaveBeenCalledWith({
      type: 'HMR_STALE',
      serverChanged: true,
      staleMs: expect.any(Number),
      trigger: 'parent-request',
    });
    dispose();
  });

  it('stops after two retries without treating probe failure as staleness', async () => {
    vi.useFakeTimers();
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
      })
      .mockResolvedValue({ ok: false, status: 503 });
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.advanceTimersByTimeAsync(0);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith({
      type: 'HMR_LIVENESS_PROBE_FAILED',
      reason: 'status 503',
      trigger: 'parent-request',
    });
    expect(sendMock).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'HMR_STALE' }));
    dispose();
  });

  it('does not retry a non-transient boot failure', async () => {
    vi.useFakeTimers();
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 404 });
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.advanceTimersByTimeAsync(0);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await vi.advanceTimersByTimeAsync(10_000);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sendMock).toHaveBeenCalledWith({
      type: 'HMR_LIVENESS_PROBE_FAILED',
      reason: 'status 404',
      trigger: 'parent-request',
    });
    dispose();
  });

  it('cancels a pending boot retry when the monitor is disposed', async () => {
    vi.useFakeTimers();
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 503 });
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.advanceTimersByTimeAsync(0);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await vi.advanceTimersByTimeAsync(0);
    dispose();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ignores an in-flight retry after a newer parent request supersedes it', async () => {
    vi.useFakeTimers();
    const pendingRetry: {
      resolve: ((value: object) => void) | null;
    } = { resolve: null };
    const retryResponse: Promise<object> = new Promise<object>(
      (resolve: (value: object | PromiseLike<object>) => void): void => {
        pendingRetry.resolve = resolve;
      },
    );
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockReturnValueOnce(retryResponse)
      .mockResolvedValueOnce({
        ok: true,
        json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
      });
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.advanceTimersByTimeAsync(0);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    const resolveRetry: ((value: object) => void) | null = pendingRetry.resolve;
    if (resolveRetry === null) throw new Error('retry probe did not start');
    resolveRetry({ ok: false, status: 503 });
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sendMock).not.toHaveBeenCalled();
    dispose();
  });

  it.each([
    { label: 'empty', origin: '' },
    { label: 'disallowed', origin: 'https://evil.example.com' },
  ])('ignores a parent request from an $label origin', async ({
    origin,
  }: {
    label: string;
    origin: string;
  }) => {
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));
    fetchMock.mockClear();
    sendMock.mockClear();

    window.dispatchEvent(new MessageEvent('message', {
      origin,
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
    dispose();
  });

  it('does not probe when the page becomes visible', async () => {
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const visibilitySpy: ReturnType<typeof vi.spyOn> = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('visible');
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));
    fetchMock.mockClear();

    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
    visibilitySpy.mockRestore();
    dispose();
  });

  it('removes the parent-message listener on dispose', async () => {
    const fetchMock: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<object> => ({
      ok: true,
      json: (): Promise<{ bootId: string }> => Promise.resolve({ bootId: 'boot-1' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const channel: HotChannelHarness = createHotChannel();
    const dispose: () => void = initHmrLiveness(channel.hot);
    await vi.waitFor((): void => expect(fetchMock).toHaveBeenCalledTimes(1));
    dispose();
    fetchMock.mockClear();

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'CHECK_HMR_LIVENESS' },
    }));
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
