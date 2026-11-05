import { createHash } from 'node:crypto'
import { relative, sep } from 'node:path'
import type { Plugin } from 'vite'

const hash = (code: string): string => createHash('sha256').update(code).digest('hex')
export const cssReceiptProperty = (path: string): string => `--airo-source-${hash(path)}`

/** Embed the raw input hash in the output itself; never look up a mutable transform cache. */
export function instrumentSource(code: string, id: string, root: string): string | undefined {
  if (!id.startsWith(root + sep) || id.includes('?')) return
  const path = '/' + relative(root, id).split(sep).join('/')
  if (!path.startsWith('/src/')) return
  if (id.endsWith('.css')) return `${code}\n:root{${cssReceiptProperty(path)}:${hash(code)}}`
  if (!/\.[cm]?[jt]sx?$/.test(id)) return
  return `${code}\n;window.__airoRenderReceipts?.evaluated(${JSON.stringify(path)},${JSON.stringify(hash(code))});`
}

interface AstNode { type: string; start: number; end: number; [key: string]: unknown }
function node(value: unknown): value is AstNode {
  return !!value && typeof value === 'object' && 'type' in value && typeof value.type === 'string'
}

/** Runs after React and esbuild. Parse calls, so strings/comments cannot masquerade as registrations. */
export function renderReceiptPlugin(): Plugin {
  return {
    name: 'airo-render-receipts', apply: 'serve', enforce: 'post',
    transform(code, id, options) {
      if (options?.ssr || !/\.[cm]?[jt]sx?(?:\?|$)/.test(id) || !code.includes('__airoRenderReceipts')) return
      const ast: unknown = this.parse(code)
      const calls: AstNode[] = []
      const walk = (value: unknown): void => {
        if (Array.isArray(value)) { value.forEach(walk); return }
        if (!node(value)) return
        if (value.type === 'CallExpression') calls.push(value)
        Object.values(value).forEach(walk)
      }
      walk(ast)
      const marker = calls.find(call => {
        const callee = call.callee
        return node(callee) && callee.type === 'MemberExpression' && node(callee.object) && node(callee.object.property) && callee.object.property.name === '__airoRenderReceipts' && node(callee.property) && callee.property.name === 'evaluated'
      })
      if (!marker || !Array.isArray(marker.arguments) || marker.arguments.length !== 2) return
      const [path, digest] = marker.arguments
      if (!node(path) || !node(digest) || typeof path.value !== 'string' || typeof digest.value !== 'string') return
      const inserts = calls.flatMap(call => {
        if (!node(call.callee) || call.callee.type !== 'Identifier' || call.callee.name !== '$RefreshReg$' || !Array.isArray(call.arguments) || call.arguments.length !== 2) return []
        const [type, name] = call.arguments
        if (!node(type) || type.type !== 'Identifier' || !node(name) || typeof name.value !== 'string') return []
        return [{ offset: call.start, text: `window.__airoRenderReceipts?.register(${code.slice(type.start, type.end)},${JSON.stringify(name.value)},${JSON.stringify(path.value)},${JSON.stringify(digest.value)}),` }]
      })
      if (inserts.length === 0) return
      return { code: inserts.sort((a, b) => b.offset - a.offset).reduce((output, insert) => output.slice(0, insert.offset) + insert.text + output.slice(insert.offset), code), map: null }
    },
  }
}
