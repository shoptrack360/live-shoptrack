/**
 * @vitest-environment jsdom
 */
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'

import { useTrackElement } from '../useTrackElement'

// Scroll/resize repositioning must keep working even while the rAF gate is frozen (AIROBUILD-4974).
describe('useTrackElement native rAF bypass', () => {
  let element: HTMLElement

  beforeEach(() => {
    element = document.createElement('div')
    document.body.appendChild(element)
  })

  afterEach(() => {
    cleanup()
    element.remove()
    delete (window as unknown as { __airoRafGate?: unknown }).__airoRafGate
    vi.restoreAllMocks()
  })

  it('reroutes scroll-triggered repositioning through the gate-installed native rAF, not the global one', () => {
    const nativeRequestAnimationFrame = vi.fn((cb: FrameRequestCallback): number => {
      cb(0)
      return 42
    })
    const nativeCancelAnimationFrame = vi.fn()
    ;(window as unknown as { __airoRafGate: unknown }).__airoRafGate = {
      frozen: true,
      unfreeze: vi.fn(),
      nativeRequestAnimationFrame,
      nativeCancelAnimationFrame,
    }

    const globalRequestAnimationFrame = vi.spyOn(window, 'requestAnimationFrame')
    const globalCancelAnimationFrame = vi.spyOn(window, 'cancelAnimationFrame')

    const toolbarRef = createRef<HTMLDivElement>()
    const editorRef = createRef<HTMLDivElement>()
    const onOffScreen = vi.fn()

    renderHook(() =>
      useTrackElement(element, toolbarRef, editorRef, onOffScreen),
    )

    window.dispatchEvent(new Event('scroll'))

    expect(nativeRequestAnimationFrame).toHaveBeenCalled()
    expect(nativeCancelAnimationFrame).toHaveBeenCalled()
    expect(globalRequestAnimationFrame).not.toHaveBeenCalled()
    expect(globalCancelAnimationFrame).not.toHaveBeenCalled()
  })
})
