/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { freezeEditModeAnimations, unfreezeEditModeAnimations } from '../edit-mode-motion-freeze'

const FROZEN_ATTR = 'data-airo-edit-mode-frozen'

// jsdom has no Web Animations API, so script animations are duck-typed fakes matching what the module reads.
type FakeAnimation = {
  effect: { target: Element; getTiming: () => { iterations: number } }
  playState: string
  pause: ReturnType<typeof vi.fn>
  finish: ReturnType<typeof vi.fn>
  play: ReturnType<typeof vi.fn>
  animationName?: string
  transitionProperty?: string
}

function makeFakeScriptAnimation(target: Element, iterations: number): FakeAnimation {
  const animation: FakeAnimation = {
    effect: { target, getTiming: () => ({ iterations }) },
    playState: 'running',
    pause: vi.fn(() => { animation.playState = 'paused' }),
    finish: vi.fn(() => { animation.playState = 'finished' }),
    play: vi.fn(() => { animation.playState = 'running' }),
  }
  return animation
}

function makeFakeCssAnimation(target: Element): FakeAnimation {
  const animation = makeFakeScriptAnimation(target, Infinity)
  animation.animationName = 'ticker'
  return animation
}

function makeFakeCssTransition(target: Element): FakeAnimation {
  const animation = makeFakeScriptAnimation(target, Infinity)
  animation.transitionProperty = 'transform'
  return animation
}

function stubGetAnimations(animations: FakeAnimation[]): void {
  ;(document as unknown as { getAnimations: () => FakeAnimation[] }).getAnimations = () => animations
}

