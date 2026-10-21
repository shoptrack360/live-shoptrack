import { afterEach, describe, expect, it } from 'vitest'

import { applyThemePreview, revertThemePreview } from '../theme-preview'

function inlineValue(name: string): string {
  return document.documentElement.style.getPropertyValue(name)
}

describe('theme preview revert', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('style')
    document.documentElement.removeAttribute('data-airo-theme-preview-prior')
    document.getElementById('theme-preview-fixture')?.remove()
    localStorage.clear()
  })

  it('removes a variable the stylesheet defines AND one it never defined', () => {
    const style: HTMLStyleElement = document.createElement('style')
    style.id = 'theme-preview-fixture'
    style.textContent = ':root { --background: 0 0% 100%; }'
    document.head.appendChild(style)

    applyThemePreview({ background: '#112233', chart5: '#abcdef' })

    expect(inlineValue('--background')).not.toBe('')
    expect(inlineValue('--chart-5')).not.toBe('')

    revertThemePreview()

    expect(inlineValue('--background')).toBe('')
    expect(inlineValue('--chart-5')).toBe('')
  })

  it('removes a variable that a later preview added (partial → full)', () => {
    applyThemePreview({ background: '#112233' })
    applyThemePreview({ chart5: '#abcdef' })

    revertThemePreview()

    expect(inlineValue('--background')).toBe('')
    expect(inlineValue('--chart-5')).toBe('')
  })

  it('works even when localStorage has been cleared (no early return)', () => {
    applyThemePreview({ background: '#112233', primary: '#445566' })

    expect(inlineValue('--background')).not.toBe('')
    expect(inlineValue('--primary')).not.toBe('')

    // Simulate HMR remount clearing localStorage
    localStorage.clear()

    revertThemePreview()

    expect(inlineValue('--background')).toBe('')
    expect(inlineValue('--primary')).toBe('')
  })

  it('keeps an inline theme variable the app set when no preview is active', () => {
    // The builder sends CLEAR_THEME_PREVIEW after every commit, version browse
    // and restore, whether or not a preview ran.
    document.documentElement.style.setProperty('--primary', '1 2% 3%')

    revertThemePreview()

    expect(inlineValue('--primary')).toBe('1 2% 3%')
  })

  it('restores an inline theme variable the app set before the preview overwrote it', () => {
    document.documentElement.style.setProperty('--primary', '1 2% 3%', 'important')

    applyThemePreview({ primary: '#3366cc' })
    applyThemePreview({ primary: '#cc6633' })
    expect(inlineValue('--primary')).not.toBe('1 2% 3%')

    revertThemePreview()

    expect(inlineValue('--primary')).toBe('1 2% 3%')
    expect(document.documentElement.style.getPropertyPriority('--primary')).toBe('important')
  })

  it('throws with the parse error as cause when the record attribute is unreadable', () => {
    document.documentElement.setAttribute('data-airo-theme-preview-prior', '{not json')

    expect(() => revertThemePreview()).toThrow(expect.objectContaining({ cause: expect.any(SyntaxError) }))
  })

  it('is idempotent — calling revert twice does not throw or leave state', () => {
    applyThemePreview({ background: '#112233' })
    revertThemePreview()
    revertThemePreview()

    expect(inlineValue('--background')).toBe('')
  })

  it('clears the preview palette localStorage key', () => {
    applyThemePreview({ background: '#112233' })
    expect(localStorage.getItem('airo-dev-preview-theme')).not.toBeNull()

    revertThemePreview()
    expect(localStorage.getItem('airo-dev-preview-theme')).toBeNull()
  })

  it('ignores a snapshot left by the previous code and clears every key the preview wrote', () => {
    // The previous code's snapshot lists only keys that had a computed value.
    localStorage.setItem('airo-dev-original-theme', JSON.stringify({ '--background': '0 0% 100%' }))

    applyThemePreview({ background: '#112233', chart5: '#abcdef' })
    revertThemePreview()

    expect(inlineValue('--background')).toBe('')
    expect(inlineValue('--chart-5')).toBe('')
  })
})
