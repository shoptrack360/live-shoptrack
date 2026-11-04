/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MountedRouteRegistry } from '../router-contract';
import { isRegisteredRoutePath } from '../unbuilt-link-rule';

const {
  invalidationListeners,
  loadMountedRouteRegistryMock,
  mountedRouteRegistryState,
} = vi.hoisted(() => ({
  invalidationListeners: new Set<() => void>(),
  loadMountedRouteRegistryMock: vi.fn(),
  mountedRouteRegistryState: { registry: null as MountedRouteRegistry | null },
}));

vi.mock('../router-contract', () => {
  return {
    getMountedRouteRegistry: loadMountedRouteRegistryMock,
    onMountedRouteRegistryInvalidated: (listener: () => void): (() => void) => {
      invalidationListeners.add(listener);
      return (): void => {
        invalidationListeners.delete(listener);
      };
    },
  };
});

async function flushMicrotasks(): Promise<void> {
  for (let tick = 0; tick < 5; tick += 1) {
    await Promise.resolve();
  }
}

function clickEvent(init: Partial<MouseEventInit> = {}): MouseEvent {
  return new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
}

function stubFramedByBuilder(): void {
  Object.defineProperty(window, 'parent', {
    configurable: true,
    value: { postMessage: vi.fn() } as unknown as Window,
  });
}

function stubStandaloneTab(): void {
  Object.defineProperty(window, 'parent', { configurable: true, value: window });
}

function routeRegistryFor(paths: readonly string[]): MountedRouteRegistry {
  const matches = (path: string): boolean => isRegisteredRoutePath(path, paths);
  return { matches, matchesRoutePath: matches };
}

function setRoutePaths(paths: readonly string[] | null): void {
  mountedRouteRegistryState.registry = paths === null ? null : routeRegistryFor(paths);
}

function invalidateMountedRouteRegistry(): void {
  invalidationListeners.forEach((listener: () => void): void => listener());
}

