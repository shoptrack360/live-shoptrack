import { hexToRgb } from './color.js'

const PREVIEW_PALETTE_KEY: string = 'airo-dev-preview-theme'
const PRIOR_INLINE_ATTR: string = 'data-airo-theme-preview-prior'

interface PriorInline {
  readonly value: string
  readonly priority: string
}

export interface ThemePreviewPalette {
  accent?: string
  accentForeground?: string
  background?: string
  border?: string
  card?: string
  cardForeground?: string
  chart1?: string
  chart2?: string
  chart3?: string
  chart4?: string
  chart5?: string
  destructive?: string
  destructiveForeground?: string
  foreground?: string
  info?: string
  infoForeground?: string
  muted?: string
  mutedForeground?: string
  name?: string
  primary?: string
  primaryForeground?: string
  secondary?: string
  secondaryForeground?: string
  sidebarForeground?: string
  success?: string
  successForeground?: string
  warning?: string
  warningForeground?: string
}

/** Every CSS custom property a palette preview can write. */
const THEME_CSS_VARS: ReadonlyArray<{
  readonly key: string
  readonly read: (p: ThemePreviewPalette) => string | undefined
}> = [
  { key: '--background', read: (p: ThemePreviewPalette): string | undefined => p.background },
  { key: '--foreground', read: (p: ThemePreviewPalette): string | undefined => p.foreground },
  { key: '--card', read: (p: ThemePreviewPalette): string | undefined => p.card ?? (isNamedPalette(p) ? p.muted : undefined) },
  { key: '--card-foreground', read: (p: ThemePreviewPalette): string | undefined => p.cardForeground ?? (isNamedPalette(p) ? p.foreground : undefined) },
  { key: '--popover', read: (p: ThemePreviewPalette): string | undefined => p.background },
  { key: '--popover-foreground', read: (p: ThemePreviewPalette): string | undefined => p.foreground },
  { key: '--primary', read: (p: ThemePreviewPalette): string | undefined => p.primary },
  { key: '--primary-foreground', read: (p: ThemePreviewPalette): string | undefined => p.primaryForeground },
  { key: '--secondary', read: (p: ThemePreviewPalette): string | undefined => p.secondary },
  { key: '--secondary-foreground', read: (p: ThemePreviewPalette): string | undefined => p.secondaryForeground },
  { key: '--muted', read: (p: ThemePreviewPalette): string | undefined => p.muted },
  { key: '--muted-foreground', read: (p: ThemePreviewPalette): string | undefined => p.mutedForeground },
  { key: '--accent', read: (p: ThemePreviewPalette): string | undefined => p.accent },
  { key: '--accent-foreground', read: (p: ThemePreviewPalette): string | undefined => p.accentForeground },
  { key: '--destructive', read: (p: ThemePreviewPalette): string | undefined => p.destructive },
  { key: '--destructive-foreground', read: (p: ThemePreviewPalette): string | undefined => p.destructiveForeground },
  { key: '--success', read: (p: ThemePreviewPalette): string | undefined => p.success },
  { key: '--success-foreground', read: (p: ThemePreviewPalette): string | undefined => p.successForeground },
  { key: '--warning', read: (p: ThemePreviewPalette): string | undefined => p.warning },
  { key: '--warning-foreground', read: (p: ThemePreviewPalette): string | undefined => p.warningForeground },
  { key: '--info', read: (p: ThemePreviewPalette): string | undefined => p.info },
  { key: '--info-foreground', read: (p: ThemePreviewPalette): string | undefined => p.infoForeground },
  { key: '--border', read: (p: ThemePreviewPalette): string | undefined => p.border },
  { key: '--input', read: (p: ThemePreviewPalette): string | undefined => p.border },
  { key: '--ring', read: (p: ThemePreviewPalette): string | undefined => p.primary },
  { key: '--chart-1', read: (p: ThemePreviewPalette): string | undefined => p.chart1 },
  { key: '--chart-2', read: (p: ThemePreviewPalette): string | undefined => p.chart2 },
  { key: '--chart-3', read: (p: ThemePreviewPalette): string | undefined => p.chart3 },
  { key: '--chart-4', read: (p: ThemePreviewPalette): string | undefined => p.chart4 },
  { key: '--chart-5', read: (p: ThemePreviewPalette): string | undefined => p.chart5 },
  { key: '--sidebar', read: (p: ThemePreviewPalette): string | undefined => p.muted },
  { key: '--sidebar-foreground', read: readSidebarForeground },
  { key: '--sidebar-primary', read: (p: ThemePreviewPalette): string | undefined => p.primary },
  { key: '--sidebar-primary-foreground', read: (p: ThemePreviewPalette): string | undefined => p.primaryForeground },
  { key: '--sidebar-accent', read: (p: ThemePreviewPalette): string | undefined => p.accent },
  { key: '--sidebar-accent-foreground', read: (p: ThemePreviewPalette): string | undefined => p.accentForeground },
  { key: '--sidebar-border', read: (p: ThemePreviewPalette): string | undefined => p.border },
  { key: '--sidebar-ring', read: (p: ThemePreviewPalette): string | undefined => p.primary },
]

