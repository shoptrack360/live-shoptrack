/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/dom';
import { act } from '@testing-library/react';
import { registerUnbuiltPageDialogListener } from '../register-unbuilt-page-dialog';

function dispatchUnbuiltPageClick(path: string): void {
  window.dispatchEvent(new CustomEvent('unbuilt-page-click', { detail: { path } }));
}

function dispatchUnbuiltPageClickWithScroll(path: string, scrollToId: string): void {
  window.dispatchEvent(new CustomEvent('unbuilt-page-click', { detail: { path, scrollToId } }));
}

function dispatchUnbuiltPageClickWithSource(path: string, sourceHref: unknown, scrollToId?: string): void {
  window.dispatchEvent(
    new CustomEvent('unbuilt-page-click', { detail: { path, sourceHref, scrollToId } }),
  );
}

async function waitForDialog(): Promise<void> {
  await act(async (): Promise<void> => {
    await vi.dynamicImportSettled();
  });
  await waitFor(() => {
    expect(screen.getByText('Close')).not.toBeNull();
  });
}

async function waitForUnmount(): Promise<void> {
  await waitFor(() => {
    expect(document.getElementById('airo-build-page-dialog')).toBeNull();
  });
}

describe('registerUnbuiltPageDialogListener', () => {
  let unregister: (() => void) | null = null;
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    postMessage = vi.fn();
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage } as unknown as Window,
    });
  });

  afterEach(() => {
    unregister?.();
    unregister = null;
    document.getElementById('airo-build-page-dialog')?.remove();
    vi.restoreAllMocks();
  });

  it('mounts BuildPageDialog into the DOM on the unbuilt-page-click CustomEvent', async () => {
    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClick('/about');
    });

    await waitFor(() => {
      expect(screen.getByText(/About is planned for your project/)).not.toBeNull();
    });
  });

  it('unmounts on "Close" click', async () => {
    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClick('/about');
    });
    await waitFor(() => {
      expect(screen.getByText('Close')).not.toBeNull();
    });

    act(() => {
      fireEvent.click(screen.getByText('Close'));
    });

    await waitFor(() => {
      expect(document.getElementById('airo-build-page-dialog')).toBeNull();
    });
  });

  it('unmounts on Escape key', async () => {
    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClick('/about');
    });
    await waitForDialog();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    await waitFor(() => {
      expect(document.getElementById('airo-build-page-dialog')).toBeNull();
    });
  });

  it('stops listening and unmounts once the returned cleanup function runs', async () => {
    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClick('/about');
    });
    await waitFor(() => {
      expect(screen.getByText('Close')).not.toBeNull();
    });

    unregister();
    unregister = null;

    expect(document.getElementById('airo-build-page-dialog')).toBeNull();

    act(() => {
      dispatchUnbuiltPageClick('/services');
    });
    // No listener left, so nothing should ever mount for this dispatch.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.getElementById('airo-build-page-dialog')).toBeNull();
  });

  it('never mounts in a standalone tab (share view, not framed by the builder)', async () => {
    Object.defineProperty(window, 'parent', { configurable: true, value: window });
    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClick('/about');
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.getElementById('airo-build-page-dialog')).toBeNull();
  });

  it('ignores an unbuilt-page-click event with a non-string path', async () => {
    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      window.dispatchEvent(new CustomEvent('unbuilt-page-click', { detail: {} }));
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.getElementById('airo-build-page-dialog')).toBeNull();
  });

  it('scrolls to the target element on dismiss when scrollToId is provided', async () => {
    const section: HTMLElement = document.createElement('section');
    section.id = 'menu';
    document.body.appendChild(section);
    const scrollSpy: Mock<Element['scrollIntoView']> = vi.fn<Element['scrollIntoView']>();
    section.scrollIntoView = scrollSpy;

    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClickWithScroll('/menu', 'menu');
    });
    await waitFor(() => {
      expect(screen.getByText('Close')).not.toBeNull();
    });

    act(() => {
      fireEvent.click(screen.getByText('Close'));
    });

    await waitFor(() => {
      expect(document.getElementById('airo-build-page-dialog')).toBeNull();
    });
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth' });

    section.remove();
  });

  it('unmounts after the Builder accepts "Build this page"', async () => {
    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClick('/about');
    });
    await waitFor(() => {
      expect(screen.getByText('Build this page')).not.toBeNull();
    });

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    const request = postMessage.mock.calls.find(
      (call) => (call[0] as { type?: string })?.type === 'build-page-request',
    )?.[0] as { requestId: string };
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: request.requestId, accepted: true },
        origin: 'http://localhost:3000',
        source: window.parent,
      }));
    });

    await waitFor(() => {
      expect(document.getElementById('airo-build-page-dialog')).toBeNull();
    });
  });

  it('does not scroll to the teaser section when the dialog closed via submit', async () => {
    const section: HTMLElement = document.createElement('section');
    section.id = 'menu';
    document.body.appendChild(section);
    const scrollSpy = vi.fn<HTMLElement['scrollIntoView']>();
    section.scrollIntoView = scrollSpy;

    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClickWithScroll('/menu', 'menu');
    });
    await waitFor(() => {
      expect(screen.getByText('Build this page')).not.toBeNull();
    });

    act(() => {
      fireEvent.click(screen.getByText('Build this page'));
    });

    const request = postMessage.mock.calls.find(
      (call) => (call[0] as { type?: string })?.type === 'build-page-request',
    )?.[0] as { requestId: string };
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: request.requestId, accepted: true },
        origin: 'http://localhost:3000',
        source: window.parent,
      }));
    });

    await waitFor(() => {
      expect(document.getElementById('airo-build-page-dialog')).toBeNull();
    });
    expect(scrollSpy).not.toHaveBeenCalled();

    section.remove();
  });

  it('does not scroll on dismiss when scrollToId is absent', async () => {
    const scrollSpy: Mock<Element['scrollIntoView']> = vi.fn<Element['scrollIntoView']>();
    Element.prototype.scrollIntoView = scrollSpy;

    unregister = registerUnbuiltPageDialogListener();

    act(() => {
      dispatchUnbuiltPageClick('/about');
    });
    await waitFor(() => {
      expect(screen.getByText('Close')).not.toBeNull();
    });

    act(() => {
      fireEvent.click(screen.getByText('Close'));
    });

    await waitFor(() => {
      expect(document.getElementById('airo-build-page-dialog')).toBeNull();
    });
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  describe('following the source link on dismiss', () => {
    const originalLocation: PropertyDescriptor | undefined =
      Object.getOwnPropertyDescriptor(window, 'location');
    const assign: ReturnType<typeof vi.fn> = vi.fn();

    beforeEach(() => {
      assign.mockReset();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...window.location, assign },
      });
    });

    afterEach(() => {
      if (originalLocation !== undefined) {
        Object.defineProperty(window, 'location', originalLocation);
      }
    });

    it('follows a hash-only source link on Close when there is nothing to scroll to', async () => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', '/#menu');
      });
      await waitForDialog();

      act(() => {
        fireEvent.click(screen.getByText('Close'));
      });

      await waitForUnmount();
      expect(assign).toHaveBeenCalledTimes(1);
      expect(assign).toHaveBeenCalledWith('/#menu');
    });

    it('follows the source link on Escape', async () => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', '/#menu');
      });
      await waitForDialog();

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });

      await waitForUnmount();
      expect(assign).toHaveBeenCalledWith('/#menu');
    });

    it('follows a root link that carries a query before the fragment on Close', async () => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', '/?ref=nav#menu');
      });
      await waitForDialog();

      act(() => {
        fireEvent.click(screen.getByText('Close'));
      });

      await waitForUnmount();
      expect(assign).toHaveBeenCalledTimes(1);
      expect(assign).toHaveBeenCalledWith('/?ref=nav#menu');
    });

    it('follows a root link that carries a query before the fragment on Escape', async () => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', '/?ref=nav#menu');
      });
      await waitForDialog();

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });

      await waitForUnmount();
      expect(assign).toHaveBeenCalledTimes(1);
      expect(assign).toHaveBeenCalledWith('/?ref=nav#menu');
    });

    it('trims surrounding whitespace before following', async () => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', ' /#menu ');
      });
      await waitForDialog();

      act(() => {
        fireEvent.click(screen.getByText('Close'));
      });

      await waitForUnmount();
      expect(assign).toHaveBeenCalledWith('/#menu');
    });

    it('follows a dead bare fragment', async () => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', '#menu');
      });
      await waitForDialog();

      act(() => {
        fireEvent.click(screen.getByText('Close'));
      });

      await waitForUnmount();
      expect(assign).toHaveBeenCalledWith('#menu');
    });

    it('prefers scrolling when a scroll target is present', async () => {
      const section: HTMLElement = document.createElement('section');
      section.id = 'menu';
      document.body.appendChild(section);
      const scrollSpy: Mock<HTMLElement['scrollIntoView']> = vi.fn<HTMLElement['scrollIntoView']>();
      section.scrollIntoView = scrollSpy;

      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', '/#menu', 'menu');
      });
      await waitForDialog();

      act(() => {
        fireEvent.click(screen.getByText('Close'));
      });

      await waitForUnmount();
      expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth' });
      expect(assign).not.toHaveBeenCalled();

      section.remove();
    });

    it('does not follow after the Builder accepts "Build this page"', async () => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', '/#menu');
      });
      await waitFor(() => {
        expect(screen.getByText('Build this page')).not.toBeNull();
      });

      act(() => {
        fireEvent.click(screen.getByText('Build this page'));
      });

      const request = postMessage.mock.calls.find(
        (call) => (call[0] as { type?: string })?.type === 'build-page-request',
      )?.[0] as { requestId: string };
      act(() => {
        window.dispatchEvent(new MessageEvent('message', {
          data: { type: 'BUILD_PAGE_REQUEST_RESULT', requestId: request.requestId, accepted: true },
          origin: 'http://localhost:3000',
          source: window.parent,
        }));
      });

      await waitForUnmount();
      expect(assign).not.toHaveBeenCalled();
    });

    it.each([
      ['a route link', '/menu'],
      ['a route link with a fragment', '/menu#menu'],
      ['an absolute URL', 'https://evil.example/#menu'],
      ['a protocol-relative URL', '//evil.example/#menu'],
      ['a backslash-escaped host', '/\\evil.example/#menu'],
      ['a javascript: URL', 'javascript:alert(1)'],
      ['a number', 42],
      ['an object', {}],
      ['undefined', undefined],
    ])('stays put on Close for %s', async (_label: string, sourceHref: unknown) => {
      unregister = registerUnbuiltPageDialogListener();

      act(() => {
        dispatchUnbuiltPageClickWithSource('/menu', sourceHref);
      });
      await waitForDialog();

      act(() => {
        fireEvent.click(screen.getByText('Close'));
      });

      await waitForUnmount();
      expect(assign).not.toHaveBeenCalled();
    });
  });
});
