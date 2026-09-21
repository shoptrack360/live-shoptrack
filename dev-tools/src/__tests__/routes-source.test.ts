import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  invalidateRoutesSource,
  loadRoutesSource,
  onRoutesSourceInvalidated,
  wireHmrInvalidation,
  type ViteHotContext,
} from '../routes-source';

type HotListener = (payload: unknown) => void;

interface FakeHot {
  hot: ViteHotContext;
  events(): string[];
  fire(event: string, payload: unknown): void;
}

function fakeHot(): FakeHot {
  const listeners: Map<string, HotListener> = new Map();
  return {
    hot: {
      on(event: string, listener: HotListener): void {
        listeners.set(event, listener);
      },
    },
    events(): string[] {
      return [...listeners.keys()];
    },
    fire(event: string, payload: unknown): void {
      const listener: HotListener | undefined = listeners.get(event);
      if (listener === undefined) throw new Error(`no listener registered for ${event}`);
      listener(payload);
    },
  };
}

// Vite update payloads name the accepting HMR boundary (`path`) and the module it
// accepted (`acceptedPath`). App.tsx self-accepts under React Fast Refresh, so an
// edit to routes.tsx arrives naming only App.tsx in both fields.
const BOUNDARY_UPDATE: unknown = {
  type: 'update',
  updates: [{ type: 'js-update', path: '/src/App.tsx', acceptedPath: '/src/App.tsx' }],
};
const UNRELATED_UPDATE: unknown = {
  type: 'update',
  updates: [
    { type: 'js-update', path: '/src/pages/About.tsx', acceptedPath: '/src/pages/About.tsx' },
  ],
};
const FULL_RELOAD: unknown = { type: 'full-reload', path: '/src/App.tsx' };

describe('wireHmrInvalidation — Vite HMR trust boundary', (): void => {
  const invalidated: ReturnType<typeof vi.fn<() => void>> = vi.fn();
  const fetchMock: ReturnType<typeof vi.fn<() => Promise<Response>>> = vi.fn(
    async (): Promise<Response> => new Response('export const routes = [];'),
  );

  beforeEach((): (() => void) => {
    invalidateRoutesSource();
    invalidated.mockClear();
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
    return onRoutesSourceInvalidated(invalidated);
  });

  afterEach((): void => {
    vi.unstubAllGlobals();
  });

  it('subscribes to both Vite update events', (): void => {
    const fake: FakeHot = fakeHot();
    wireHmrInvalidation(fake.hot);
    expect(fake.events()).toEqual(['vite:beforeUpdate', 'vite:beforeFullReload']);
  });

  it.each([
    ['names only the accepting boundary', BOUNDARY_UPDATE],
    ['names only unrelated files', UNRELATED_UPDATE],
  ])(
    'flushes the cached source on an update that %s',
    async (_label: string, payload: unknown): Promise<void> => {
      const fake: FakeHot = fakeHot();
      wireHmrInvalidation(fake.hot);
      const before: Promise<string | null> = loadRoutesSource();
      await before;

      fake.fire('vite:beforeUpdate', payload);

      expect(invalidated).toHaveBeenCalledTimes(1);
      const after: Promise<string | null> = loadRoutesSource();
      expect(after).not.toBe(before);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('flushes the cached source on a full reload', async (): Promise<void> => {
    const fake: FakeHot = fakeHot();
    wireHmrInvalidation(fake.hot);
    const before: Promise<string | null> = loadRoutesSource();
    await before;

    fake.fire('vite:beforeFullReload', FULL_RELOAD);

    expect(invalidated).toHaveBeenCalledTimes(1);
    expect(loadRoutesSource()).not.toBe(before);
  });

  it('is a no-op without a Vite HMR handle', (): void => {
    expect((): void => wireHmrInvalidation(undefined)).not.toThrow();
    expect(invalidated).not.toHaveBeenCalled();
  });
});
