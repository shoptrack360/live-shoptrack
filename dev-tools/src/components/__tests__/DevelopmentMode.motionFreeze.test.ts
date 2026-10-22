/**
 * @vitest-environment jsdom
 */
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'

const safePostMessage = vi.hoisted(() => vi.fn())

vi.mock('../../utils/postMessage', () => ({
  isOriginAllowed: vi.fn(() => true),
  safePostMessage,
}))

vi.mock('../../utils/translations', () => ({
  setTranslations: vi.fn(),
  t: vi.fn((_: string, fallback: string) => fallback),
}))

const installHoverScopedFreeze = vi.fn()
const uninstallHoverScopedFreeze = vi.fn()
vi.mock('../../utils/edit-mode-hover-freeze', () => ({
  installHoverScopedFreeze: (...args: unknown[]) => installHoverScopedFreeze(...args),
  uninstallHoverScopedFreeze: (...args: unknown[]) => uninstallHoverScopedFreeze(...args),
}))

import DevelopmentMode from '../DevelopmentMode'

const ALLOWED_ORIGIN = 'http://localhost:3000'

function dispatchMessage(data: Record<string, unknown>): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin: ALLOWED_ORIGIN }))
}

describe('DevelopmentMode motion-freeze wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) })),
    )
    document.body.innerHTML = ''
    delete document.documentElement.dataset.airoEditMode
    render(createElement(DevelopmentMode))
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('installs hover-scoped freeze on EDIT_MODE_ENABLED only when motionFreezeEnabled is true', () => {
    dispatchMessage({ type: 'EDIT_MODE_ENABLED', motionFreezeEnabled: true })

    expect(installHoverScopedFreeze).toHaveBeenCalledTimes(1)
    expect(uninstallHoverScopedFreeze).not.toHaveBeenCalled()
  })

  it('does not install on EDIT_MODE_ENABLED when motionFreezeEnabled is false', () => {
    dispatchMessage({ type: 'EDIT_MODE_ENABLED', motionFreezeEnabled: false })

    expect(installHoverScopedFreeze).not.toHaveBeenCalled()
    expect(uninstallHoverScopedFreeze).toHaveBeenCalledTimes(1)
  })

  it('does not install on EDIT_MODE_ENABLED when motionFreezeEnabled is absent (older builder image)', () => {
    dispatchMessage({ type: 'EDIT_MODE_ENABLED' })

    expect(installHoverScopedFreeze).not.toHaveBeenCalled()
    expect(uninstallHoverScopedFreeze).toHaveBeenCalledTimes(1)
  })

  it('uninstalls when the flag flips off mid-session via a re-posted EDIT_MODE_ENABLED', () => {
    dispatchMessage({ type: 'EDIT_MODE_ENABLED', motionFreezeEnabled: true })
    vi.clearAllMocks()

    dispatchMessage({ type: 'EDIT_MODE_ENABLED', motionFreezeEnabled: false })

    expect(uninstallHoverScopedFreeze).toHaveBeenCalledTimes(1)
    expect(installHoverScopedFreeze).not.toHaveBeenCalled()
  })

  it('unconditionally uninstalls on EDIT_MODE_DISABLED', () => {
    dispatchMessage({ type: 'EDIT_MODE_ENABLED', motionFreezeEnabled: true })
    vi.clearAllMocks()

    dispatchMessage({ type: 'EDIT_MODE_DISABLED' })

    expect(uninstallHoverScopedFreeze).toHaveBeenCalledTimes(1)
  })

  it('unconditionally uninstalls on ANNOTATION_MODE_ENABLED', () => {
    dispatchMessage({ type: 'EDIT_MODE_ENABLED', motionFreezeEnabled: true })
    vi.clearAllMocks()

    dispatchMessage({ type: 'ANNOTATION_MODE_ENABLED' })

    expect(uninstallHoverScopedFreeze).toHaveBeenCalledTimes(1)
  })

  it('does not touch hover-scoped freeze on ANNOTATION_MODE_DISABLED', () => {
    dispatchMessage({ type: 'ANNOTATION_MODE_DISABLED' })

    expect(installHoverScopedFreeze).not.toHaveBeenCalled()
    expect(uninstallHoverScopedFreeze).not.toHaveBeenCalled()
  })

  it('uninstalls on unmount (safety net for an iframe unmount/reload mid-freeze)', () => {
    dispatchMessage({ type: 'EDIT_MODE_ENABLED', motionFreezeEnabled: true })
    vi.clearAllMocks()

    cleanup()

    expect(uninstallHoverScopedFreeze).toHaveBeenCalledTimes(1)
  })

  it('reports the connected element count for every media slot reload', () => {
    const image = document.createElement('img')
    image.src = '/airo-assets/images/pages/home/hero'
    document.body.appendChild(image)

    dispatchMessage({ type: 'RELOAD_MEDIA_SLOT', slotPath: 'pages/home/hero' })

    expect(safePostMessage).toHaveBeenCalledWith(window.parent, {
      type: 'MEDIA_SLOT_RELOAD_RESULT',
      slotPath: 'pages/home/hero',
      matchedElementCount: 1,
    })
  })

  it('reports zero when a media slot reload has no connected match', () => {
    dispatchMessage({ type: 'RELOAD_MEDIA_SLOT', slotPath: 'pages/home/missing' })

    expect(safePostMessage).toHaveBeenCalledWith(window.parent, {
      type: 'MEDIA_SLOT_RELOAD_RESULT',
      slotPath: 'pages/home/missing',
      matchedElementCount: 0,
    })
  })

  it('echoes image-tool correlation metadata with the reload result', () => {
    dispatchMessage({
      type: 'RELOAD_MEDIA_SLOT',
      slotPath: 'pages/home/missing',
      requestId: 'request-1',
      source: 'image-tool',
    })

    expect(safePostMessage).toHaveBeenCalledWith(window.parent, {
      type: 'MEDIA_SLOT_RELOAD_RESULT',
      slotPath: 'pages/home/missing',
      matchedElementCount: 0,
      requestId: 'request-1',
      source: 'image-tool',
    })
  })
})