describe('edit-mode-motion-freeze', () => {
  let appRoot: HTMLElement
  let anchorA: HTMLElement
  let anchorB: HTMLElement

  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>'
    appRoot = document.getElementById('app') as HTMLElement
    anchorA = document.createElement('p')
    anchorA.id = 'anchor-a'
    appRoot.appendChild(anchorA)
    anchorB = document.createElement('p')
    anchorB.id = 'anchor-b'
    appRoot.appendChild(anchorB)
  })

  afterEach(() => {
    unfreezeEditModeAnimations()
    document.head.querySelector('#airo-edit-mode-frozen-styles')?.remove()
    document.documentElement.removeAttribute(FROZEN_ATTR)
    anchorA.removeAttribute(FROZEN_ATTR)
    anchorB.removeAttribute(FROZEN_ATTR)
    vi.restoreAllMocks()
  })

  it('sets the frozen attribute on the scope element (not the page) and pauses an infinite in-scope script animation', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const animation = makeFakeScriptAnimation(target, Infinity)
    stubGetAnimations([animation])

    freezeEditModeAnimations(anchorA)

    expect(anchorA.hasAttribute(FROZEN_ATTR)).toBe(true)
    expect(document.documentElement.hasAttribute(FROZEN_ATTR)).toBe(false)
    expect(animation.pause).toHaveBeenCalledTimes(1)
    expect(animation.finish).not.toHaveBeenCalled()
  })

  it('pauses a finite in-scope script animation the same as an infinite one, never finish() (which would fire completion effects early)', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const animation = makeFakeScriptAnimation(target, 3)
    stubGetAnimations([animation])

    freezeEditModeAnimations(anchorA)

    expect(animation.pause).toHaveBeenCalledTimes(1)
    expect(animation.finish).not.toHaveBeenCalled()
  })

  it('does not touch a native CSS animation (relies on the injected stylesheet instead)', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const animation = makeFakeCssAnimation(target)
    stubGetAnimations([animation])

    freezeEditModeAnimations(anchorA)

    expect(animation.pause).not.toHaveBeenCalled()
    expect(animation.finish).not.toHaveBeenCalled()
    const style = document.getElementById('airo-edit-mode-frozen-styles')
    expect(style?.textContent).toContain('animation-play-state: paused')
  })

  it('never collapses animation-duration/iteration-count: that ends a running animation early and, with no fill-mode, snaps it back to its base position instead of freezing in place', () => {
    freezeEditModeAnimations(anchorA)

    const style = document.getElementById('airo-edit-mode-frozen-styles')
    expect(style?.textContent).not.toContain('animation-duration')
    expect(style?.textContent).not.toContain('animation-iteration-count')
  })

  it('pauses an in-scope running CSS transition (a transition-duration change never retimes one already in flight)', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const transition = makeFakeCssTransition(target)
    stubGetAnimations([transition])

    freezeEditModeAnimations(anchorA)

    expect(transition.pause).toHaveBeenCalledTimes(1)
  })

  it('does not touch a script animation whose target is outside #app', () => {
    const outside = document.createElement('p')
    document.body.appendChild(outside)
    const animation = makeFakeScriptAnimation(outside, Infinity)
    stubGetAnimations([animation])

    freezeEditModeAnimations(anchorA)

    expect(animation.pause).not.toHaveBeenCalled()
  })

  it('does not touch a script animation inside #app but outside the scoped anchor (the actual point of scoping)', () => {
    const target = document.createElement('span')
    anchorB.appendChild(target)
    const animation = makeFakeScriptAnimation(target, Infinity)
    stubGetAnimations([animation])

    // The behavior change from the prior page-wide scope: anchorB is untouched.
    freezeEditModeAnimations(anchorA)

    expect(animation.pause).not.toHaveBeenCalled()
    expect(anchorB.hasAttribute(FROZEN_ATTR)).toBe(false)
  })

  it('pauses a script animation on an ANCESTOR of the scoped anchor (e.g. a ticker-track wrapping the hovered item span)', () => {
    const tickerTrack = document.createElement('div')
    anchorA.appendChild(tickerTrack)
    const itemSpan = document.createElement('span')
    tickerTrack.appendChild(itemSpan)
    const trackAnimation = makeFakeScriptAnimation(tickerTrack, Infinity)
    stubGetAnimations([trackAnimation])

    // The hovered/tracked anchor is the item span, not the animated track itself.
    freezeEditModeAnimations(itemSpan)

    expect(trackAnimation.pause).toHaveBeenCalledTimes(1)
  })

  it('injects a stylesheet rule that also freezes ancestors of the frozen element via :has()', () => {
    freezeEditModeAnimations(anchorA)

    const style = document.getElementById('airo-edit-mode-frozen-styles')
    expect(style?.textContent).toContain(`:has([${FROZEN_ATTR}])`)
  })

  it('resumes only the animations it paused, not ones already paused by site code', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const oursToPause = makeFakeScriptAnimation(target, Infinity)
    stubGetAnimations([oursToPause])
    freezeEditModeAnimations(anchorA)
    expect(oursToPause.pause).toHaveBeenCalledTimes(1)

    unfreezeEditModeAnimations()

    expect(oursToPause.play).toHaveBeenCalledTimes(1)
    expect(anchorA.hasAttribute(FROZEN_ATTR)).toBe(false)
  })

  it('is idempotent: a second freeze() call for the same scope while already active does not re-sweep', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const animation = makeFakeScriptAnimation(target, Infinity)
    stubGetAnimations([animation])

    freezeEditModeAnimations(anchorA)
    freezeEditModeAnimations(anchorA)

    expect(animation.pause).toHaveBeenCalledTimes(1)
  })

  it('hand-off: freezing a new scope while already active resumes whatever was paused under the old scope first', () => {
    const targetA = document.createElement('span')
    anchorA.appendChild(targetA)
    const animationA = makeFakeScriptAnimation(targetA, Infinity)
    const targetB = document.createElement('span')
    anchorB.appendChild(targetB)
    const animationB = makeFakeScriptAnimation(targetB, Infinity)
    stubGetAnimations([animationA, animationB])

    freezeEditModeAnimations(anchorA)
    expect(animationA.pause).toHaveBeenCalledTimes(1)

    freezeEditModeAnimations(anchorB)

    // Leaving anchorA behaves the same as any other release: its animation resumes.
    expect(animationA.play).toHaveBeenCalledTimes(1)
    expect(anchorA.hasAttribute(FROZEN_ATTR)).toBe(false)
    expect(anchorB.hasAttribute(FROZEN_ATTR)).toBe(true)
    // The new scope's own in-scope animation is swept and paused.
    expect(animationB.pause).toHaveBeenCalledTimes(1)
  })

  it('a throwing pause() is swallowed and does not stop the rest of the sweep', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const throwing = makeFakeScriptAnimation(target, Infinity)
    throwing.pause = vi.fn(() => { throw new Error('boom') })
    const other = document.createElement('span')
    anchorA.appendChild(other)
    const fine = makeFakeScriptAnimation(other, Infinity)
    stubGetAnimations([throwing, fine])
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    freezeEditModeAnimations(anchorA)

    expect(fine.pause).toHaveBeenCalledTimes(1)
    expect(anchorA.hasAttribute(FROZEN_ATTR)).toBe(true)
  })

  it('a throwing document.getAnimations() is swallowed; the frozen attribute is still applied', () => {
    ;(document as unknown as { getAnimations: () => FakeAnimation[] }).getAnimations = () => { throw new Error('boom') }
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    freezeEditModeAnimations(anchorA)

    expect(anchorA.hasAttribute(FROZEN_ATTR)).toBe(true)
  })

  it('a throwing play() on unfreeze is swallowed and does not stop other animations from resuming', () => {
    const target = document.createElement('span')
    anchorA.appendChild(target)
    const throwing = makeFakeScriptAnimation(target, Infinity)
    throwing.play = vi.fn(() => { throw new Error('boom') })
    const other = document.createElement('span')
    anchorA.appendChild(other)
    const fine = makeFakeScriptAnimation(other, Infinity)
    stubGetAnimations([throwing, fine])
    freezeEditModeAnimations(anchorA)
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(() => unfreezeEditModeAnimations()).not.toThrow()

    expect(fine.play).toHaveBeenCalledTimes(1)
  })
})
