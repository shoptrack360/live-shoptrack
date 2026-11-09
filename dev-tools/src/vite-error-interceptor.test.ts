// @vitest-environment node
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { createServer, type ViteDevServer } from 'vite'
import { errorInterceptorPlugin, isStaleSsrCjsCompatError } from './vite-error-interceptor'

const templateRoot: string = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

// The exact error Vite threw on react-router v8 while ssrCjsCompatPlugin was in vite.config.ts.
const STALE_PLUGIN_ERROR: string =
  "[vite] The requested module 'react-router' does not provide an export named 'default'"

type PluginList = { name?: string }[]

const WITH_STALE_PLUGIN: PluginList = [{ name: 'vite:react-babel' }, { name: 'ssr-cjs-compat' }]
const WITHOUT_STALE_PLUGIN: PluginList = [{ name: 'vite:react-babel' }]

interface FakeServer {
  config: { plugins: PluginList }
  ssrLoadModule: (url: string) => Promise<Record<string, unknown>>
  ws: { send: ReturnType<typeof vi.fn> }
  printUrls: () => void
}

function interceptedServer(failure: Error, plugins: PluginList = WITH_STALE_PLUGIN): FakeServer {
  const server: FakeServer = {
    config: { plugins },
    ssrLoadModule: vi.fn().mockRejectedValue(failure),
    ws: { send: vi.fn() },
    printUrls: vi.fn(),
  }
  const plugin = errorInterceptorPlugin()
  ;(plugin.configureServer as unknown as (s: FakeServer) => void)(server)
  return server
}

describe('error interceptor SSR loads', () => {
  it('does not broadcast the stale ssrCjsCompatPlugin error from entry-server', async () => {
    const failure: SyntaxError = new SyntaxError(STALE_PLUGIN_ERROR)
    const server: FakeServer = interceptedServer(failure)

    await expect(server.ssrLoadModule('/src/entry-server.tsx')).rejects.toBe(failure)
    expect(server.ws.send).not.toHaveBeenCalled()
  })

  it('broadcasts the same message when the stale plugin is not loaded', async () => {
    // Without the plugin, this is a real default import of react-router the agent must fix.
    const failure: SyntaxError = new SyntaxError(STALE_PLUGIN_ERROR)
    const server: FakeServer = interceptedServer(failure, WITHOUT_STALE_PLUGIN)

    await expect(server.ssrLoadModule('/src/entry-server.tsx')).rejects.toBe(failure)
    expect(server.ws.send).toHaveBeenCalledWith(
      'compile-error',
      expect.objectContaining({ err: expect.objectContaining({ message: STALE_PLUGIN_ERROR }) }),
    )
  })

  it('still broadcasts a real entry-server load failure', async () => {
    const failure: ReferenceError = new ReferenceError('window is not defined')
    const server: FakeServer = interceptedServer(failure)

    await expect(server.ssrLoadModule('/src/entry-server.tsx')).rejects.toBe(failure)
    expect(server.ws.send).toHaveBeenCalledWith(
      'compile-error',
      expect.objectContaining({ err: expect.objectContaining({ message: 'window is not defined' }) }),
    )
  })

  it('still broadcasts other server module load failures', async () => {
    const server: FakeServer = interceptedServer(new Error('compile failed'))

    await expect(server.ssrLoadModule('/src/server/entry.ts')).rejects.toThrow('compile failed')
    expect(server.ws.send).toHaveBeenCalledWith('compile-error', expect.objectContaining({ type: 'error' }))
  })

  it('matches only the stale react-router default-export error on the render entry', () => {
    const stale: SyntaxError = new SyntaxError(STALE_PLUGIN_ERROR)
    const plugins: PluginList = WITH_STALE_PLUGIN
    expect(isStaleSsrCjsCompatError(plugins, '/src/entry-server.tsx', stale)).toBe(true)
    expect(isStaleSsrCjsCompatError(plugins, '/app/src/entry-server.tsx?t=1', stale)).toBe(true)
    expect(isStaleSsrCjsCompatError(WITHOUT_STALE_PLUGIN, '/src/entry-server.tsx', stale)).toBe(false)
    expect(isStaleSsrCjsCompatError(plugins, '/src/server/entry.ts', stale)).toBe(false)
    expect(isStaleSsrCjsCompatError(plugins, '/src/my-entry-server.tsx', stale)).toBe(false)
    expect(isStaleSsrCjsCompatError(
      plugins,
      '/src/entry-server.tsx',
      new SyntaxError("[vite] The requested module 'jimp' does not provide an export named 'default'"),
    )).toBe(false)
    expect(isStaleSsrCjsCompatError(
      plugins,
      '/src/entry-server.tsx',
      new SyntaxError("[vite] The requested module 'react-router' does not provide an export named 'Foo'"),
    )).toBe(false)
  })
})

describe('template dev SSR', () => {
  // On react-router v8 the old ssrCjsCompatPlugin made this load throw a SyntaxError.
  it('loads entry-server without a compile error', async () => {
    const server: ViteDevServer = await createServer({
      root: templateRoot,
      mode: 'development',
      logLevel: 'silent',
      server: { middlewareMode: true, hmr: false },
    })
    const send = vi.spyOn(server.ws, 'send')
    try {
      const mod: Record<string, unknown> = await server.ssrLoadModule('/src/entry-server.tsx')

      expect(typeof mod.render).toBe('function')
      expect(send).not.toHaveBeenCalledWith('compile-error', expect.anything())
    } finally {
      // After an SSR load, close() can stay pending on a macOS file watcher under vitest; do not block on it.
      await Promise.race([server.close(), delay(5_000)])
    }
  }, 60_000)
})
