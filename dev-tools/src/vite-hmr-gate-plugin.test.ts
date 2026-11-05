// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  HMR_BOOT_PATH,
  HMR_LIVENESS_PING_EVENT,
  HMR_LIVENESS_PONG_EVENT,
} from './hmr-boot-path'
import { hmrGatePlugin } from './vite-hmr-gate-plugin'
import type { Plugin, ViteDevServer } from 'vite'

type MockSocket = { once: ReturnType<typeof vi.fn> }
type MockWsClient = { socket: MockSocket; send: ReturnType<typeof vi.fn> }
type WsHandler = (data: { active?: boolean }, client: MockWsClient) => void
type HeartbeatHandler = (data: { probeId?: unknown }, client: MockWsClient) => void
type MiddlewareHandler = (
  request: object,
  response: {
    setHeader: ReturnType<typeof vi.fn>
    end: ReturnType<typeof vi.fn>
  },
) => void

function makeServer(): { server: ViteDevServer; wsSend: ReturnType<typeof vi.fn>; wsOn: ReturnType<typeof vi.fn>; loggerWarn: ReturnType<typeof vi.fn> } {
  const wsSend = vi.fn()
  const wsOn = vi.fn()
  const loggerWarn = vi.fn()
  const server = {
    ws: { send: wsSend, on: wsOn },
    middlewares: { use: vi.fn() },
    config: { logger: { warn: loggerWarn, info: vi.fn() } },
  } as unknown as ViteDevServer
  return { server, wsSend, wsOn, loggerWarn }
}

