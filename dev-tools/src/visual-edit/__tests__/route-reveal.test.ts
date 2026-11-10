import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyCheckpoint,
  prepareCheckpointReload,
  revealRouteAfterCheckpoint,
} from '../checkpoint-client';
import {
  createAiroBrowserRouter,
  getMountedRouteRegistry,
  registerMountedAiroRouter,
} from '../../router-contract';
import {
  resetInlineEditActivityForTest,
  setInlineEditActive,
} from '../../utils/inline-edit-activity';

const disposers: (() => void)[] = [];
function mountRoute(includeNewRoute: boolean): void {
  const router = createAiroBrowserRouter(
    [
      { path: '/', element: null },
      ...(includeNewRoute ? [{ path: '/new-page', element: null }] : []),
      { id: 'airo-not-found', path: '*', element: null },
    ],
    { notFoundRouteId: 'airo-not-found' }
  );
  disposers.push(() => router.dispose(), registerMountedAiroRouter(router));
}
function unmount(): void {
  disposers
    .splice(0)
    .reverse()
    .forEach((dispose) => dispose());
}
function dependencies() {
  return {
    checkpoint: vi.fn(async (_check: () => void): Promise<void> => undefined),
    matchesRoute: (): boolean | null => getMountedRouteRegistry()?.matches('/new-page') ?? null,
    prepareReload: vi.fn(async (): Promise<void> => undefined),
    navigate: vi.fn(),
    reload: vi.fn(),
    isCurrent: (): boolean => true,
  };
}

describe('revealing a newly built route', () => {
  afterEach(() => {
    unmount();
    resetInlineEditActivityForTest();
    delete window.__airoVisualSource;
    vi.useRealTimers();
  });

  it('applies held HMR and uses the replacement mounted router before navigating', async () => {
    mountRoute(false);
    expect(getMountedRouteRegistry()?.matches('/new-page')).toBe(false);
    const deps = dependencies();
    const listeners = new Map<string, (data: unknown) => void>();
    const hot = {
      on: (event: string, handler: (data: unknown) => void): void => {
        listeners.set(event, handler);
      },
      off: (event: string): void => {
        listeners.delete(event);
      },
      send: vi.fn((event: string, data: { id: string }): void => {
        if (event === 'airo:hmr-checkpoint') {
          expect(deps.navigate).not.toHaveBeenCalled();
          unmount();
          mountRoute(true);
          listeners.get('airo:hmr-checkpoint-result')?.({
            id: data.id,
            status: 'dispatched',
            updates: [],
          });
        }
      }),
    } as unknown as NonNullable<ImportMeta['hot']>;
    const refresh = vi.fn(async (): Promise<string> => {
      window.__airoVisualSource = { initialRevision: 'revision', revision: 'revision' };
      return 'revision';
    });
    deps.checkpoint.mockImplementation((check) => applyCheckpoint(hot, refresh, check));

    await expect(revealRouteAfterCheckpoint(deps)).resolves.toBe('navigated');
    expect(deps.navigate).toHaveBeenCalledTimes(1);
    expect(deps.reload).not.toHaveBeenCalled();
    expect(hot.send).toHaveBeenCalledWith('airo:hmr-checkpoint-applied', expect.anything());
    expect(listeners.size).toBe(0);
  });

  it('reloads once when the applied source still has no mounted route', async () => {
    vi.useFakeTimers();
    mountRoute(false);
    const deps = dependencies();
    const result = revealRouteAfterCheckpoint(deps);
    await vi.advanceTimersByTimeAsync(500);
    await expect(result).resolves.toBe('reloading');
    expect(deps.prepareReload).toHaveBeenCalledTimes(1);
    expect(deps.reload).toHaveBeenCalledTimes(1);
    expect(deps.navigate).not.toHaveBeenCalled();
  });

  it.each(['checkpoint_blocked', 'checkpoint_busy', 'checkpoint_failed', 'checkpoint_superseded'])(
    'does not reload on %s',
    async (code) => {
      const deps = dependencies();
      deps.checkpoint.mockRejectedValueOnce(new Error(code));
      await expect(revealRouteAfterCheckpoint(deps)).rejects.toThrow(code);
      expect(deps.prepareReload).not.toHaveBeenCalled();
      expect(deps.navigate).not.toHaveBeenCalled();
      expect(deps.reload).not.toHaveBeenCalled();
    }
  );

  it('preserves an open inline edit when a checkpoint requires reload', async () => {
    setInlineEditActive(true);
    const deps = dependencies();
    deps.checkpoint.mockRejectedValueOnce(new Error('reload_required'));
    deps.prepareReload.mockImplementation(() =>
      prepareCheckpointReload({} as NonNullable<ImportMeta['hot']>)
    );
    await expect(revealRouteAfterCheckpoint(deps)).rejects.toThrow('checkpoint_blocked');
    expect(deps.reload).not.toHaveBeenCalled();
  });

  it.each(['checkpoint', 'permission'] as const)(
    'does not act after ownership changes during %s',
    async (stage) => {
      const state = { current: true };
      const deps = { ...dependencies(), isCurrent: (): boolean => state.current };
      if (stage === 'checkpoint')
        deps.checkpoint.mockImplementationOnce(async () => {
          state.current = false;
        });
      else {
        deps.checkpoint.mockRejectedValueOnce(new Error('reload_required'));
        deps.prepareReload.mockImplementationOnce(async () => {
          state.current = false;
        });
      }
      await expect(revealRouteAfterCheckpoint(deps)).rejects.toThrow('reveal_superseded');
      expect(deps.navigate).not.toHaveBeenCalled();
      expect(deps.reload).not.toHaveBeenCalled();
    }
  );

  it('bounds a stalled checkpoint and ignores its late completion', async () => {
    vi.useFakeTimers();
    mountRoute(true);
    const state: { finish?: () => void } = {};
    const deps = dependencies();
    deps.checkpoint.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          state.finish = resolve;
        })
    );
    const result = expect(revealRouteAfterCheckpoint(deps)).rejects.toThrow('reveal_timeout');
    await vi.advanceTimersByTimeAsync(8000);
    await result;
    state.finish?.();
    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.navigate).not.toHaveBeenCalled();
    expect(deps.reload).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
