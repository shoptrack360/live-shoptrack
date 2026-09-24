/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RAF_GATE_INSTALLER_SCRIPT } from '../vite-plugin'

type FakeRafGate = {
  frozen: boolean
  unfreeze: () => void
  nativeRequestAnimationFrame: (cb: FrameRequestCallback) => number
  nativeCancelAnimationFrame: (id: number) => void
}

// The installer is a plain inline <script>, not a module — exercised here via `new Function`.
function installFakeNativeRaf(): { nativeRAF: ReturnType<typeof vi.fn>; nativeCAF: ReturnType<typeof vi.fn> } {
  let nextNativeId = 1000
  const nativeRAF = vi.fn((_cb: FrameRequestCallback): number => nextNativeId++)
  const nativeCAF = vi.fn()
  ;(window as unknown as { requestAnimationFrame: typeof nativeRAF }).requestAnimationFrame = nativeRAF
  ;(window as unknown as { cancelAnimationFrame: typeof nativeCAF }).cancelAnimationFrame = nativeCAF
  return { nativeRAF, nativeCAF }
}

function runInstaller(): void {
  // eslint-disable-next-line no-new-func
  new Function(RAF_GATE_INSTALLER_SCRIPT)()
}

function getGate(): FakeRafGate {
  return (window as unknown as { __airoRafGate: FakeRafGate }).__airoRafGate
}

describe('rAF gate installer runtime behavior', () => {
  beforeEach(() => {
    delete (window as unknown as { __airoRafGate?: FakeRafGate }).__airoRafGate
  })

  afterEach(() => {
    delete (window as unknown as { __airoRafGate?: FakeRafGate }).__airoRafGate
    vi.restoreAllMocks()
  })

  it('passes calls straight through to native rAF/cAF while not frozen', () => {
    const { nativeRAF, nativeCAF } = installFakeNativeRaf()
    runInstaller()

    const cb = vi.fn()
    const id = window.requestAnimationFrame(cb)
    window.cancelAnimationFrame(id)

    expect(nativeRAF).toHaveBeenCalledWith(cb)
    expect(nativeCAF).toHaveBeenCalledWith(id)
  })

  it('defers callbacks with a synthetic negative id while frozen, and never runs them until unfrozen', () => {
    const { nativeRAF } = installFakeNativeRaf()
    runInstaller()
    getGate().frozen = true

    const cb = vi.fn()
    const id = window.requestAnimationFrame(cb)

    expect(id).toBeLessThan(0)
    expect(nativeRAF).not.toHaveBeenCalled()
    expect(cb).not.toHaveBeenCalled()
  })

  it('replays deferred callbacks through native rAF on unfreeze', () => {
    const { nativeRAF } = installFakeNativeRaf()
    runInstaller()
    getGate().frozen = true

    const cb = vi.fn()
    window.requestAnimationFrame(cb)
    expect(nativeRAF).not.toHaveBeenCalled()

    getGate().unfreeze()

    expect(getGate().frozen).toBe(false)
    expect(nativeRAF).toHaveBeenCalledTimes(1)
    // The native call is the wrapper that invokes cb, not cb itself directly.
    const nativeCallback = nativeRAF.mock.calls[0][0] as FrameRequestCallback
    nativeCallback(0)
    expect(cb).toHaveBeenCalledWith(0)
  })

  it('cancel-after-unfreeze: a synthetic id remains cancellable once its callback has been replayed but not yet fired', () => {
    const { nativeRAF, nativeCAF } = installFakeNativeRaf()
    runInstaller()
    getGate().frozen = true

    const cb = vi.fn()
    const syntheticId = window.requestAnimationFrame(cb)
    getGate().unfreeze()

    // Cancelling by the OLD synthetic id must still reach the NEW native id from the replay.
    const nativeIdFromReplay = nativeRAF.mock.results[0].value as number
    window.cancelAnimationFrame(syntheticId)

    expect(nativeCAF).toHaveBeenCalledWith(nativeIdFromReplay)
    expect(nativeCAF).not.toHaveBeenCalledWith(syntheticId)
  })

  it('a cancelled-while-still-deferred callback never gets replayed on unfreeze', () => {
    const { nativeRAF } = installFakeNativeRaf()
    runInstaller()
    getGate().frozen = true

    const cb = vi.fn()
    const syntheticId = window.requestAnimationFrame(cb)
    window.cancelAnimationFrame(syntheticId)

    getGate().unfreeze()

    expect(nativeRAF).not.toHaveBeenCalled()
  })

  it('re-freezing before a replayed frame fires must not let that one frame of motion leak through', () => {
    const { nativeRAF } = installFakeNativeRaf()
    runInstaller()
    getGate().frozen = true

    const cb = vi.fn()
    window.requestAnimationFrame(cb)
    getGate().unfreeze()
    const replayedWrapper = nativeRAF.mock.calls[0][0] as FrameRequestCallback

    // Re-frozen before the native frame for the replay actually fires.
    getGate().frozen = true
    replayedWrapper(0)

    expect(cb).not.toHaveBeenCalled()

    // The callback must not be lost — the next unfreeze should still replay it.
    nativeRAF.mockClear()
    getGate().unfreeze()
    expect(nativeRAF).toHaveBeenCalledTimes(1)
    const secondReplayWrapper = nativeRAF.mock.calls[0][0] as FrameRequestCallback
    secondReplayWrapper(1)
    expect(cb).toHaveBeenCalledWith(1)
  })
})
