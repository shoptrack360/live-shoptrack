import type { HmrContext, ModuleNode, Plugin, ViteDevServer, WebSocketClient } from 'vite';

type WsSocket = WebSocketClient['socket'];

// Safety fallback: clear the gate if the turn-end signal never arrives.
const GATE_TIMEOUT_MS: number = 5 * 60 * 1000;

/**
 * Suppresses Vite HMR updates while an agent turn is in progress.
 *
 * Signal path: builder postMessage(AGENT_PROCESSING_STATE) → iframe error-client.ts
 * → import.meta.hot.send('airo:hmr-gate') → this plugin's configureServer handler.
 *
 * State is tracked per WebSocket client so an idle browser tab cannot release the
 * gate held by an active tab editing the same project. The gate clears only when
 * every connected client has sent { active: false } or disconnected.
 *
 * When the gate clears after suppressing at least one update, a full-reload is sent
 * so the preview reflects the complete, settled filesystem state.
 */
export function hmrGatePlugin(): Plugin {
  const activeClients: Set<WsSocket> = new Set<WsSocket>();
  const closeHandled: WeakSet<WsSocket> = new WeakSet<WsSocket>();
  let suppressedCount: number = 0;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;

  function maybeReload(server: ViteDevServer): void {
    if (activeClients.size > 0) return;
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    if (suppressedCount > 0) {
      suppressedCount = 0;
      server.ws.send({ type: 'full-reload' });
    }
  }

  function activateForClient(server: ViteDevServer, socket: WsSocket): void {
    if (activeClients.size === 0) suppressedCount = 0;
    activeClients.add(socket);
    if (!closeHandled.has(socket)) {
      closeHandled.add(socket);
      socket.once('close', () => {
        activeClients.delete(socket);
        maybeReload(server);
      });
    }
    if (safetyTimer !== null) clearTimeout(safetyTimer);
    safetyTimer = setTimeout(() => {
      const count: number = suppressedCount;
      activeClients.clear();
      if (count > 0) {
        server.config.logger.warn(
          `[airo-hmr-gate] safety timer forced a reload — ${count} update(s) suppressed without a turn-end signal`,
        );
        server.ws.send('airo:hmr-gate-timeout', { suppressedCount: count });
      }
      maybeReload(server);
    }, GATE_TIMEOUT_MS);
  }

  function deactivateForClient(server: ViteDevServer, socket: WsSocket): void {
    activeClients.delete(socket);
    maybeReload(server);
  }

  return {
    name: 'airo-hmr-gate',
    apply: 'serve',

    configureServer(server: ViteDevServer): (() => void) | void {
      server.ws.on('airo:hmr-gate', (data: { active?: boolean }, client: WebSocketClient) => {
        if (data?.active) {
          activateForClient(server, client.socket);
        } else {
          deactivateForClient(server, client.socket);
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
      return [];
    },
  };
}
