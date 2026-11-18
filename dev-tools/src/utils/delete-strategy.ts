import { detectImage, resolveBackgroundImageKey, resolveOwnContentKey } from "./element-detection";
import { isLoopRenderedElement } from "./formatOverrideMessages";
import { isCommerceManagedContent } from "./commerce-managed-content";
import { CONTAINER_TAGS } from "./element-detection";
import { send, type BusContentFileImage, type BusElementInfo, type GalleryItemIdentity } from "./eventBus";
import { generatePreciseSelector, extractDevContext, getElementClassName } from "./element-helpers";
import { extractSlotPath, getOriginalMediaSlotImageSource } from "./media-slot-dom";

export type DeleteStrategy =
  | { type: "static-leaf" }
  | { type: "content-image"; contentKey: string; expectedCurrent: string }
  | { type: "content-item"; collectionKey: string; itemId: string | null; itemIndex: number | null }
  | { type: "conformable-item"; page: string; arrayName: string; conformId: string | null; itemIndex: number }
  | { type: "container" }
  | { type: "content-file-image"; fileName: string; src: string; alt: string }
  | { type: "agent-fallback" };

export const DELETE_DISPATCH_RESULT = {
  Dispatched: "dispatched",
  Refused: "refused",
  Deferred: "deferred",
} as const;

type DeleteDispatchResult = (typeof DELETE_DISPATCH_RESULT)[keyof typeof DELETE_DISPATCH_RESULT];

interface DeleteDispatchOptions {
  deferDirectDelete?: boolean;
}

const LEAF_TAGS: Set<string> = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "span", "a", "img", "video", "svg",
  "picture", "blockquote", "li", "button", "label", "figcaption", "figure",
]);

/** Resolve nested collection brackets by ancestor identity, falling back to a
 *  storage index only when the mapper supplies one. */
function resolveCollectionKey(element: HTMLElement, key: string): string | null {
  if (!key.includes("[]")) return key;
  let resolved: string = key;
  let searchFrom: number = 0;
  while (true) {
    const bracketPos: number = key.indexOf("[]", searchFrom);
    if (bracketPos === -1) break;
    const parentPath: string = key.substring(0, bracketPos);
    const ancestor: Element | null = element.closest(`[data-dev-content-list="${parentPath}"]`);
    if (!ancestor) return null;
    const itemId: string | null = ancestor.getAttribute("data-dev-item-id");
    const idx: string | null = ancestor.getAttribute("data-dev-content-list-index");
    if (!itemId && idx === null) return null;
    resolved = resolved.replace("[]", `[${itemId ? `@${itemId}` : idx}]`);
    searchFrom = bracketPos + 2;
  }
  return resolved;
}

/** Edit mode rewrites slot image URLs to absolute with a cache-bust query, so match on the slot path the markdown holds. */
function markdownImageSrc(img: HTMLElement): string | null {
  const raw: string | null = img.getAttribute("src");
  if (!raw) return null;
  const slot: { slotPath: string; prefix: string } | null = extractSlotPath(raw);
  return slot ? `${slot.prefix}${slot.slotPath}` : raw;
}

/** An <img> rendered from a markdown body carries no data-dev-file, so only the content-file wrapper identifies its source. */
function classifyContentFileImage(element: HTMLElement): DeleteStrategy | null {
  if (element.tagName.toLowerCase() !== "img" || element.getAttribute("data-dev-file")) return null;
  const fileName: string | null | undefined = element.closest("[data-dev-content-file]")?.getAttribute("data-dev-content-file");
  const src: string | null = markdownImageSrc(element);
  if (!fileName?.endsWith(".md") || !src) return null;
  return { type: "content-file-image", fileName, src, alt: element.getAttribute("alt") ?? "" };
}

function sameSrcImages(element: HTMLElement, src: string): HTMLElement[] {
  const container: Element | null = element.closest("[data-dev-content-file]");
  return Array.from(container?.querySelectorAll<HTMLElement>("img") ?? []).filter(
    (img: HTMLElement): boolean => markdownImageSrc(img) === src,
  );
}

function borrowsContentImageIdentity(element: HTMLElement): boolean {
  if (element.tagName.toLowerCase() !== "img") return false;
  const collection: HTMLElement | null = element.closest("[data-dev-content-list]");
  const indexedItem: HTMLElement | null = element.closest("[data-dev-content-list-index]");
  if (!collection || collection === element || indexedItem === element) return false;
  const mapRoot: HTMLElement | null = element.closest("[data-dev-map]");
  const ownsGalleryMap: boolean = !!mapRoot && mapRoot !== collection && mapRoot !== indexedItem &&
    !!mapRoot.getAttribute("data-dev-map-array") && !mapRoot.hasAttribute("data-dev-map-fragment");
  return !ownsGalleryMap;
}

