import type { HoveredElement } from '../hooks/useImageHoverDetection';
import { t } from './translations';

function capitalizeTag(tag: string): string {
  if (tag.length === 0) return tag;
  return tag.charAt(0).toUpperCase() + tag.slice(1).toLowerCase();
}

/**
 * Short friendly name for the Edit Mode hover pill — type hint, not content preview.
 * Every customer-facing label resolves through `t()` so the parent-supplied
 * DEVTOOLS_TRANSLATIONS map can localize it.
 */
export function getHoverElementLabel(anchor: HoveredElement): string {
  if (anchor.type === 'image') {
    return anchor.isVideo
      ? t('devtools_hover_label_video', 'Video')
      : t('devtools_hover_label_image', 'Image');
  }
  if (anchor.type === 'container') {
    return t('devtools_hover_label_section', 'Section');
  }

  const tag: string = anchor.element.tagName.toLowerCase();
  switch (tag) {
    case 'h1':
      return t('devtools_hover_label_heading_1', 'Heading 1');
    case 'h2':
      return t('devtools_hover_label_heading_2', 'Heading 2');
    case 'h3':
      return t('devtools_hover_label_heading_3', 'Heading 3');
    case 'h4':
      return t('devtools_hover_label_heading_4', 'Heading 4');
    case 'h5':
      return t('devtools_hover_label_heading_5', 'Heading 5');
    case 'h6':
      return t('devtools_hover_label_heading_6', 'Heading 6');
    case 'p':
      return t('devtools_hover_label_paragraph', 'Paragraph');
    case 'span':
      return t('devtools_hover_label_text', 'Text');
    case 'a':
      return t('devtools_hover_label_link', 'Link');
    case 'button':
      return t('devtools_hover_label_button', 'Button');
    case 'li':
      return t('devtools_hover_label_list_item', 'List item');
    case 'ul':
    case 'ol':
      return t('devtools_hover_label_list', 'List');
    case 'blockquote':
      return t('devtools_hover_label_quote', 'Quote');
    case 'label':
      return t('devtools_hover_label_label', 'Label');
    default:
      // Unknown HTML tags stay as capitalized tag names — identifiers, not copy.
      return capitalizeTag(tag);
  }
}
