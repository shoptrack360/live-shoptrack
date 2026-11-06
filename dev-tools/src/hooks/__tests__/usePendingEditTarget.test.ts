/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'

vi.mock('../../utils/postMessage', () => ({
  isOriginAllowed: vi.fn(() => true),
  safePostMessage: vi.fn(),
}))

import { generatePreciseSelector } from '../../utils/element-helpers'
import { isOriginAllowed } from '../../utils/postMessage'
import { resolveHoverableAnchor } from '../useImageHoverDetection'
import { usePendingEditTarget } from '../usePendingEditTarget'
import { setContainerSelectEnabled } from '../../utils/container-selection'
import type { HoveredElement } from '../useImageHoverDetection'

const PENDING_EDIT_TARGET = 'PENDING_EDIT_TARGET'

type ElementKind = 'text' | 'image' | 'content' | 'container'

function dispatchPendingTarget(
  selector: string,
  elementKind: ElementKind,
  clientX: number = 10,
  clientY: number = 20,
): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: {
        type: PENDING_EDIT_TARGET,
        selector,
        elementKind,
        clientX,
        clientY,
      },
    }),
  )
}

function appendHeading(id: string, text: string = 'Hello'): HTMLHeadingElement {
  const heading: HTMLHeadingElement = document.createElement('h1')
  heading.id = id
  heading.textContent = text
  document.body.appendChild(heading)
  return heading
}

function appendImage(id: string): HTMLImageElement {
  const img: HTMLImageElement = document.createElement('img')
  img.id = id
  img.src = 'https://example.com/hero.jpg'
  img.alt = 'Hero'
  document.body.appendChild(img)
  return img
}

