import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HmrContext, HMRPayload, ModuleNode, Plugin, ViteDevServer, WebSocketClient } from 'vite';

import {
  HMR_BOOT_PATH,
  HMR_LIVENESS_PING_EVENT,
  HMR_LIVENESS_PONG_EVENT,
} from './hmr-boot-path';

type WsSocket = WebSocketClient['socket'];

// Safety fallback: clear the gate if the turn-end signal never arrives.
const GATE_TIMEOUT_MS: number = 5 * 60 * 1000;
const HMR_LIVENESS_PROBE_ID_MAX_LENGTH: number = 128;

// Absolute ceiling on how long an inline edit may hold the gate before the
// preview is force-recovered (AIROBUILD-7781 finding #1). Without this, the
// safety timer below re-armed indefinitely while an edit was held, so a
// customer who opened an editor and walked away never saw the agent's result.
// At this cap the gate opens and a catchup reload is emitted even though an
// edit is still held; the client discards the edit (with a notice) and reloads,
// restoring the recovery guarantee the plain 5-minute timer used to give.
const MAX_EDIT_HOLD_MS: number = 20 * 60 * 1000;

/**
 * Suppresses Vite HMR updates during Develop turns. Airo sessions explicitly
 * opt into native HMR through the existing processing-state relay.
 *
 * Signal path: builder postMessage(AGENT_PROCESSING_STATE) → iframe error-client.ts
 * → import.meta.hot.send('airo:hmr-gate') → this plugin's configureServer handler.
 *
 * State is tracked per WebSocket client so an idle browser tab cannot release the
 * gate held by an active tab editing the same project. The gate clears only when
 * every connected client has sent { active: false } or disconnected.
 *
 * A checkpoint can hot-apply the pending modules while the owning turn stays active.
 * Other owners and inline edits block release. Without a successful checkpoint,
 * when the gate clears after suppressing at least one update, a full-reload is sent
 * so the preview reflects the complete, settled filesystem state. The 5-minute
 * safety timer instead emits `airo:hmr-catchup-reload` so the client can defer
 * that reload while an inline edit is open (AIROBUILD-7781).
 *
 * Edit-hold (AIROBUILD-7781, finding #3): the client also reports `airo:edit-hold`
 * while an inline edit is open/saving. If the safety timer fires while an edit is
 * held, that is a deliberately long edit — not a vanished client — so the timer is
 * extended instead of opening the gate. Opening it would stop suppressing and let
 * the next no-HMR-boundary write send Vite's uncancellable full-reload beneath the
 * edit. The gate still clears normally when the edit settles, or when the editing
 * client disconnects (its socket is dropped from both sets).
 */