export function hasOwnCollectionMediaBinding(element: HTMLElement): boolean {
  const tag: string = element.tagName.toLowerCase();
  const image: Element | null =
    tag === 'picture' ? element.querySelector('img') : tag === 'img' ? element : null;
  return (
    !!image?.getAttribute('data-dev-content-key-template')?.includes('[]') ||
    !!element.getAttribute('data-dev-background-image-key')?.includes('[]')
  );
}

export function hasCollectionDeleteContext(element: HTMLElement): boolean {
  return (
    !!element.closest('[data-dev-content-list]') ||
    !!element.getAttribute('data-dev-content-key-template')?.includes('[]') ||
    hasOwnCollectionMediaBinding(element) ||
    (element.tagName.toLowerCase() === 'video' && !!element.closest('[data-dev-map]'))
  );
}

/** Classify how an element should be deleted, or null when deletion is not supported.
 *  Order matters: content-item and conformable-item checks (ancestor-based) run before
 *  the tag-based container/static-leaf checks so a leaf tag inside a content list is
 *  routed to its collection-aware strategy instead of the generic leaf path. */
export function classifyDeleteStrategy(element: HTMLElement): DeleteStrategy | null {
  if (isCommerceManagedContent(element)) return null;
  const mapRoot: HTMLElement | null = element.closest("[data-dev-map]");
  const contentListEl: HTMLElement | null = element.closest("[data-dev-content-list]");
  const indexedItem: HTMLElement | null = element.closest("[data-dev-content-list-index]");
  const enclosingMap: HTMLElement | null = mapRoot?.parentElement?.closest("[data-dev-map]") ?? null;
  const ownsContentItem: boolean = !mapRoot || mapRoot === contentListEl ||
    (indexedItem === mapRoot && !!contentListEl?.contains(mapRoot) && !contentListEl?.contains(enclosingMap));
  const isCollectionImageRoot: boolean = element.tagName.toLowerCase() === "img"
    && !!contentListEl && (contentListEl === element || (indexedItem === element && ownsContentItem));
  const media: ReturnType<typeof detectImage> = detectImage(element);
  if (!isCollectionImageRoot && (hasOwnCollectionMediaBinding(element)
    || (contentListEl && (ownsContentItem || borrowsContentImageIdentity(element))
      && (contentListEl !== element || element.hasAttribute("data-dev-background-image-key"))))) {
    if (element.tagName.toLowerCase() === "picture") return null;
    // detectImage can also discover a sibling/child image. Only an actual
    // selection of this element's media should take the field deletion path.
    if (media.isImage && media.imageElement === element) {
      if (media.type === "img" && (
        element.getAttribute("srcset")?.trim()
        || Array.from(element.closest("picture")?.querySelectorAll("source[srcset]") ?? [])
          .some((source: Element): boolean => !!source.getAttribute("srcset")?.trim())
      )) return null;
      const content: ReturnType<typeof resolveOwnContentKey> = media.type === "background"
        ? resolveBackgroundImageKey(element) : media.type === "img" ? resolveOwnContentKey(element) : null;
      // Computed CSS resolves relative URLs. Keep the original scalar for the
      // server's expectedCurrent comparison, just as <img> uses its raw src.
      const source: string | null = media.type === "background"
        ? element.getAttribute("data-dev-background-image-value") : getOriginalMediaSlotImageSource(element);
      return content && source
        ? { type: "content-image", contentKey: content.key, expectedCurrent: source }
        : null;
    }
  }
  if (borrowsContentImageIdentity(element) || mapRoot?.hasAttribute("data-dev-map-fragment")) return { type: "agent-fallback" };
  const hasOwnContentKey: boolean = !!element.getAttribute("data-dev-content-key-template");
  if (contentListEl && ownsContentItem && (!hasOwnContentKey || (contentListEl === element && element.tagName.toLowerCase() === "img"))) {
    const collectionKey: string | null = contentListEl?.getAttribute("data-dev-content-list") ?? null;
    // Only trust itemId if it's on the content-list element itself (not a parent level)
    const itemIdEl: HTMLElement | null = element.closest("[data-dev-item-id]");
    const itemId: string | null =
      itemIdEl && itemIdEl === contentListEl ? itemIdEl.getAttribute("data-dev-item-id") : null;
    const indexEl: HTMLElement | null = element.closest("[data-dev-content-list-index]");
    const indexAttr: string | null = indexEl && contentListEl.contains(indexEl)
      ? indexEl.getAttribute("data-dev-content-list-index") : null;
    const itemIndex: number | null = indexAttr !== null ? parseInt(indexAttr, 10) : null;
    if (collectionKey && (itemId || itemIndex !== null)) {
      const resolvedKey: string | null = resolveCollectionKey(element, collectionKey);
      return resolvedKey ? { type: "content-item", collectionKey: resolvedKey, itemId, itemIndex } : null;
    }
    // Missing identity must not fall through to an AST/agent deletion or borrow
    // the index of an outer card when the inner collection is derived.
    return null;
  }

  const conformableEl: HTMLElement | null = element.closest("[data-dev-conformable-array]");
  if (conformableEl && (!mapRoot || mapRoot === conformableEl)) {
    const arrayName: string = conformableEl.getAttribute("data-dev-conformable-array") ?? "";
    const page: string = conformableEl.getAttribute("data-dev-conformable-page") ?? "";
    const conformId: string | null = conformableEl.getAttribute("data-dev-conformable-id") ?? null;
    const indexStr: string | null = conformableEl.getAttribute("data-dev-map-index") ?? conformableEl.getAttribute("data-dev-content-list-index");
    const itemIndex: number = indexStr !== null && indexStr.trim() !== "" ? Number(indexStr) : NaN;
    if (arrayName && page && Number.isSafeInteger(itemIndex) && itemIndex >= 0) {
      return { type: "conformable-item", page, arrayName, conformId, itemIndex };
    }
  }

  const contentFileImage: DeleteStrategy | null = classifyContentFileImage(element);
  if (contentFileImage) return contentFileImage;

  const tag: string = element.tagName.toLowerCase();
  if (CONTAINER_TAGS.has(tag) && element.getAttribute("data-dev-id") && !mapRoot && !conformableEl && !isLoopRenderedElement(element)) {
    return { type: "container" };
  }

  if (
    LEAF_TAGS.has(tag) &&
    element.getAttribute("data-dev-file") &&
    !mapRoot && !conformableEl && !isLoopRenderedElement(element) &&
    !element.getAttribute("data-dev-dynamic") &&
    !element.getAttribute("data-dev-content-key-template")
  ) {
    return { type: "static-leaf" };
  }

  if (element.getAttribute("data-dev-file")) {
    return { type: "agent-fallback" };
  }

  return null;
}

