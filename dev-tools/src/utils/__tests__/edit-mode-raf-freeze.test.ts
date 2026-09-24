/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { freezeRafAnimations, unfreezeRafAnimations } from '../edit-mode-raf-freeze'
import type { RafGate } from '../raf-gate'

function installFakeGate(): RafGate {
  const gate: RafGate = {
    frozen: false,
    unfreeze: vi.fn(),
    nativeRequestAnimationFrame: vi.fn(),
    nativeCancelAnimationFrame: vi.fn(),
  }
  ;(window as unknown as { __airoRafGate: RafGate }).__airoRafGate = gate
  return gate
}

describe('edit-mode-raf-freeze', () => {
  beforeEach(() => {
    delete (window as unknown as { __airoRafGate?: RafGate }).__airoRafGate
  })

  afterEach(() => {
    delete (window as unknown as { __airoRafGate?: RafGate }).__airoRafGate
  })

  it('sets frozen=true on the installed gate', () => {
    const gate = installFakeGate()

    freezeRafAnimations()

    expect(gate.frozen).toBe(true)
  })

  it('calls the gate\'s own unfreeze() rather than setting frozen directly', () => {
    const gate = installFakeGate()
    gate.frozen = true

    unfreezeRafAnimations()

    expect(gate.unfreeze).toHaveBeenCalledTimes(1)
  })

  it('is a safe no-op when no gate was installed (e.g. production build)', () => {
    expect(() => freezeRafAnimations()).not.toThrow()
    expect(() => unfreezeRafAnimations()).not.toThrow()
  })
})
