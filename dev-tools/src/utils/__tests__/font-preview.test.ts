import { afterEach, describe, expect, it } from 'vitest'

import { applyFontPreview, revertFontPreview, type FontPreviewPayload } from '../font-preview'

const PAIRING_ONE: FontPreviewPayload = {
  headerFont: { name: 'Playfair Display', weights: ['400', '700'] },
  bodyFont: { name: 'Lato', weights: ['400'] },
}
const PAIRING_TWO: FontPreviewPayload = {
  headerFont: { name: 'Oswald', weights: ['500'] },
  bodyFont: { name: 'Merriweather', weights: ['400'] },
}

function inlineValue(name: string): string {
  return document.documentElement.style.getPropertyValue(name)
}

function addStylesheet(css: string): HTMLStyleElement {
  const style: HTMLStyleElement = document.createElement('style')
  style.id = 'font-preview-fixture'
  style.textContent = css
  document.head.appendChild(style)
  return style
}

describe('font preview', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('style')
    document.getElementById('font-preview-fixture')?.remove()
    document.getElementById('airo-preview-font-link')?.remove()
    localStorage.clear()
  })

  it('writes both font variables inline and loads the fonts once', () => {
    applyFontPreview(PAIRING_ONE)

    expect(inlineValue('--font-heading')).toContain('Playfair Display')
    expect(inlineValue('--font-sans')).toContain('Lato')
    const links: NodeListOf<Element> = document.querySelectorAll('#airo-preview-font-link')
    expect(links).toHaveLength(1)
    expect((links[0] as HTMLLinkElement).href).toContain('family=Playfair+Display')
  })

  it('reuses one font link across previews and points it at the latest pairing', () => {
    applyFontPreview(PAIRING_ONE)
    applyFontPreview(PAIRING_TWO)

    const links: NodeListOf<Element> = document.querySelectorAll('#airo-preview-font-link')
    expect(links).toHaveLength(1)
    const href: string = (links[0] as HTMLLinkElement).href
    expect(href).toContain('family=Oswald')
    expect(href).not.toContain('Playfair')
  })

  it('loads weights 400 and 700 for a font sent without weights', () => {
    const withoutWeights: FontPreviewPayload = {
      headerFont: { name: 'Oswald' },
      bodyFont: { name: 'Lato' },
    }

    applyFontPreview(withoutWeights)

    const href: string = document.getElementById('airo-preview-font-link')?.getAttribute('href') ?? ''
    expect(href).toContain('family=Oswald:wght@400;700')
    expect(href).toContain('family=Lato:wght@400;700')
  })

  it('does not write anything to localStorage', () => {
    applyFontPreview(PAIRING_ONE)

    expect(localStorage.length).toBe(0)
  })

  it('ignores a payload that is missing a font name', () => {
    applyFontPreview({ headerFont: { name: '', weights: [] }, bodyFont: PAIRING_ONE.bodyFont })

    expect(inlineValue('--font-heading')).toBe('')
    expect(document.getElementById('airo-preview-font-link')).toBeNull()
  })

  describe('revert', () => {
    it('removes the inline variables and the font link', () => {
      applyFontPreview(PAIRING_ONE)

      revertFontPreview()

      expect(inlineValue('--font-heading')).toBe('')
      expect(inlineValue('--font-sans')).toBe('')
      expect(document.getElementById('airo-preview-font-link')).toBeNull()
    })

    it('lets a stylesheet that changed after the preview show through', () => {
      const style: HTMLStyleElement = addStylesheet(':root { --font-heading: Georgia; }')
      applyFontPreview(PAIRING_ONE)

      // A version click swaps in a stylesheet with a different font.
      style.textContent = ':root { --font-heading: Courier; }'
      revertFontPreview()

      expect(inlineValue('--font-heading')).toBe('')
      expect(getComputedStyle(document.documentElement).getPropertyValue('--font-heading').trim()).toBe('Courier')
    })

    it('reverts after several previews in a row, not to the previous pairing', () => {
      applyFontPreview(PAIRING_ONE)
      applyFontPreview(PAIRING_TWO)
      expect(inlineValue('--font-heading')).toContain('Oswald')

      revertFontPreview()

      expect(inlineValue('--font-heading')).toBe('')
      expect(inlineValue('--font-sans')).toBe('')
    })

    it('does not pin a stale key left in localStorage by an older image', () => {
      localStorage.setItem(
        'airo-dev-original-font',
        JSON.stringify({ '--font-heading': 'Stale Font', '--font-sans': 'Stale Font' }),
      )
      applyFontPreview(PAIRING_ONE)

      revertFontPreview()

      expect(inlineValue('--font-heading')).toBe('')
      expect(inlineValue('--font-sans')).toBe('')
    })

    it('is a no-op when no preview is active, and safe to call twice', () => {
      expect(() => {
        revertFontPreview()
        revertFontPreview()
      }).not.toThrow()

      expect(inlineValue('--font-heading')).toBe('')
    })
  })
})