/** Build and emit the DELETE_ELEMENT bus message; with `contentFileImage` it also carries the image URL,
 *  alt text and markdown source reference. Shared by the hover-bar trash action and the
 *  "cleared all text → delete" path so both send container/leaf/agent-fallback deletions the same way. */
export function sendElementDelete(
  element: HTMLElement,
  opts?: { forceContainer?: boolean; skipAst?: boolean; contentFileImage?: BusContentFileImage; loopItem?: GalleryItemIdentity },
): void {
  const devContext = extractDevContext(element);
  const preciseSelector: string = generatePreciseSelector(element);
  const elRect: DOMRect = element.getBoundingClientRect();
  const elementInfo: BusElementInfo = {
    tagName: element.tagName.toLowerCase(),
    className: getElementClassName(element),
    id: element.id,
    dataId: devContext?.devId || "",
    textContent: "",
    computedStyles: {},
    rect: { top: elRect.top, left: elRect.left, width: elRect.width, height: elRect.height },
    selector: preciseSelector,
    preciseSelector,
    devContext,
  };
  send({
    type: "DELETE_ELEMENT",
    data: {
      selector: preciseSelector,
      preciseSelector,
      devContext,
      elementInfo,
      isVideo: element.tagName.toLowerCase() === "video",
      imageUrl: element.tagName.toLowerCase() === "img" ? (element as HTMLImageElement).currentSrc || (element as HTMLImageElement).src : null,
      alt: opts?.contentFileImage?.alt ?? element.getAttribute("alt") ?? undefined,
      ...(opts?.contentFileImage ? { contentFileImage: opts.contentFileImage } : {}),
      ...(opts?.loopItem ? { loopItem: opts.loopItem } : {}),
      ...(opts?.forceContainer ? { forceContainer: true } : {}),
      ...(opts?.skipAst ? { skipAst: true } : {}),
    },
  });
}

