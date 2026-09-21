/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  installPublishedLinkFallback,
  publishedHrefFor,
} from '../published-link-fallback';
import type { MountedRouteRegistry } from '../router-contract';

function registry(paths: readonly string[]): MountedRouteRegistry {
  const matches = (path: string): boolean => paths.includes(path);
  return { matches, matchesRoutePath: matches };
}

const SVG_NS: string = 'http://www.w3.org/2000/svg';

function appendSvgAnchor(href: string): Element {
  const svg: Element = document.createElementNS(SVG_NS, 'svg');
  const anchor: Element = document.createElementNS(SVG_NS, 'a');
  anchor.setAttribute('href', href);
  svg.appendChild(anchor);
  document.body.appendChild(svg);
  return anchor;
}

afterEach((): void => {
  document.body.innerHTML = '';
});

describe('published link fallback', (): void => {
  it('rewrites only links not matched by the mounted router', (): void => {
    const mountedRegistry: MountedRouteRegistry = registry(['/', '/admin/bookings']);

    expect(publishedHrefFor('/admin/bookings', mountedRegistry)).toBeNull();
    expect(publishedHrefFor('/menu', mountedRegistry)).toBe('/#menu');
    expect(publishedHrefFor('/services/detailing?ref=nav', mountedRegistry)).toBe('/#detailing');
  });

  it('preserves non-route and already-safe targets', (): void => {
    const mountedRegistry: MountedRouteRegistry = registry(['/']);

    for (const href of [
      '#menu',
      '/#menu',
      'menu',
      'https://example.com/menu',
      '/api/menu',
      '/assets/menu.pdf',
    ]) {
      expect(publishedHrefFor(href, mountedRegistry)).toBeNull();
    }
  });

  it('fails closed when route completeness is lost', (): void => {
    const mountedRegistry: MountedRouteRegistry = {
      matches: (): null => null,
      matchesRoutePath: (): null => null,
    };

    expect(publishedHrefFor('/menu', mountedRegistry)).toBeNull();
  });

  it('rewrites existing and subsequently rendered anchors', async (): Promise<void> => {
    document.body.innerHTML = '<a id="existing" href="/menu">Menu</a>';
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']));

    expect(document.querySelector<HTMLAnchorElement>('#existing')?.getAttribute('href')).toBe('/#menu');

    const added: HTMLAnchorElement = document.createElement('a');
    added.id = 'added';
    added.href = '/hours';
    document.body.appendChild(added);
    await Promise.resolve();

    expect(document.querySelector<HTMLAnchorElement>('#added')?.getAttribute('href')).toBe('/#hours');
    uninstall();
    expect(document.querySelector<HTMLAnchorElement>('#existing')?.getAttribute('href')).toBe('/menu');
    expect(document.querySelector<HTMLAnchorElement>('#added')?.getAttribute('href')).toBe('/hours');
  });

  it('does not restore over a newer href when uninstalled', (): void => {
    document.body.innerHTML = '<a id="menu" href="/menu">Menu</a>';
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']));
    const anchor: HTMLAnchorElement = document.querySelector('#menu') as HTMLAnchorElement;
    anchor.setAttribute('href', '/contact');

    uninstall();

    expect(anchor.getAttribute('href')).toBe('/contact');
  });

  it('wins over a client router click handler that retains the original target', (): void => {
    document.body.innerHTML = '<a id="menu" href="/menu"><span>Menu</span></a>';
    const navigate: ReturnType<typeof vi.fn<(href: string) => void>> = vi.fn();
    const clientRouterHandler: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
    const anchor: HTMLAnchorElement = document.querySelector<HTMLAnchorElement>('#menu') as HTMLAnchorElement;
    anchor.addEventListener('click', clientRouterHandler);
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']), document, navigate);

    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    anchor.querySelector('span')?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(clientRouterHandler).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/#menu');
    uninstall();
  });

  it.each(['_blank', '_BLANK', '_parent', '_top', 'preview-window'])(
    'does not intercept a rewritten anchor with target="%s"',
    (target: string): void => {
      document.body.innerHTML = `<a id="menu" href="/menu" target="${target}">Menu</a>`;
      const navigate: ReturnType<typeof vi.fn<(href: string) => void>> = vi.fn();
      const uninstall: () => void = installPublishedLinkFallback(registry(['/']), document, navigate);
      const anchor: HTMLAnchorElement = document.querySelector<HTMLAnchorElement>('#menu') as HTMLAnchorElement;

      expect(anchor.getAttribute('href')).toBe('/#menu');

      const event: MouseEvent = new MouseEvent('click', {
        bubbles: true,
        button: 0,
        cancelable: true,
      });
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
      uninstall();
    },
  );

  it.each([
    ['no target attribute', undefined],
    ['target=""', ''],
    ['target="_self"', '_self'],
    ['target="_SELF"', '_SELF'],
  ])(
    'intercepts a rewritten anchor with %s',
    (_label: string, target: string | undefined): void => {
      const anchor: HTMLAnchorElement = document.createElement('a');
      anchor.id = 'menu';
      anchor.href = '/menu';
      if (target !== undefined) anchor.target = target;
      document.body.appendChild(anchor);

      const navigate: ReturnType<typeof vi.fn<(href: string) => void>> = vi.fn();
      const uninstall: () => void = installPublishedLinkFallback(registry(['/']), document, navigate);

      expect(anchor.getAttribute('href')).toBe('/#menu');

      const event: MouseEvent = new MouseEvent('click', {
        bubbles: true,
        button: 0,
        cancelable: true,
      });
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(navigate).toHaveBeenCalledWith('/#menu');
      uninstall();
    },
  );

  it('forgets an anchor once it leaves the document', async (): Promise<void> => {
    document.body.innerHTML = '<a id="menu" href="/menu">Menu</a>';
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']));
    const anchor: HTMLAnchorElement = document.querySelector<HTMLAnchorElement>('#menu') as HTMLAnchorElement;

    expect(anchor.getAttribute('href')).toBe('/#menu');

    anchor.remove();
    await Promise.resolve();
    uninstall();

    expect(anchor.getAttribute('href')).toBe('/#menu');
  });

  it('forgets anchors inside a removed subtree', async (): Promise<void> => {
    document.body.innerHTML =
      '<nav id="nav"><a id="a1" href="/menu">Menu</a><a id="a2" href="/hours">Hours</a></nav>';
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']));
    const nav: HTMLElement = document.querySelector<HTMLElement>('#nav') as HTMLElement;
    const first: HTMLAnchorElement = nav.querySelector<HTMLAnchorElement>('#a1') as HTMLAnchorElement;
    const second: HTMLAnchorElement = nav.querySelector<HTMLAnchorElement>('#a2') as HTMLAnchorElement;

    expect(first.getAttribute('href')).toBe('/#menu');
    expect(second.getAttribute('href')).toBe('/#hours');

    nav.remove();
    await Promise.resolve();
    uninstall();

    expect(first.getAttribute('href')).toBe('/#menu');
    expect(second.getAttribute('href')).toBe('/#hours');
  });

  it('keeps intercepting an anchor moved within the document in one tick', async (): Promise<void> => {
    document.body.innerHTML =
      '<div id="from"><a id="menu" href="/menu">Menu</a></div><div id="to"></div>';
    const navigate: ReturnType<typeof vi.fn<(href: string) => void>> = vi.fn();
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']), document, navigate);
    const anchor: HTMLAnchorElement = document.querySelector<HTMLAnchorElement>('#menu') as HTMLAnchorElement;
    const to: HTMLElement = document.querySelector<HTMLElement>('#to') as HTMLElement;

    expect(anchor.getAttribute('href')).toBe('/#menu');

    to.appendChild(anchor);
    await Promise.resolve();

    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith('/#menu');
    uninstall();
  });

  it('rewrites and intercepts an SVG anchor, whose target is not a string property', (): void => {
    const anchor: Element = appendSvgAnchor('/menu');
    const navigate: ReturnType<typeof vi.fn<(href: string) => void>> = vi.fn();
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']), document, navigate);

    expect(anchor.getAttribute('href')).toBe('/#menu');

    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith('/#menu');
    uninstall();
    expect(anchor.getAttribute('href')).toBe('/menu');
  });

  it('does not intercept an SVG anchor with target="_blank"', (): void => {
    const anchor: Element = appendSvgAnchor('/menu');
    anchor.setAttribute('target', '_blank');
    const navigate: ReturnType<typeof vi.fn<(href: string) => void>> = vi.fn();
    const uninstall: () => void = installPublishedLinkFallback(registry(['/']), document, navigate);

    expect(anchor.getAttribute('href')).toBe('/#menu');

    const event: MouseEvent = new MouseEvent('click', {
      bubbles: true,
      button: 0,
      cancelable: true,
    });
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    uninstall();
  });
});
