import { isCheckpointHmrEnabled } from '../utils/hmr-gate-relay';
import type { RenderReceipt } from './render-receipts';
import { applyCheckpoint, prepareCheckpointReload } from './checkpoint-client';
import { VISUAL_OVERLAYS } from './overlays';
import { isOriginAllowed } from '../utils/postMessage';
import { VisualReceiver, isScrollDrivenAnimation } from './receiver';
import { VISUAL_LIMITS, type VisualCaptureRegion } from './protocol';

interface SourceState {
  initialRevision: string;
  revision: string | null;
  currentRevision?: string;
  generation?: number;
}
declare global {
  interface Window {
    __airoVisualSource?: SourceState;
    __airoHmrCheckpointSupported?: boolean;
  }
}

export async function refreshSource(signal?: AbortSignal): Promise<string | null> {
  const source: SourceState | undefined = window.__airoVisualSource;
  if (!source) return null;
  const generation: number = source.generation ?? 0;
  source.revision = null;
  source.currentRevision = undefined;
  const modules: string[] = [
    ...new Set(
      performance
        .getEntriesByType('resource')
        .filter((entry: PerformanceEntry): boolean =>
          ['script', 'link'].includes((entry as PerformanceResourceTiming).initiatorType)
        )
        .map((entry: PerformanceEntry): string => new URL(entry.name).pathname)
        .filter((path: string): boolean => path.startsWith('/src/'))
    ),
  ];
  const rendered = window.__airoRenderReceipts?.inspect();
  const request = async (receipts?: RenderReceipt[]): Promise<Response> =>
    fetch('/__airo_visual_source', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: source.initialRevision,
        modules: window.__airoRenderReceipts ? [] : modules,
        checkpoint: true,
        receipts,
      }),
      cache: 'no-store',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
    });
  const first = await request();
  if (!first.ok) throw new Error('source_revision_unavailable');
  const prepared: unknown = await first.json();
  signal?.throwIfAborted();
  const styles: RenderReceipt[] = [];
  const styleEvidence = { complete: true };
  if (
    prepared &&
    typeof prepared === 'object' &&
    'styles' in prepared &&
    Array.isArray(prepared.styles)
  ) {
    const computed = getComputedStyle(document.documentElement);
    for (const style of prepared.styles) {
      if (
        !style ||
        typeof style !== 'object' ||
        typeof style.path !== 'string' ||
        typeof style.hash !== 'string' ||
        typeof style.property !== 'string'
      )
        throw new Error('source_revision_unavailable');
      if (computed.getPropertyValue(style.property).trim() === style.hash)
        styles.push({ path: style.path, hash: style.hash });
      else if (modules.includes(style.path)) styleEvidence.complete = false;
    }
  }
  const response: Response = await request(
    rendered?.committed && styleEvidence.complete ? [...rendered.modules, ...styles] : undefined
  );
  signal?.throwIfAborted();
  if (!response.ok) {
    source.revision = null;
    throw new Error('source_revision_unavailable');
  }
  const result: unknown = await response.json();
  signal?.throwIfAborted();
  if (!result || typeof result !== 'object') throw new Error('source_revision_unavailable');
  if (generation !== (source.generation ?? 0)) throw new Error('source_revision_unavailable');
  const data: { sourceRevision?: unknown; currentSourceRevision?: unknown } = result;
  if (
    typeof data.currentSourceRevision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(data.currentSourceRevision) ||
    (data.sourceRevision !== null && data.sourceRevision !== data.currentSourceRevision)
  )
    throw new Error('source_revision_unavailable');
  if (rendered && rendered.epoch !== window.__airoRenderReceipts?.inspect().epoch)
    throw new Error('source_revision_unavailable');
  source.revision = typeof data.sourceRevision === 'string' ? data.sourceRevision : null;
  source.currentRevision =
    typeof data.currentSourceRevision === 'string' ? data.currentSourceRevision : undefined;
  return source.currentRevision ?? null;
}

