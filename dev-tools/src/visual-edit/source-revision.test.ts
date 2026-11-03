/** @vitest-environment node */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { constants } from 'node:fs'
import * as fs from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import type { HtmlTagDescriptor, ViteDevServer } from 'vite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSourceRevisionTracker } from './source-revision'

interface IOProbe {
  opened: string[]
  reads: { path: string; requested: number; actual: number }[]
  wholeFileBytes: number
  beforeRead?: (path: string) => Promise<void>
  beforeOpen?: (path: string, flags: number) => Promise<void>
}
const io: IOProbe = vi.hoisted((): IOProbe => ({ opened: [], reads: [], wholeFileBytes: 0 }))

// Keep real files and hashing; observe reads and inject races at the filesystem boundary.
vi.mock('node:fs/promises', async (original: <T>() => Promise<T>): Promise<Record<string, unknown>> => {
  const actual: typeof import('node:fs/promises') = await original<typeof import('node:fs/promises')>()
  return {
    ...actual,
    readFile: async (path: string): Promise<Buffer> => {
      const bytes: Buffer = await actual.readFile(path)
      io.wholeFileBytes += bytes.length
      return bytes
    },
    open: async (path: string, flags: number): Promise<fs.FileHandle> => {
      io.opened.push(path)
      await io.beforeOpen?.(path, flags)
      const file: fs.FileHandle = await actual.open(path, flags)
      return new Proxy(file, {
        get(target: fs.FileHandle, property: string | symbol): unknown {
          if (property === 'read') return async (buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number; buffer: Buffer }> => {
            await io.beforeRead?.(path)
            const result: { bytesRead: number; buffer: Buffer } = await target.read(buffer, offset, length, position)
            io.reads.push({ path, requested: length, actual: result.bytesRead })
            return result
          }
          const value: unknown = Reflect.get(target, property, target)
          return typeof value === 'function' ? value.bind(target) : value
        },
      })
    },
  }
})

const MAX_BYTES: number = 32 * 1024 * 1024
const directories: string[] = []
type Middleware = (req: IncomingMessage, res: ServerResponse) => void
interface Fixture {
  root: string
  tracker: ReturnType<typeof createSourceRevisionTracker>
  warnings: string[]
  request(body: string): Promise<{ status: number; body: string }>
}
async function fixture(): Promise<Fixture> {
  const root: string = await fs.mkdtemp(join(tmpdir(), 'source-revision-'))
  directories.push(root)
  const warnings: string[] = []
  const registration: { middleware?: Middleware } = {}
  const tracker: ReturnType<typeof createSourceRevisionTracker> = createSourceRevisionTracker()
  // Vite supplies only root, logging, watcher and middleware registration to this tracker.
  tracker.configure({
    config: { root, logger: { warn: (message: string): void => { warnings.push(message) } } },
    watcher: new EventEmitter(), ws: { send: (): void => undefined },
    middlewares: { use: (path: string, middleware: Middleware): void => {
      expect(path).toBe('/__airo_visual_source')
      registration.middleware = middleware
    } },
  } as unknown as ViteDevServer)
  return {
    root, tracker, warnings,
    request(body: string): Promise<{ status: number; body: string }> {
      return new Promise((resolve: (result: { status: number; body: string }) => void): void => {
        const req: PassThrough & { method: string } = Object.assign(new PassThrough(), { method: 'POST' })
        const res: { statusCode: number; setHeader: () => void; end: (result: string) => void } = {
          statusCode: 200, setHeader: (): void => undefined,
          end: (result: string): void => { resolve({ status: res.statusCode, body: result }) },
        }
        registration.middleware!(req as unknown as IncomingMessage, res as unknown as ServerResponse)
        req.end(body)
      })
    },
  }
}
async function sparse(root: string, name: string, size: number): Promise<string> {
  const path: string = join(root, name)
  await fs.writeFile(path, '')
  await fs.truncate(path, size)
  return path
}
function bytesRead(): number {
  return io.wholeFileBytes + io.reads.reduce((total: number, read: { actual: number }): number => total + read.actual, 0)
}
function expectUnavailable(tags: HtmlTagDescriptor[]): void {
  expect(tags[0]?.children).toBe('window.__airoVisualSourceError="source_revision_unavailable";')
}
beforeEach((): void => { io.opened = []; io.reads = []; io.wholeFileBytes = 0; io.beforeRead = undefined; io.beforeOpen = undefined })
afterEach(async (): Promise<void> => {
  io.beforeRead = undefined; io.beforeOpen = undefined
  await Promise.all(directories.splice(0).map((root: string): Promise<void> => fs.rm(root, { recursive: true, force: true })))
})