function parseRgb(color: string): [number, number, number] | undefined {
  const value = color.trim()
  // Match the comma-separated RGB formats accepted by the stylesheet writer, which drops alpha.
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(value)
  if (rgb) {
    const channels: [number, number, number] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
    const alpha = Number(rgb[4] ?? 1)
    const hasValidRgb = channels.every((channel) => channel >= 0 && channel <= 255)
    return hasValidRgb && alpha >= 0 && alpha <= 1 ? channels : undefined
  }

  return hexToRgb(value) ?? undefined
}

function isNamedPalette(palette: ThemePreviewPalette): boolean {
  return typeof palette.name === 'string'
}

function readSidebarForeground(palette: ThemePreviewPalette): string | undefined {
  const fill = palette.muted
  // A rejected fill must restore the existing text as well.
  if (fill !== undefined && (typeof fill !== 'string' || !parseRgb(fill))) return fill
  const usePageForeground = fill !== undefined || isNamedPalette(palette)
  return palette.sidebarForeground ?? (usePageForeground ? palette.foreground : undefined)
}

function colorToHsl(color: string): string | undefined {
  const channels = parseRgb(color)
  if (!channels) return undefined
  const [red, green, blue] = channels
  const r = red / 255
  const g = green / 255
  const b = blue / 255

  const max: number = Math.max(r, g, b)
  const min: number = Math.min(r, g, b)
  let h: number = 0
  let s: number = 0
  const l: number = (max + min) / 2

  if (max !== min) {
    const d: number = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)

    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break
      case g: h = ((b - r) / d + 2) / 6; break
      case b: h = ((r - g) / d + 4) / 6; break
    }
  }

  // Preserve 8-bit RGB colors through the HSL conversion used by the stylesheet.
  const [hue, saturation, lightness] = [h * 360, s * 100, l * 100].map((channel) =>
    Number(channel.toFixed(3))
  )
  return `${hue} ${saturation}% ${lightness}%`
}

function readPriorInline(root: HTMLElement): Record<string, PriorInline> {
  const raw: string | null = root.getAttribute(PRIOR_INLINE_ATTR)
  if (!raw) return {}

  try {
    return JSON.parse(raw) as Record<string, PriorInline>
  } catch (error: unknown) {
    // dev-tools compiles against ES2020, which has no `ErrorOptions`.
    const wrapped: Error & { cause?: unknown } = new Error(`Theme preview: unreadable ${PRIOR_INLINE_ATTR} attribute`)
    wrapped.cause = error
    throw wrapped
  }
}

function restoreInline(style: CSSStyleDeclaration, key: string, { value, priority }: PriorInline): void {
  if (value) {
    style.setProperty(key, value, priority)
  } else {
    style.removeProperty(key)
  }
}

/** Writes palette colours as inline custom properties on the document root. */
export function applyThemePreview(palette: ThemePreviewPalette): void {
  const root: HTMLElement = document.documentElement
  const prior: Record<string, PriorInline> = readPriorInline(root)
  // The Builder includes a name when a selection replaces the whole preview.
  const replacesPalette = isNamedPalette(palette)

  for (const { key, read } of THEME_CSS_VARS) {
    const value: string | undefined = read(palette)
    if (value === undefined && !replacesPalette) continue
    const hsl = typeof value === 'string' ? colorToHsl(value) : undefined
    if (hsl === undefined) {
      const previous = prior[key]
      if (previous) {
        restoreInline(root.style, key, previous)
        delete prior[key]
      }
      continue
    }

    if (!(key in prior)) {
      prior[key] = { value: root.style.getPropertyValue(key), priority: root.style.getPropertyPriority(key) }
    }
    root.style.setProperty(key, hsl)
  }

  root.setAttribute(PRIOR_INLINE_ATTR, JSON.stringify(prior))
  localStorage.setItem(PREVIEW_PALETTE_KEY, JSON.stringify(palette))
}

/**
 * Puts every inline property the preview wrote back to its pre-preview inline
 * value, and removes it when it had none. Keys the preview never wrote are not
 * changed. Safe to call twice, and a no-op when no preview is active.
 */
export function revertThemePreview(): void {
  const root: HTMLElement = document.documentElement
  const prior: Record<string, PriorInline> = readPriorInline(root)

  for (const [key, previous] of Object.entries(prior)) {
    restoreInline(root.style, key, previous)
  }

  root.removeAttribute(PRIOR_INLINE_ATTR)
  localStorage.removeItem(PREVIEW_PALETTE_KEY)
}