function makeWsClient(): { client: MockWsClient; triggerClose: () => void } {
  let closeHandler: (() => void) | null = null
  const send: ReturnType<typeof vi.fn> = vi.fn()
  const once = vi.fn((_event: string, handler: () => void): void => {
    if (_event === 'close') closeHandler = handler
  })
  const triggerClose = (): void => { if (closeHandler) closeHandler() }
  return { client: { socket: { once }, send }, triggerClose }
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

function getHeartbeatHandler(wsOn: ReturnType<typeof vi.fn>): HeartbeatHandler {
  const call: unknown[] | undefined = wsOn.mock.calls.find(
    ([event]: [string]): boolean => event === HMR_LIVENESS_PING_EVENT,
  )
  if (!call) throw new Error('HMR heartbeat WS handler not registered')
  return call[1] as HeartbeatHandler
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

  it('registers the HMR heartbeat WS handler in configureServer', () => {
    const { server, wsOn } = makeServer()
    const plugin = getPlugin()
    plugin.configureServer(server)
    expect(wsOn).toHaveBeenCalledWith(HMR_LIVENESS_PING_EVENT, expect.any(Function))
  })

  it('returns a heartbeat pong to the client that sent the ping', () => {
    const { server, wsOn } = makeServer()
    const plugin = getPlugin()
    plugin.configureServer(server)
    const { client } = makeWsClient()

    getHeartbeatHandler(wsOn)({ probeId: 'probe-1' }, client)

    expect(client.send).toHaveBeenCalledWith(
      HMR_LIVENESS_PONG_EVENT,
      { probeId: 'probe-1' },
    )
  })

  it.each([
    { label: 'empty', probeId: '' },
    { label: 'non-string', probeId: 42 },
    { label: 'overlong', probeId: 'x'.repeat(129) },
  ])('ignores a heartbeat ping with an $label probe ID', ({ probeId }: {
    label: string
    probeId: unknown
  }) => {
    const { server, wsOn } = makeServer()
    const plugin = getPlugin()
    plugin.configureServer(server)
    const { client } = makeWsClient()

    getHeartbeatHandler(wsOn)({ probeId }, client)

    expect(client.send).not.toHaveBeenCalled()
  })

  it('serves one stable boot ID for the lifetime of the plugin', () => {
    const { server } = makeServer()
    const plugin = getPlugin()
    plugin.configureServer(server)
    const middlewareUse: ReturnType<typeof vi.fn> =
      server.middlewares.use as unknown as ReturnType<typeof vi.fn>
    const middlewareCall: [string, MiddlewareHandler] | undefined =
      middlewareUse.mock.calls.find(([path]: [string]): boolean => path === HMR_BOOT_PATH)
    if (!middlewareCall) throw new Error('HMR boot middleware not registered')
    const handler: MiddlewareHandler = middlewareCall[1]

    const firstResponse = { setHeader: vi.fn(), end: vi.fn() }
    const secondResponse = { setHeader: vi.fn(), end: vi.fn() }
    handler({}, firstResponse)
    handler({}, secondResponse)

    const firstBody: { bootId: string; heartbeatSupported: boolean } =
      JSON.parse(String(firstResponse.end.mock.calls[0][0]))
    const secondBody: { bootId: string; heartbeatSupported: boolean } =
      JSON.parse(String(secondResponse.end.mock.calls[0][0]))
    expect(firstBody.bootId).not.toBe('')
    expect(secondBody.bootId).toBe(firstBody.bootId)
    expect(firstBody.heartbeatSupported).toBe(true)
    expect(firstResponse.setHeader).toHaveBeenCalledWith('Content-Type', 'application/json')
    expect(firstResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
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
      // Safety-timer catchup is client-deferred (airo:hmr-catchup-reload), not a
      // Vite full-reload the iframe cannot hold.
      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
      expect(wsSend).toHaveBeenCalledWith('airo:hmr-catchup-reload', {
        reason: 'safety-timer',
        suppressedCount: 2,
      })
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
      expect(wsSend).toHaveBeenCalledWith('airo:hmr-catchup-reload', {
        reason: 'safety-timer',
        suppressedCount: 2,
      })
      expect(wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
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
      expect(wsSend).not.toHaveBeenCalledWith('airo:hmr-catchup-reload', expect.anything())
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

  describe('edit-hold vs the safety timer (AIROBUILD-7781 #3)', () => {
    function getEditHoldHandler(wsOn: ReturnType<typeof vi.fn>): WsHandler {
      const call = wsOn.mock.calls.find((c: unknown[]): boolean => c[0] === 'airo:edit-hold')
      if (!call) throw new Error('airo:edit-hold WS handler not registered')
      return call[1] as WsHandler
    }

    it('extends the timer instead of opening the gate while an inline edit is held', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const gate = getWsHandler(wsOn)
      const editHold = getEditHoldHandler(wsOn)
      const { client } = makeWsClient()

      gate({ active: true }, client)
      plugin.handleHotUpdate({ modules: [] }) // one suppressed update
      editHold({ active: true }, client) // edit opens

      vi.advanceTimersByTime(5 * 60 * 1000) // safety timeout fires

      // Must NOT hand off a catchup reload — the gate stays suppressed.
      expect(wsSend).not.toHaveBeenCalledWith('airo:hmr-catchup-reload', expect.anything())
      // A later no-HMR-boundary write is still swallowed (not a full-reload).
      expect(plugin.handleHotUpdate({ modules: [] })).toEqual([])

      // Edit settles, turn ends → normal clear → one catch-up full-reload.
      editHold({ active: false }, client)
      gate({ active: false }, client)
      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
    })

    it('stops extending and emits catchup once the edit holds past the 20-minute cap (finding #1)', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const gate = getWsHandler(wsOn)
      const editHold = getEditHoldHandler(wsOn)
      const { client } = makeWsClient()

      gate({ active: true }, client)
      plugin.handleHotUpdate({ modules: [] })
      editHold({ active: true }, client)

      // Hold through the first 15 minutes (3 × 5-min safety intervals): the edit
      // keeps the gate extended, no catchup yet.
      vi.advanceTimersByTime(15 * 60 * 1000)
      expect(wsSend).not.toHaveBeenCalledWith('airo:hmr-catchup-reload', expect.anything())
      expect(plugin.handleHotUpdate({ modules: [] })).toEqual([])

      // At the 20-minute cap the gate stops extending and emits catchup even
      // though the edit is still held — the preview force-recovers.
      vi.advanceTimersByTime(5 * 60 * 1000)
      expect(wsSend).toHaveBeenCalledWith(
        'airo:hmr-catchup-reload',
        expect.objectContaining({ reason: 'safety-timer' }),
      )
      // Gate is open again after the cap.
      expect(plugin.handleHotUpdate({ modules: [] })).toBeUndefined()
    })

    it('still opens the gate at the timeout when no edit is held (vanished client)', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const gate = getWsHandler(wsOn)
      const { client } = makeWsClient()

      gate({ active: true }, client)
      plugin.handleHotUpdate({ modules: [] })

      vi.advanceTimersByTime(5 * 60 * 1000)

      expect(wsSend).toHaveBeenCalledWith(
        'airo:hmr-catchup-reload',
        expect.objectContaining({ reason: 'safety-timer' }),
      )
    })

    it('drops a held edit on socket close so a vanished editor cannot wedge the gate', () => {
      const { server, wsSend, wsOn } = makeServer()
      const plugin = getPlugin()
      plugin.configureServer(server)
      const gate = getWsHandler(wsOn)
      const editHold = getEditHoldHandler(wsOn)
      const { client, triggerClose } = makeWsClient()

      gate({ active: true }, client)
      plugin.handleHotUpdate({ modules: [] })
      editHold({ active: true }, client)

      triggerClose() // editing tab vanishes

      // Close empties both sets and clears the timer — the gate catches up with a
      // normal full-reload rather than wedging suppressed forever.
      expect(wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
      vi.advanceTimersByTime(5 * 60 * 1000)
      expect(wsSend).not.toHaveBeenCalledWith('airo:hmr-catchup-reload', expect.anything())
    })
  })
})


describe('checkpoint application recovery', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

  async function dispatched() {
    const { server, wsSend, wsOn } = makeServer()
    const hotSend = vi.fn()
    const hot = { send: hotSend }
    Object.assign(server, {
      environments: { client: { hot } },
      reloadModule: vi.fn(async (): Promise<void> => {
        hot.send({ type: 'update', updates: [] })
      }),
    })
    const plugin = getPlugin()
    plugin.configureServer(server)
    const { client, triggerClose } = makeWsClient()
    const handler = (event: string): ((data: { id: string }, sender: MockWsClient) => void) => {
      const call = wsOn.mock.calls.find(([name]) => name === event)
      if (!call) throw new Error(`Missing handler ${event}`)
      return call[1]
    }
    const gate = getWsHandler(wsOn)
    gate({ active: true }, client)
    plugin.handleHotUpdate({ modules: [{ id: '/src/App.tsx' }] })
    handler('airo:hmr-checkpoint')({ id: 'checkpoint-1' }, client)
    await vi.waitFor(() => expect(client.send).toHaveBeenCalledWith(
      'airo:hmr-checkpoint-result', expect.objectContaining({ status: 'dispatched' }),
    ))
    return { plugin, client, triggerClose, gate, handler, wsSend, hot }
  }

  it.each(['missing', 'wrong-id', 'wrong-socket', 'superseded', 'reload-required', 'replaced'] as const)(
    'retains catch-up reload after a %s application acknowledgment', async (scenario) => {
      const f = await dispatched()
      if (scenario === 'superseded') f.plugin.handleHotUpdate({ modules: [{ id: '/src/next.tsx' }] })
      if (scenario === 'reload-required') f.hot.send({ type: 'full-reload' })
      if (scenario === 'replaced') {
        f.handler('airo:hmr-checkpoint')({ id: 'checkpoint-2' }, f.client)
        await vi.waitFor(() => expect(f.client.send).toHaveBeenCalledWith(
          'airo:hmr-checkpoint-result', expect.objectContaining({ id: 'checkpoint-2', status: 'dispatched' }),
        ))
      }
      if (scenario !== 'missing') f.handler('airo:hmr-checkpoint-applied')(
        { id: scenario === 'wrong-id' ? 'wrong' : 'checkpoint-1' },
        scenario === 'wrong-socket' ? makeWsClient().client : f.client,
      )
      f.gate({ active: false }, f.client)
      expect(f.wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
    },
  )

  it('avoids turn-end reload only after matching application acknowledgment', async () => {
    const f = await dispatched()
    f.handler('airo:hmr-checkpoint-applied')({ id: 'checkpoint-1' }, f.client)
    f.gate({ active: false }, f.client)
    expect(f.wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
  })

  it('keeps deferred debt when an edit hold spans turn release and reactivation', async () => {
    const f = await dispatched()
    const edit = f.handler('airo:edit-hold') as unknown as WsHandler
    edit({ active: true }, f.client)
    f.gate({ active: false }, f.client)
    f.gate({ active: true }, f.client)
    edit({ active: false }, f.client)
    expect(f.wsSend).not.toHaveBeenCalledWith({ type: 'full-reload' })
    f.gate({ active: false }, f.client)
    expect(f.wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
  })

  it('recovers unacknowledged dispatch on owner disconnect', async () => {
    const f = await dispatched()
    f.triggerClose()
    expect(f.wsSend).toHaveBeenCalledWith({ type: 'full-reload' })
  })
})


describe('turn release during checkpoint dispatch', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

  it.each([false, true])('delivers deferred recovery through the transport after dispatch (edit hold: %s)', async (editHeld) => {
    const { server, wsOn } = makeServer()
    const transport = vi.fn()
    const hot = { send: transport }
    const deferred: { finish?: () => void } = {}
    Object.assign(server, {
      environments: { client: { hot } },
      reloadModule: vi.fn(() => new Promise<void>(resolve => { deferred.finish = resolve })),
    })
    // Vite's ws facade delegates to the client hot channel; retain its interception.
    server.ws.send = ((payload: unknown): void => { hot.send(payload) }) as typeof server.ws.send
    const plugin = getPlugin()
    plugin.configureServer(server)
    const { client } = makeWsClient()
    const gate = getWsHandler(wsOn)
    const checkpoint = wsOn.mock.calls.find(([event]) => event === 'airo:hmr-checkpoint')![1]
    const edit = wsOn.mock.calls.find(([event]) => event === 'airo:edit-hold')![1] as WsHandler
    gate({ active: true }, client)
    plugin.handleHotUpdate({ modules: [{ id: '/src/App.tsx' }] })
    checkpoint({ id: 'in-flight' }, client)
    if (editHeld) edit({ active: true }, client)
    gate({ active: false }, client)
    expect(transport).not.toHaveBeenCalledWith({ type: 'full-reload' })
    deferred.finish!()
    await vi.waitFor(() => expect(client.send).toHaveBeenCalledWith(
      'airo:hmr-checkpoint-result', { id: 'in-flight', status: editHeld ? 'checkpoint_superseded' : 'reload_required' },
    ))
    if (editHeld) {
      expect(transport).not.toHaveBeenCalledWith({ type: 'full-reload' })
      edit({ active: false }, client)
    }
    expect(transport).toHaveBeenCalledWith({ type: 'full-reload' })
  })
})
