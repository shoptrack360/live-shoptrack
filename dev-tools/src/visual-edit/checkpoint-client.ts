import { isInlineEditActive } from '../utils/inline-edit-activity';
import type { Update } from 'vite';

type Hot = NonNullable<ImportMeta['hot']>;
const updateKey = (update: Update): string =>
  JSON.stringify([update.path, update.acceptedPath, update.timestamp]);

/** Release one pending batch without releasing the owning turn's gate. */
export async function applyCheckpoint(
  hot: Hot,
  refreshSource: () => Promise<string | null>,
  check: () => void = () => undefined
): Promise<void> {
  check();
  const target = await refreshSource();
  check();
  if (!target) throw new Error('source_revision_unavailable');
  const id = window.crypto.randomUUID();
  const state: {
    status?: string;
    expected?: string[];
    failure?: string;
    readinessError?: unknown;
  } = {};
  const applied = new Set<string>();
  const onResult = (data: { id: string; status: string; updates?: Update[] }): void => {
    if (data.id !== id) return;
    state.status = data.status;
    state.expected = data.updates?.map(updateKey);
  };
  const onUpdate = (data: { updates: Update[] }): void => {
    data.updates.forEach((update) => applied.add(updateKey(update)));
  };
  const onInvalidated = (): void => {
    state.failure = 'reload_required';
  };
  const onError = (): void => {
    state.failure = 'checkpoint_failed';
  };
  hot.on('airo:hmr-checkpoint-result', onResult);
  hot.on('vite:afterUpdate', onUpdate);
  hot.on('airo:checkpoint-invalidated', onInvalidated);
  hot.on('vite:error', onError);
  const deadline = Date.now() + 5000;
  try {
    check();
    hot.send('airo:hmr-checkpoint', { id });
    while (Date.now() < deadline) {
      check();
      if (state.failure) throw new Error(state.failure);
      if (state.status && state.status !== 'dispatched') throw new Error(state.status);
      if (state.expected?.every((key) => applied.has(key))) {
        try {
          const revision = await refreshSource();
          check();
          if (state.failure) throw new Error(state.failure);
          if (revision !== target) throw new Error('checkpoint_superseded');
          if (window.__airoVisualSource?.revision === target) {
            hot.send('airo:hmr-checkpoint-applied', { id });
            return;
          }
        } catch (cause: unknown) {
          if (!(cause instanceof Error) || cause.message !== 'source_revision_unavailable')
            throw cause;
          state.readinessError = cause;
        }
      }
      await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
    }
    throw new Error('checkpoint_timeout', { cause: state.readinessError });
  } finally {
    hot.off('airo:hmr-checkpoint-result', onResult);
    hot.off('vite:afterUpdate', onUpdate);
    hot.off('airo:checkpoint-invalidated', onInvalidated);
    hot.off('vite:error', onError);
  }
}

/** Check both the local editor and other WebSocket owners before a caller-authorized reload. */
export async function prepareCheckpointReload(hot: Hot, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  if (isInlineEditActive()) throw new Error('checkpoint_blocked');
  await new Promise<void>((resolve, reject) => {
    const id = window.crypto.randomUUID();
    const cleanup = (): void => {
      window.clearTimeout(timer);
      hot.off('airo:hmr-reload-permission-result', receive);
      signal?.removeEventListener('abort', abort);
    };
    const abort = (): void => {
      cleanup();
      reject(new Error('cancelled', { cause: signal?.reason }));
    };
    const receive = (data: { id: string; permitted: boolean }): void => {
      if (data.id !== id) return;
      cleanup();
      if (!data.permitted || isInlineEditActive()) reject(new Error('checkpoint_blocked'));
      else resolve();
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('checkpoint_timeout'));
    }, 2000);
    hot.on('airo:hmr-reload-permission-result', receive);
    signal?.addEventListener('abort', abort, { once: true });
    hot.send('airo:hmr-reload-permission', { id });
  });
}

/** Apply held source before revealing a route; permit at most one guarded reload. */
export async function revealRouteAfterCheckpoint(deps: {
  checkpoint: (check: () => void) => Promise<void>;
  matchesRoute: () => boolean | null;
  prepareReload: () => Promise<void>;
  navigate: () => void;
  reload: () => void;
  isCurrent: () => boolean;
}): Promise<'navigated' | 'reloading'> {
  const state = { active: true };
  const check = (): void => {
    if (!state.active || !deps.isCurrent()) throw new Error('reveal_superseded');
  };
  const timer: { id?: ReturnType<typeof setTimeout> } = {};
  try {
    return await Promise.race([
      (async (): Promise<'navigated' | 'reloading'> => {
        try {
          check();
          await deps.checkpoint(check);
          check();
          // RouterProvider registers the replacement router in a React effect.
          const mountDeadline = Date.now() + 500;
          while (deps.matchesRoute() !== true && Date.now() < mountDeadline) {
            await new Promise<void>((resolve) => setTimeout(resolve, 50));
            check();
          }
          if (deps.matchesRoute() !== true) throw new Error('reveal_route_unavailable');
          deps.navigate();
          return 'navigated';
        } catch (cause: unknown) {
          check();
          if (
            !(cause instanceof Error) ||
            ![
              'reload_required',
              'checkpoint_timeout',
              'source_revision_unavailable',
              'reveal_route_unavailable',
            ].includes(cause.message)
          )
            throw cause;
          await deps.prepareReload();
          check();
          deps.reload();
          return 'reloading';
        }
      })(),
      new Promise<never>((_resolve, reject) => {
        timer.id = setTimeout(() => {
          state.active = false;
          reject(new Error('reveal_timeout'));
        }, 8000);
      }),
    ]);
  } finally {
    state.active = false;
    clearTimeout(timer.id);
  }
}
