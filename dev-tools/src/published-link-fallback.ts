import {
  isExternalHref,
  isHashOnlyHref,
  isRelativeHref,
  routePathFor,
} from './unbuilt-link-rule';
import type { MountedRouteRegistry } from './router-contract';

type NavigateToFallback = (href: string) => void;
type DocumentRoot = (typeof globalThis)['document'];
type DomNode = Parameters<DocumentRoot['contains']>[0];
type MutationObserverInstance = InstanceType<typeof globalThis.MutationObserver>;
type ObservedMutationRecord = Parameters<
  ConstructorParameters<typeof globalThis.MutationObserver>[0]
>[0][number];
/** HTML and SVG anchors both match `a[href]` and share only the attribute API. */
type AnchorElement = Element;

interface AnchorReplacement {
  originalHref: string;
  replacementHref: string;
}

function isAnchorElement(node: DomNode): node is AnchorElement {
  return node instanceof Element && node.localName === 'a';
}

function hasFileExtension(path: string): boolean {
  const lastSegment: string = path.split('/').filter(Boolean).pop() ?? '';
  return /\.[a-z0-9]+$/i.test(lastSegment);
}

export function publishedHrefFor(
  href: string,
  registry: MountedRouteRegistry,
): string | null {
  if (isExternalHref(href) || isHashOnlyHref(href) || isRelativeHref(href)) return null;

  const routePath: string = routePathFor(href);
  if (hasFileExtension(routePath) || routePath === '/api' || routePath.startsWith('/api/')) return null;

  const isRegistered: boolean | null = registry.matches(routePath);
  if (isRegistered === null || isRegistered) return null;

  const segments: string[] = routePath.split('/').filter(Boolean);
  const slug: string = segments[segments.length - 1] ?? '';
  return slug === '' ? null : `/#${slug}`;
}

function rewriteAnchor(
  anchor: AnchorElement,
  registry: MountedRouteRegistry,
  replacements: Map<AnchorElement, AnchorReplacement>,
): void {
  const href: string | null = anchor.getAttribute('href');
  if (href === null) return;

  const existing: AnchorReplacement | undefined = replacements.get(anchor);
  if (existing?.replacementHref === href) return;
  if (existing !== undefined) replacements.delete(anchor);

  const replacement: string | null = publishedHrefFor(href, registry);
  if (replacement !== null) {
    replacements.set(anchor, { originalHref: href, replacementHref: replacement });
    anchor.setAttribute('href', replacement);
  }
}

function rewriteAnchorsIn(
  node: DomNode,
  registry: MountedRouteRegistry,
  replacements: Map<AnchorElement, AnchorReplacement>,
): void {
  if (isAnchorElement(node)) rewriteAnchor(node, registry, replacements);
  if (!(node instanceof Element) && !(node instanceof globalThis.Document)) return;

  node.querySelectorAll('a[href]').forEach((anchor: Element): void => {
    rewriteAnchor(anchor, registry, replacements);
  });
}

function collectAnchors(node: DomNode, into: Set<AnchorElement>): void {
  if (isAnchorElement(node)) into.add(node);
  if (!(node instanceof Element)) return;

  node.querySelectorAll('a[href]').forEach((anchor: Element): void => {
    into.add(anchor);
  });
}

function resolveAnchor(target: EventTarget | null): AnchorElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest('a[href]');
}

function isModifiedClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

function opensInCurrentContext(anchor: AnchorElement): boolean {
  const target: string = (anchor.getAttribute('target') ?? '').trim().toLowerCase();
  return target === '' || target === '_self';
}

export function installPublishedLinkFallback(
  registry: MountedRouteRegistry,
  root: DocumentRoot = document,
  navigate: NavigateToFallback = (href: string): void => window.location.assign(href),
): () => void {
  const replacements: Map<AnchorElement, AnchorReplacement> = new Map();
  rewriteAnchorsIn(root, registry, replacements);

  const observer: MutationObserverInstance = new globalThis.MutationObserver(
    (records: ObservedMutationRecord[]): void => {
    const removedAnchors: Set<AnchorElement> = new Set();
    for (const record of records) {
      for (const removedNode of record.removedNodes) {
        collectAnchors(removedNode, removedAnchors);
      }
      if (record.type === 'attributes' && isAnchorElement(record.target)) {
        rewriteAnchor(record.target, registry, replacements);
      }
      for (const addedNode of record.addedNodes) {
        rewriteAnchorsIn(addedNode, registry, replacements);
      }
    }
    // An anchor moved within one tick is connected again by delivery time; only forget detached ones.
    removedAnchors.forEach((anchor: AnchorElement): void => {
      if (!anchor.isConnected) replacements.delete(anchor);
    });
    },
  );
  observer.observe(root, {
    attributeFilter: ['href'],
    attributes: true,
    childList: true,
    subtree: true,
  });

  const handleClick = (event: MouseEvent): void => {
    if (event.button !== 0 || isModifiedClick(event)) return;
    const anchor: AnchorElement | null = resolveAnchor(event.target);
    if (anchor === null || !opensInCurrentContext(anchor)) return;
    const replacement: AnchorReplacement | undefined = replacements.get(anchor);
    if (replacement === undefined) return;

    event.preventDefault();
    event.stopPropagation();
    navigate(replacement.replacementHref);
  };
  root.addEventListener('click', handleClick, true);

  return (): void => {
    observer.disconnect();
    root.removeEventListener('click', handleClick, true);
    replacements.forEach(
      (replacement: AnchorReplacement, anchor: AnchorElement): void => {
        if (anchor.getAttribute('href') === replacement.replacementHref) {
          anchor.setAttribute('href', replacement.originalHref);
        }
      },
    );
    replacements.clear();
  };
}
