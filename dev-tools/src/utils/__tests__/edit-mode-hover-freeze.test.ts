/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const freezeEditModeAnimations = vi.fn()
const unfreezeEditModeAnimations = vi.fn()
vi.mock('../edit-mode-motion-freeze', () => ({
  freezeEditModeAnimations: (...args: unknown[]) => freezeEditModeAnimations(...args),
  unfreezeEditModeAnimations: (...args: unknown[]) => unfreezeEditModeAnimations(...args),
}))

const freezeRafAnimations = vi.fn()
const unfreezeRafAnimations = vi.fn()
vi.mock('../edit-mode-raf-freeze', () => ({
  freezeRafAnimations: (...args: unknown[]) => freezeRafAnimations(...args),
  unfreezeRafAnimations: (...args: unknown[]) => unfreezeRafAnimations(...args),
}))

import { DISENGAGE_GRACE_MS, installHoverScopedFreeze, uninstallHoverScopedFreeze } from '../edit-mode-hover-freeze'

// Uses real DOM elements and the codebase's own element-detection/anchor-resolution primitives, not a bespoke mock.

function dispatchMouseOver(target: Element, related: Element | null = null): void {
  target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: related, clientX: 5, clientY: 5 }))
}

function dispatchMouseOut(target: Element, related: Element | null = null): void {
  target.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: related, clientX: 5, clientY: 5 }))
}

function dispatchClick(target: Element, clientX: number = 0, clientY: number = 0): void {
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX, clientY }))
}

