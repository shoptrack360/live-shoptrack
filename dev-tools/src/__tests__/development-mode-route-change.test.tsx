import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();

vi.mock('../utils/eventBus', async (importOriginal): Promise<Record<string, unknown>> => {
  const actual: Record<string, unknown> = await importOriginal();
  return { ...actual, send };
});

class StubIntersectionObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}

beforeEach((): void => {
  send.mockClear();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal('IntersectionObserver', StubIntersectionObserver);
});

afterEach((): void => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

async function renderDevelopmentMode(): Promise<void> {
  const { default: DevelopmentMode }: typeof import('../components/DevelopmentMode') = await import(
    '../components/DevelopmentMode'
  );
  render(<DevelopmentMode />);
}

function urlChangeMessages(): { type: string; url: string }[] {
  return send.mock.calls
    .map((call: unknown[]): { type: string; url: string } => call[0] as { type: string; url: string })
    .filter((msg: { type: string }): boolean => msg.type === 'URL_CHANGE');
}

describe('DevelopmentMode URL_CHANGE', (): void => {
  it('reports the new pathname to the builder on an in-preview link navigation', async (): Promise<void> => {
    await renderDevelopmentMode();

    window.history.pushState(null, '', '/about');

    expect(urlChangeMessages()).toEqual([{ type: 'URL_CHANGE', url: '/about' }]);
  });

  it('reports the pathname on back/forward navigation', async (): Promise<void> => {
    await renderDevelopmentMode();

    window.history.replaceState(null, '', '/services');
    send.mockClear();
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));

    expect(urlChangeMessages()).toEqual([{ type: 'URL_CHANGE', url: '/services' }]);
  });
});
