const PREVIEW_FONT_LINK_ID: string = 'airo-preview-font-link'
const HEADING_VAR: string = '--font-heading'
const BODY_VAR: string = '--font-sans'

export interface FontPreviewFont {
  readonly name: string
  /**
   * Optional because the payload arrives by postMessage from a builder that releases
   * separately from this image, so a sender can omit it. Defaults to 400 and 700.
   */
  readonly weights?: string[]
}

export interface FontPreviewPayload {
  readonly headerFont: FontPreviewFont
  readonly bodyFont: FontPreviewFont
}

function buildGoogleFontsHref(headerFont: FontPreviewFont, bodyFont: FontPreviewFont): string {
  const fontMap: Map<string, Set<string>> = new Map<string, Set<string>>()
  for (const f of [headerFont, bodyFont]) {
    if (!f?.name) continue
    const existing: Set<string> = fontMap.get(f.name) || new Set<string>()
    for (const w of f.weights || ['400', '700']) existing.add(w)
    fontMap.set(f.name, existing)
  }
  const parts: string[] = []
  fontMap.forEach((weights: Set<string>, name: string) => {
    const enc: string = encodeURIComponent(name).replace(/%20/g, '+')
    parts.push(`${enc}:wght@${Array.from(weights).sort().join(';')}`)
  })
  return `https://fonts.googleapis.com/css2?family=${parts.join('&family=')}&display=swap`
}

function getOrCreateFontLink(): HTMLLinkElement {
  const existing: HTMLLinkElement | null = document.getElementById(PREVIEW_FONT_LINK_ID) as HTMLLinkElement | null
  if (existing) return existing
  const created: HTMLLinkElement = document.createElement('link')
  created.id = PREVIEW_FONT_LINK_ID
  created.rel = 'stylesheet'
  document.head.appendChild(created)
  return created
}

/**
 * Shows a font pairing by writing the heading and body font variables as inline
 * properties on the document root and loading the fonts from Google Fonts.
 * Nothing is saved: the project stylesheet keeps its own values underneath.
 */
export function applyFontPreview(data: FontPreviewPayload): void {
  const root: HTMLElement = document.documentElement
  const { headerFont, bodyFont }: FontPreviewPayload = data
  if (!headerFont?.name || !bodyFont?.name) return

  const fontLink: HTMLLinkElement = getOrCreateFontLink()
  fontLink.href = buildGoogleFontsHref(headerFont, bodyFont)

  root.style.setProperty(HEADING_VAR, `"${headerFont.name}", ui-sans-serif, system-ui, sans-serif`)
  root.style.setProperty(BODY_VAR, `"${bodyFont.name}", ui-sans-serif, system-ui, sans-serif`)
}

/**
 * Removes the inline font variables and the font link the preview added, so the
 * project stylesheet shows through again. The stylesheet's value is not copied
 * back as an inline property: a copy would mask a stylesheet that changed since
 * the preview started. Safe to call twice, and a no-op when no preview is active.
 */
export function revertFontPreview(): void {
  const root: HTMLElement = document.documentElement
  root.style.removeProperty(HEADING_VAR)
  root.style.removeProperty(BODY_VAR)
  document.getElementById(PREVIEW_FONT_LINK_ID)?.remove()
}
