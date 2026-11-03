import { VISUAL_OVERLAYS } from './overlays'
import { isOriginAllowed } from '../utils/postMessage'
import { VisualReceiver } from './receiver'
import { VISUAL_LIMITS } from './protocol'

interface SourceState { initialRevision: string; revision: string | null; currentRevision?: string; generation?: number }
declare global { interface Window { __airoVisualSource?: SourceState } }

async function refreshSource(): Promise<string | null> {
  const source: SourceState | undefined = window.__airoVisualSource
  if (!source) return null
  const generation: number = source.generation ?? 0
  source.revision = null
  source.currentRevision = undefined
  const modules: string[] = [...new Set(performance.getEntriesByType('resource').filter((entry: PerformanceEntry): boolean => ['script', 'link'].includes((entry as PerformanceResourceTiming).initiatorType)).map((entry: PerformanceEntry): string => new URL(entry.name).pathname).filter((path: string): boolean => path.startsWith('/src/')))]
  const response: Response = await fetch('/__airo_visual_source', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: source.initialRevision, modules }), cache: 'no-store', signal: AbortSignal.timeout(5000) })
  if (!response.ok) { source.revision = null; throw new Error('source_revision_unavailable') }
  const result: unknown = await response.json()
  if (!result || typeof result !== 'object') throw new Error('source_revision_unavailable')
  if (generation !== (source.generation ?? 0)) throw new Error('source_revision_unavailable')
  const data: { sourceRevision?: unknown; currentSourceRevision?: unknown } = result
  if (typeof data.currentSourceRevision !== 'string' || !/^[a-f0-9]{64}$/.test(data.currentSourceRevision) || (data.sourceRevision !== null && (data.sourceRevision !== data.currentSourceRevision || data.sourceRevision !== source.initialRevision))) throw new Error('source_revision_unavailable')
  source.revision = typeof data.sourceRevision === 'string' ? data.sourceRevision : null
  source.currentRevision = typeof data.currentSourceRevision === 'string' ? data.currentSourceRevision : undefined
  return source.currentRevision ?? null
}

/** Check visible assets with the same CORS policy as canvas rendering. */
async function verifyCaptureAssets(elements: Element[]): Promise<void> {
  const urls: Set<string> = new Set<string>()
  for (const element of elements) {
    if (element instanceof HTMLImageElement && element.currentSrc) urls.add(element.currentSrc)
    if (element instanceof SVGImageElement) urls.add(new URL(element.href.baseVal, document.baseURI).href)
    for (const pseudo of [null, '::before', '::after']) {
      const style: CSSStyleDeclaration = getComputedStyle(element, pseudo)
      if (pseudo && (style.content === 'none' || style.content === 'normal')) continue
      for (const value of [style.backgroundImage, style.borderImageSource, style.listStyleImage, style.content]) {
        // CSSOM serializes URL values with double quotes and CSS escapes.
        const pattern: RegExp = /url\("((?:\\.|[^"\\])*)"\)/g
        for (const match of value.matchAll(pattern)) {
          const url: string = match[1]!.replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_match: string, hex: string | undefined, character: string | undefined): string => hex ? String.fromCodePoint(parseInt(hex, 16) || 0xfffd) : character ?? '')
          urls.add(new URL(url, document.baseURI).href)
        }
        if (value.replace(pattern, '').includes('url(')) throw new Error('capture_surface_unsupported')
      }
    }
  }
  if (urls.size > 256) throw new Error('capture_limit_exceeded')
  const timer: { id?: ReturnType<typeof setTimeout> } = {}
  try {
    await Promise.race([
      Promise.all([...urls].map(async (url: string): Promise<void> => {
        const image: HTMLImageElement = new Image()
        image.crossOrigin = 'anonymous'
        image.src = url
        await image.decode()
      })),
      new Promise<never>((_resolve: (value: never) => void, reject: (error: Error) => void): void => {
        timer.id = setTimeout((): void => reject(new Error('asset_load_timeout')), 5000)
      }),
    ])
  } catch (cause: unknown) { throw new Error('asset_unavailable', { cause }) }
  finally { clearTimeout(timer.id) }
}