describe('source revision snapshot boundaries', (): void => {
  it('preserves byte hashes and attests only the compiled source', async (): Promise<void> => {
    const current: Fixture = await fixture()
    const code: string = 'export const value = 1\n'
    await fs.mkdir(join(current.root, 'src'))
    await fs.writeFile(join(current.root, 'src/main.ts'), code)
    const tags: HtmlTagDescriptor[] = await current.tracker.html()
    const fileHash: string = createHash('sha256').update(code).digest('hex')
    const revision: string = createHash('sha256').update(JSON.stringify([['src/main.ts', fileHash]])).digest('hex')
    expect(tags[0]?.children).toContain(`initialRevision:${JSON.stringify(revision)}`)
    const payload: string = JSON.stringify({ revision, modules: ['/src/main.ts'] })
    expect(JSON.parse((await current.request(payload)).body)).toEqual({ currentSourceRevision: revision, sourceRevision: null })
    current.tracker.transformed(code, join(current.root, 'src/main.ts'))
    expect(JSON.parse((await current.request(payload)).body)).toEqual({ currentSourceRevision: revision, sourceRevision: revision })

    const changedCode: string = 'export const value = 2\n'
    await fs.writeFile(join(current.root, 'src/main.ts'), changedCode)
    const changedTags: HtmlTagDescriptor[] = await current.tracker.html()
    const changedFileHash: string = createHash('sha256').update(changedCode).digest('hex')
    const changedRevision: string = createHash('sha256').update(JSON.stringify([['src/main.ts', changedFileHash]])).digest('hex')
    expect(changedTags[0]?.children).toContain(`initialRevision:${JSON.stringify(changedRevision)}`)
    const changedPayload: string = JSON.stringify({ revision: changedRevision, modules: ['/src/main.ts'] })
    // The file is known to Vite, but its compiled bytes still belong to the earlier revision.
    expect(JSON.parse((await current.request(changedPayload)).body)).toEqual({ currentSourceRevision: changedRevision, sourceRevision: null })
    current.tracker.transformed(changedCode, join(current.root, 'src/main.ts'))
    // Matching compiled bytes cannot attest a browser that loaded the earlier revision.
    expect(JSON.parse((await current.request(payload)).body)).toEqual({ currentSourceRevision: changedRevision, sourceRevision: null })
    expect(JSON.parse((await current.request(changedPayload)).body)).toEqual({ currentSourceRevision: changedRevision, sourceRevision: changedRevision })
    expect(current.warnings).toEqual([])
  })

  it('rejects an oversized file without reading its contents', async (): Promise<void> => {
    const current: Fixture = await fixture()
    await sparse(current.root, 'large.png', MAX_BYTES + 1)
    expectUnavailable(await current.tracker.html())
    expect(bytesRead()).toBe(0)
    expect(JSON.parse(current.warnings[0]!)).toMatchObject({ reason: 'byte_limit', bytesRead: 0 })
  })

  it('rejects a later file before it exceeds the remaining aggregate byte budget', async (): Promise<void> => {
    const current: Fixture = await fixture()
    await sparse(current.root, 'first.png', MAX_BYTES - 1024)
    await sparse(current.root, 'second.png', 2048)
    expectUnavailable(await current.tracker.html())
    expect(bytesRead()).toBeLessThanOrEqual(MAX_BYTES)
    expect(io.wholeFileBytes).toBe(0)
    expect(io.reads.every((read: { requested: number }): boolean => read.requested <= 64 * 1024)).toBe(true)
    expect(io.reads.some((read: { path: string }): boolean => read.path === io.opened.at(-1))).toBe(false)
  })

  it('checks the file-count limit before opening another file', async (): Promise<void> => {
    const current: Fixture = await fixture()
    for (let start: number = 0; start < 3001; start += 100) {
      await Promise.all(Array.from({ length: Math.min(100, 3001 - start) }, (_unused: unknown, offset: number): Promise<void> => fs.writeFile(join(current.root, `file-${start + offset}.json`), '{}')))
    }
    expectUnavailable(await current.tracker.html())
    expect(io.opened).toHaveLength(3000)
    expect(bytesRead()).toBe(6000)
    expect(JSON.parse(current.warnings[0]!)).toMatchObject({ reason: 'file_limit', filesChecked: 3000 })
  })

  it('rejects a FIFO without opening or blocking on it', async (): Promise<void> => {
    const current: Fixture = await fixture()
    execFileSync('mkfifo', [join(current.root, 'pipe.ts')])
    // Fail without risking a blocking FIFO open if the entry guard regresses.
    io.beforeOpen = async (): Promise<void> => { throw new Error('unexpected_fifo_open') }
    expectUnavailable(await current.tracker.html())
    expect(io.opened).toEqual([])
    expect(JSON.parse(current.warnings[0]!)).toMatchObject({ reason: 'unsupported_entry' })
  })

  it('continues to ignore a FIFO with an unrelated extension', async (): Promise<void> => {
    const current: Fixture = await fixture()
    execFileSync('mkfifo', [join(current.root, 'service.pipe')])
    expect((await current.tracker.html())[0]?.children).toContain('initialRevision:')
    expect(io.opened).toEqual([])
    expect(current.warnings).toEqual([])
  })

  it('does not follow a regular file replaced by a symlink before open', async (): Promise<void> => {
    const current: Fixture = await fixture()
    const other: Fixture = await fixture()
    const target: string = await sparse(other.root, 'outside.ts', 1024)
    const path: string = await sparse(current.root, 'replace.ts', 1)
    io.beforeOpen = async (): Promise<void> => {
      await fs.unlink(path)
      await fs.symlink(target, path)
    }
    expectUnavailable(await current.tracker.html())
    expect(bytesRead()).toBe(0)
    expect(JSON.parse(current.warnings[0]!)).toMatchObject({ reason: 'io_error', code: 'ELOOP' })
  })

  it('rejects a regular file replaced by a FIFO between directory scan and open', async (): Promise<void> => {
    const current: Fixture = await fixture()
    const path: string = await sparse(current.root, 'replace.ts', 1)
    io.beforeOpen = async (opening: string, flags: number): Promise<void> => {
      // Fail promptly if nonblocking protection regresses; do not hang the worker on open.
      expect(flags & constants.O_NONBLOCK).toBe(constants.O_NONBLOCK)
      expect(opening).toBe(path)
      await fs.unlink(path)
      execFileSync('mkfifo', [path])
    }
    expectUnavailable(await current.tracker.html())
    expect(bytesRead()).toBe(0)
    expect(JSON.parse(current.warnings[0]!)).toMatchObject({ reason: 'unsupported_entry' })
  })

  it('rejects a file that grows after stat without reading the unbounded extension', async (): Promise<void> => {
    const current: Fixture = await fixture()
    const path: string = await sparse(current.root, 'growing.ts', 1024)
    io.beforeRead = async (): Promise<void> => {
      io.beforeRead = undefined
      await fs.truncate(path, MAX_BYTES + 1)
    }
    expectUnavailable(await current.tracker.html())
    expect(bytesRead()).toBe(1024)
    expect(JSON.parse(current.warnings[0]!)).toMatchObject({ reason: 'source_changed', bytesRead: 1024 })
  })

  it.each(['EACCES', 'EMFILE', 'private-code'])('logs bounded diagnostics for %s without disclosing the file or error text', async (code: string): Promise<void> => {
    const current: Fixture = await fixture()
    await fs.writeFile(join(current.root, 'customer-private.ts'), 'private contents')
    io.beforeOpen = async (): Promise<void> => { throw Object.assign(new Error('customer-private-path-and-message'), { code }) }
    expectUnavailable(await current.tracker.html())
    expect(await current.request('{}')).toEqual({ status: 409, body: JSON.stringify({ code: 'source_revision_unavailable' }) })
    expect(current.warnings).toHaveLength(2)
    for (const warning of current.warnings) {
      expect(JSON.parse(warning)).toMatchObject({ reason: 'io_error', filesChecked: 1, bytesRead: 0 })
      expect(JSON.parse(warning).code).toBe(code === 'private-code' ? undefined : code)
      expect(warning).not.toContain('customer-private')
      expect(warning).not.toContain(current.root)
    }
  })

  it('distinguishes oversized attestation requests from malformed JSON without logging either body', async (): Promise<void> => {
    const current: Fixture = await fixture()
    expect((await current.request('x'.repeat(65537))).status).toBe(409)
    expect(JSON.parse(current.warnings[0]!)).toEqual({ event: 'visual_source_attestation_failed', reason: 'request_limit' })
    expect((await current.request('private malformed input')).status).toBe(409)
    expect(JSON.parse(current.warnings[1]!)).toEqual({ event: 'visual_source_attestation_failed', reason: 'invalid_request' })
  })
})
