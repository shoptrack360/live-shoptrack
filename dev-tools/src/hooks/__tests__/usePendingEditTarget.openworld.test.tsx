/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'
import { useRef } from 'react'

vi.mock('../../utils/postMessage', () => ({
  isOriginAllowed: vi.fn(() => true),
  safePostMessage: vi.fn(),
}))

import { useImageHoverDetection } from '../useImageHoverDetection'
import { usePendingEditTarget } from '../usePendingEditTarget'

type EditingState = { editingElement: HTMLElement | null; saveStatus?: string }

// Open-world: the REAL toolbar-state owner (useImageHoverDetection, which
// DevelopmentMode reaches through useEditMode) and the REAL handoff applier wired exactly as
// DevelopmentMode.tsx wires them, driven by a real `message` event shaped like the builder's
// buildPendingEditTargetMessage (app/src/app/[market]/develop/components/types.ts:189-201).
// startEditing is the only stand-in: it records the edited element on the editing ref, which
// is what useTextEditing.startEditing does before the toolbar is consulted.
function useHarness(isEditModeActive: boolean) {
  // one stable ref per mounted hook, like useTextEditing's stateRef (a new object per render would
  // re-run the hook's effects and clear the hover state)
  const editingRef = useRef<EditingState>({ editingElement: null, saveStatus: 'idle' })
  const edit = useImageHoverDetection(isEditModeActive, editingRef)
  const startEditing = (el: HTMLElement): void => {
    editingRef.current.editingElement = el
  }
  usePendingEditTarget(isEditModeActive, { startEditing, openToolbarFor: edit.openToolbarFor })
  return { ...edit, editingRef }
}

function appendMarkedParagraph(): { p: HTMLParagraphElement; strong: HTMLElement } {
  // markup shape from the source-mapper (app-templates/v8/source-mapper/src/index.ts:1335-1375)
  const p: HTMLParagraphElement = document.createElement('p')
  p.id = 'hero-copy'
  p.setAttribute('data-dev-editable', 'text')
  p.setAttribute('data-dev-file', 'src/pages/index.tsx')
  p.append('We build with ')
  const strong: HTMLElement = document.createElement('strong')
  strong.textContent = 'quality'
  p.appendChild(strong)
  document.body.appendChild(p)
  return { p, strong }
}

function postPendingTarget(selector: string, clientX: number = 10, clientY: number = 20): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin: 'http://localhost:3000',
      data: { type: 'PENDING_EDIT_TARGET', selector, elementKind: 'text', clientX, clientY },
    }),
  )
}

describe('PENDING_EDIT_TARGET text handoff opens the toolbar (real hover-detection state)', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    Reflect.deleteProperty(document, 'elementsFromPoint')
  })

  it('sets toolbarMode and anchors hoveredElement on the edited paragraph', () => {
    const { p } = appendMarkedParagraph()
    const { result } = renderHook(() => useHarness(true))
    expect(result.current.toolbarMode).toBe(false)
    expect(result.current.hoveredElement).toBeNull()

    act(() => {
      postPendingTarget('#hero-copy')
    })

    expect(result.current.editingRef.current.editingElement).toBe(p)
    expect(result.current.toolbarMode).toBe(true)
    expect(result.current.hoveredElement?.element).toBe(p)
    expect(result.current.hoveredElement?.type).toBe('content')
  })

  // second input shape: the message arrives BEFORE edit mode is active (the builder flips the mode
  // and posts in the same tick; DevelopmentMode's EDIT_MODE_ENABLED can land after)
  it('applies a stashed handoff when edit mode activates, with the toolbar open', () => {
    const { p } = appendMarkedParagraph()
    const { result, rerender } = renderHook(({ active }: { active: boolean }) => useHarness(active), {
      initialProps: { active: false },
    })

    act(() => {
      postPendingTarget('#hero-copy')
    })
    expect(result.current.toolbarMode).toBe(false)

    rerender({ active: true })

    expect(result.current.editingRef.current.editingElement).toBe(p)
    expect(result.current.toolbarMode).toBe(true)
    expect(result.current.hoveredElement?.element).toBe(p)
  })

  it('stale selector: toolbar follows the element actually edited under the point', () => {
    const { p } = appendMarkedParagraph()
    document.elementsFromPoint = ((): Element[] => [p]) as Document['elementsFromPoint']
    const { result } = renderHook(() => useHarness(true))

    act(() => {
      postPendingTarget('#gone', 40, 60)
    })

    expect(result.current.editingRef.current.editingElement).toBe(p)
    expect(result.current.toolbarMode).toBe(true)
    expect(result.current.hoveredElement?.element).toBe(p)
  })
})
