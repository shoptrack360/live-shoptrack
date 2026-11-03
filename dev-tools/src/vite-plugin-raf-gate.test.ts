// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { build, createServer, type UserConfig, type ViteDevServer } from 'vite'

// Boundary tests for the rAF gate (AIROBUILD-4974): injected at dev serve time, absent from production builds.
const templateRoot: string = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

describe('rAF gate installation boundary', () => {
  it('dev serve injects the gate installer ahead of any app script', async () => {
    const server: ViteDevServer = await createServer({
      root: templateRoot,
      mode: 'development',
      logLevel: 'silent',
      server: { middlewareMode: true },
      plugins: [{
        name: 'html-boundary-without-module-warmup',
        enforce: 'post',
        config(config: UserConfig): void {
          // These tests exercise HTML injection. Background module transforms can
          // race Vite teardown; keep the real plugins without starting that work.
          // Mutate here because inline array overrides merge with template values.
          config.optimizeDeps = { ...config.optimizeDeps, noDiscovery: true, include: [] }
          config.server = {
            ...config.server,
            preTransformRequests: false,
            warmup: { clientFiles: [], ssrFiles: [] },
          }
        },
      }],
    })
    try {
      const shellHtml: string = await readFile(path.join(templateRoot, 'index.html'), 'utf8')
      const servedHtml: string = await server.transformIndexHtml('/', shellHtml)

      const gateTagStart: number = servedHtml.indexOf('<script>\n      (function () {\n        var nativeRAF')
      const gateIndex: number = servedHtml.indexOf('__airoRafGate')
      // The boot spinner's <style> (injected to 'head') is a known-early anchor to compare against.
      const bootSpinnerStyleIndex: number = servedHtml.indexOf('#airo-boot-spinner {')
      expect(gateTagStart).toBeGreaterThan(-1)
      expect(gateIndex).toBeGreaterThan(-1)
      // Plain (non-module) script: runs synchronously in parse order, before any deferred type="module" script.
      expect(servedHtml.slice(gateTagStart, gateTagStart + 200)).not.toContain('type="module"')
      expect(gateIndex).toBeLessThan(bootSpinnerStyleIndex)
      expect(servedHtml).toContain('window.requestAnimationFrame = function')
      expect(servedHtml).toContain('window.cancelAnimationFrame = function')
    } finally {
      await server.close()
    }
  }, 60000)

  it('production build output contains zero rAF-gate bytes', async () => {
    const outDir: string = await mkdtemp(path.join(tmpdir(), 'v8-raf-gate-build-'))
    try {
      await build({
        root: templateRoot,
        logLevel: 'silent',
        build: { outDir, emptyOutDir: true, copyPublicDir: false },
      })
      const builtHtml: string = await readFile(path.join(outDir, 'index.html'), 'utf8')
      expect(builtHtml).not.toContain('__airoRafGate')
    } finally {
      await rm(outDir, { recursive: true, force: true })
    }
  }, 120000)
})