describe('registerUnbuiltLinkInterceptListener', () => {
  let unregister: (() => void) | null = null;

  beforeEach(() => {
    stubFramedByBuilder();
    mountedRouteRegistryState.registry = null;
    loadMountedRouteRegistryMock.mockImplementation(
      (): MountedRouteRegistry | null => mountedRouteRegistryState.registry,
    );
  });

  afterEach(() => {
    unregister?.();
    unregister = null;
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    invalidationListeners.clear();
    vi.clearAllMocks();
  });

  it('intercepts a click on an unregistered link: preventDefault, stops propagation to the anchor, dispatches once', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<a href="/menu">Menu</a>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const anchorClickSpy = vi.fn();
    anchor.addEventListener('click', anchorClickSpy);

    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(anchorClickSpy).not.toHaveBeenCalled();
    expect(dispatchListener).toHaveBeenCalledTimes(1);
    expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
      path: '/menu',
      scrollToId: undefined,
      sourceHref: '/menu',
    });
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('does not prevent default or open the build-page dialog for an Edit-mode body link', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    window.__airoEditModeActive = true;
    document.body.innerHTML = '<main><a href="/menu">Menu</a></main>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    // Bubble listener on the anchor: stopPropagation during capture blocks it.
    // A capture listener on document would run even when the intercept stops
    // the event, so it cannot detect that regression.
    const editorListener = vi.fn();
    anchor.addEventListener('click', editorListener);
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(editorListener).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();

    anchor.removeEventListener('click', editorListener);
    window.removeEventListener('unbuilt-page-click', dispatchListener);
    delete window.__airoEditModeActive;
  });

  it('still offers to build an unbuilt body link on a managed privacy page in Edit mode', async () => {
    setRoutePaths(['/', '/about', '/privacy']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    window.__airoEditModeActive = true;
    window.history.replaceState(null, '', '/privacy');
    document.body.innerHTML =
      '<main><span data-field="email" data-editable="true">a@example.com</span><a href="/menu">Menu</a></main>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(dispatchListener).toHaveBeenCalledTimes(1);
    expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail.path).toBe('/menu');

    window.removeEventListener('unbuilt-page-click', dispatchListener);
    delete window.__airoEditModeActive;
  });

  it('lets an Edit-mode click through on a privacy page that has no compliance markup', async () => {
    setRoutePaths(['/', '/about', '/privacy']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    window.__airoEditModeActive = true;
    window.history.replaceState(null, '', '/privacy');
    document.body.innerHTML = '<main><a href="/menu">Menu</a></main>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();

    window.removeEventListener('unbuilt-page-click', dispatchListener);
    delete window.__airoEditModeActive;
  });

  it('still offers to build an unbuilt nav link while Edit mode is on', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    window.__airoEditModeActive = true;
    document.body.innerHTML = '<nav><a href="/menu">Menu</a></nav>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(dispatchListener).toHaveBeenCalledTimes(1);

    window.removeEventListener('unbuilt-page-click', dispatchListener);
    delete window.__airoEditModeActive;
  });

  it('does not intercept a click on a registered link', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<a href="/about">About</a>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const anchorClickSpy = vi.fn();
    anchor.addEventListener('click', anchorClickSpy);
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(dispatchListener).not.toHaveBeenCalled();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it.each([
    '/menu.pdf',
    '/sitemap.xml',
    '/Our%20Menu',
    '/_menu',
    '/-menu',
    '/api/data',
    '#_services',
    '#our%20menu',
  ])('does not suppress or dispatch the non-buildable target %s', async (href: string) => {
    setRoutePaths(['/']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    const nav: HTMLElement = document.createElement('nav');
    const anchor: HTMLAnchorElement = document.createElement('a');
    anchor.href = href;
    anchor.textContent = 'Target';
    nav.appendChild(anchor);
    document.body.appendChild(nav);
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('does not intercept a click on a link resolving through a dynamic route', async () => {
    setRoutePaths(['/', '/blog/:slug']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<a href="/blog/my-post">My post</a>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  describe('validation boundary: shared rule', () => {
    it('passes through a bare #fragment when a matching element exists', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<div id="visit"></div><a href="#visit">Visit</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('intercepts a bare #fragment when no matching element exists (dead hash)', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="#menu">Menu</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
        path: '/menu',
        scrollToId: undefined,
        sourceHref: '#menu',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a /#fragment href when a matching element exists', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<div id="services"></div><a href="/#services">Services</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('intercepts a /#fragment href when no matching element exists (dead hash)', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/#services">Services</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
        path: '/services',
        scrollToId: undefined,
        sourceHref: '/#services',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a /#fragment href viewed from another page (cross-document scroll)', async () => {
      setRoutePaths(['/', '/about']);
      window.history.replaceState(null, '', '/about');
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/#services">Services</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a bare # href (no fragment to resolve)', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="#">Toggle</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through #top with no matching element (document top)', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="#top">Back to top</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a fragment resolved by a legacy <a name> target', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a name="visit"></a><a href="#visit">Visit</a>';
      const anchor = document.querySelector('a[href]') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a percent-encoded fragment whose decoded element exists', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<div id="café"></div><a href="#caf%C3%A9">Café</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('intercepts a live /#fragment inside the site nav', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML =
        '<section id="menu"></section><footer><nav><a href="/#menu">Menu preview</a></nav></footer>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent).detail).toEqual({
        path: '/menu',
        scrollToId: 'menu',
        sourceHref: '/#menu',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('intercepts a root-prefixed nav fragment from a secondary route on the first click', async () => {
      setRoutePaths(['/', '/craft']);
      window.history.replaceState(null, '', '/craft');
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<header><nav><a href="/#menu">Menu</a></nav></header>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent).detail).toEqual({
        path: '/menu',
        scrollToId: undefined,
        sourceHref: '/#menu',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    describe('root-prefixed fragment viewed from a secondary route', () => {
      interface ClickOutcome {
        event: MouseEvent;
        dispatchListener: ReturnType<typeof vi.fn>;
      }

      async function clickFirstAnchor(
        currentPath: string,
        registry: MountedRouteRegistry,
        markup: string,
      ): Promise<ClickOutcome> {
        mountedRouteRegistryState.registry = registry;
        window.history.replaceState(null, '', currentPath);
        const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
        unregister = registerUnbuiltLinkInterceptListener();
        await flushMicrotasks();

        // nosemgrep: javascript.browser.security.insecure-document-method.insecure-document-method, godaddy.js.jquery.security.frameworks.dom-text-interpreted-as-html
        document.body.innerHTML = markup;
        const anchor = document.querySelector('a') as HTMLAnchorElement;
        const dispatchListener = vi.fn();
        window.addEventListener('unbuilt-page-click', dispatchListener);

        const event = clickEvent();
        anchor.dispatchEvent(event);
        window.removeEventListener('unbuilt-page-click', dispatchListener);
        return { event, dispatchListener };
      }

      it('intercepts a padded href and reports it verbatim', async () => {
        const { event, dispatchListener } = await clickFirstAnchor(
          '/craft',
          routeRegistryFor(['/', '/craft']),
          '<header><nav><a href=" /#menu ">Menu</a></nav></header>',
        );

        expect(event.defaultPrevented).toBe(true);
        expect((dispatchListener.mock.calls[0][0] as CustomEvent).detail).toEqual({
          path: '/menu',
          scrollToId: undefined,
          sourceHref: ' /#menu ',
        });
      });

      it('intercepts when the current path has a trailing slash', async () => {
        const { event, dispatchListener } = await clickFirstAnchor(
          '/craft/',
          routeRegistryFor(['/', '/craft']),
          '<header><nav><a href="/#menu">Menu</a></nav></header>',
        );

        expect(event.defaultPrevented).toBe(true);
        expect(dispatchListener).toHaveBeenCalledTimes(1);
      });

      it('passes through the same href in body copy', async () => {
        const { event, dispatchListener } = await clickFirstAnchor(
          '/craft',
          routeRegistryFor(['/', '/craft']),
          '<main><a href="/#menu">Menu</a></main>',
        );

        expect(event.defaultPrevented).toBe(false);
        expect(dispatchListener).not.toHaveBeenCalled();
      });

      it('passes through a non-root deep link into a built page', async () => {
        const { event, dispatchListener } = await clickFirstAnchor(
          '/craft',
          routeRegistryFor(['/', '/about', '/craft']),
          '<header><nav><a href="/about#team">Team</a></nav></header>',
        );

        expect(event.defaultPrevented).toBe(false);
        expect(dispatchListener).not.toHaveBeenCalled();
      });

      it('passes through when the fragment names a route that is already built', async () => {
        const { event, dispatchListener } = await clickFirstAnchor(
          '/about',
          routeRegistryFor(['/', '/about', '/services']),
          '<header><nav><a href="/#services">Services</a></nav></header>',
        );

        expect(event.defaultPrevented).toBe(false);
        expect(dispatchListener).not.toHaveBeenCalled();
      });

      it('passes through the reserved top fragment', async () => {
        const { event, dispatchListener } = await clickFirstAnchor(
          '/craft',
          routeRegistryFor(['/', '/craft']),
          '<footer><nav><a href="/#top">Back to top</a></nav></footer>',
        );

        expect(event.defaultPrevented).toBe(false);
        expect(dispatchListener).not.toHaveBeenCalled();
      });

      it('passes through when the mounted registry cannot decide the fragment route', async () => {
        const { event, dispatchListener } = await clickFirstAnchor(
          '/craft',
          {
            matches: (path: string): boolean => isRegisteredRoutePath(path, ['/', '/craft']),
            matchesRoutePath: (): null => null,
          },
          '<header><nav><a href="/#menu">Menu</a></nav></header>',
        );

        expect(event.defaultPrevented).toBe(false);
        expect(dispatchListener).not.toHaveBeenCalled();
      });
    });

    it('passes through a live same-document nav fragment on a non-home page', async () => {
      setRoutePaths(['/', '/about']);
      window.history.replaceState(null, '', '/about');
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML =
        '<section id="team"></section><header><a href="/about#team">Team</a></header>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a nav #fragment whose route is already built', async () => {
      setRoutePaths(['/', '/menu']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML =
        '<section id="menu"></section><header><nav><a href="#menu">Menu</a></nav></header>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('intercepts a live bare #fragment inside the site header', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML =
        '<section id="visit"></section><header><a href="#visit">Visit</a></header>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent).detail).toEqual({
        path: '/visit',
        scrollToId: 'visit',
        sourceHref: '#visit',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a live #fragment in body copy', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<section id="menu"></section><main><a href="#menu">See the menu</a></main>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a back-to-top link in the footer nav', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<footer><nav><a href="#top">Back to top</a></nav></footer>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('omits scrollToId when the intercepted fragment has no section to scroll to', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<nav><a href="#menu">Menu</a></nav>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string; scrollToId?: string }>).detail).toEqual({
        path: '/menu',
        scrollToId: undefined,
        sourceHref: '#menu',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('omits scrollToId for a route link whose slug happens to match a section id', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<section id="menu"></section><nav><a href="/menu">Menu</a></nav>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string; scrollToId?: string }>).detail).toEqual({
        path: '/menu',
        scrollToId: undefined,
        sourceHref: '/menu',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('intercepts an unbuilt path even when its fragment resolves on the current page', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<div id="team"></div><a href="/about#team">Team</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
        path: '/about',
        scrollToId: undefined,
        sourceHref: '/about#team',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it.each([
      'https://example.com/menu',
      'http://example.com/menu',
      '//cdn.example.com/menu',
      'mailto:hello@example.com',
      'tel:+15555555555',
      'data:text/plain;base64,aGk=',
    ])('passes through the external href %s', async (href) => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = `<a href="${href}">Link</a>`;
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it.each(['menu', './about', '../', '../menu', 'menu?x=1', 'menu#deals'])(
      'passes through the relative href %s, which react-router resolves against the current route',
      async (href) => {
        setRoutePaths(['/', '/about']);
        const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
        unregister = registerUnbuiltLinkInterceptListener();
        await flushMicrotasks();

        document.body.innerHTML = `<nav><a href="${href}">Link</a></nav>`;
        const anchor = document.querySelector('a') as HTMLAnchorElement;
        const dispatchListener = vi.fn();
        window.addEventListener('unbuilt-page-click', dispatchListener);

        const event = clickEvent();
        anchor.dispatchEvent(event);

        expect(dispatchListener).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
        window.removeEventListener('unbuilt-page-click', dispatchListener);
      },
    );

    it('strips a compound path+hash before checking route existence', async () => {
      setRoutePaths(['/', '/about']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/about#team">About</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('strips a query string before checking route existence', async () => {
      setRoutePaths(['/', '/about']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/about?ref=nav">About</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('dispatches the stripped route path, not the raw href with hash', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/menu#section">Menu</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
        path: '/menu',
        scrollToId: undefined,
        sourceHref: '/menu#section',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('dispatches the stripped route path, not the raw href with query', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/menu?ref=nav">Menu</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
        path: '/menu',
        scrollToId: undefined,
        sourceHref: '/menu?ref=nav',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    // The href attribute keeps whitespace the URL parser discards, so the DOM
    // value reaching the rule is not the value the browser would navigate to.
    it.each([' /menu', '\t/menu', '/menu ', ' \t/menu '])(
      'intercepts the padded href %s and dispatches the trimmed path',
      async (href) => {
        setRoutePaths(['/', '/about']);
        const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
        unregister = registerUnbuiltLinkInterceptListener();
        await flushMicrotasks();

        document.body.innerHTML = `<header><nav><a href="${href}">Menu</a></nav></header>`;
        const anchor = document.querySelector('a') as HTMLAnchorElement;
        expect(anchor.getAttribute('href')).toBe(href);
        const dispatchListener = vi.fn();
        window.addEventListener('unbuilt-page-click', dispatchListener);

        const event = clickEvent();
        anchor.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        expect(dispatchListener).toHaveBeenCalledTimes(1);
        expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
          path: '/menu',
          scrollToId: undefined,
          sourceHref: href,
        });
        window.removeEventListener('unbuilt-page-click', dispatchListener);
      },
    );

    it('does not intercept a padded href whose trimmed path is registered', async () => {
      setRoutePaths(['/', '/about']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<nav><a href=" /about ">About</a></nav>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('intercepts a padded live fragment in the nav', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<section id="menu"></section><nav><a href="/#menu ">Menu</a></nav>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent).detail).toEqual({
        path: '/menu',
        scrollToId: 'menu',
        sourceHref: '/#menu ',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a padded reserved back-to-top fragment in the nav', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<footer><nav><a href=" #top ">Back to top</a></nav></footer>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent());

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('passes through a whitespace-only href, which names the current document', async () => {
      setRoutePaths(['/', '/about']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<nav><a href=" ">Home</a></nav>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it.each(['javascript:alert(1)', 'JavaScript:void(0)', 'HTTPS://EVIL.com/menu', 'MailTo:hello@example.com'])(
      'passes through the scheme URL %s',
      async (href) => {
        setRoutePaths(['/']);
        const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
        unregister = registerUnbuiltLinkInterceptListener();
        await flushMicrotasks();

        document.body.innerHTML = `<nav><a href="${href}">Link</a></nav>`;
        const anchor = document.querySelector('a') as HTMLAnchorElement;
        const dispatchListener = vi.fn();
        window.addEventListener('unbuilt-page-click', dispatchListener);

        const event = clickEvent();
        anchor.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(dispatchListener).not.toHaveBeenCalled();
        window.removeEventListener('unbuilt-page-click', dispatchListener);
      },
    );
  });

  describe('error path', () => {
    it('never intercepts when no mounted registry is available', async () => {
      setRoutePaths(null);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/menu">Menu</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      expect(() => anchor.dispatchEvent(event)).not.toThrow();

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('never intercepts when the mounted registry cannot determine completeness', async () => {
      mountedRouteRegistryState.registry = {
        matches: (): null => null,
        matchesRoutePath: (): null => null,
      };
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<nav><a href="/menu">Menu</a><a href="/">Home</a></nav>';
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      for (const anchor of Array.from(document.querySelectorAll('a'))) {
        const event = clickEvent();
        anchor.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('starts intercepting after a mounted registry becomes available', async () => {
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      setRoutePaths(['/']);
      invalidateMountedRouteRegistry();

      document.body.innerHTML = '<a href="/menu">Menu</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });
  });

  describe('edge cases', () => {
    it.each([
      ['metaKey', { metaKey: true }],
      ['ctrlKey', { ctrlKey: true }],
      ['shiftKey', { shiftKey: true }],
      ['altKey', { altKey: true }],
    ])('ignores a modified click (%s)', async (_name, init) => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/menu">Menu</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent(init));

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('ignores a non-primary button click', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/menu">Menu</a>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      anchor.dispatchEvent(clickEvent({ button: 1 }));

      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it.each(['_blank', '_BLANK', '_parent', '_top', 'preview-window'])(
      'ignores a link with target="%s"',
      async (target: string): Promise<void> => {
        setRoutePaths(['/']);
        const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
        unregister = registerUnbuiltLinkInterceptListener();
        await flushMicrotasks();

        document.body.innerHTML = `<a href="/menu" target="${target}">Menu</a>`;
        const anchor: HTMLAnchorElement = document.querySelector('a') as HTMLAnchorElement;
        const dispatchListener: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
        window.addEventListener('unbuilt-page-click', dispatchListener);

        const event: MouseEvent = clickEvent();
        anchor.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(false);
        expect(dispatchListener).not.toHaveBeenCalled();
        window.removeEventListener('unbuilt-page-click', dispatchListener);
      },
    );

    it.each([
      ['no target attribute', undefined],
      ['target=""', ''],
      ['target="_self"', '_self'],
      ['target="_SELF"', '_SELF'],
    ])('intercepts a link with %s', async (_label: string, target: string | undefined): Promise<void> => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      const anchor: HTMLAnchorElement = document.createElement('a');
      anchor.setAttribute('href', '/menu');
      if (target !== undefined) anchor.setAttribute('target', target);
      document.body.appendChild(anchor);
      const dispatchListener: ReturnType<typeof vi.fn<(event: Event) => void>> = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event: MouseEvent = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('resolves the anchor via closest() when the click lands on a nested child', async () => {
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<a href="/menu"><span id="child">Menu</span></a>';
      const child = document.getElementById('child') as HTMLSpanElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      child.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(dispatchListener).toHaveBeenCalledTimes(1);
      expect((dispatchListener.mock.calls[0][0] as CustomEvent<{ path: string }>).detail).toEqual({
        path: '/menu',
        scrollToId: undefined,
        sourceHref: '/menu',
      });
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });
  });

  describe('builder-only gate', () => {
    it('never intercepts in a standalone tab (share view, not framed by the builder)', async () => {
      stubStandaloneTab();
      setRoutePaths(['/']);
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      document.body.innerHTML = '<nav><a href="/menu">Menu</a></nav>';
      const anchor = document.querySelector('a') as HTMLAnchorElement;
      const dispatchListener = vi.fn();
      window.addEventListener('unbuilt-page-click', dispatchListener);

      const event = clickEvent();
      anchor.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(dispatchListener).not.toHaveBeenCalled();
      window.removeEventListener('unbuilt-page-click', dispatchListener);
    });

    it('does not read the mounted registry in a standalone tab', async () => {
      stubStandaloneTab();
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();
      await flushMicrotasks();

      expect(loadMountedRouteRegistryMock).not.toHaveBeenCalled();
    });

    it('returns a cleanup function that is safe to call in a standalone tab', async () => {
      stubStandaloneTab();
      const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
      unregister = registerUnbuiltLinkInterceptListener();

      expect(() => unregister?.()).not.toThrow();
      unregister = null;
    });
  });

  it('refreshes the mounted registry after route topology invalidation', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<a href="/menu">Menu</a>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    anchor.dispatchEvent(clickEvent());
    expect(dispatchListener).toHaveBeenCalledTimes(1);

    setRoutePaths(['/', '/about', '/menu']);
    invalidateMountedRouteRegistry();

    const event2 = clickEvent();
    anchor.dispatchEvent(event2);

    expect(event2.defaultPrevented).toBe(false);
    expect(dispatchListener).toHaveBeenCalledTimes(1);
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('stops intercepting when the mounted registry becomes unavailable', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<a href="/menu">Menu</a>';
    const anchor: HTMLAnchorElement = document.querySelector('a') as HTMLAnchorElement;
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    setRoutePaths(null);
    invalidateMountedRouteRegistry();

    const event: MouseEvent = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();

    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('the returned cleanup detaches the invalidation listener', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    const callCountAfterRegister: number = loadMountedRouteRegistryMock.mock.calls.length;

    unregister();
    unregister = null;

    invalidateMountedRouteRegistry();

    expect(loadMountedRouteRegistryMock.mock.calls.length).toBe(callCountAfterRegister);
  });

  it('carries the clicked href and source dev context in the unbuilt-page-click event', async () => {
    setRoutePaths(['/', '/about']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();

    document.body.innerHTML = '<a href="/#menu" data-dev-file="src/layouts/parts/Header.tsx" data-dev-line="42">Menu</a>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;

    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(dispatchListener).toHaveBeenCalledTimes(1);
    const detail = (dispatchListener.mock.calls[0][0] as CustomEvent).detail;
    expect(detail.sourceHref).toBe('/#menu');
    expect(detail.sourceDevContext).toBeDefined();

    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });

  it('stops listening once the returned cleanup function runs', async () => {
    setRoutePaths(['/']);
    const { registerUnbuiltLinkInterceptListener } = await import('../register-unbuilt-link-intercept');
    unregister = registerUnbuiltLinkInterceptListener();
    await flushMicrotasks();
    unregister();
    unregister = null;

    document.body.innerHTML = '<a href="/menu">Menu</a>';
    const anchor = document.querySelector('a') as HTMLAnchorElement;
    const dispatchListener = vi.fn();
    window.addEventListener('unbuilt-page-click', dispatchListener);

    const event = clickEvent();
    anchor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(dispatchListener).not.toHaveBeenCalled();
    window.removeEventListener('unbuilt-page-click', dispatchListener);
  });
});
