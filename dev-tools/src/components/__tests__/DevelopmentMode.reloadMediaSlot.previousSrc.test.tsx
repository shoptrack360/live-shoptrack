/**
 * @vitest-environment jsdom
 *
 * A raw asset URL does not establish slot ownership. Reload only slot-associated
 * elements; an imported image waits for source HMR before it can be reloaded.
 */
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'

vi.mock('../../utils/postMessage', () => ({
  isOriginAllowed: vi.fn(() => true),
  safePostMessage: vi.fn(),
}))

vi.mock('../../utils/translations', () => ({
  setTranslations: vi.fn(),
  t: vi.fn((_: string, fallback: string) => fallback),
}))

import DevelopmentMode from '../DevelopmentMode'
import { discardMediaSlotPreviewStash, hasMediaSlotPreviewStash, previewMediaSlot, revertMediaSlotPreview } from '../../utils/media-slot-preview'

const SLOT: string = 'pages/menu/item-1'
const EXTERNAL_URL: string = 'https://images.example.com/photo.jpg'

function dispatchReload(data: Record<string, unknown>): void {
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'RELOAD_MEDIA_SLOT', slotPath: SLOT, ...data }, origin: 'https://example.com' }))
}

describe('RELOAD_MEDIA_SLOT ownership', () => {
  let img: HTMLImageElement

  beforeEach(() => {
    vi.stubEnv('MODE', 'development')
    document.body.innerHTML = ''
    discardMediaSlotPreviewStash()
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) })))
    img = document.createElement('img')
    img.src = EXTERNAL_URL
    document.body.appendChild(img)
    render(createElement(DevelopmentMode))
  })

  afterEach(() => {
    cleanup()
    discardMediaSlotPreviewStash()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('does not rewire an unrelated visible image when the requested slot is off-page', async () => {
    dispatchReload({ previousSrc: EXTERNAL_URL })
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(img.src).toBe(EXTERNAL_URL)
  })

  it('reloads a slot-owned image without touching unrelated raw-URL images', async () => {
    const owned: HTMLImageElement = document.createElement('img')
    owned.src = `/airo-assets/images/${SLOT}`
    document.body.appendChild(owned)
    dispatchReload({})
    await waitFor(() => {
      expect(owned.src).toContain(`/airo-assets/images/${SLOT}?_t=`)
    })
    expect(img.src).toBe(EXTERNAL_URL)
  })

  it('waits until source HMR associates an imported image with the slot', async () => {
    dispatchReload({ previousSrc: EXTERNAL_URL })
    expect(img.src).toBe(EXTERNAL_URL)
    img.src = `/airo-assets/images/${SLOT}`
    dispatchReload({})
    await waitFor(() => expect(img.src).toContain(`/airo-assets/images/${SLOT}?_t=`))
  })

  it.each([SLOT, `${SLOT}-2`])('keeps the committed image when source HMR applies %s before preview cleanup', async (committedSlot: string): Promise<void> => {
    img.src = `/airo-assets/images/${SLOT}`
    expect(previewMediaSlot(SLOT, EXTERNAL_URL)).toBe(true)
    img.src = `/airo-assets/images/${committedSlot}`

    dispatchReload({ slotPath: committedSlot })

    await waitFor(() => expect(img.src).toContain(`/airo-assets/images/${committedSlot}?_t=`))
    expect(hasMediaSlotPreviewStash()).toBe(false)
    expect(revertMediaSlotPreview()).toBe(false)
  })

  it('restores a provisional image until source HMR applies the committed fork', async (): Promise<void> => {
    const forkedSlot: string = `${SLOT}-2`
    img.src = `/airo-assets/images/${SLOT}`
    expect(previewMediaSlot(SLOT, EXTERNAL_URL)).toBe(true)

    dispatchReload({ slotPath: forkedSlot })
    expect(img.src.endsWith(`/airo-assets/images/${SLOT}`)).toBe(true)
    expect(hasMediaSlotPreviewStash()).toBe(false)

    img.src = `/airo-assets/images/${forkedSlot}`
    dispatchReload({ slotPath: forkedSlot })
    await waitFor(() => expect(img.src).toContain(`/airo-assets/images/${forkedSlot}?_t=`))
  })

  it.each([false, true])('hands only the previewed image to the committed fork (source HMR first: %s)', async (hmrFirst: boolean): Promise<void> => {
    const forkedSlot: string = `${SLOT}-2`
    const original: string = `/airo-assets/images/${SLOT}`
    img.src = original
    const neighbor: HTMLImageElement = document.createElement('img')
    neighbor.src = original
    document.body.appendChild(neighbor)
    expect(previewMediaSlot(SLOT, EXTERNAL_URL)).toBe(true)
    if (hmrFirst) img.src = `/airo-assets/images/${forkedSlot}`

    dispatchReload({ slotPath: forkedSlot, previousSlotPath: SLOT })

    expect(img.src).toContain(`/airo-assets/images/${forkedSlot}?_t=`)
    expect(neighbor.getAttribute('src')).toBe(original)
    expect(hasMediaSlotPreviewStash()).toBe(false)
    expect(revertMediaSlotPreview()).toBe(false)
    if (!hmrFirst) {
      img.src = `/airo-assets/images/${forkedSlot}`
      dispatchReload({ slotPath: forkedSlot })
      await waitFor(() => expect(img.src).toContain(`/airo-assets/images/${forkedSlot}?_t=`))
    }
  })

  it.each(['unrelated-slot', 7])('does not claim the preview for a different or invalid source slot (%s)', (previousSlotPath: string | number): void => {
    img.src = `/airo-assets/images/${SLOT}`
    expect(previewMediaSlot(SLOT, EXTERNAL_URL)).toBe(true)

    dispatchReload({ slotPath: `${SLOT}-2`, previousSlotPath })

    expect(img.src.endsWith(`/airo-assets/images/${SLOT}`)).toBe(true)
    expect(hasMediaSlotPreviewStash()).toBe(false)
  })

  it('does not transfer a detached preview to another image with the same original slot', (): void => {
    img.src = `/airo-assets/images/${SLOT}`
    expect(previewMediaSlot(SLOT, EXTERNAL_URL)).toBe(true)
    img.remove()
    const replacement: HTMLImageElement = document.createElement('img')
    replacement.src = `/airo-assets/images/${SLOT}`
    document.body.appendChild(replacement)

    dispatchReload({ slotPath: `${SLOT}-2`, previousSlotPath: SLOT })

    expect(replacement.src.endsWith(`/airo-assets/images/${SLOT}`)).toBe(true)
    expect(hasMediaSlotPreviewStash()).toBe(false)
  })

  it('leaves the img alone without previousSrc', async () => {
    dispatchReload({})
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(img.src).toBe(EXTERNAL_URL)
  })

  it('ignores a <picture> fallback img, which the slot patcher owns', async () => {
    img.remove()
    const picture: HTMLPictureElement = document.createElement('picture')
    const fallback: HTMLImageElement = document.createElement('img')
    fallback.src = EXTERNAL_URL
    picture.appendChild(fallback)
    document.body.appendChild(picture)
    dispatchReload({ previousSrc: EXTERNAL_URL })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fallback.src).toBe(EXTERNAL_URL)
  })

  it('leaves every img alone when more than one renders the previous URL', async () => {
    const twin: HTMLImageElement = document.createElement('img')
    twin.src = EXTERNAL_URL
    document.body.appendChild(twin)
    dispatchReload({ previousSrc: EXTERNAL_URL })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(img.src).toBe(EXTERNAL_URL)
    expect(twin.src).toBe(EXTERNAL_URL)
  })

  it('ignores imgs rendering a different URL', async () => {
    dispatchReload({ previousSrc: 'https://images.example.com/other.jpg' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(img.src).toBe(EXTERNAL_URL)
  })
})
