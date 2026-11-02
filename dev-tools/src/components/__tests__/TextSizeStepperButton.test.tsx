/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { createElement, useState } from 'react';
import TextSizeStepperButton from '../TextSizeStepperButton';

function Controlled({ selectedElement }: { selectedElement: HTMLElement | null }) {
  const [isOpen, setIsOpen] = useState(false);
  return createElement(TextSizeStepperButton, { selectedElement, isOpen, onOpenChange: setIsOpen });
}

vi.mock('../../utils/postMessage', () => ({
  safePostMessage: vi.fn(),
}));

vi.mock('../../utils/elementStyleListeners', () => ({
  StyleMessageEventType: {
    UPDATED: 'STYLE_UPDATED',
    EDIT_FAILED: 'STYLE_EDIT_FAILED',
  },
  addStyleEditListener: vi.fn(() => 'mock-commit-id'),
}));

vi.mock('../../utils/element-helpers', () => ({
  extractDevContext: vi.fn(() => ({ devId: 'test-id', fileName: 'test.tsx', lineNumber: 1, componentName: 'Test' })),
  generatePreciseSelector: vi.fn(() => 'div > p'),
  getElementClassName: vi.fn((el: HTMLElement) => el.className),
}));

vi.mock('../../utils/translations', () => ({
  t: vi.fn((_: string, fallback: string) => fallback),
}));

import { safePostMessage } from '../../utils/postMessage';
import { StyleMessageEventType } from '../../utils/elementStyleListeners';

function makeParagraph(className = ''): HTMLElement {
  const paragraph = document.createElement('p');
  paragraph.className = className;
  paragraph.getBoundingClientRect = vi.fn(() => ({ top: 0, left: 0, width: 100, height: 20, right: 100, bottom: 20 } as DOMRect));
  document.body.appendChild(paragraph);
  return paragraph;
}

const trackCalls = () =>
  vi.mocked(safePostMessage).mock.calls.filter(
    ([, msg]) => (msg as { type?: string })?.type === 'TRACK_EVENT',
  );

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.body.innerHTML = '';
  // getPropertyValue must be present: dom-accessibility-api's getByRole calls it internally too.
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    () => ({
      fontSize: '16px',
      getPropertyValue: (prop: string) => (prop === 'font-size' ? '16px' : ''),
    } as unknown as CSSStyleDeclaration),
  );
});

describe('TextSizeStepperButton', () => {
  describe('popover interactions', () => {
    it('keeps the portaled menu open through a pointer press and applies the size change', () => {
      const paragraph: HTMLElement = makeParagraph('text-base');
      const view: ReturnType<typeof render> = render(createElement(Controlled, { selectedElement: paragraph }));
      fireEvent.click(screen.getByRole('button', { name: 'Text size' }));
      const increase: HTMLElement = screen.getByRole('button', { name: 'Increase text size' });
      expect(view.container.contains(increase)).toBe(false);

      fireEvent.mouseDown(increase);
      expect(screen.getByRole('button', { name: 'Increase text size' })).toBe(increase);
      fireEvent.click(increase);

      expect(screen.getByRole('button', { name: 'Increase text size' })).toBe(increase);
      expect(paragraph.classList.contains('text-lg')).toBe(true);
      expect(paragraph.classList.contains('text-base')).toBe(false);
      expect(safePostMessage).toHaveBeenCalledWith(window.parent, expect.objectContaining({
        type: StyleMessageEventType.UPDATED,
        data: expect.objectContaining({ property: 'fontSize', value: 'text-lg' }),
      }));
    });

    it('closes the menu on a pointer press outside the control', () => {
      const paragraph: HTMLElement = makeParagraph('text-base');
      render(createElement(Controlled, { selectedElement: paragraph }));
      fireEvent.click(screen.getByRole('button', { name: 'Text size' }));
      expect(screen.getByRole('button', { name: 'Increase text size' })).toBeTruthy();

      fireEvent.mouseDown(paragraph);

      expect(screen.queryByRole('button', { name: 'Increase text size' })).toBeNull();
      expect(paragraph.className).toBe('text-base');
    });
  });

  describe('tracking', () => {
    it('fires devtools.toolbar.text_size_up click on increment', () => {
      const paragraph = makeParagraph('text-base');
      render(createElement(Controlled, { selectedElement: paragraph }));
      fireEvent.click(screen.getByRole('button', { name: 'Text size' }));
      fireEvent.click(screen.getByRole('button', { name: 'Increase text size' }));
      expect(trackCalls()).toEqual([
        [window.parent, { type: 'TRACK_EVENT', kind: 'click', eid: 'devtools.toolbar.text_size_up', properties: undefined }],
      ]);
    });

    it('fires devtools.toolbar.text_size_down click on decrement', () => {
      const paragraph = makeParagraph('text-base');
      render(createElement(Controlled, { selectedElement: paragraph }));
      fireEvent.click(screen.getByRole('button', { name: 'Text size' }));
      fireEvent.click(screen.getByRole('button', { name: 'Decrease text size' }));
      expect(trackCalls()).toEqual([
        [window.parent, { type: 'TRACK_EVENT', kind: 'click', eid: 'devtools.toolbar.text_size_down', properties: undefined }],
      ]);
    });
  });

  describe('postMessage', () => {
    it('sends the pre-mutation className in elementInfo, not the post-mutation value', () => {
      const paragraph = makeParagraph('text-lg');
      render(createElement(Controlled, { selectedElement: paragraph }));
      fireEvent.click(screen.getByRole('button', { name: 'Text size' }));
      fireEvent.click(screen.getByRole('button', { name: 'Decrease text size' }));
      expect(safePostMessage).toHaveBeenCalledWith(
        window.parent,
        expect.objectContaining({
          type: StyleMessageEventType.UPDATED,
          data: expect.objectContaining({
            elementInfo: expect.objectContaining({ className: 'text-lg' }),
          }),
        }),
      );
    });
  });
});
