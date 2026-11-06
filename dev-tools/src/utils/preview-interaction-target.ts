import {
  FORM_TAGS,
  hasManagedDocMarkup,
  isClickable,
  isDevToolsElement,
  isInsideNavSurface,
  isManagedPath,
} from './element-detection';
import { generatePreciseSelector } from './element-helpers';
import {
  resolveHoverableAnchorAtPoint,
  type HoveredElement,
} from '../hooks/useImageHoverDetection';
import { isCommerceManagedContent } from './commerce-managed-content';
import { findEditableContainer } from './text-editing-helpers';

export type PreviewInteractionKind =
  | { action: 'ignore' }
  | { action: 'affordance' }
  | {
      action: 'enter-edit';
      selector: string;
      elementKind: 'text' | 'image' | 'content' | 'container';
    };

const TYPOGRAPHIC_INLINE_TAGS = new Set(['span', 'strong', 'em', 'b', 'i', 'code']);

function isTypographicInline(element: HTMLElement): boolean {
  return TYPOGRAPHIC_INLINE_TAGS.has(element.tagName.toLowerCase());
}

function isFormElement(element: HTMLElement): boolean {
  const tag: string = element.tagName.toLowerCase();
  if (FORM_TAGS.has(tag)) return true;
  return element.closest('input, textarea, select, label') !== null;
}

function resolveMarkedTextBlockAncestor(target: HTMLElement): HTMLElement | null {
  let ancestor: HTMLElement | null = target.parentElement;
  while (ancestor && ancestor !== document.body) {
    if (
      ancestor.getAttribute('data-dev-editable') === 'text' &&
      ancestor.hasAttribute('data-dev-file')
    ) {
      return ancestor;
    }
    ancestor = ancestor.parentElement;
  }
  return null;
}

function resolveEditableContainer(
  target: HTMLElement,
  cmsInlineEditEnabled: boolean,
): HTMLElement | null {
  const fromTarget: HTMLElement | null = findEditableContainer(target, cmsInlineEditEnabled);
  if (fromTarget) return fromTarget;

  if (!isTypographicInline(target)) return null;

  let ancestor: HTMLElement | null = target.parentElement;
  while (ancestor) {
    const fromAncestor: HTMLElement | null = findEditableContainer(ancestor, cmsInlineEditEnabled);
    if (fromAncestor) return fromAncestor;
    if (!isTypographicInline(ancestor)) break;
    ancestor = ancestor.parentElement;
  }

  // The source-mapper marker alone does not make a block editable: the client's own
  // acceptance (findEditableContainer) decides, so a marked block inside a read-only
  // wrapper neither shows the hint nor enters edit from one of its inlines.
  const marked: HTMLElement | null = resolveMarkedTextBlockAncestor(target);
  return marked ? findEditableContainer(marked, cmsInlineEditEnabled) : null;
}

export function resolvePreviewInteractionTarget(
  target: HTMLElement,
  clientX: number,
  clientY: number,
  options: { forDoubleClick: boolean; cmsInlineEditEnabled: boolean },
): PreviewInteractionKind {
  const { forDoubleClick, cmsInlineEditEnabled } = options;

  if (isCommerceManagedContent(target)) {
    return { action: 'ignore' };
  }

  if (isManagedPath() && hasManagedDocMarkup()) {
    return { action: 'ignore' };
  }

  if (
    isClickable(target) ||
    isInsideNavSurface(target) ||
    isFormElement(target) ||
    isDevToolsElement(target)
  ) {
    return { action: 'ignore' };
  }

  const editableContainer: HTMLElement | null = resolveEditableContainer(target, cmsInlineEditEnabled);

  // A formatting inline (strong/em/b/i/code/span) inside editable text resolves to its
  // enclosing editable block for both gestures: the single click promises "Double click
  // to edit" below, so the double-click must enter edit on that block rather than hand
  // the gesture to the browser's word selection.
  if (!forDoubleClick && editableContainer) {
    return { action: 'affordance' };
  }

  const hoverable: HoveredElement | null = resolveHoverableAnchorAtPoint(target, clientX, clientY);

  if (!forDoubleClick && hoverable) {
    return { action: 'affordance' };
  }

  if (forDoubleClick) {
    if (editableContainer) {
      return {
        action: 'enter-edit',
        selector: generatePreciseSelector(editableContainer),
        elementKind: 'text',
      };
    }

    if (hoverable?.type === 'image') {
      return {
        action: 'enter-edit',
        selector: generatePreciseSelector(hoverable.element),
        elementKind: 'image',
      };
    }

    if (hoverable?.type === 'content') {
      return {
        action: 'enter-edit',
        selector: generatePreciseSelector(hoverable.element),
        elementKind: 'content',
      };
    }

    if (hoverable?.type === 'container') {
      return {
        action: 'enter-edit',
        selector: generatePreciseSelector(hoverable.element),
        elementKind: 'container',
      };
    }
  }

  return { action: 'ignore' };
}
