/**
 * @vitest-environment jsdom
 *
 * Locks DevelopmentMode's EDIT_MODE_ENABLED → container-select wiring.
 * The per-project image releases independently of the builder, so an older
 * builder that omits `containerSelectEnabled` must resolve to off (`=== true`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';

import type { HoveredElement } from '../../hooks/useImageHoverDetection';

const openToolbarFor = vi.fn();

let hoverBarProps: {
  onSelectParent?: (container: HTMLElement) => void;
  cmsInlineEditEnabled?: boolean;
} | null = null;

let hoveredElement: HoveredElement;
let pointerPosition: { x: number; y: number } | null = { x: 40, y: 80 };
let toolbarMode = false;

vi.mock('../../utils/postMessage', () => ({
  isOriginAllowed: vi.fn(() => true),
  safePostMessage: vi.fn(),
}));

vi.mock('../../utils/eventBus', () => ({
  send: vi.fn(),
  trackEventBus: {
    impression: vi.fn(),
    click: vi.fn(),
  },
}));

vi.mock('../../hooks/useEditMode', () => ({
  useEditMode: () => ({
    hoveredElement,
    toolbarMode,
    setToolbarMode: vi.fn(),
    handleBarMouseEnter: vi.fn(),
    handleBarMouseLeave: vi.fn(),
    startEditing: vi.fn(),
    openToolbarFor,
    saveStatus: 'idle' as const,
    pointerPosition,
  }),
}));

vi.mock('../../hooks/useComplianceFieldEditor', () => ({
  useComplianceFieldEditor: vi.fn(),
}));

vi.mock('../../hooks/usePendingEditTarget', () => ({
  usePendingEditTarget: vi.fn(),
}));

vi.mock('../../hooks/usePreviewEditInteraction', () => ({
  usePreviewEditInteraction: () => ({ affordance: null }),
}));

vi.mock('../ElementHoverBar', () => ({
  default: function ElementHoverBarStub(props: {
    onSelectParent?: (container: HTMLElement) => void;
    cmsInlineEditEnabled?: boolean;
  }): ReactElement {
    hoverBarProps = props;
    return createElement('div', { 'data-testid': 'element-hover-bar-stub' });
  },
}));

vi.mock('../AnnotationMode', () => ({
  default: function AnnotationModeStub(): null {
    return null;
  },
}));

vi.mock('../CarouselSlotEditNav', () => ({
  default: function CarouselSlotEditNavStub(): null {
    return null;
  },
}));

vi.mock('../PreviewEditAffordance', () => ({
  PreviewEditAffordance: function PreviewEditAffordanceStub(): null {
    return null;
  },
}));

vi.mock('../../utils/carousel-slot-panel-sync', () => ({
  bindCarouselSlotPanelSync: () => () => {},
}));

vi.mock('../../utils/edit-mode-timer-pause', () => ({
  pauseEditModeTimers: vi.fn(),
  resumeEditModeTimers: vi.fn(),
  advancePausedCarouselTimers: vi.fn(),
  getPausedCarouselTimerCount: () => 0,
}));

vi.mock('../../utils/carousel-slot-edit', () => ({
  setCarouselSlotEdit: vi.fn(),
  setCarouselToolbarPause: vi.fn(),
}));

import DevelopmentMode from '../DevelopmentMode';
import {
  isContainerSelectEnabled,
  setContainerSelectEnabled,
} from '../../utils/container-selection';

function dispatchEditModeEnabled(
  payload: Record<string, unknown> = {},
): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'EDIT_MODE_ENABLED', ...payload },
        origin: 'https://builder.example.com',
      }),
    );
  });
}

function dispatchBuilderMessage(type: string, payload: Record<string, unknown> = {}): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type, ...payload },
        origin: 'https://builder.example.com',
      }),
    );
  });
}

describe('DevelopmentMode EDIT_MODE_ENABLED containerSelectEnabled wiring', () => {
  beforeEach(() => {
    cleanup();
    document.body.innerHTML = '';
    hoverBarProps = null;
    openToolbarFor.mockReset();
    setContainerSelectEnabled(false);
    toolbarMode = false;
    pointerPosition = { x: 40, y: 80 };

    const heading: HTMLElement = document.createElement('h1');
    heading.textContent = 'Hello';
    document.body.appendChild(heading);
    hoveredElement = { type: 'content', element: heading };

    vi.stubGlobal(
      'IntersectionObserver',
      class IntersectionObserver {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  afterEach(() => {
    cleanup();
    setContainerSelectEnabled(false);
    delete window.__airoEditModeActive;
    delete document.documentElement.dataset.airoEditMode;
  });

  it('keeps container select off when the field is absent — older-builder skew contract', async () => {
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({});

    await waitFor(() => {
      expect(screen.getByTestId('element-hover-bar-stub')).toBeTruthy();
    });
    expect(isContainerSelectEnabled()).toBe(false);
    expect(hoverBarProps?.onSelectParent).toBeUndefined();
  });

  it('keeps container select off when the field is explicitly false', async () => {
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({ containerSelectEnabled: false });

    await waitFor(() => {
      expect(screen.getByTestId('element-hover-bar-stub')).toBeTruthy();
    });
    expect(isContainerSelectEnabled()).toBe(false);
    expect(hoverBarProps?.onSelectParent).toBeUndefined();
  });

  it('rejects truthy non-boolean values so only === true turns the flag on', async () => {
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({ containerSelectEnabled: 'true' });

    await waitFor(() => {
      expect(screen.getByTestId('element-hover-bar-stub')).toBeTruthy();
    });
    expect(isContainerSelectEnabled()).toBe(false);
    expect(hoverBarProps?.onSelectParent).toBeUndefined();
  });

  it('turns container select on when the field is true and wires onSelectParent', async () => {
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({ containerSelectEnabled: true });

    await waitFor(() => {
      expect(isContainerSelectEnabled()).toBe(true);
    });
    expect(hoverBarProps?.onSelectParent).toEqual(expect.any(Function));

    const section: HTMLElement = document.createElement('section');
    act(() => {
      hoverBarProps?.onSelectParent?.(section);
    });
    expect(openToolbarFor).toHaveBeenCalledTimes(1);
    expect(openToolbarFor).toHaveBeenCalledWith({
      type: 'container',
      element: section,
    });
  });

  it('keeps container select off in Preview until the builder sends the Preview message — older-builder skew contract', async () => {
    render(createElement(DevelopmentMode));

    await waitFor(() => {
      expect(isContainerSelectEnabled()).toBe(false);
    });
  });

  it('follows PREVIEW_CONTAINER_SELECT_ENABLED and _DISABLED while not in Edit mode', async () => {
    render(createElement(DevelopmentMode));

    dispatchBuilderMessage('PREVIEW_CONTAINER_SELECT_ENABLED');
    await waitFor(() => {
      expect(isContainerSelectEnabled()).toBe(true);
    });

    dispatchBuilderMessage('PREVIEW_CONTAINER_SELECT_DISABLED');
    await waitFor(() => {
      expect(isContainerSelectEnabled()).toBe(false);
    });
  });

  it('lets the EDIT_MODE_ENABLED value win in Edit mode and restores the Preview value after EDIT_MODE_DISABLED', async () => {
    render(createElement(DevelopmentMode));

    dispatchBuilderMessage('PREVIEW_CONTAINER_SELECT_ENABLED');
    await waitFor(() => {
      expect(isContainerSelectEnabled()).toBe(true);
    });

    dispatchEditModeEnabled({ containerSelectEnabled: false });
    await waitFor(() => {
      expect(screen.getByTestId('element-hover-bar-stub')).toBeTruthy();
    });
    expect(isContainerSelectEnabled()).toBe(false);

    dispatchBuilderMessage('EDIT_MODE_DISABLED');
    await waitFor(() => {
      expect(isContainerSelectEnabled()).toBe(true);
    });
  });

  it('forwards cmsInlineEditEnabled from EDIT_MODE_ENABLED to the hover bar', async () => {
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({ cmsInlineEditEnabled: true });
    await waitFor(() => {
      expect(hoverBarProps?.cmsInlineEditEnabled).toBe(true);
    });

    dispatchEditModeEnabled({ cmsInlineEditEnabled: false });
    await waitFor(() => {
      expect(hoverBarProps?.cmsInlineEditEnabled).toBe(false);
    });
  });

  it('shows the hover element tag while edit mode is on and the toolbar is closed', async () => {
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({ containerSelectEnabled: true });

    await waitFor(() => {
      expect(screen.getByTestId('edit-hover-element-tag')).toBeTruthy();
    });
    expect(screen.getByTestId('edit-hover-element-tag').textContent).toBe(
      'Heading 1',
    );
  });

  it('hides the hover element tag while the toolbar is open', async () => {
    toolbarMode = true;
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({ containerSelectEnabled: true });

    await waitFor(() => {
      expect(screen.getByTestId('element-hover-bar-stub')).toBeTruthy();
    });
    expect(screen.queryByTestId('edit-hover-element-tag')).toBeNull();
  });

  it('never shows the hover element tag while container select is off, so the flag-off session is unchanged', async () => {
    render(createElement(DevelopmentMode));

    dispatchEditModeEnabled({});

    await waitFor(() => {
      expect(screen.getByTestId('element-hover-bar-stub')).toBeTruthy();
    });
    expect(screen.queryByTestId('edit-hover-element-tag')).toBeNull();
  });
});

function dispatchThemeMessage(
  type: string,
  extra: Record<string, unknown> = {},
): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type, ...extra },
        origin: 'https://builder.example.com',
      }),
    );
  });
}

describe('DevelopmentMode theme preview message wiring', () => {
  beforeEach(() => {
    cleanup();
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-airo-theme-preview-prior');
    document.documentElement.style.cssText = '';
    hoverBarProps = null;
    toolbarMode = false;
    pointerPosition = { x: 40, y: 80 };

    const heading: HTMLElement = document.createElement('h1');
    heading.textContent = 'Hello';
    document.body.appendChild(heading);
    hoveredElement = { type: 'content', element: heading };

    vi.stubGlobal(
      'IntersectionObserver',
      class IntersectionObserver {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute('data-airo-theme-preview-prior');
    document.documentElement.style.cssText = '';
    localStorage.clear();
  });

  it.each([
    { clearType: 'CLEAR_THEME_PREVIEW' },
    { clearType: 'REVERT_THEME' },
  ])('applies a preview and clears it with $clearType', async ({ clearType }: { clearType: string }) => {
    render(createElement(DevelopmentMode));

    dispatchThemeMessage('PREVIEW_THEME', {
      palette: { primary: '#3366cc' },
    });

    await waitFor(() => {
      expect(
        document.documentElement.style.getPropertyValue('--primary'),
      ).not.toBe('');
    });

    dispatchThemeMessage(clearType);

    await waitFor(() => {
      expect(
        document.documentElement.style.getPropertyValue('--primary'),
      ).toBe('');
    });
  });
});

describe('DevelopmentMode font preview message wiring', () => {
  const FONT_PREVIEW: Record<string, unknown> = {
    headerFont: { name: 'Playfair Display', weights: ['400', '700'] },
    bodyFont: { name: 'Lato', weights: ['400'] },
  };

  beforeEach(() => {
    cleanup();
    document.body.innerHTML = '';
    document.documentElement.style.cssText = '';
    document.getElementById('airo-preview-font-link')?.remove();
    hoverBarProps = null;
    toolbarMode = false;
    pointerPosition = { x: 40, y: 80 };

    const heading: HTMLElement = document.createElement('h1');
    heading.textContent = 'Hello';
    document.body.appendChild(heading);
    hoveredElement = { type: 'content', element: heading };

    vi.stubGlobal(
      'IntersectionObserver',
      class IntersectionObserver {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  afterEach(() => {
    cleanup();
    document.documentElement.style.cssText = '';
    document.getElementById('airo-preview-font-link')?.remove();
    localStorage.clear();
  });

  it.each([
    { clearType: 'CLEAR_FONT_PREVIEW' },
    { clearType: 'REVERT_FONT' },
  ])('applies a font preview and clears it with $clearType', async ({ clearType }: { clearType: string }) => {
    render(createElement(DevelopmentMode));

    dispatchThemeMessage('PREVIEW_FONT', FONT_PREVIEW);

    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue('--font-heading')).toContain('Playfair Display');
    });
    expect(document.getElementById('airo-preview-font-link')).not.toBeNull();

    dispatchThemeMessage(clearType);

    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue('--font-heading')).toBe('');
    });
    expect(document.documentElement.style.getPropertyValue('--font-sans')).toBe('');
    expect(document.getElementById('airo-preview-font-link')).toBeNull();
  });

  it('leaves unrelated inline styles alone and logs no error when no font preview is active', async () => {
    const errorSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(createElement(DevelopmentMode));
      document.documentElement.style.setProperty('--primary', '#3366cc');

      dispatchThemeMessage('CLEAR_FONT_PREVIEW');
      // Messages are handled in order, so once this preview lands the clear above has been handled.
      dispatchThemeMessage('PREVIEW_FONT', FONT_PREVIEW);

      await waitFor(() => {
        expect(document.documentElement.style.getPropertyValue('--font-heading')).toContain('Playfair Display');
      });
      expect(document.documentElement.style.getPropertyValue('--primary')).toBe('#3366cc');
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
