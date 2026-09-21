// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { hmrGatePlugin } from './vite-hmr-gate-plugin'
import type { Plugin, ViteDevServer } from 'vite'

type MockSocket = { once: ReturnType<typeof vi.fn> }
type MockWsClient = { socket: MockSocket }
type WsHandler = (data: { active?: boolean }, client: MockWsClient) => void

function makeServer(): { server: ViteDevServer; wsSend: ReturnType<typeof vi.fn>; wsOn: ReturnType<typeof vi.fn>; loggerWarn: ReturnType<typeof vi.fn> } {
  const wsSend = vi.fn()
  const wsOn = vi.fn()
  const loggerWarn = vi.fn()
  const server = {
    ws: { send: wsSend, on: wsOn },
    middlewares: { use: vi.fn() },
    config: { logger: { warn: loggerWarn } },
  } as unknown as ViteDevServer
  return { server, wsSend, wsOn, loggerWarn }
}

function makeWsClient(): { client: MockWsClient; triggerClose: () => void } {
  let closeHandler: (() => void) | null = null
  const once = vi.fn((_event: string, handler: () => void): void => {
    if (_event === 'close') closeHandler = handler
  })
  const triggerClose = (): void => { if (closeHandler) closeHandler() }
  return { client: { socket: { once } }, triggerClose }
}

function getPlugin(): Plugin & {
  configureServer: (server: ViteDevServer) => (() => void) | void
  handleHotUpdate: (ctx: { modules: unknown[] }) => unknown[] | void
} {
  return hmrGatePlugin() as ReturnType<typeof getPlugin>
}

function getWsHandler(wsOn: ReturnType<typeof vi.fn>): WsHandler {
  const call = wsOn.mock.calls.find(([event]: [string]) => event === 'airo:hmr-gate')
  if (!call) throw new Error('airo:hmr-gate WS handler not registered')
  return call[1] as WsHandler
}