async function capture(): Promise<string> {
  if (innerWidth > VISUAL_LIMITS.maxDimension || innerHeight > VISUAL_LIMITS.maxDimension) throw new Error('capture_limit_exceeded')
  const visible: Element[] = []
  const walker: TreeWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node: Node): number { return node instanceof Element && node.matches(VISUAL_OVERLAYS) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT },
  })
  for (let count: number = 0, node: Node | null = walker.nextNode(); node; node = walker.nextNode(), count++) {
    if (count >= 3000) throw new Error('capture_limit_exceeded')
    const element: Element = node as Element
    const bounds: DOMRect = element.getBoundingClientRect()
    if (bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight && bounds.right > 0 && bounds.left < innerWidth) visible.push(element)
  }
  // DOM reconstruction cannot faithfully reproduce these surfaces. Fail rather than certify them.
  if (visible.filter((element: Element): boolean => element.matches('canvas, video, iframe')).some((element: Element): boolean => {
    const bounds: DOMRect = element.getBoundingClientRect()
    return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight
  })) throw new Error('capture_surface_unsupported')
  await verifyCaptureAssets([document.documentElement, document.body, ...visible])
  const { default: html2canvas }: typeof import('html2canvas-pro') = await import('html2canvas-pro')
  const width: number = innerWidth
  const height: number = innerHeight
  const contentWidth: number = document.documentElement.clientWidth
  const contentHeight: number = document.documentElement.clientHeight
  const container: HTMLDivElement = document.createElement('div')
  container.dataset.airoVisualOverlay = 'capture'
  container.style.cssText = 'position:fixed;left:-10000px;top:0;width:0;height:0;overflow:hidden;pointer-events:none'
  // The renderer disables frame scrolling by default. Restore it before it restores
  // nested scroll offsets, retaining the gutter without changing media-query width.
  const frames: MutationObserver = new MutationObserver((): void => {
    container.querySelector('iframe')?.setAttribute('scrolling', 'auto')
  })
  frames.observe(container, { childList: true })
  document.body.append(container)
  const image: string = await (async (): Promise<string> => {
    try {
      const canvas: HTMLCanvasElement = await html2canvas(document.body, {
        width, height, x: scrollX, y: scrollY,
        windowWidth: width, windowHeight: height, scrollX, scrollY,
        scale: 1, logging: false,
        useCORS: true, allowTaint: false, imageTimeout: 5000,
        // Same-origin URLs can redirect to a CDN. Use CORS for those loads too.
        customIsSameOrigin: (): boolean => false,
        signal: AbortSignal.timeout(15000), iframeContainer: container,
        ignoreElements: (element: Element): boolean => element.matches(VISUAL_OVERLAYS),
        onclone: (clone: Document): void => {
          if (clone.documentElement.clientWidth !== contentWidth || clone.documentElement.clientHeight !== contentHeight) throw new Error('capture_surface_unsupported')
        },
      })
      try { return canvas.toDataURL('image/png') }
      catch (cause: unknown) { throw new Error('asset_unavailable', { cause }) }
    } finally {
      frames.disconnect()
      container.remove()
    }
  })()
  if (image.length > Math.ceil(VISUAL_LIMITS.maxImageBytes / 3) * 4 + 32) throw new Error('capture_limit_exceeded')
  return image
}

export function installVisualReceiver(): () => void {
  if (window.parent === window) return (): void => undefined
  const invalidate: () => void = (): void => {
    if (window.__airoVisualSource) {
      window.__airoVisualSource.revision = null
      window.__airoVisualSource.currentRevision = undefined
      window.__airoVisualSource.generation = (window.__airoVisualSource.generation ?? 0) + 1
    }
    window.dispatchEvent(new Event('airo:visual-source-invalidated'))
  }
  import.meta.hot?.on('airo:visual-source-invalidated', invalidate)
  import.meta.hot?.on('vite:beforeUpdate', invalidate)
  const state: { receiver?: VisualReceiver } = {}
  const activate: (event: MessageEvent<unknown>) => void = (event: MessageEvent<unknown>): void => {
    if (event.source !== window.parent || !isOriginAllowed(event) || typeof event.data !== 'object' || event.data === null || !('type' in event.data) || event.data.type !== 'VISUAL_EDIT_HELLO') return
    window.removeEventListener('message', activate)
    state.receiver = new VisualReceiver({ capture, sourceRevision: (): string | null => window.__airoVisualSource?.revision ?? null, sourceAcknowledgement: window.__airoVisualSource !== undefined, refreshSource })
    state.receiver.receive(event)
  }
  window.addEventListener('message', activate)
  return (): void => {
    window.removeEventListener('message', activate)
    state.receiver?.dispose()
    import.meta.hot?.off('airo:visual-source-invalidated', invalidate)
    import.meta.hot?.off('vite:beforeUpdate', invalidate)
  }
}
