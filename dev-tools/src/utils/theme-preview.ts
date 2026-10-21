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
  muted?: string
  mutedForeground?: string
  primary?: string
  primaryForeground?: string
  secondary?: string
  secondaryForeground?: string
}

/** Every CSS custom property a palette preview can write. */
const THEME_CSS_VARS: ReadonlyArray<{
  readonly key: string
  readonly read: (p: ThemePreviewPalette) => string | undefined
}> = [
  { key: '--background', read: (p: ThemePreviewPalette): string | undefined => p.background },
  { key: '--foreground', read: (p: ThemePreviewPalette): string | undefined => p.foreground },
  { key: '--card', read: (p: ThemePreviewPalette): string | undefined => p.card ?? p.muted },
  { key: '--card-foreground', read: (p: ThemePreviewPalette): string | undefined => p.cardForeground ?? p.foreground },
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
  { key: '--border', read: (p: ThemePreviewPalette): string | undefined => p.border },
  { key: '--input', read: (p: ThemePreviewPalette): string | undefined => p.border },
  { key: '--ring', read: (p: ThemePreviewPalette): string | undefined => p.primary },
  { key: '--chart-1', read: (p: ThemePreviewPalette): string | undefined => p.chart1 },
  { key: '--chart-2', read: (p: ThemePreviewPalette): string | undefined => p.chart2 },
  { key: '--chart-3', read: (p: ThemePreviewPalette): string | undefined => p.chart3 },
  { key: '--chart-4', read: (p: ThemePreviewPalette): string | undefined => p.chart4 },
  { key: '--chart-5', read: (p: ThemePreviewPalette): string | undefined => p.chart5 },
  { key: '--sidebar', read: (p: ThemePreviewPalette): string | undefined => p.muted },
  { key: '--sidebar-foreground', read: (p: ThemePreviewPalette): string | undefined => p.foreground },
  { key: '--sidebar-primary', read: (p: ThemePreviewPalette): string | undefined => p.primary },
  { key: '--sidebar-primary-foreground', read: (p: ThemePreviewPalette): string | undefined => p.primaryForeground },
  { key: '--sidebar-accent', read: (p: ThemePreviewPalette): string | undefined => p.accent },
  { key: '--sidebar-accent-foreground', read: (p: ThemePreviewPalette): string | undefined => p.accentForeground },
  { key: '--sidebar-border', read: (p: ThemePreviewPalette): string | undefined => p.border },
  { key: '--sidebar-ring', read: (p: ThemePreviewPalette): string | undefined => p.primary },
]

function hexToHsl(hex: string): string {
  const result: RegExpExecArray | null = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (!result) return '0 0% 0%'

  const r: number = parseInt(result[1], 16) / 255
  const g: number = parseInt(result[2], 16) / 255
  const b: number = parseInt(result[3], 16) / 255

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

  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`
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

/** Writes palette colours as inline custom properties on the document root. */
export function applyThemePreview(palette: ThemePreviewPalette): void {
  const root: HTMLElement = document.documentElement
  const prior: Record<string, PriorInline> = readPriorInline(root)

  for (const { key, read } of THEME_CSS_VARS) {
    const value: string | undefined = read(palette)
    if (!value) continue

    if (!(key in prior)) {
      prior[key] = { value: root.style.getPropertyValue(key), priority: root.style.getPropertyPriority(key) }
    }
    root.style.setProperty(key, hexToHsl(value))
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

  for (const [key, { value, priority }] of Object.entries(prior)) {
    if (value) {
      root.style.setProperty(key, value, priority)
    } else {
      root.style.removeProperty(key)
    }
  }

  root.removeAttribute(PRIOR_INLINE_ATTR)
  localStorage.removeItem(PREVIEW_PALETTE_KEY)
}