describe('usePendingEditTarget', () => {
  let startEditing: ReturnType<typeof vi.fn<(el: HTMLElement) => void>>
  let openToolbarFor: ReturnType<typeof vi.fn<(anchor: HoveredElement) => void>>

  beforeEach(() => {
    document.body.innerHTML = ''
    startEditing = vi.fn()
    openToolbarFor = vi.fn()
    vi.mocked(isOriginAllowed).mockReturnValue(true)
  })

  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    Reflect.deleteProperty(document, 'elementsFromPoint')
  })

  it('stashes PENDING_EDIT_TARGET until edit mode becomes active, then starts text editing', () => {
    const heading: HTMLHeadingElement = appendHeading('pending-heading')
    const { rerender } = renderHook(
      ({ isEditModeActive }: { isEditModeActive: boolean }) =>
        usePendingEditTarget(isEditModeActive, { startEditing, openToolbarFor }),
      { initialProps: { isEditModeActive: false } },
    )

    act(() => {
      dispatchPendingTarget(`#${heading.id}`, 'text')
    })
    expect(startEditing).not.toHaveBeenCalled()
    expect(openToolbarFor).not.toHaveBeenCalled()

    rerender({ isEditModeActive: true })

    expect(startEditing).toHaveBeenCalledTimes(1)
    expect(startEditing).toHaveBeenCalledWith(heading)
    // the handoff opens the toolbar on the edited node, like a click in Edit mode
    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    expect(openToolbarFor.mock.calls[0]?.[0]).toEqual(resolveHoverableAnchor(heading))
  })

  it('starts text editing immediately when edit mode is already active', () => {
    const heading: HTMLHeadingElement = appendHeading('live-heading')
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget(generatePreciseSelector(heading), 'text')
    })

    expect(startEditing).toHaveBeenCalledWith(heading)
    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    const anchor: HoveredElement | undefined = openToolbarFor.mock.calls[0]?.[0]
    expect(anchor).toEqual(resolveHoverableAnchor(heading))
    expect(anchor?.element).toBe(heading)
    // editing starts before the toolbar opens — the order the Edit-mode click path uses
    expect(startEditing.mock.invocationCallOrder[0]).toBeLessThan(openToolbarFor.mock.invocationCallOrder[0] ?? 0)
  })

  // second input shape: a source-mapper-marked paragraph (data-dev-editable="text" + data-dev-file,
  // app-templates/v8/source-mapper/src/index.ts:1335-1375) with a bold word — the double-click
  // double-click handoff target — anchors the toolbar on the paragraph, not the <strong>
  it('anchors the toolbar on the edited paragraph for a text target with inline formatting', () => {
    const p: HTMLParagraphElement = document.createElement('p')
    p.id = 'hero-copy'
    p.setAttribute('data-dev-editable', 'text')
    p.setAttribute('data-dev-file', 'src/pages/index.tsx')
    p.append('We build with ')
    const strong: HTMLElement = document.createElement('strong')
    strong.textContent = 'quality'
    p.appendChild(strong)
    document.body.appendChild(p)
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget('#hero-copy', 'text')
    })

    expect(startEditing).toHaveBeenCalledWith(p)
    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    expect(openToolbarFor.mock.calls[0]?.[0]?.element).toBe(p)
  })

  it('opens the toolbar for an image target when edit mode is active', () => {
    const img: HTMLImageElement = appendImage('hero-img')
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget(`#${img.id}`, 'image')
    })

    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    const anchor: HoveredElement | undefined = openToolbarFor.mock.calls[0]?.[0]
    expect(anchor).toEqual(resolveHoverableAnchor(img))
    expect(startEditing).not.toHaveBeenCalled()
  })

  it('opens the toolbar for a content target', () => {
    const heading: HTMLHeadingElement = appendHeading('content-heading')
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget(`#${heading.id}`, 'content')
    })

    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    expect(openToolbarFor.mock.calls[0]?.[0]).toEqual(resolveHoverableAnchor(heading))
    expect(startEditing).not.toHaveBeenCalled()
  })

  it('falls back to elementsFromPoint when the selector misses', () => {
    const heading: HTMLHeadingElement = appendHeading('point-heading')
    const fromPoint = vi.fn((_clientX: number, _clientY: number): Element[] => [heading])
    document.elementsFromPoint = fromPoint as Document['elementsFromPoint']
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget('#does-not-exist', 'text', 40, 60)
    })

    expect(fromPoint).toHaveBeenCalledWith(40, 60)
    expect(startEditing).toHaveBeenCalledWith(heading)
    // the toolbar anchors on the element actually edited, not on whatever else sits under the point
    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    expect(openToolbarFor.mock.calls[0]?.[0]?.element).toBe(heading)
  })

  it('never starts editing a whole section when a stale text selector falls back to the point', () => {
    setContainerSelectEnabled(true)
    const section: HTMLElement = document.createElement('section')
    section.setAttribute('data-dev-id', 'sec-1')
    section.setAttribute('data-dev-file', 'src/pages/index.tsx')
    section.getBoundingClientRect = (): DOMRect => ({
      top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0,
      toJSON: () => {},
    } as DOMRect)
    document.body.appendChild(section)
    document.elementsFromPoint = ((): Element[] => [section]) as Document['elementsFromPoint']

    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget('#gone', 'text', 40, 60)
    })

    expect(startEditing).not.toHaveBeenCalled()
    setContainerSelectEnabled(false)
  })

  it('reaches text under a selectable section when a stale text selector falls back to the point', () => {
    setContainerSelectEnabled(true)
    const section: HTMLElement = document.createElement('section')
    section.setAttribute('data-dev-id', 'sec-2')
    section.setAttribute('data-dev-file', 'src/pages/index.tsx')
    section.getBoundingClientRect = (): DOMRect => ({
      top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0,
      toJSON: () => {},
    } as DOMRect)
    document.body.appendChild(section)
    const heading: HTMLHeadingElement = document.createElement('h2')
    heading.textContent = 'Results speak'
    section.appendChild(heading)
    document.elementsFromPoint = ((): Element[] => [section, heading]) as Document['elementsFromPoint']

    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget('#gone', 'text', 40, 60)
    })

    expect(startEditing).toHaveBeenCalledWith(heading)
    // the section sat first in the stack, but the toolbar follows the edited heading
    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    expect(openToolbarFor.mock.calls[0]?.[0]).toEqual({ type: 'content', element: heading })
    setContainerSelectEnabled(false)
  })

  it('still opens the toolbar on a section when a stale container selector falls back to the point', () => {
    setContainerSelectEnabled(true)
    const section: HTMLElement = document.createElement('section')
    section.setAttribute('data-dev-id', 'sec-3')
    section.setAttribute('data-dev-file', 'src/pages/index.tsx')
    section.getBoundingClientRect = (): DOMRect => ({
      top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0,
      toJSON: () => {},
    } as DOMRect)
    document.body.appendChild(section)
    document.elementsFromPoint = ((): Element[] => [section]) as Document['elementsFromPoint']

    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget('#gone', 'content', 40, 60)
    })

    expect(openToolbarFor).toHaveBeenCalledWith({ type: 'container', element: section })
    setContainerSelectEnabled(false)
  })

  it('opens the toolbar on the section for a container target without starting text editing', () => {
    setContainerSelectEnabled(true)
    const section: HTMLElement = document.createElement('section')
    section.id = 'band'
    section.setAttribute('data-dev-id', 'sec-4')
    section.setAttribute('data-dev-file', 'src/pages/index.tsx')
    section.getBoundingClientRect = (): DOMRect => ({
      top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, x: 0, y: 0,
      toJSON: () => {},
    } as DOMRect)
    document.body.appendChild(section)

    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget('#band', 'container')
    })

    expect(openToolbarFor).toHaveBeenCalledTimes(1)
    expect(openToolbarFor).toHaveBeenCalledWith({ type: 'container', element: section })
    expect(startEditing).not.toHaveBeenCalled()
    setContainerSelectEnabled(false)
  })

  it('silently clears when selector and point both miss', () => {
    document.elementsFromPoint = ((_clientX: number, _clientY: number): Element[] => []) as Document['elementsFromPoint']
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    expect(() => {
      act(() => {
        dispatchPendingTarget('#missing', 'text')
      })
    }).not.toThrow()

    expect(startEditing).not.toHaveBeenCalled()
    expect(openToolbarFor).not.toHaveBeenCalled()
  })

  it('silently clears an invalid selector without applying', () => {
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    expect(() => {
      act(() => {
        dispatchPendingTarget('[[[', 'text')
      })
    }).not.toThrow()

    expect(startEditing).not.toHaveBeenCalled()
    expect(openToolbarFor).not.toHaveBeenCalled()
  })

  it('ignores PENDING_EDIT_TARGET from a disallowed origin', () => {
    vi.mocked(isOriginAllowed).mockReturnValueOnce(false)
    const heading: HTMLHeadingElement = appendHeading('untrusted-heading')
    renderHook(() => usePendingEditTarget(true, { startEditing, openToolbarFor }))

    act(() => {
      dispatchPendingTarget(`#${heading.id}`, 'text')
    })

    expect(startEditing).not.toHaveBeenCalled()
    expect(openToolbarFor).not.toHaveBeenCalled()
  })
})