/** Check visible assets with the same CORS policy as canvas rendering. */
async function verifyCaptureAssets(elements: Element[], operationSignal: AbortSignal): Promise<void> {
  const urls: Set<string> = new Set<string>();
  for (const element of elements) {
    if (element instanceof HTMLImageElement && (element.currentSrc || element.src))
      urls.add(element.currentSrc || element.src);
    if (element instanceof SVGImageElement)
      urls.add(new URL(element.href.baseVal, document.baseURI).href);
    for (const pseudo of [null, '::before', '::after']) {
      const style: CSSStyleDeclaration = getComputedStyle(element, pseudo);
      if (pseudo && (style.content === 'none' || style.content === 'normal')) continue;
      for (const value of [
        style.backgroundImage,
        style.borderImageSource,
        style.listStyleImage,
        style.content,
      ]) {
        // CSSOM serializes URL values with double quotes and CSS escapes.
        const pattern: RegExp = /url\("((?:\\.|[^"\\])*)"\)/g;
        for (const match of value.matchAll(pattern)) {
          const url: string = match[1]!.replace(
            /\\([0-9a-f]{1,6})\s?|\\(.)/gi,
            (_match: string, hex: string | undefined, character: string | undefined): string =>
              hex ? String.fromCodePoint(parseInt(hex, 16) || 0xfffd) : (character ?? '')
          );
          urls.add(new URL(url, document.baseURI).href);
        }
        if (value.replace(pattern, '').includes('url('))
          throw new Error('capture_surface_unsupported');
      }
    }
  }
  if (urls.size > 256) throw new Error('capture_limit_exceeded');
  const signal = AbortSignal.any([operationSignal, AbortSignal.timeout(5000)]);
  const images: HTMLImageElement[] = [];
  const abort: { listener?: () => void } = {};
  try {
    signal.throwIfAborted();
    await Promise.race([
      Promise.all(
        [...urls].map(async (url: string): Promise<void> => {
          const image: HTMLImageElement = new Image();
          images.push(image);
          image.crossOrigin = 'anonymous';
          image.src = url;
          await image.decode();
        })
      ),
      new Promise<never>(
        (_resolve: (value: never) => void, reject: (reason: unknown) => void): void => {
          abort.listener = () => reject(signal.reason);
          signal.addEventListener('abort', abort.listener, { once: true });
        }
      ),
    ]);
  } catch (cause: unknown) {
    for (const image of images) image.removeAttribute('src');
    throw new Error('asset_unavailable', { cause });
  } finally {
    if (abort.listener) signal.removeEventListener('abort', abort.listener);
  }
}

/** Preserve the sampled animation frame when the renderer reconstructs the DOM. */
function freezeCloneAnimations(clone: Document): void {
  const rules: string[] = [];
  const ordinals = new WeakMap<Element, number>();
  const selectors = new WeakMap<Element, string>();
  for (const animation of document.getAnimations()) {
    if (animation.playState !== 'paused' && !isScrollDrivenAnimation(animation)) continue;
    const effect = animation.effect;
    if (
      !(effect instanceof KeyframeEffect) ||
      !(effect.target instanceof Element) ||
      effect.target.closest(VISUAL_OVERLAYS)
    )
      continue;
    let selector = selectors.get(effect.target);
    if (selector === undefined) {
      const path: string[] = [];
      for (let element: Element | null = effect.target; element; element = element.parentElement) {
        if (element.parentElement && !ordinals.has(element)) {
          const counts = new Map<string, number>();
          for (const sibling of element.parentElement.children) {
            if (sibling.matches(VISUAL_OVERLAYS)) continue;
            const ordinal = (counts.get(sibling.localName) ?? 0) + 1;
            counts.set(sibling.localName, ordinal);
            ordinals.set(sibling, ordinal);
          }
        }
        path.unshift(`${CSS.escape(element.localName)}:nth-of-type(${ordinals.get(element) ?? 1})`);
      }
      selector = path.join(' > ');
      selectors.set(effect.target, selector);
    }
    const target = clone.querySelector<HTMLElement | SVGElement>(selector);
    if (!target?.style) throw new Error('capture_surface_unsupported');
    const style = getComputedStyle(effect.target, effect.pseudoElement);
    const properties = new Set(
      effect
        .getKeyframes()
        .flatMap((frame) => Object.keys(frame))
        .filter(
          (property: string) =>
            !['offset', 'computedOffset', 'easing', 'composite'].includes(property)
        )
    );
    const declarations = [...properties].map((property: string): string => {
      const name = property.startsWith('--')
        ? property
        : property.replace(/[A-Z]/g, (letter: string): string => `-${letter.toLowerCase()}`);
      if (!effect.pseudoElement)
        target.style.setProperty(name, style.getPropertyValue(name), 'important');
      return `${name}:${style.getPropertyValue(name)}!important`;
    });
    if (effect.pseudoElement)
      rules.push(
        `${selector}${effect.pseudoElement}{animation:none!important;transition:none!important;${declarations.join(';')}}`
      );
    else {
      // Inline values let the renderer temporarily normalize transforms for layout.
      target.style.setProperty('animation', 'none', 'important');
      target.style.setProperty('transition', 'none', 'important');
    }
  }
  if (rules.length) {
    const style = clone.createElement('style');
    style.textContent = rules.join('\n');
    clone.head.append(style);
  }
}

