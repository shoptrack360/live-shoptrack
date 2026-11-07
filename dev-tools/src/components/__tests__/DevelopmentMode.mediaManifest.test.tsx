/**
 * @vitest-environment jsdom
 *
 * Manifest-driven media patching (patchAllImages/patchVideoElement) should apply the
 * same poster-only video upgrade that reconcileMediaSlotElement applies for an explicit
 * RELOAD_MEDIA_SLOT edit — otherwise a poster-only video slot committed as "video" loses
 * that representation on a plain page refresh, since the initial manifest fetch is the
 * only thing that runs before the user interacts with anything.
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
import { previewMediaSlot, revertMediaSlotPreview } from '../../utils/media-slot-preview'
import { getOriginalMediaSlotImageSource } from '../../utils/media-slot-dom'

const SLOT = 'pages/home/hero'

function stubManifestFetch(manifest: Record<string, { mediaType: string; lastUpdated?: string }>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/airo-media.json') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(manifest) })
      }
      return Promise.resolve({ ok: false, json: () => Promise.resolve({}) })
    }),
  )
}

describe('DevelopmentMode manifest-driven media patching', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('MODE', 'development')
    document.body.innerHTML = ''
    HTMLMediaElement.prototype.load = vi.fn()
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('retains literal image identity when the real manifest observer versions its rendered URL', async () => {
    const image = document.createElement('img')
    const source = `/airo-assets/images/${SLOT}?crop=wide#detail`
    image.setAttribute('src', source)
    document.body.appendChild(image)
    stubManifestFetch({ [SLOT]: { mediaType: 'image', lastUpdated: '2026-11-02T00:00:00Z' } })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(image.getAttribute('src')).toContain('_v=1793577600000')
    })
    expect(getOriginalMediaSlotImageSource(image)).toBe(source)
    expect(image.src).toContain('crop=wide')
    expect(image.src).toContain('#detail')
  })

  it('upgrades a poster-only video host to a video sibling when the manifest reports the slot as video', async () => {
    const posterVideo = document.createElement('video')
    posterVideo.src = '/airo-assets/videos/pages/home/unrelated'
    posterVideo.poster = `/airo-assets/images/${SLOT}`
    posterVideo.width = 640
    posterVideo.height = 360
    document.body.appendChild(posterVideo)

    stubManifestFetch({ [SLOT]: { mediaType: 'video' } })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(posterVideo.getAttribute('data-airo-video-patched')).toBe('true')
    })

    expect(posterVideo.style.display).toBe('none')
    const insertedVideo = posterVideo.nextElementSibling as HTMLVideoElement | null
    expect(insertedVideo?.tagName).toBe('VIDEO')
    expect(insertedVideo?.getAttribute('data-slot')).toBe(SLOT)
    expect(insertedVideo?.src).toContain(`/airo-assets/videos/${SLOT}`)
    expect(insertedVideo?.width).toBe(640)
    expect(insertedVideo?.height).toBe(360)
  })

  it('keeps a RELOAD_MEDIA_SLOT video commit after a pending initial manifest response resolves stale', async () => {
    const img = document.createElement('img')
    img.src = `/airo-assets/images/${SLOT}`
    document.body.appendChild(img)

    let resolveManifest: (value: { ok: boolean; json: () => Promise<Record<string, { mediaType: string }>> }) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveManifest = resolve
          }),
      ),
    )

    render(createElement(DevelopmentMode))

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'RELOAD_MEDIA_SLOT', slotPath: SLOT, isVideo: true },
        origin: 'https://example.com',
      }),
    )

    await waitFor(() => {
      expect(img.getAttribute('data-airo-video-patched')).toBe('true')
    })
    const insertedVideo = img.nextElementSibling as HTMLVideoElement | null
    expect(insertedVideo?.tagName).toBe('VIDEO')

    // The initial /airo-media.json fetch, still in flight when the commit landed,
    // resolves with pre-commit data — it must not undo the just-made commit.
    resolveManifest({ ok: true, json: () => Promise.resolve({ [SLOT]: { mediaType: 'image' } }) })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(img.getAttribute('data-airo-video-patched')).toBe('true')
    expect(img.style.display).toBe('none')
    expect(insertedVideo?.isConnected).toBe(true)
  })

  it('keeps a committed mediaType even if the stale manifest response resolves more than 5 seconds later', async () => {
    vi.useFakeTimers()
    try {
      const img = document.createElement('img')
      img.src = `/airo-assets/images/${SLOT}`
      document.body.appendChild(img)

      let resolveManifest: (value: { ok: boolean; json: () => Promise<Record<string, { mediaType: string }>> }) => void = () => {}
      vi.stubGlobal(
        'fetch',
        vi.fn(
          () =>
            new Promise((resolve) => {
              resolveManifest = resolve
            }),
        ),
      )

      render(createElement(DevelopmentMode))

      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'RELOAD_MEDIA_SLOT', slotPath: SLOT, isVideo: true },
          origin: 'https://example.com',
        }),
      )
      await vi.advanceTimersByTimeAsync(0)
      expect(img.getAttribute('data-airo-video-patched')).toBe('true')

      // The old time-boxed override would have already expired by now — the
      // acknowledgement-based guard must not depend on how long this takes.
      await vi.advanceTimersByTimeAsync(6000)

      resolveManifest({ ok: true, json: () => Promise.resolve({ [SLOT]: { mediaType: 'image' } }) })
      await vi.advanceTimersByTimeAsync(0)

      expect(img.getAttribute('data-airo-video-patched')).toBe('true')
      expect(img.style.display).toBe('none')
      expect(img.nextElementSibling?.tagName).toBe('VIDEO')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps autoplay when an image-slot poster belongs to an ordinary video', async () => {
    const posterSlot = 'pages/home/hero-poster'
    const hero = document.createElement('video')
    hero.autoplay = true
    hero.muted = true
    hero.loop = true
    hero.setAttribute('playsinline', '')
    hero.src = `/airo-assets/videos/${SLOT}`
    hero.poster = `/airo-assets/images/${posterSlot}`
    const stock = document.createElement('video')
    stock.autoplay = true
    stock.src = 'https://cdn.example.com/stock.mp4'
    stock.poster = `/airo-assets/images/${posterSlot}`
    document.body.append(hero, stock)

    stubManifestFetch({
      [SLOT]: { mediaType: 'video' },
      [posterSlot]: { mediaType: 'image' },
    })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/airo-media.json')
    })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(hero.hasAttribute('data-airo-poster-hold')).toBe(false)
    expect(hero.getAttribute('src')).toContain(`/airo-assets/videos/${SLOT}`)
    expect(stock.getAttribute('autoplay')).toBe('')
    expect(stock.hasAttribute('data-airo-poster-hold')).toBe(false)
    expect(stock.getAttribute('src')).toContain('cdn.example.com/stock.mp4')

    hero.poster = `/airo-assets/images/${posterSlot}?_t=2`
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(hero.getAttribute('autoplay')).toBe('')
    expect(hero.hasAttribute('data-airo-poster-hold')).toBe(false)
  })

  it('holds a revealed poster host when the manifest reports the slot as generated', async () => {
    const posterVideo = document.createElement('video')
    posterVideo.autoplay = true
    posterVideo.src = '/airo-assets/videos/pages/home/unrelated'
    posterVideo.poster = `/airo-assets/images/${SLOT}`
    posterVideo.setAttribute('data-airo-video-patched', 'true')
    posterVideo.style.display = 'none'
    const sibling = document.createElement('video')
    sibling.setAttribute('data-airo-video', '')
    sibling.setAttribute('data-slot', SLOT)
    sibling.src = `/airo-assets/videos/${SLOT}`
    document.body.append(posterVideo, sibling)

    stubManifestFetch({ [SLOT]: { mediaType: 'generated' } })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(posterVideo.hasAttribute('data-airo-poster-hold')).toBe(true)
    })

    expect(posterVideo.autoplay).toBe(false)
    expect(posterVideo.getAttribute('src')).toContain('unrelated')
    expect(posterVideo.style.display).toBe('')

    posterVideo.poster = `/airo-assets/images/${SLOT}?_t=2`
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(posterVideo.hasAttribute('data-airo-poster-hold')).toBe(true)
    expect(posterVideo.autoplay).toBe(false)
    expect(posterVideo.getAttribute('src')).toContain('unrelated')
  })

  it('suspends an ordinary autoplaying video while a CDN image preview is showing', async () => {
    const posterSlot = 'pages/home/hero-poster'
    const hero = document.createElement('video')
    hero.autoplay = true
    hero.src = `/airo-assets/videos/${SLOT}`
    hero.poster = `/airo-assets/images/${posterSlot}`
    document.body.appendChild(hero)

    stubManifestFetch({
      [SLOT]: { mediaType: 'video' },
      [posterSlot]: { mediaType: 'image' },
    })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/airo-media.json')
    })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })
    expect(hero.getAttribute('autoplay')).toBe('')
    expect(hero.hasAttribute('data-airo-poster-hold')).toBe(false)

    expect(previewMediaSlot(posterSlot, 'https://cdn.example.com/preview.jpg')).toBe(true)
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(hero.poster).toContain('cdn.example.com/preview.jpg')
    expect(hero.hasAttribute('data-airo-poster-hold')).toBe(true)
    expect(hero.autoplay).toBe(false)
    expect(hero.getAttribute('src')).toContain(`/airo-assets/videos/${SLOT}`)

    revertMediaSlotPreview()
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(hero.hasAttribute('data-airo-media-preview')).toBe(false)
    expect(hero.poster).toContain(posterSlot)
    expect(hero.hasAttribute('data-airo-poster-hold')).toBe(false)
    expect(hero.getAttribute('autoplay')).toBe('')
    expect(hero.getAttribute('src')).toContain(`/airo-assets/videos/${SLOT}`)
  })

  it('does not downgrade a committed video sibling when the manifest never mentions the slot', async () => {
    const host = document.createElement('img')
    host.src = `/airo-assets/images/${SLOT}`
    host.style.display = 'none'
    host.setAttribute('data-airo-video-patched', 'true')
    const sibling = document.createElement('video')
    sibling.setAttribute('data-airo-video', '')
    sibling.setAttribute('data-slot', SLOT)
    sibling.src = `/airo-assets/videos/${SLOT}`
    document.body.append(host, sibling)

    // mediaState.types[SLOT] is "unknown" (never set), not confirmed-image — the
    // manifest simply doesn't mention this slot at all.
    stubManifestFetch({})
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/airo-media.json')
    })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(sibling.isConnected).toBe(true)
    expect(host.style.display).toBe('none')
    expect(host.getAttribute('data-airo-video-patched')).toBe('true')
  })

  it('keeps the committed poster host and sibling through an image preview', async () => {
    const host = document.createElement('video')
    host.src = '/airo-assets/videos/pages/home/unrelated'
    host.poster = `/airo-assets/images/${SLOT}`
    host.style.display = 'none'
    host.setAttribute('data-airo-video-patched', 'true')
    const sibling = document.createElement('video')
    sibling.src = `/airo-assets/videos/${SLOT}`
    sibling.setAttribute('data-airo-video', '')
    sibling.setAttribute('data-slot', SLOT)
    document.body.append(host, sibling)

    stubManifestFetch({ [SLOT]: { mediaType: 'video' } })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/airo-media.json')
    })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })
    expect(host.getAttribute('data-airo-video-patched')).toBe('true')
    expect(host.nextElementSibling).toBe(sibling)

    expect(previewMediaSlot(SLOT, 'https://cdn.example.com/photo.jpg', { isVideo: false })).toBe(true)
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(host.getAttribute('data-airo-video-patched')).toBe('true')
    expect(sibling.isConnected).toBe(true)
    expect(host.nextElementSibling).toBe(sibling)
    expect(host.getAttribute('data-airo-media-preview')).toBe('poster')
    expect(host.poster).toContain('cdn.example.com/photo.jpg')
    expect(host.style.display).toBe('')
    expect(sibling.style.display).toBe('none')

    revertMediaSlotPreview()
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(host.hasAttribute('data-airo-media-preview')).toBe(false)
    expect(host.style.display).toBe('none')
    expect(host.getAttribute('data-airo-video-patched')).toBe('true')
    expect(host.poster).toContain(SLOT)
    expect(sibling.isConnected).toBe(true)
    expect(sibling.style.display).toBe('')
    expect(sibling.getAttribute('src')).toContain(`/airo-assets/videos/${SLOT}`)
  })

  it('keeps playback suspended while a CDN image preview replaces an image-slot poster', async () => {
    const posterVideo = document.createElement('video')
    posterVideo.autoplay = true
    posterVideo.src = '/airo-assets/videos/pages/home/unrelated'
    posterVideo.poster = `/airo-assets/images/${SLOT}`
    posterVideo.setAttribute('data-airo-video-patched', 'true')
    posterVideo.style.display = 'none'
    const sibling = document.createElement('video')
    sibling.setAttribute('data-airo-video', '')
    sibling.setAttribute('data-slot', SLOT)
    sibling.src = `/airo-assets/videos/${SLOT}`
    document.body.append(posterVideo, sibling)

    stubManifestFetch({ [SLOT]: { mediaType: 'image' } })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(posterVideo.hasAttribute('data-airo-poster-hold')).toBe(true)
    })

    expect(previewMediaSlot(SLOT, 'https://cdn.example.com/preview.jpg')).toBe(true)
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(posterVideo.poster).toContain('cdn.example.com/preview.jpg')
    expect(posterVideo.hasAttribute('data-airo-poster-hold')).toBe(true)
    expect(posterVideo.autoplay).toBe(false)
    expect(posterVideo.getAttribute('src')).toContain('unrelated')
    expect(posterVideo.getAttribute('data-airo-media-preview')).toBe('poster')

    revertMediaSlotPreview()
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(posterVideo.hasAttribute('data-airo-media-preview')).toBe(false)
    expect(posterVideo.poster).toContain(SLOT)
    expect(posterVideo.hasAttribute('data-airo-poster-hold')).toBe(true)
    expect(posterVideo.autoplay).toBe(false)
    expect(posterVideo.getAttribute('src')).toContain('unrelated')
  })

  it('does not upgrade a poster-only video removed before the MutationObserver microtask runs', async () => {
    stubManifestFetch({ [SLOT]: { mediaType: 'video' } })
    render(createElement(DevelopmentMode))
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/airo-media.json')
    })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    const posterVideo = document.createElement('video')
    posterVideo.src = '/airo-assets/videos/pages/home/unrelated'
    posterVideo.poster = `/airo-assets/images/${SLOT}`
    document.body.appendChild(posterVideo)
    // Two coalesced re-renders can add then remove the same node before the
    // MutationObserver's microtask callback ever runs.
    posterVideo.remove()

    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(posterVideo.hasAttribute('data-airo-video-patched')).toBe(false)
    expect(posterVideo.style.display).toBe('')
  })

  it('retargets a reused poster host to the new slot and leaves the other host sibling', async () => {
    const slotB = 'pages/home/slide'
    const parent = document.createElement('div')
    const firstHost = document.createElement('video')
    firstHost.src = '/airo-assets/videos/pages/home/unrelated'
    firstHost.poster = `/airo-assets/images/${SLOT}`
    const secondHost = document.createElement('video')
    secondHost.src = '/airo-assets/videos/pages/home/unrelated'
    secondHost.poster = `/airo-assets/images/${SLOT}`
    parent.append(firstHost, secondHost)
    document.body.appendChild(parent)

    stubManifestFetch({
      [SLOT]: { mediaType: 'video' },
      [slotB]: { mediaType: 'video' },
    })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect((secondHost.nextElementSibling as HTMLVideoElement | null)?.getAttribute('data-slot')).toBe(SLOT)
    })

    secondHost.poster = `/airo-assets/images/${slotB}`

    await waitFor(() => {
      expect((secondHost.nextElementSibling as HTMLVideoElement | null)?.getAttribute('data-slot')).toBe(slotB)
    })

    const injected: NodeListOf<HTMLVideoElement> = parent.querySelectorAll('video[data-airo-video]')
    expect(injected).toHaveLength(2)
    expect(firstHost.nextElementSibling).toBe(injected[0])
    expect(injected[0].getAttribute('data-slot')).toBe(SLOT)
    expect(firstHost.style.display).toBe('none')
    expect(secondHost.style.display).toBe('none')
    expect(secondHost.getAttribute('data-airo-video-patched')).toBe('true')
  })

  it('un-patches a poster-only host when its own src changes to match the slot, not just when its poster changes', async () => {
    const posterVideo = document.createElement('video')
    posterVideo.src = '/airo-assets/videos/pages/home/unrelated'
    posterVideo.poster = `/airo-assets/images/${SLOT}`
    posterVideo.setAttribute('data-airo-video-patched', 'true')
    posterVideo.style.display = 'none'
    const sibling = document.createElement('video')
    sibling.setAttribute('data-airo-video', '')
    sibling.setAttribute('data-slot', SLOT)
    sibling.src = `/airo-assets/videos/${SLOT}`
    document.body.append(posterVideo, sibling)

    stubManifestFetch({ [SLOT]: { mediaType: 'video' } })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/airo-media.json')
    })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })
    expect(posterVideo.getAttribute('data-airo-video-patched')).toBe('true')

    // The video's own content now legitimately plays the slot, without its poster
    // attribute changing at all.
    posterVideo.src = `/airo-assets/videos/${SLOT}`
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(posterVideo.hasAttribute('data-airo-video-patched')).toBe(false)
    expect(posterVideo.style.display).toBe('')
    expect(sibling.isConnected).toBe(false)
  })

  it('un-patches a poster-only host when its <source> child is replaced to match the slot', async () => {
    const posterVideo = document.createElement('video')
    posterVideo.poster = `/airo-assets/images/${SLOT}`
    posterVideo.setAttribute('data-airo-video-patched', 'true')
    posterVideo.style.display = 'none'
    const unrelatedSource = document.createElement('source')
    unrelatedSource.src = '/airo-assets/videos/pages/home/unrelated'
    posterVideo.appendChild(unrelatedSource)
    const sibling = document.createElement('video')
    sibling.setAttribute('data-airo-video', '')
    sibling.setAttribute('data-slot', SLOT)
    sibling.src = `/airo-assets/videos/${SLOT}`
    document.body.append(posterVideo, sibling)

    stubManifestFetch({ [SLOT]: { mediaType: 'video' } })
    render(createElement(DevelopmentMode))

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith('/airo-media.json')
    })
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })
    expect(posterVideo.getAttribute('data-airo-video-patched')).toBe('true')

    // React replaces the <source> node outright rather than mutating its attributes.
    const matchingSource = document.createElement('source')
    matchingSource.src = `/airo-assets/videos/${SLOT}`
    posterVideo.replaceChildren(matchingSource)
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0)
    })

    expect(posterVideo.hasAttribute('data-airo-video-patched')).toBe(false)
    expect(posterVideo.style.display).toBe('')
    expect(sibling.isConnected).toBe(false)
  })
})