describe('edit-mode-hover-freeze', () => {
  let appRoot: HTMLElement
  let paragraph: HTMLParagraphElement
  let secondParagraph: HTMLParagraphElement
  let plainButton: HTMLButtonElement
  let nonEditableWrapper: HTMLDivElement
  let emptyDiv: HTMLDivElement

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    document.body.innerHTML = '<div id="app"></div>'
    // jsdom doesn't implement elementsFromPoint (the anchor-resolution fallback scan) — stub it.
    document.elementsFromPoint = (): Element[] => []
    appRoot = document.getElementById('app') as HTMLElement

    paragraph = document.createElement('p')
    paragraph.textContent = 'A moving ticker headline'
    appRoot.appendChild(paragraph)

    secondParagraph = document.createElement('p')
    secondParagraph.textContent = 'Adjacent eligible content'
    appRoot.appendChild(secondParagraph)

    plainButton = document.createElement('button')
    plainButton.textContent = 'Click me'
    appRoot.appendChild(plainButton)

    nonEditableWrapper = document.createElement('div')
    nonEditableWrapper.setAttribute('data-airo-non-editable', '')
    const carouselArrow = document.createElement('button')
    carouselArrow.textContent = 'Next slide'
    nonEditableWrapper.appendChild(carouselArrow)
    appRoot.appendChild(nonEditableWrapper)

    // jsdom's all-zero getBoundingClientRect() satisfies isContentElement's "isSmall" heuristic for anything — stub a large rect.
    emptyDiv = document.createElement('div')
    emptyDiv.getBoundingClientRect = () => ({
      width: 2000, height: 2000, top: 0, left: 0, right: 2000, bottom: 2000, x: 0, y: 0, toJSON: () => ({}),
    })
    for (let i = 0; i < 5; i += 1) emptyDiv.appendChild(document.createElement('span'))
    appRoot.appendChild(emptyDiv)

    installHoverScopedFreeze()
  })

  afterEach(() => {
    uninstallHoverScopedFreeze()
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it('engages both mechanisms on hovering genuine editable content', () => {
    dispatchMouseOver(paragraph, appRoot)

    expect(freezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(freezeRafAnimations).toHaveBeenCalledTimes(1)
  })

  it('disengages both mechanisms on leaving content for empty space, after the grace period', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    // A real browser fires mouseover on the new target immediately after mouseout, even for non-eligible content.
    dispatchMouseOut(paragraph, emptyDiv)
    dispatchMouseOver(emptyDiv, paragraph)
    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()

    vi.advanceTimersByTime(DISENGAGE_GRACE_MS)

    expect(unfreezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(unfreezeRafAnimations).toHaveBeenCalledTimes(1)
  })

  it('survives a gap crossing to the toolbar: intermediate non-qualifying hops never actually disengage', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    // emptyDiv (large-rect-stubbed), not a bare div — jsdom's all-zero rect would falsely pass as content.
    const gapElement = emptyDiv
    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    appRoot.appendChild(hoverBar)

    // Straight mouse move from the ticker to the floating toolbar crosses neutral territory first.
    dispatchMouseOut(paragraph, gapElement)
    dispatchMouseOver(gapElement, paragraph)
    dispatchMouseOut(gapElement, hoverBar)
    dispatchMouseOver(hoverBar, gapElement)

    vi.advanceTimersByTime(DISENGAGE_GRACE_MS * 2)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('clicking a different piece of customer-page content releases before any bubble-phase click handler runs', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    let frozenWhenClickHandlerRan: boolean | null = null
    emptyDiv.addEventListener('click', () => {
      frozenWhenClickHandlerRan = unfreezeEditModeAnimations.mock.calls.length === 0
    })

    dispatchClick(emptyDiv)

    expect(unfreezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(unfreezeRafAnimations).toHaveBeenCalledTimes(1)
    expect(frozenWhenClickHandlerRan).toBe(false)
  })

  it('clicking the currently-tracked content itself (to open its own toolbar) never releases', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    dispatchClick(paragraph)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('clicking an interactive control nested inside the tracked anchor still releases (e.g. a button embedded in an editable card)', () => {
    const nestedButton = document.createElement('button')
    nestedButton.textContent = 'Read more'
    paragraph.appendChild(nestedButton)

    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    dispatchClick(nestedButton)

    expect(unfreezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(unfreezeRafAnimations).toHaveBeenCalledTimes(1)
  })

  it('polls for release when a toolbar click closes the toolbar with no mouseout (e.g. Replace/Modify)', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    const replaceButton = document.createElement('button')
    hoverBar.appendChild(replaceButton)
    appRoot.appendChild(hoverBar)
    // Mirrors handleReplace/handleModify: the click's own (bubble-phase) handler unmounts the toolbar, no mouseout ever fires for it.
    replaceButton.addEventListener('click', () => hoverBar.remove())

    dispatchClick(replaceButton)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()

    vi.advanceTimersByTime(DISENGAGE_GRACE_MS)

    expect(unfreezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(unfreezeRafAnimations).toHaveBeenCalledTimes(1)
  })

  it('clicking a plain toolbar button (Bold, Color, ...) stays frozen so the result is visible', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    const boldButton = document.createElement('button')
    hoverBar.appendChild(boldButton)
    appRoot.appendChild(hoverBar)

    dispatchClick(boldButton)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('clicking an SVG icon inside a toolbar button (e.g. the Text-size "Aa" icon) stays frozen', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    const sizeButton = document.createElement('button')
    // A click's e.target is often the inner SVG/path itself, not the enclosing <button>.
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    icon.appendChild(path)
    sizeButton.appendChild(icon)
    hoverBar.appendChild(sizeButton)
    appRoot.appendChild(hoverBar)

    dispatchClick(path)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('stays frozen when a click lands, by coordinate, inside an open toolbar even if e.target resolves to an overlapping customer element', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    hoverBar.getBoundingClientRect = () => ({
      width: 200, height: 40, top: 100, left: 100, right: 300, bottom: 140, x: 100, y: 100, toJSON: () => ({}),
    })
    appRoot.appendChild(hoverBar)

    // A z-index-confused customer element that happens to cover the toolbar's own click point.
    const overlappingCustomerText = document.createElement('p')
    appRoot.appendChild(overlappingCustomerText)

    dispatchClick(overlappingCustomerText, 150, 120)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('clicking a control marked data-airo-releases-freeze-on-click (e.g. a carousel arrow) still releases', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const carouselNav = document.createElement('div')
    carouselNav.setAttribute('data-airo-non-editable', '')
    carouselNav.setAttribute('data-airo-releases-freeze-on-click', '')
    const nextButton = document.createElement('button')
    carouselNav.appendChild(nextButton)
    appRoot.appendChild(carouselNav)

    let frozenWhenClickHandlerRan: boolean | null = null
    nextButton.addEventListener('click', () => {
      frozenWhenClickHandlerRan = unfreezeEditModeAnimations.mock.calls.length === 0
    })

    dispatchClick(nextButton)

    expect(unfreezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(unfreezeRafAnimations).toHaveBeenCalledTimes(1)
    expect(frozenWhenClickHandlerRan).toBe(false)
  })

  it('never engages for a plain interactive control', () => {
    dispatchMouseOver(plainButton, appRoot)

    expect(freezeEditModeAnimations).not.toHaveBeenCalled()
    expect(freezeRafAnimations).not.toHaveBeenCalled()
  })

  it('never engages for dev-tools chrome marked data-airo-non-editable (e.g. a carousel arrow)', () => {
    const carouselArrow = nonEditableWrapper.querySelector('button') as HTMLButtonElement
    dispatchMouseOver(carouselArrow, appRoot)

    expect(freezeEditModeAnimations).not.toHaveBeenCalled()
    expect(freezeRafAnimations).not.toHaveBeenCalled()
  })

  it('stays frozen across multiple edits as long as the toolbar remains open, even after the mouse leaves entirely', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    appRoot.appendChild(hoverBar)

    // Mouse leaves the whole tracked-anchor+toolbar area entirely — the toolbar stays open regardless.
    dispatchMouseOut(paragraph, emptyDiv)
    vi.advanceTimersByTime(DISENGAGE_GRACE_MS * 5)
    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()

    hoverBar.remove()
    vi.advanceTimersByTime(DISENGAGE_GRACE_MS)

    expect(unfreezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(unfreezeRafAnimations).toHaveBeenCalledTimes(1)
  })

  it('never hands off to a different anchor while the current one still has its toolbar open', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    appRoot.appendChild(hoverBar)

    // Mouse moves directly onto a different eligible anchor while paragraph's toolbar is open.
    dispatchMouseOut(paragraph, secondParagraph)
    dispatchMouseOver(secondParagraph, paragraph)
    vi.advanceTimersByTime(DISENGAGE_GRACE_MS * 2)

    // The anchor actually being edited (paragraph) must not lose its freeze mid-edit.
    expect(freezeEditModeAnimations).not.toHaveBeenCalledWith(secondParagraph)
    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
  })

  it('hands off directly between two adjacent eligible elements: no unfreeze, but freeze re-targets to the new anchor', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    dispatchMouseOut(paragraph, secondParagraph)
    dispatchMouseOver(secondParagraph, paragraph)
    vi.advanceTimersByTime(DISENGAGE_GRACE_MS)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
    // Scoped freeze must re-target to secondParagraph, not just keep tracking without re-scoping.
    expect(freezeEditModeAnimations).toHaveBeenCalledWith(secondParagraph)
  })

  it('stays engaged when the cursor moves onto dev-tools chrome (e.g. the hover-bar toolbar)', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    const hoverBar = document.createElement('div')
    hoverBar.className = 'edit-mode-hover-bar'
    appRoot.appendChild(hoverBar)

    dispatchMouseOut(paragraph, hoverBar)
    vi.advanceTimersByTime(DISENGAGE_GRACE_MS)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('stays engaged when the cursor moves onto an SVG icon inside dev-tools chrome (e.g. a carousel-arrow icon)', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    // data-airo-non-editable, not .edit-mode-hover-bar, so isActivelyEditing()'s safety net can't mask this.
    const carouselNav = document.createElement('div')
    carouselNav.setAttribute('data-airo-non-editable', '')
    // The mouseout relatedTarget is often the inner SVG itself, not the enclosing element.
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    carouselNav.appendChild(icon)
    appRoot.appendChild(carouselNav)

    dispatchMouseOut(paragraph, icon)
    vi.advanceTimersByTime(DISENGAGE_GRACE_MS)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('mousing over an SVG icon that is part of the tracked anchor cancels a pending disengage', () => {
    const iconTarget = document.createElement('span')
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    iconTarget.appendChild(icon)
    paragraph.appendChild(iconTarget)

    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    dispatchMouseOut(paragraph, emptyDiv)
    // Cursor dips back onto an SVG that is part of the same tracked anchor before the grace period elapses.
    dispatchMouseOver(icon, emptyDiv)
    vi.advanceTimersByTime(DISENGAGE_GRACE_MS * 2)

    expect(unfreezeEditModeAnimations).not.toHaveBeenCalled()
    expect(unfreezeRafAnimations).not.toHaveBeenCalled()
  })

  it('uninstall forces a safety-net release even mid-hover', () => {
    dispatchMouseOver(paragraph, appRoot)
    vi.clearAllMocks()

    uninstallHoverScopedFreeze()

    expect(unfreezeEditModeAnimations).toHaveBeenCalledTimes(1)
    expect(unfreezeRafAnimations).toHaveBeenCalledTimes(1)
  })
})