describe('hmrGatePlugin', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
  })

  it('has the expected plugin metadata', () => {
    const plugin = getPlugin()
    expect(plugin.name).toBe('airo-hmr-gate')
    expect(plugin.apply).toBe('serve')
  })

  it('registers the airo:hmr-gate WS handler in configureServer', () => {
    const { server, wsOn } = makeServer()
    const plugin = getPlugin()
    plugin.configureServer(server)
    expect(wsOn).toHaveBeenCalledWith('airo:hmr-gate', expect.any(Function))
  })

  describe('handleHotUpdate', () => {
    it('returns undefined (pass-through) when gate is inactive', () => {
      const { server } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)

      const result: unknown[] | void = plugin.handleHotUpdate({ modules: [{}, {}] })
      expect(result).toBeUndefined()
    })

    it('returns [] (suppress) when gate is active', () => {
      const { server, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const { client } = makeWsClient()

      getWsHandler(wsOn)({ active: true }, client)

      const result: unknown[] | void = plugin.handleHotUpdate({ modules: [{}, {}] })
      expect(result).toEqual([])
    })

    it('passes through again after gate is deactivated', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      plugin.handleHotUpdate({ modules: [{}] })
      handler({ active: false }, client)

      // Gate is now off - next hot update should pass through
      const result: unknown[] | void = plugin.handleHotUpdate({ modules: [{}] })
      expect(result).toBeUndefined()
      // Full reload was triggered because something was suppressed
      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
    })
  })

  describe('gate deactivation', () => {
    it('triggers full-reload when gate deactivates after suppressions', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      plugin.handleHotUpdate({ modules: [{}] })
      plugin.handleHotUpdate({ modules: [{}] })
      handler({ active: false }, client)

      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
    })

    it('does NOT trigger full-reload when gate deactivates with zero suppressions', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      handler({ active: false }, client)

      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
    })

    it('resets suppressedCount when gate re-activates', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      // First activation - suppress then deactivate (triggers reload)
      handler({ active: true }, client)
      plugin.handleHotUpdate({ modules: [{}] })
      handler({ active: false }, client)
      wsSend.mockClear()

      // Second activation - deactivate immediately (no suppression)
      handler({ active: true }, client)
      handler({ active: false }, client)

      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
    })
  })

  describe('safety timeout', () => {
    it('clears the gate after 5 minutes if deactivation signal never arrives', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      plugin.handleHotUpdate({ modules: [{}] })

      // Gate is still active before the timeout
      expect(plugin.handleHotUpdate({ modules: [{}] })).toEqual([])

      vi.advanceTimersByTime(5 * 60 * 1000)

      // Gate is now cleared - pass-through
      expect(plugin.handleHotUpdate({ modules: [{}] })).toBeUndefined()
      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
    })

    it('resets the safety timer on re-activation', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      vi.advanceTimersByTime(4 * 60 * 1000)

      // Re-activate resets the timer
      handler({ active: true }, client)
      vi.advanceTimersByTime(4 * 60 * 1000)

      // Should still be gating - timer was reset on second activation
      expect(plugin.handleHotUpdate({ modules: [{}] })).toEqual([])
      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })

      // Now the full 5 min from re-activation passes
      vi.advanceTimersByTime(1 * 60 * 1000 + 1)
      expect(plugin.handleHotUpdate({ modules: [{}] })).toBeUndefined()
    })

    it('does NOT trigger full-reload when safety timeout fires with zero suppressions', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      // No handleHotUpdate calls - nothing was suppressed

      vi.advanceTimersByTime(5 * 60 * 1000)

      // Gate cleared but no reload because nothing was suppressed
      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
      expect(plugin.handleHotUpdate({ modules: [{}] })).toBeUndefined()
    })

    it('sends airo:hmr-gate-timeout and logs a warning when safety timer fires with suppressions', () => {
      const { server, wsSend, wsOn, loggerWarn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      plugin.handleHotUpdate({ modules: [{}] })
      plugin.handleHotUpdate({ modules: [{}] })

      vi.advanceTimersByTime(5 * 60 * 1000)

      expect(wsSend).toHaveBeenCalledWith('airo:hmr-gate-timeout', { suppressedCount: 2 })
      expect(loggerWarn).toHaveBeenCalledWith(expect.stringContaining('2 update(s) suppressed'))
    })

    it('does NOT send airo:hmr-gate-timeout when safety timer fires with zero suppressions', () => {
      const { server, wsSend, wsOn, loggerWarn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      handler({ active: true }, client)
      // No handleHotUpdate calls - nothing was suppressed

      vi.advanceTimersByTime(5 * 60 * 1000)

      expect(wsSend).not.toHaveBeenCalledWith('airo:hmr-gate-timeout', expect.anything())
      expect(loggerWarn).not.toHaveBeenCalled()
    })
  })

  describe('configureServer cleanup', () => {
    it('cancels the safety timer when the cleanup function is invoked', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      const cleanup = plugin.configureServer(server)
      const { client } = makeWsClient()

      getWsHandler(wsOn)({ active: true }, client)
      plugin.handleHotUpdate({ modules: [{}] })

      // Call the cleanup function directly (Vite invokes this as a post-hook at
      // startup when safetyTimer is still null; callers can also invoke it to
      // cancel an in-flight timer).
      if (typeof cleanup === 'function') cleanup()

      vi.advanceTimersByTime(5 * 60 * 1000)

      // Timer was cleared, so no full-reload fires after the cleanup call
      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
    })
  })

  describe('multi-tab gate isolation', () => {
    it('an idle client sending { active: false } does not release another client\'s gate', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client: clientA } = makeWsClient()
      const { client: clientB } = makeWsClient()

      // Tab A starts a turn
      handler({ active: true }, clientA)
      plugin.handleHotUpdate({ modules: [{}] })

      // Tab B (idle) broadcasts its state
      handler({ active: false }, clientB)

      // Gate should still be active - Tab A is still in a turn
      expect(plugin.handleHotUpdate({ modules: [{}] })).toEqual([])
      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })

      // Only when Tab A deactivates should the gate clear and reload fire
      handler({ active: false }, clientA)
      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
    })

    it('disconnecting the only active client triggers a full-reload', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client, triggerClose } = makeWsClient()

      handler({ active: true }, client)
      plugin.handleHotUpdate({ modules: [{}] })

      // Client disconnects without sending { active: false }
      triggerClose()

      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
      expect(plugin.handleHotUpdate({ modules: [{}] })).toBeUndefined()
    })

    it('disconnecting one of multiple active clients does not trigger a reload', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client: clientA, triggerClose: closeA } = makeWsClient()
      const { client: clientB } = makeWsClient()

      handler({ active: true }, clientA)
      handler({ active: true }, clientB)
      plugin.handleHotUpdate({ modules: [{}] })

      // Tab A disconnects - Tab B is still active
      closeA()

      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
      expect(plugin.handleHotUpdate({ modules: [{}] })).toEqual([])

      // Gate clears and reloads only when Tab B also deactivates
      handler({ active: false }, clientB)
      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
    })

    it('does not trigger a reload when a never-activated client disconnects', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client: clientA } = makeWsClient()
      const { triggerClose: closeBUnactivated } = makeWsClient()

      handler({ active: true }, clientA)
      plugin.handleHotUpdate({ modules: [{}] })

      // Tab B connected but never sent { active: true } - its close handler was never registered
      closeBUnactivated()

      // Gate still active, no reload
      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
      expect(plugin.handleHotUpdate({ modules: [{}] })).toEqual([])
    })

    it('registers the close handler only once even if the same client re-activates', () => {
      const { server, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const handler = getWsHandler(wsOn)
      const { client } = makeWsClient()

      // Same client activates twice (two turns in the same tab)
      handler({ active: true }, client)
      handler({ active: false }, client)
      handler({ active: true }, client)

      expect(client.socket.once).toHaveBeenCalledTimes(1)
    })
  })
})