async function capture(region: VisualCaptureRegion, operationSignal: AbortSignal): Promise<string> {
  operationSignal.throwIfAborted();
  if (
    region.width > VISUAL_LIMITS.maxDimension ||
    region.height > VISUAL_LIMITS.maxDimension ||
    innerWidth > VISUAL_LIMITS.maxDimension ||
    innerHeight > VISUAL_LIMITS.maxDimension
  )
    throw new Error('capture_limit_exceeded');
  const visible: Element[] = [];
  const walker: TreeWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node: Node): number {
      return node instanceof Element && node.matches(VISUAL_OVERLAYS)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });
  for (
    let count: number = 0, node: Node | null = walker.nextNode();
    node;
    node = walker.nextNode(), count++
  ) {
    if (count >= 3000) throw new Error('capture_limit_exceeded');
    const element: Element = node as Element;
    const bounds: DOMRect = element.getBoundingClientRect();
    if (
      bounds.width > 0 &&
      bounds.height > 0 &&
      bounds.bottom + scrollY > region.y &&
      bounds.top + scrollY < region.y + region.height &&
      bounds.right + scrollX > region.x &&
      bounds.left + scrollX < region.x + region.width
    )
      visible.push(element);
  }
  // DOM reconstruction cannot faithfully reproduce these surfaces. Fail rather than certify them.
  if (
    visible
      .filter((element: Element): boolean => element.matches('canvas, video, iframe'))
      .some((element: Element): boolean => {
        const bounds: DOMRect = element.getBoundingClientRect();
        return (
          bounds.width > 0 &&
          bounds.height > 0 &&
          bounds.bottom + scrollY > region.y &&
          bounds.top + scrollY < region.y + region.height
        );
      })
  )
    throw new Error('capture_surface_unsupported');
  await verifyCaptureAssets([document.documentElement, document.body, ...visible], operationSignal);
  const { default: html2canvas }: typeof import('html2canvas-pro') = await import(
    'html2canvas-pro'
  );
  operationSignal.throwIfAborted();
  const width: number = region.width;
  const height: number = region.height;
  const contentWidth: number = document.documentElement.clientWidth;
  const contentHeight: number = document.documentElement.clientHeight;
  const container: HTMLDivElement = document.createElement('div');
  container.dataset.airoVisualOverlay = 'capture';
  container.style.cssText =
    'position:fixed;left:-10000px;top:0;width:0;height:0;overflow:hidden;pointer-events:none';
  // The renderer disables frame scrolling by default. Restore it before it restores
  // nested scroll offsets, retaining the gutter without changing media-query width.
  const frames: MutationObserver = new MutationObserver((): void => {
    container.querySelector('iframe')?.setAttribute('scrolling', 'auto');
  });
  const signal = AbortSignal.any([operationSignal, AbortSignal.timeout(15000)]);
  const cleanup = (): void => {
    frames.disconnect();
    container.remove();
  };
  signal.addEventListener('abort', cleanup, { once: true });
  frames.observe(container, { childList: true });
  document.body.append(container);
  const image: string = await (async (): Promise<string> => {
    try {
      const canvas: HTMLCanvasElement = await html2canvas(document.body, {
        width,
        height,
        x: region.x,
        y: region.y,
        windowWidth: innerWidth,
        windowHeight: innerHeight,
        scrollX,
        scrollY,
        scale: 1,
        logging: false,
        useCORS: true,
        allowTaint: false,
        imageTimeout: 5000,
        // Same-origin URLs can redirect to a CDN. Use CORS for those loads too.
        customIsSameOrigin: (): boolean => false,
        signal,
        iframeContainer: container,
        ignoreElements: (element: Element): boolean => element.matches(VISUAL_OVERLAYS),
        onclone: (clone: Document): void => {
          freezeCloneAnimations(clone);
          if (
            clone.documentElement.clientWidth !== contentWidth ||
            clone.documentElement.clientHeight !== contentHeight
          )
            throw new Error('capture_surface_unsupported');
        },
      });
      try {
        return canvas.toDataURL('image/png');
      } catch (cause: unknown) {
        throw new Error('asset_unavailable', { cause });
      }
    } finally {
      signal.removeEventListener('abort', cleanup);
      cleanup();
    }
  })();
  if (image.length > Math.ceil(VISUAL_LIMITS.maxImageBytes / 3) * 4 + 32)
    throw new Error('capture_limit_exceeded');
  return image;
}

