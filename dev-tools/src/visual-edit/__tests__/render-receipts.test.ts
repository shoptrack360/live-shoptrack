import { afterEach, describe, expect, it } from 'vitest'
import { installRenderReceipts } from '../render-receipts'

describe('committed render receipts', () => {
  afterEach(() => {
    delete window.__airoRenderReceipts
    delete window.__REACT_DEVTOOLS_GLOBAL_HOOK__
  })

  it.each(['type', 'hash'])('rejects an evaluated module with a stale committed %s until React commits the matching component', (mismatch) => {
    installRenderReceipts()
    const receipts = window.__airoRenderReceipts!
    const hook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__!
    const previous = (): null => null
    const next = (): null => null
    const path = '/src/App.tsx'
    const root = { current: { type: previous } }
    receipts.evaluated(path, 'before')
    receipts.register(previous, 'App', path, 'before')
    expect(receipts.inspect().committed).toBe(false)
    hook.onCommitFiberRoot!(1, root)
    expect(receipts.inspect()).toEqual({ modules: [{ path, hash: 'before' }], committed: true, epoch: 1 })

    if (mismatch === 'type') {
      // The latest component has the same source hash but has not been committed.
      receipts.register(next, 'App', path, 'before')
    } else {
      // The old component is still current after new module bytes were evaluated.
      receipts.evaluated(path, 'after')
    }
    expect(receipts.inspect().committed).toBe(false)

    receipts.evaluated(path, 'after')
    receipts.register(next, 'App', path, 'after')
    root.current = { type: next }
    hook.onCommitFiberRoot!(1, root)
    expect(receipts.inspect()).toEqual({ modules: [{ path, hash: 'after' }], committed: true, epoch: 2 })
  })
})
