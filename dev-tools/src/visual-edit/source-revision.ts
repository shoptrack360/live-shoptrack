import { createHash, type Hash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { constants, type Stats } from 'node:fs'
import { open, readdir, type FileHandle } from 'node:fs/promises'
import { relative, resolve, sep } from 'node:path'
import { URLSearchParams } from 'node:url'
import type { HtmlTagDescriptor, ViteDevServer } from 'vite'
import { installRenderReceipts } from './render-receipts.js'
import { cssReceiptProperty } from './receipt-transform.js'

interface Snapshot { revision: string; files: Map<string, string> }
interface SourceRevisionTracker {
  configure(server: ViteDevServer): void
  html(): Promise<HtmlTagDescriptor[]>
  transformed(code: string, id: string): void
}
type SnapshotFailureReason = 'file_limit' | 'byte_limit' | 'unsupported_entry' | 'source_changed' | 'io_error'
class SnapshotFailure extends Error {
  constructor(readonly reason: SnapshotFailureReason, readonly filesChecked: number, readonly bytesRead: number, cause?: unknown) {
    super('source_revision_unavailable', { cause })
  }
}
const SAFE_IO_CODES: ReadonlySet<string> = new Set<string>(['EACCES', 'EPERM', 'ENOENT', 'ELOOP', 'ENOTDIR', 'EISDIR', 'EMFILE', 'ENFILE', 'EIO'])
function failureDiagnostic(event: string, cause: unknown): string {
  const code: unknown = cause instanceof SnapshotFailure && cause.cause && typeof cause.cause === 'object' && 'code' in cause.cause ? cause.cause.code : undefined
  return JSON.stringify({ event, ...(cause instanceof SnapshotFailure
    ? { reason: cause.reason, filesChecked: cause.filesChecked, bytesRead: cause.bytesRead, ...(typeof code === 'string' && SAFE_IO_CODES.has(code) && { code }) }
    : { reason: cause instanceof Error && cause.message === 'limit_exceeded' ? 'request_limit' : 'invalid_request' }) })
}
const READ_CHUNK_BYTES: number = 64 * 1024
// Receipt hashes increase the request size independently of source-file bytes.
// This transport limit is separate from the file-count and source-byte limits.
const MAX_REQUEST_BYTES: number = 4 * 1024 * 1024
const MAX_FILES: number = 3000
const MAX_BYTES: number = 32 * 1024 * 1024
const EXCLUDED: ReadonlySet<string> = new Set<string>(['node_modules', '.git', '.airo', 'dist', 'dev-tools', 'source-mapper', 'airo-secrets'])
const SOURCE: RegExp = /\.(?:[cm]?[jt]sx?|css|json|html|svg|png|jpe?g|webp|avif|gif|woff2?|ttf|otf)$/
const hash: (value: string | Buffer) => string = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')

/** Attests a stable load against the bytes Vite transformed, not Git HEAD or a browser token. */
export function createSourceRevisionTracker(): SourceRevisionTracker {
  const state: { server?: ViteDevServer; compiled: Map<string, string> } = { compiled: new Map<string, string>() }
  const documents = new Map<string, Snapshot>()
  async function snapshot(): Promise<Snapshot> {
    if (!state.server) throw new Error('source_revision_unavailable')
    const root: string = state.server.config.root
    const files: Map<string, string> = new Map<string, string>()
    const budget: { files: number; bytes: number } = { files: 0, bytes: 0 }
    const fail: (reason: SnapshotFailureReason) => SnapshotFailure = (reason: SnapshotFailureReason): SnapshotFailure => new SnapshotFailure(reason, budget.files, budget.bytes)
    async function walk(directory: string): Promise<void> {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (EXCLUDED.has(entry.name) || entry.name.startsWith('.')) continue
        if (entry.isSymbolicLink()) throw fail('unsupported_entry')
        const path: string = resolve(directory, entry.name)
        if (entry.isDirectory()) { await walk(path); continue }
        if (!SOURCE.test(entry.name)) continue
        if (!entry.isFile()) throw fail('unsupported_entry')
        if (budget.files >= MAX_FILES) throw fail('file_limit')
        budget.files++
        // Do not follow a replacement symlink or block if a regular file became a FIFO.
        const file: FileHandle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
        try {
          const before: Stats = await file.stat()
          if (!before.isFile()) throw fail('unsupported_entry')
          if (before.size > MAX_BYTES - budget.bytes) throw fail('byte_limit')
          const digest: Hash = createHash('sha256')
          const buffer: Buffer = Buffer.allocUnsafe(Math.min(READ_CHUNK_BYTES, before.size))
          const position: { offset: number } = { offset: 0 }
          while (position.offset < before.size) {
            const length: number = Math.min(buffer.length, before.size - position.offset, MAX_BYTES - budget.bytes)
            if (length <= 0) throw fail('byte_limit')
            const { bytesRead }: { bytesRead: number } = await file.read(buffer, 0, length, position.offset)
            if (bytesRead === 0) throw fail('source_changed')
            digest.update(buffer.subarray(0, bytesRead))
            budget.bytes += bytesRead
            position.offset += bytesRead
          }
          const after: Stats = await file.stat()
          if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw fail('source_changed')
          files.set(relative(root, path).split(sep).join('/'), digest.digest('hex'))
        } finally { await file.close() }
      }
    }
    try { await walk(root) }
    catch (cause: unknown) {
      if (cause instanceof SnapshotFailure) throw cause
      throw new SnapshotFailure('io_error', budget.files, budget.bytes, cause)
    }
    return { revision: hash(JSON.stringify([...files].sort(([a]: [string, string], [b]: [string, string]): number => a.localeCompare(b)))), files }
  }
  return {
    configure(server: ViteDevServer): void {
      state.server = server
      const invalidate: (path: string) => void = (path: string): void => {
        if (path.startsWith(server.config.root + sep) && !path.includes(`${sep}node_modules${sep}`)) server.ws.send('airo:visual-source-invalidated', {})
      }
      server.watcher.on('change', invalidate)
      server.watcher.on('add', invalidate)
      server.watcher.on('unlink', invalidate)
      server.httpServer?.once('close', (): void => {
        server.watcher.off('change', invalidate); server.watcher.off('add', invalidate); server.watcher.off('unlink', invalidate)
      })
      server.middlewares.use('/__airo_visual_source', (req: IncomingMessage, res: ServerResponse): void => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
        const chunks: Buffer[] = []
        const size: { bytes: number } = { bytes: 0 }
        req.on('data', (chunk: Buffer): void => { size.bytes += chunk.length; if (size.bytes <= MAX_REQUEST_BYTES) chunks.push(chunk) })
        req.on('end', (): void => {
          void (async (): Promise<void> => {
            try {
              if (size.bytes > MAX_REQUEST_BYTES) throw new Error('limit_exceeded')
              const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
              if (!body || typeof body !== 'object') throw new Error('invalid_request')
              const input: { revision?: unknown; modules?: unknown; receipts?: unknown; checkpoint?: unknown } = body
              const current: Snapshot = await snapshot()
              const modules: unknown = input.modules
              const valid: boolean = input.revision === current.revision && Array.isArray(modules) && modules.length > 0 && modules.length <= MAX_FILES && modules.every((module: unknown): boolean => {
                if (typeof module !== 'string' || !module.startsWith('/src/') || module.includes('..')) return false
                const path: string = module.slice(1).split('?')[0]!
                return current.files.has(path) && current.files.get(path) === state.compiled.get(path)
              })
              res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store')
              const baseline = typeof input.revision === 'string' ? documents.get(input.revision) : undefined
              const receipts = Array.isArray(input.receipts) && input.receipts.length <= MAX_FILES ? input.receipts : []
              const evidence = new Map<string, string>()
              for (const receipt of receipts) {
                if (!receipt || typeof receipt !== 'object' || typeof receipt.path !== 'string' || typeof receipt.hash !== 'string') continue
                evidence.set(receipt.path.replace(/^\//, ''), receipt.hash)
              }
              const changed = baseline ? [...new Set([...baseline.files.keys(), ...current.files.keys()])].filter(path => baseline.files.get(path) !== current.files.get(path)) : []
              const hotValid = baseline !== undefined && evidence.size > 0 &&
                [...evidence].every(([path, digest]) => current.files.get(path) === digest) &&
                changed.every(path => path.startsWith('src/') && /\.(?:[cm]?[jt]sx?|css)$/.test(path) && current.files.has(path) && evidence.get(path) === current.files.get(path))
              res.end(JSON.stringify({ currentSourceRevision: current.revision, sourceRevision: valid || hotValid ? current.revision : null,
                ...(input.checkpoint === true && { styles: [...current.files].filter(([path]) => path.startsWith('src/') && path.endsWith('.css')).map(([path, digest]) => ({ path: '/' + path, hash: digest, property: cssReceiptProperty('/' + path) })) }) }))
            } catch (cause: unknown) {
              server.config.logger.warn(failureDiagnostic('visual_source_attestation_failed', cause))
              res.statusCode = 409; res.end(JSON.stringify({ code: 'source_revision_unavailable' }))
            }
          })()
        })
      })
    },
    async html(): Promise<HtmlTagDescriptor[]> {
      try {
        const initial: Snapshot = await snapshot()
        if (documents.size >= 16) documents.delete(documents.keys().next().value!)
        documents.set(initial.revision, initial)
        return [{ tag: 'script', injectTo: 'head-prepend', children: `(${installRenderReceipts.toString()})();performance.setResourceTimingBufferSize(6000);window.__airoVisualSource={initialRevision:${JSON.stringify(initial.revision)},revision:null};` }]
      } catch (cause: unknown) {
        state.server?.config.logger.warn(failureDiagnostic('visual_source_snapshot_unavailable', cause))
        return [{ tag: 'script', injectTo: 'head-prepend', children: 'window.__airoVisualSourceError="source_revision_unavailable";' }]
      }
    },
    transformed(code: string, id: string): void {
      if (!state.server || !id.startsWith(state.server.config.root + sep)) return
      // Vite load hooks turn ?raw/?url into wrapper modules before transforms.
      // Those variants must never overwrite the ordinary module's source hash.
      const query: URLSearchParams = new URLSearchParams(id.split('?')[1] ?? '')
      if ([...query.keys()].some((key: string): boolean => !['t', 'v', 'import'].includes(key))) return
      const key: string = relative(state.server.config.root, id.split('?')[0]!).split(sep).join('/')
      if (key.startsWith('src/')) state.compiled.set(key, hash(code))
    },
  }
}
