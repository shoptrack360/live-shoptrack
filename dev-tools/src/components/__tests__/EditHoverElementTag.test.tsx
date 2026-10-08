import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { EditHoverElementTag } from '../EditHoverElementTag';
import {
  EDIT_HOVER_TAG_OFFSET_X_PX,
  EDIT_HOVER_TAG_OFFSET_Y_PX,
  EDIT_HOVER_TAG_VIEWPORT_MARGIN_PX,
} from '../../utils/edit-hover-element-tag-placement';

describe('EditHoverElementTag', () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('renders the label in a purple tag with the stable test id', () => {
    render(createElement(EditHoverElementTag, { x: 40, y: 80, label: 'Heading 1' }));
    const tag = screen.getByTestId('edit-hover-element-tag') as HTMLElement;
    expect(tag.textContent).toBe('Heading 1');
    expect(tag.getAttribute('data-airo-dev-tools')).not.toBeNull();
    expect(tag.getAttribute('aria-hidden')).toBe('true');
    expect(tag.getAttribute('role')).toBeNull();
    expect(tag.style.background).toBe('rgb(109, 40, 217)');
    expect(tag.style.pointerEvents).toBe('none');
    expect(tag.style.zIndex).toBe('10000');
    expect(tag.style.borderRadius).toBe('6px');
  });

  it('returns null when the label is empty', () => {
    const { container } = render(createElement(EditHoverElementTag, { x: 10, y: 10, label: '' }));
    expect(screen.queryByTestId('edit-hover-element-tag')).toBeNull();
    expect(container.innerHTML).toBe('');
  });

  describe('edge placement with a measured tag size', () => {
    const TAG_W = 90;
    const TAG_H = 22;

    beforeEach(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        width: TAG_W,
        height: TAG_H,
        top: 0,
        left: 0,
        right: TAG_W,
        bottom: TAG_H,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect);
    });

    it('keeps the full tag on screen when the pointer is at the bottom-right corner', () => {
      render(createElement(EditHoverElementTag, { x: 990, y: 790, label: 'Heading 1' }));
      const tag = screen.getByTestId('edit-hover-element-tag') as HTMLElement;
      const left = Number.parseFloat(tag.style.left);
      const top = Number.parseFloat(tag.style.top);

      expect(left + TAG_W).toBeLessThanOrEqual(1000 - EDIT_HOVER_TAG_VIEWPORT_MARGIN_PX);
      expect(top + TAG_H).toBeLessThanOrEqual(800 - EDIT_HOVER_TAG_VIEWPORT_MARGIN_PX);
      expect(left).toBe(990 - EDIT_HOVER_TAG_OFFSET_X_PX - TAG_W);
      expect(top).toBe(790 - EDIT_HOVER_TAG_OFFSET_Y_PX - TAG_H);
    });

    it('uses the preferred below-right offset when there is room', () => {
      render(createElement(EditHoverElementTag, { x: 40, y: 80, label: 'Heading 1' }));
      const tag = screen.getByTestId('edit-hover-element-tag') as HTMLElement;
      expect(tag.style.left).toBe(`${40 + EDIT_HOVER_TAG_OFFSET_X_PX}px`);
      expect(tag.style.top).toBe(`${80 + EDIT_HOVER_TAG_OFFSET_Y_PX}px`);
    });
  });
});