function galleryItemIdentity(element: HTMLElement, strategy: DeleteStrategy): GalleryItemIdentity | undefined {
  if (borrowsContentImageIdentity(element) || element.closest("[data-dev-map-fragment]")) return undefined;
  const mapRoot: HTMLElement | null = element.closest("[data-dev-map]");
  const arrayName: string | null = mapRoot?.getAttribute("data-dev-map-array") ??
    (strategy.type === "conformable-item" ? strategy.arrayName : null);
  const indexAttr: string | null = mapRoot?.getAttribute("data-dev-map-index") ?? null;
  const itemIndex: number = indexAttr !== null && indexAttr.trim() !== "" ? Number(indexAttr) :
    strategy.type === "conformable-item" ? strategy.itemIndex : NaN;
  const imageSrc: string | null = element.tagName.toLowerCase() === "img" ? getOriginalMediaSlotImageSource(element) : null;
  return arrayName && imageSrc && Number.isSafeInteger(itemIndex) && itemIndex >= 0
    ? { arrayName, itemIndex, imageSrc } : undefined;
}

export function wouldSendUnidentifiedGalleryImage(element: HTMLElement, strategy: DeleteStrategy | null): boolean {
  return element.tagName.toLowerCase() === "img" &&
    (strategy?.type === "agent-fallback" || strategy?.type === "conformable-item") &&
    !galleryItemIdentity(element, strategy);
}

/** Dispatch a classified deletion to the correct bus message. Shared by the hover-bar trash action and the
 *  "cleared all text → delete" path so a content-backed item routes to DELETE_CONTENT_ITEM (removing the
 *  single content record) rather than DELETE_ELEMENT deleting the shared JSX template. A content-file image
 *  computes its occurrence number and same-address count here, in the browser, before it is sent.
 *  Generic AST/agent deletion inside content lists is refused. A toolbar can defer direct
 *  media deletion to retain its captured selection payload; callers display refusals. */
export function dispatchElementDelete(
  element: HTMLElement,
  strategy: DeleteStrategy | null,
  { deferDirectDelete = false }: DeleteDispatchOptions = {},
): DeleteDispatchResult {
  if (!strategy) {
    return deferDirectDelete && !hasCollectionDeleteContext(element)
      ? DELETE_DISPATCH_RESULT.Deferred : DELETE_DISPATCH_RESULT.Refused;
  }
  // Only the media toolbar can confirm a field deletion. Clearing text on an
  // element with a background image must not become a generic AST deletion.
  if (strategy.type === "content-image") {
    return deferDirectDelete ? DELETE_DISPATCH_RESULT.Deferred : DELETE_DISPATCH_RESULT.Refused;
  }
  if (strategy.type === "content-item") {
    send({
      type: "DELETE_CONTENT_ITEM",
      data: { collectionKey: strategy.collectionKey, itemId: strategy.itemId, itemIndex: strategy.itemIndex },
    });
    return DELETE_DISPATCH_RESULT.Dispatched;
  }
  if (strategy.type === "content-file-image") {
    const { fileName, src, alt }: Omit<BusContentFileImage, "ordinal" | "sameSrcCount"> = strategy;
    const sameSrc: HTMLElement[] = sameSrcImages(element, src);
    sendElementDelete(element, { contentFileImage: { fileName, src, alt, ordinal: sameSrc.indexOf(element), sameSrcCount: sameSrc.length } });
    return DELETE_DISPATCH_RESULT.Dispatched;
  }
  const loopItem: GalleryItemIdentity | undefined = galleryItemIdentity(element, strategy);
  if ((hasCollectionDeleteContext(element) && !loopItem) || wouldSendUnidentifiedGalleryImage(element, strategy)) {
    return DELETE_DISPATCH_RESULT.Refused;
  }
  if (deferDirectDelete && (strategy.type === "static-leaf" || strategy.type === "container")) {
    return DELETE_DISPATCH_RESULT.Deferred;
  }
  const skipAst: boolean = strategy.type === "conformable-item" || strategy.type === "agent-fallback";
  sendElementDelete(element, { ...(loopItem ? { loopItem } : {}), forceContainer: strategy.type === "container", ...(skipAst ? { skipAst: true } : {}) });
  return DELETE_DISPATCH_RESULT.Dispatched;
}