export function installVisualReceiver(): () => void {
  if (window.parent === window) return (): void => undefined;
  const invalidate: () => void = (): void => {
    if (window.__airoVisualSource) {
      window.__airoVisualSource.revision = null;
      window.__airoVisualSource.currentRevision = undefined;
      window.__airoVisualSource.generation = (window.__airoVisualSource.generation ?? 0) + 1;
    }
    window.dispatchEvent(new Event('airo:visual-source-invalidated'));
  };
  import.meta.hot?.on('airo:visual-source-invalidated', invalidate);
  import.meta.hot?.on('vite:beforeUpdate', invalidate);
  const state: { receiver?: VisualReceiver } = {};
  const activate: (event: MessageEvent<unknown>) => void = (event: MessageEvent<unknown>): void => {
    if (
      event.source !== window.parent ||
      !isOriginAllowed(event) ||
      typeof event.data !== 'object' ||
      event.data === null ||
      !('type' in event.data) ||
      event.data.type !== 'VISUAL_EDIT_HELLO'
    )
      return;
    window.removeEventListener('message', activate);
    state.receiver = new VisualReceiver({
      capture,
      sourceRevision: (): string | null => window.__airoVisualSource?.revision ?? null,
      sourceAcknowledgement: window.__airoVisualSource !== undefined,
      refreshSource,
      prepareReload: import.meta.hot
        ? (signal: AbortSignal): Promise<void> => prepareCheckpointReload(import.meta.hot!, signal)
        : undefined,
      // The receiver outlives agent turns; resolve session policy when it is used.
      get checkpoint() {
        return import.meta.hot && window.__airoRenderReceipts && isCheckpointHmrEnabled()
          ? (check: () => void, refresh: () => Promise<string | null>): Promise<void> =>
              applyCheckpoint(import.meta.hot!, refresh, check)
          : undefined;
      },
    });
    state.receiver.receive(event);
  };
  window.addEventListener('message', activate);
  return (): void => {
    window.removeEventListener('message', activate);
    state.receiver?.dispose();
    import.meta.hot?.off('airo:visual-source-invalidated', invalidate);
    import.meta.hot?.off('vite:beforeUpdate', invalidate);
  };
}
