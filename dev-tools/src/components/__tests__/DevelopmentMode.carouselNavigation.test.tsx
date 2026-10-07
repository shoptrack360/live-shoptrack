/**
 * @vitest-environment jsdom
 *
 * State-driven carousel scroll starts from a visible sibling in the same slot
 * directory. That sibling may be a <picture> whose slot URL lives only in
 * <source srcset>, so searching img.src never finds it and navigation never starts.
 */
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'

vi.mock('../../utils/postMessage', () => ({
  isOriginAllowed: vi.fn(() => true),
  safePostMessage: vi.fn(),
}))

vi.mock('../../utils/translations', () => ({
  setTranslations: vi.fn(),
  t: vi.fn((_: string, fallback: string) => fallback),
}))

import DevelopmentMode from '../DevelopmentMode'

const ALLOWED_ORIGIN = 'http://localhost:3000'

function dispatchMessage(data: Record<string, unknown>): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin: ALLOWED_ORIGIN }))
}

describe('DevelopmentMode state-driven carousel navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('MODE', 'development')
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) })),
    )
    document.body.innerHTML = ''
  })

  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it('starts dot navigation from a picture sibling whose slot is only in source srcset', () => {
    const carousel = document.createElement('div')
    const picture = document.createElement('picture')
    const source = document.createElement('source')
    source.srcset = '/airo-assets/images/pages/about/portrait-1'
    const fallback = document.createElement('img')
    fallback.src = '/static/placeholder.png'
    picture.append(source, fallback)
    const slide1 = document.createElement('button')
    slide1.setAttribute('aria-label', 'Slide 1')
    const slide2 = document.createElement('button')
    slide2.setAttribute('aria-label', 'Slide 2')
    const clicks: string[] = []
    slide1.addEventListener('click', () => {
      clicks.push('slide-1')
    })
    slide2.addEventListener('click', () => {
      clicks.push('slide-2')
    })
    carousel.append(picture, slide1, slide2)
    document.body.appendChild(carousel)

    render(createElement(DevelopmentMode))
    vi.useFakeTimers()
    dispatchMessage({ type: 'SCROLL_TO_MEDIA_SLOT', slotPath: 'pages/about/portrait-2', index: 0 })

    expect(clicks).toEqual(['slide-1'])
  })
})
