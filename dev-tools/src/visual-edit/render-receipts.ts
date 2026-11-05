export interface RenderReceipt {
  path: string
  hash: string
}
export interface RenderReceipts {
  evaluated(path: string, hash: string): void
  register(type: unknown, id: string, path: string, hash: string): void
  inspect(): { modules: RenderReceipt[]; committed: boolean; epoch: number }
}
interface Fiber { type?: unknown; child?: Fiber | null; sibling?: Fiber | null }
interface Root { current?: Fiber }
interface DevtoolsHook {
  supportsFiber?: boolean
  renderers?: Map<number, unknown>
  inject?: (renderer: unknown) => number
  onCommitFiberRoot?: (id: number, root: Root, ...args: unknown[]) => void
  onCommitFiberUnmount?: (...args: unknown[]) => void
}
declare global {
  interface Window {
    __airoRenderReceipts?: RenderReceipts
    __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevtoolsHook
  }
}

/** Serialized into the HTML before React initializes; keep this function self-contained. */
export function installRenderReceipts(): void {
  if (window.__airoRenderReceipts) return
  const modules = new Map<string, string>()
  const types = new WeakMap<object, { id: string; path: string; hash: string }>()
  const latest = new Map<string, object>()
  const roots = new Map<Root, Fiber>()
  const state = { epoch: 0, overflow: false }
  const object = (value: unknown): value is object => value !== null && (typeof value === 'object' || typeof value === 'function')
  window.__airoRenderReceipts = {
    evaluated(path, hash) {
      if (modules.size >= 3000 && !modules.has(path)) { state.overflow = true; return }
      modules.set(path, hash)
    },
    register(type, id, path, hash) {
      if (!object(type)) return
      const key = `${path}:${id}`
      if (latest.size >= 10000 && !latest.has(key)) { state.overflow = true; return }
      types.set(type, { id: key, path, hash })
      latest.set(key, type)
    },
    inspect() {
      const result = { modules: [...modules].map(([path, hash]) => ({ path, hash })), committed: false, epoch: state.epoch }
      if (state.overflow || roots.size === 0) return result
      const queue: Fiber[] = [...roots.values()]
      const seen = new Set<Fiber>()
      const evidence = { tagged: 0 }
      while (queue.length > 0) {
        const fiber = queue.pop()!
        if (seen.has(fiber)) continue
        seen.add(fiber)
        if (seen.size > 20000) return result
        if (object(fiber.type)) {
          const receipt = types.get(fiber.type)
          if (receipt) {
            evidence.tagged++
            if (latest.get(receipt.id) !== fiber.type || modules.get(receipt.path) !== receipt.hash) return result
          }
        }
        if (fiber.child) queue.push(fiber.child)
        if (fiber.sibling) queue.push(fiber.sibling)
      }
      result.committed = evidence.tagged > 0
      return result
    },
  }
  const hook: DevtoolsHook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__ ?? {
    supportsFiber: true,
    renderers: new Map<number, unknown>(),
    inject(renderer: unknown): number {
      const id = this.renderers!.size + 1
      this.renderers!.set(id, renderer)
      return id
    },
    onCommitFiberUnmount(): void {},
  }
  const previous = hook.onCommitFiberRoot
  hook.onCommitFiberRoot = function (id, root, ...args): void {
    if (root.current) {
      if (roots.size >= 32 && !roots.has(root)) state.overflow = true
      else roots.set(root, root.current)
      state.epoch++
    }
    previous?.call(this, id, root, ...args)
  }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook
}