export function hmrGatePlugin(): Plugin {
  const bootId: string = randomUUID();
  const activeClients: Set<WsSocket> = new Set<WsSocket>();
  const liveClients = new Set<WsSocket>();
  const liveEditHold: { timer?: ReturnType<typeof setTimeout> } = {};
  // Clients with an inline edit currently open/saving block checkpoints and
  // reloads. This does not suppress ordinary HMR on its own (handleHotUpdate still
  // gates purely on activeClients, so the content-save re-render is unaffected).
  const editHoldClients: Set<WsSocket> = new Set<WsSocket>();
  const closeHandled: WeakSet<WsSocket> = new WeakSet<WsSocket>();
  const checkpoint = { supported: false, pending: new Map<string, ModuleNode>(), flushing: false, reloadRequired: false, generation: 0 }
  const application: { awaiting?: { id: string; socket: WsSocket; generation: number } } = {};
  let suppressedCount: number = 0;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  // Cumulative time the current gate has been held by the safety timer, summed
  // across extensions. Bounds the edit-hold extension to MAX_EDIT_HOLD_MS so an
  // abandoned edit cannot wedge the gate forever (finding #1). Reset whenever a
  // turn (re)activates the gate.
  let heldMs: number = 0;

  function clearLiveEditHoldTimer(): void {
    if (liveEditHold.timer !== undefined) clearTimeout(liveEditHold.timer);
    delete liveEditHold.timer;
  }

  function armLiveEditHoldTimer(server: ViteDevServer): void {
    // Keep idle edits protected. Start the cap only when a reload is waiting.
    if (suppressedCount === 0 || ![...editHoldClients].some(socket => liveClients.has(socket))) {
      clearLiveEditHoldTimer();
      return;
    }
    if (liveEditHold.timer !== undefined) return;
    liveEditHold.timer = setTimeout((): void => {
      clearLiveEditHoldTimer();
      // Develop's gate and inline editors retain their existing recovery policy.
      if (
        activeClients.size > 0 ||
        [...editHoldClients].some(socket => !liveClients.has(socket))
      ) return;
      if (suppressedCount === 0) return;
      const count: number = suppressedCount;
      editHoldClients.clear();
      suppressedCount = 0;
      checkpoint.pending.clear();
      delete application.awaiting;
      checkpoint.reloadRequired = false;
      server.config.logger.warn('[airo-hmr-gate] inline edit hold expired with a pending reload');
      server.ws.send('airo:hmr-gate-timeout', { suppressedCount: count });
      server.ws.send('airo:hmr-catchup-reload', { reason: 'edit-hold-timeout' });
    }, MAX_EDIT_HOLD_MS);
  }

  function maybeReload(server: ViteDevServer): void {
    if (editHoldClients.size === 0) clearLiveEditHoldTimer();
    else armLiveEditHoldTimer(server);
    if (activeClients.size > 0 || editHoldClients.size > 0) return;
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (suppressedCount > 0) {
      suppressedCount = 0;
      checkpoint.pending.clear();
      delete application.awaiting;
      checkpoint.reloadRequired = false;
      server.ws.send({ type: 'full-reload' });
    }
  }

  // Register a one-shot close cleanup for a socket, dropping it from both sets.
  function ensureCloseCleanup(server: ViteDevServer, socket: WsSocket): void {
    if (closeHandled.has(socket)) return;
    closeHandled.add(socket);
    socket.once('close', () => {
      activeClients.delete(socket);
      liveClients.delete(socket);
      editHoldClients.delete(socket);
      if (application.awaiting?.socket === socket) delete application.awaiting;
      maybeReload(server);
    });
  }

  function activateForClient(server: ViteDevServer, socket: WsSocket): void {
    activeClients.add(socket);
    ensureCloseCleanup(server, socket);
    if (safetyTimer !== null) clearTimeout(safetyTimer);
    // Fresh turn → reset the edit-hold window so each turn gets the full cap.
    heldMs = 0;
    const onSafetyTimeout = (): void => {
      heldMs += GATE_TIMEOUT_MS;
      // A legitimately long inline edit holds the gate on purpose — not a
      // vanished client. Extend the timer so the gate stays suppressed; it will
      // clear normally when the edit settles (client sends { active: false }) or
      // when the editing client disconnects (editHoldClients empties on close).
      // But cap the total hold at MAX_EDIT_HOLD_MS: past that, fall through and
      // open the gate even with an edit held, so an abandoned edit cannot wedge
      // the preview forever (finding #1). The client discards the edit on the
      // catchup reload below.
      if (editHoldClients.size > 0 && heldMs < MAX_EDIT_HOLD_MS) {
        server.config.logger.info(
          `[airo-hmr-gate] safety timer extended — inline edit still held (${suppressedCount} update(s) suppressed, held ${heldMs}ms of ${MAX_EDIT_HOLD_MS}ms)`,
        );
        safetyTimer = setTimeout(onSafetyTimeout, GATE_TIMEOUT_MS);
        return;
      }
      const count: number = suppressedCount;
      activeClients.clear();
      safetyTimer = null;
      // Open the gate so later HMR can flow, but do NOT send Vite's
      // `full-reload` here — the Vite client always applies it after
      // `vite:beforeFullReload`, so an in-progress inline edit cannot hold it
      // back. Hand catchup to the client via a custom event; error-client
      // defers that reload while an edit is open (AIROBUILD-7781).
      suppressedCount = 0;
      checkpoint.pending.clear();
      delete application.awaiting;
      checkpoint.reloadRequired = false;
      if (count > 0) {
        server.config.logger.warn(
          `[airo-hmr-gate] safety timer forced a reload — ${count} update(s) suppressed without a turn-end signal`,
        );
        server.ws.send('airo:hmr-gate-timeout', { suppressedCount: count });
        server.ws.send('airo:hmr-catchup-reload', {
          reason: 'safety-timer',
          suppressedCount: count,
        });
      }
    };
    safetyTimer = setTimeout(onSafetyTimeout, GATE_TIMEOUT_MS);
  }

  function deactivateForClient(server: ViteDevServer, socket: WsSocket): void {
    activeClients.delete(socket);
    maybeReload(server);
  }

  return {
    name: 'airo-hmr-gate',
    apply: 'serve',
    transformIndexHtml() { return checkpoint.supported ? [{ tag: 'script', injectTo: 'head-prepend', children: 'window.__airoHmrCheckpointSupported=true;' }] : []; },

    configureServer(server: ViteDevServer): (() => void) | void {
      checkpoint.supported = server.config.plugins?.some(plugin => plugin.name === 'airo-render-receipts') ?? false;
      // Vite also emits reloads outside handleHotUpdate (HTML, add/delete and
      // late Fast Refresh invalidation). Keep those behind the same gate.
      const hot = server.environments?.client.hot;
      if (hot) {
        const send = hot.send.bind(hot);
        const updates: Extract<HMRPayload, { type: 'update' }>[] = [];
        hot.send = ((...args: [HMRPayload] | [string, unknown?]): void => {
          const payload = args[0];
          if (typeof payload !== 'string' && payload.type === 'full-reload' && (activeClients.size > 0 || editHoldClients.size > 0 || checkpoint.flushing)) {
            checkpoint.reloadRequired = true;
            suppressedCount++;
            armLiveEditHoldTimer(server);
            send('airo:checkpoint-invalidated', { reason: 'reload_required' });
            return;
          }
          if (typeof payload !== 'string' && payload.type === 'update' && checkpoint.flushing) {
            updates.push(payload);
            return;
          }
          Reflect.apply(send, undefined, args);
        }) as typeof hot.send;
        server.ws.on('airo:hmr-reload-permission', (data: { id?: unknown }, client: WebSocketClient): void => {
          if (typeof data?.id !== 'string' || data.id.length > 128) return;
          const blocked = editHoldClients.size > 0 || [...activeClients].some(socket => socket !== client.socket);
          client.send('airo:hmr-reload-permission-result', { id: data.id, permitted: !blocked && !checkpoint.flushing });
        });
        // Dispatch is provisional: only verified application retires catch-up debt.
        server.ws.on('airo:hmr-checkpoint-applied', (data: { id?: unknown }, client: WebSocketClient): void => {
          const awaiting = application.awaiting;
          if (!awaiting || data?.id !== awaiting.id || client.socket !== awaiting.socket) return;
          delete application.awaiting;
          if (awaiting.generation !== checkpoint.generation || checkpoint.reloadRequired) return;
          suppressedCount = 0;
        });
        server.ws.on('airo:hmr-checkpoint', (data: { id?: unknown }, client: WebSocketClient): void => {
          if (typeof data?.id !== 'string' || data.id.length > 128) return;
          const id = data.id;
          const blocked = (): boolean => editHoldClients.size > 0 || [...activeClients].some(socket => socket !== client.socket);
          const reply = (status: string): void => client.send('airo:hmr-checkpoint-result', { id, status });
          if (blocked()) { reply('checkpoint_blocked'); return; }
          if (checkpoint.flushing) { reply('checkpoint_busy'); return; }
          if (checkpoint.reloadRequired) { reply('reload_required'); return; }
          const generation = checkpoint.generation;
          checkpoint.flushing = true;
          updates.length = 0;
          void (async (): Promise<void> => {
            try {
              for (const module of checkpoint.pending.values()) await server.reloadModule(module);
              if (blocked() || generation !== checkpoint.generation) { reply('checkpoint_superseded'); return; }
              if (checkpoint.reloadRequired) { reply('reload_required'); return; }
              const batch = [...new Map(updates.flatMap(message => message.updates).map(update => [JSON.stringify(update), update])).values()];
              application.awaiting = { id, socket: client.socket, generation };
              client.send('airo:hmr-checkpoint-result', { id, status: 'dispatched', updates: batch });
              if (batch.length > 0) send({ type: 'update', updates: batch });
              checkpoint.pending.clear();
            } catch (cause: unknown) {
              server.config.logger.warn(`[airo-hmr-gate] checkpoint dispatch failed (${cause instanceof Error ? 'runtime_error' : 'unknown_error'})`);
              checkpoint.reloadRequired = true;
              reply('reload_required');
            } finally { checkpoint.flushing = false; updates.length = 0; maybeReload(server); }
          })();
        });
      }
      server.middlewares.use(HMR_BOOT_PATH, (_request: IncomingMessage, response: ServerResponse): void => {
        response.setHeader('Content-Type', 'application/json');
        response.setHeader('Cache-Control', 'no-store');
        response.end(JSON.stringify({ bootId, heartbeatSupported: true }));
      });

      server.ws.on('airo:hmr-gate', (data: { active?: boolean; liveHmr?: boolean }, client: WebSocketClient) => {
        if (data?.liveHmr === true) liveClients.add(client.socket);
        else liveClients.delete(client.socket);
        ensureCloseCleanup(server, client.socket);
        armLiveEditHoldTimer(server);
        if (data?.active && data.liveHmr !== true) {
          activateForClient(server, client.socket);
        } else {
          deactivateForClient(server, client.socket);
        }
      });

      server.ws.on(
        HMR_LIVENESS_PING_EVENT,
        (data: { probeId?: unknown }, client: WebSocketClient): void => {
          const probeId: unknown = data?.probeId;
          if (
            typeof probeId !== 'string' ||
            probeId.length === 0 ||
            probeId.length > HMR_LIVENESS_PROBE_ID_MAX_LENGTH
          ) return;
          client.send(HMR_LIVENESS_PONG_EVENT, { probeId });
        },
      );

      server.httpServer?.once('close', (): void => {
        clearLiveEditHoldTimer();
        if (safetyTimer !== null) clearTimeout(safetyTimer);
        checkpoint.pending.clear();
        delete application.awaiting;
      });

      // The client reports whether an inline edit is open/saving so the safety
      // timer above can tell a long edit from a vanished client.
      server.ws.on('airo:edit-hold', (data: { active?: boolean }, client: WebSocketClient) => {
        if (data?.active) {
          editHoldClients.add(client.socket);
          ensureCloseCleanup(server, client.socket);
          armLiveEditHoldTimer(server);
        } else {
          editHoldClients.delete(client.socket);
          maybeReload(server);
        }
      });

      // Vite calls this post-hook once after internal middlewares are installed.
      // At that point no client has connected yet, so safetyTimer is null and
      // this is a no-op in normal operation. It is retained so callers (and
      // tests) can cancel an in-flight timer without going through the WS API.
      return (): void => {
        if (safetyTimer !== null) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
      };
    },

    handleHotUpdate(_ctx: HmrContext): ModuleNode[] | void {
      if (activeClients.size === 0) return;
      suppressedCount++;
      checkpoint.generation++;
      for (const module of _ctx.modules) {
        if (!module.id) continue;
        if (checkpoint.pending.size >= 3000 && !checkpoint.pending.has(module.id)) { checkpoint.reloadRequired = true; break; }
        checkpoint.pending.set(module.id, module);
      }
      return [];
    },
  };
}
