/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearCompileError,
  handlePreviewBeforeFullReload,
  handlePreviewBeforeUpdate,
  hmrGateMessagePayload,
  MAX_CONSECUTIVE_RECOVERY_RELOADS,
  presentCompileError,
  RECOVERY_RELOAD_GRACE_MS,
  RENDER_SUCCESS_MOUNT_WAIT_MS,
  RENDER_SUCCESS_QUIET_WINDOW_MS,
  resetErrorClientForTest,
} from '../error-client';
import { resetTranslations, setTranslations } from '../utils/translations';

const OVERLAY_ID = 'airo-error-overlay';

type ParsedViteError = Parameters<typeof presentCompileError>[0];

function makeParsedError(overrides: Partial<ParsedViteError> = {}): ParsedViteError {
  return {
    message: 'Unexpected token (3:10)',
    file: 'src/App.tsx:3:10',
    frame: '> 3 | const x =',
    name: undefined,
    stack: undefined,
    ...overrides,
  };
}

function overlay(): HTMLElement | null {
  return document.getElementById(OVERLAY_ID);
}

function findButton(label: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll<HTMLButtonElement>(`#${OVERLAY_ID} button`)).find(
    (button) => button.textContent?.trim() === label,
  );
}

/**
 * Shadow the jsdom `window.parent === window` default so the module's
 * `isStandalonePreview()` check reports an embedded preview (real builder).
 */
function makeEmbedded(): { postMessage: ReturnType<typeof vi.fn> } {
  const fakeParent = { postMessage: vi.fn() };
  Object.defineProperty(window, 'parent', { value: fakeParent, configurable: true });
  return fakeParent;
}

function broadcastProcessingState(isProcessing: boolean) {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { type: 'AGENT_PROCESSING_STATE', isProcessing },
      origin: 'http://localhost:3000',
    }),
  );
}

describe('error-client compile-error overlay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetTranslations();
  });

  afterEach(() => {
    resetErrorClientForTest();
    resetTranslations();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
    // Restore the jsdom default (`window.parent === window` → standalone)
    // that the embedded tests shadow with a fake parent.
    Object.defineProperty(window, 'parent', { value: window, configurable: true });
    vi.restoreAllMocks();
  });

  describe('embedded preview', () => {
    it('shows the quiet placeholder (no error text) while the agent is fixing', () => {
      makeEmbedded();
      presentCompileError(makeParsedError());
      broadcastProcessingState(true);

      const el = overlay();
      expect(el).not.toBeNull();
      // Placeholder is a bare dim: no message, no actionable buttons.
      expect(el!.textContent).toBe('');
      expect(document.querySelector(`#${OVERLAY_ID} button`)).toBeNull();
    });

    it('escalates to an actionable overlay with the error message once the agent is idle', () => {
      makeEmbedded();
      presentCompileError(makeParsedError());
      broadcastProcessingState(false);

      const el = overlay();
      expect(el).not.toBeNull();
      expect(el!.textContent).not.toContain('Airo caught an error and is ready to help sort it out.');
      expect(el!.textContent).toContain('Airo caught an issue');
      expect(el!.textContent).toContain('Unexpected token (3:10)');
      expect(el!.textContent).toContain('src/App.tsx:3:10');
      const detail = el!.querySelector('[data-airo-error-detail]');
      expect(detail).not.toBeNull();
      expect(detail!.tagName).toBe('PRE');
      expect(detail!.textContent).toContain('Unexpected token (3:10)');
      expect(el!.querySelector('p')).toBeNull();
      expect(findButton('Fix this issue')).toBeTruthy();
      expect(findButton('Dismiss')).toBeTruthy();
      // Copy status live region is standalone-only.
      expect(document.querySelector('[data-airo-copy-status]')).toBeNull();
    });

    it('applies DEVTOOLS_TRANSLATIONS to the embedded fix CTA', () => {
      makeEmbedded();
      presentCompileError(makeParsedError());
      broadcastProcessingState(false);
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'DEVTOOLS_TRANSLATIONS',
            translations: {
              devtools_error_overlay_title: 'Titre traduit',
              devtools_error_overlay_ask_airo_fix: 'Réparer ce problème',
              devtools_error_overlay_intro: 'Intro ignored.',
            },
          },
          origin: 'http://localhost:3000',
        }),
      );

      const el = overlay();
      expect(el!.textContent).toContain('Titre traduit');
      expect(el!.textContent).not.toContain('Intro ignored.');
      expect(findButton('Réparer ce problème')).toBeTruthy();
    });

    it('posts error-fix-user-requested and disables the button when the user asks Airo to fix', () => {
      const fakeParent = makeEmbedded();
      presentCompileError(makeParsedError());
      broadcastProcessingState(false);

      findButton('Fix this issue')!.click();

      const fixCall = fakeParent.postMessage.mock.calls.find(
        ([message]) => (message as { type?: string })?.type === 'error-fix-user-requested',
      );
      expect(fixCall).toBeTruthy();
      expect((fixCall![0] as { errorData: { message: string } }).errorData.message).toBe(
        'Unexpected token (3:10)',
      );
      // Button reflects the in-flight request and is disabled to prevent double-send.
      const processing = findButton('Processing...');
      expect(processing).toBeTruthy();
      expect(processing!.disabled).toBe(true);
    });

    it('auto-forwards the error to the runtime-error buffer on first present', () => {
      const fakeParent = makeEmbedded();
      presentCompileError(makeParsedError());

      const forwarded = fakeParent.postMessage.mock.calls.find(
        ([message]) => (message as { type?: string })?.type === 'error-fix-request',
      );
      expect(forwarded).toBeTruthy();
    });

    it('removes the overlay when the user dismisses it', () => {
      makeEmbedded();
      presentCompileError(makeParsedError());
      broadcastProcessingState(false);

      findButton('Dismiss')!.click();
      expect(overlay()).toBeNull();
    });
  });

  describe('standalone preview', () => {
    it('shows the actionable overlay immediately with a clipboard affordance', () => {
      // jsdom default: window.parent === window → standalone.
      presentCompileError(makeParsedError());

      const el = overlay();
      expect(el).not.toBeNull();
      expect(el!.textContent).toContain('Airo caught an issue');
      expect(el!.textContent).toContain(
        'Copy the error message and use the chat to find a fix.',
      );
      expect(el!.textContent).toContain('Unexpected token (3:10)');
      expect(findButton('Copy message')).toBeTruthy();
      // No parent agent to ask, so the embedded fix button is absent.
      expect(findButton('Fix this issue')).toBeUndefined();
      // Persistent live region sits beside the overlay, not inside it.
      const liveRegion = document.querySelector('[data-airo-copy-status]');
      expect(liveRegion).not.toBeNull();
      expect(liveRegion!.textContent).toBe('');
      expect(el!.contains(liveRegion)).toBe(false);
      expect(liveRegion!.parentElement).toBe(document.body);
    });

    it('tears down the copy live region when the overlay switches to embedded placeholder', () => {
      presentCompileError(makeParsedError());
      expect(document.querySelector('[data-airo-copy-status]')).not.toBeNull();

      makeEmbedded();
      presentCompileError(makeParsedError());
      broadcastProcessingState(true);

      const el = overlay();
      expect(el).not.toBeNull();
      expect(el!.textContent).toBe('');
      expect(document.querySelector(`#${OVERLAY_ID} button`)).toBeNull();
      expect(document.querySelector('[data-airo-copy-status]')).toBeNull();
    });

    it('shows a checkmark on the copy button after a successful copy', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
      presentCompileError(makeParsedError());

      const liveRegionBefore = document.querySelector('[data-airo-copy-status]');
      expect(liveRegionBefore).not.toBeNull();
      expect(liveRegionBefore!.textContent).toBe('');
      expect(overlay()!.contains(liveRegionBefore)).toBe(false);

      const copyButton = findButton('Copy message');
      expect(copyButton).toBeTruthy();
      expect(copyButton!.querySelector('[data-airo-copy-success]')).toBeNull();

      copyButton!.click();
      await vi.waitFor(() => {
        expect(findButton('Copied')).toBeTruthy();
      });

      const copiedButton = findButton('Copied');
      expect(writeText).toHaveBeenCalled();
      expect(copiedButton!.querySelector('[data-airo-copy-success]')).not.toBeNull();
      const liveRegion = document.querySelector('[data-airo-copy-status]');
      // Same DOM node across overlay rebuild so SR hears a text mutation.
      expect(liveRegion).toBe(liveRegionBefore);
      expect(overlay()!.contains(liveRegion)).toBe(false);
      expect(liveRegion!.getAttribute('aria-live')).toBe('polite');
      expect(liveRegion!.textContent).toBe('Copied');
    });

    it('keeps Copy message when clipboard write fails', async () => {
      const writeText = vi.fn().mockRejectedValue(new Error('clipboard denied'));
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
      presentCompileError(makeParsedError());

      findButton('Copy message')!.click();
      await vi.waitFor(() => {
        expect(writeText).toHaveBeenCalled();
      });

      expect(findButton('Copy message')).toBeTruthy();
      expect(findButton('Copied')).toBeUndefined();
      expect(document.querySelector('[data-airo-copy-status]')?.textContent).toBe('');
      expect(errorSpy).toHaveBeenCalled();
    });

    it('uses injected translations for standalone intro and copy CTA', () => {
      setTranslations({
        devtools_error_overlay_title: 'Titre traduit',
        devtools_error_overlay_standalone_intro: 'Intro traduite pour le chat.',
        devtools_error_overlay_copy: 'Copier le message',
      });
      presentCompileError(makeParsedError());

      const el = overlay();
      expect(el!.textContent).toContain('Titre traduit');
      expect(el!.textContent).toContain('Intro traduite pour le chat.');
      expect(findButton('Copier le message')).toBeTruthy();
      expect(findButton('Fix this issue')).toBeUndefined();
    });
  });

  it('clearCompileError tears down the overlay', () => {
    presentCompileError(makeParsedError());
    expect(overlay()).not.toBeNull();
    expect(document.querySelector('[data-airo-copy-status]')).not.toBeNull();

    clearCompileError();
    expect(overlay()).toBeNull();
    expect(document.querySelector('[data-airo-copy-status]')).toBeNull();
  });

  describe('blank-preview recovery reload', () => {
    let reload: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      sessionStorage.clear();
      reload = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...window.location, reload },
      });
    });

    afterEach(() => {
      sessionStorage.clear();
    });

    // Simulate a parse error that broke the initial mount: the overlay is
    // shown, the agent fixes it (HMR clears the overlay via clearCompileError),
    // but `#app` never mounted, so it stays empty.
    function setupClearedCompileErrorWithBlankApp() {
      const appEl = document.createElement('div');
      appEl.id = 'app';
      document.body.appendChild(appEl);
      makeEmbedded();
      presentCompileError(makeParsedError());
      broadcastProcessingState(true);
      // The fix's vite:afterUpdate clears the overlay while still processing.
      clearCompileError();
    }

    it('reloads once the agent finishes and the app is still blank', () => {
      setupClearedCompileErrorWithBlankApp();
      broadcastProcessingState(false);
      expect(reload).not.toHaveBeenCalled();
      vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does NOT reload when the app has mounted (HMR genuinely recovered)', () => {
      setupClearedCompileErrorWithBlankApp();
      // App mounted children before the agent finished.
      document.getElementById('app')!.appendChild(document.createElement('main'));
      broadcastProcessingState(false);
      vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);
      expect(reload).not.toHaveBeenCalled();
    });

    it('does NOT reload if a new compile error appears during the grace window', () => {
      setupClearedCompileErrorWithBlankApp();
      broadcastProcessingState(false);
      // A fresh compile error lands before the grace elapses — the overlay
      // owns this, so the reload must be cancelled.
      presentCompileError(makeParsedError({ message: 'Another error' }));
      vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);
      expect(reload).not.toHaveBeenCalled();
    });

    it('does NOT reload when no compile error was seen (healthy preview)', () => {
      const appEl = document.createElement('div');
      appEl.id = 'app';
      document.body.appendChild(appEl);
      makeEmbedded();
      // Agent does unrelated work and finishes; no compile error ever shown.
      broadcastProcessingState(true);
      broadcastProcessingState(false);
      vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);
      expect(reload).not.toHaveBeenCalled();
    });

    it('does NOT reload in standalone preview (no agent to fix it)', () => {
      const appEl = document.createElement('div');
      appEl.id = 'app';
      document.body.appendChild(appEl);
      // jsdom default: window.parent === window → standalone.
      presentCompileError(makeParsedError());
      clearCompileError();
      vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);
      expect(reload).not.toHaveBeenCalled();
    });

    it('caps consecutive reloads so an unfixable parse error cannot loop', () => {
      setupClearedCompileErrorWithBlankApp();
      // The mocked reload leaves state intact, so each finished turn on a
      // still-blank app re-evaluates the budget.
      for (let attempt = 0; attempt < MAX_CONSECUTIVE_RECOVERY_RELOADS + 2; attempt++) {
        broadcastProcessingState(true);
        broadcastProcessingState(false);
        vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);
      }
      expect(reload).toHaveBeenCalledTimes(MAX_CONSECUTIVE_RECOVERY_RELOADS);
    });

    it('clears the reload budget after a later clean mount', async () => {
      sessionStorage.setItem('airo-dev-compile-recovery-reload', JSON.stringify({ count: 1 }));
      expect(sessionStorage.length).toBe(1);
      const appEl = document.createElement('div');
      appEl.id = 'app';
      document.body.appendChild(appEl);
      resetErrorClientForTest();

      vi.resetModules();
      await import('../error-client');
      appEl.appendChild(document.createElement('main'));
      await Promise.resolve();

      expect(sessionStorage.length).toBe(0);
    });

    it('clears the reload budget immediately when the app is already mounted', async () => {
      sessionStorage.setItem('airo-dev-compile-recovery-reload', JSON.stringify({ count: 1 }));
      const appEl = document.createElement('div');
      appEl.id = 'app';
      appEl.appendChild(document.createElement('main'));
      document.body.appendChild(appEl);
      resetErrorClientForTest();

      vi.resetModules();
      await import('../error-client');

      expect(sessionStorage.length).toBe(0);
    });

    it('does NOT reload when sessionStorage cannot be read', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(function warn() {});
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function getItem() {
        throw new Error('storage unavailable');
      });
      setupClearedCompileErrorWithBlankApp();
      broadcastProcessingState(false);
      vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);

      expect(reload).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        '[dev-tools] compile-error recovery reload disabled: failed to read sessionStorage budget',
        expect.any(Error),
      );
    });

    it('cancels a pending reload during teardown', () => {
      setupClearedCompileErrorWithBlankApp();
      broadcastProcessingState(false);
      resetErrorClientForTest();
      vi.advanceTimersByTime(RECOVERY_RELOAD_GRACE_MS);

      expect(reload).not.toHaveBeenCalled();
    });
  });

  describe('render-success beacon (scheduleRenderSuccessCheck)', () => {
    // `scheduleRenderSuccessCheck` is only invoked from this module's
    // top-level init and from the vite:afterUpdate HMR handler (which
    // never registers under vitest, since `import.meta.hot` is undefined
    // there). Re-importing the module fresh re-triggers the top-level
    // `scheduleRenderSuccessCheck(getCurrentCycleId())` call so each test
    // exercises a real, freshly-scheduled beacon.
    afterEach(() => {
      document.body.innerHTML = '';
    });

    function mountApp(): void {
      const appEl = document.createElement('div');
      appEl.id = 'app';
      appEl.appendChild(document.createElement('main'));
      document.body.appendChild(appEl);
    }

    function renderSuccessCalls(fakeParent: { postMessage: ReturnType<typeof vi.fn> }) {
      return fakeParent.postMessage.mock.calls.filter(
        ([message]) => (message as { type?: string })?.type === 'render-success',
      );
    }

    it('posts render-success after the quiet window when the app mounted cleanly', async () => {
      mountApp();
      const fakeParent = makeEmbedded();

      vi.resetModules();
      await import('../error-client');

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);

      expect(renderSuccessCalls(fakeParent).length).toBe(1);
    });

    it('does NOT post render-success when the app never mounted', async () => {
      // No #app element in the document.
      const fakeParent = makeEmbedded();

      vi.resetModules();
      await import('../error-client');

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });

    it('does NOT post render-success when an error was recorded for the current cycle', async () => {
      mountApp();
      const fakeParent = makeEmbedded();

      vi.resetModules();
      await import('../error-client');
      const { markCurrentCycleErrored } = await import('../cycle-state');
      markCurrentCycleErrored();

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });

    it('does NOT post render-success once the cycle has advanced past the scheduled one', async () => {
      mountApp();
      const fakeParent = makeEmbedded();

      vi.resetModules();
      await import('../error-client');
      const { advanceCycleId } = await import('../cycle-state');
      advanceCycleId();

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });

    function emptyAppRoot(): HTMLElement {
      const appEl = document.createElement('div');
      appEl.id = 'app';
      document.body.appendChild(appEl);
      return appEl;
    }

    it('posts render-success once #app mounts after the quiet window', async () => {
      const appEl = emptyAppRoot();
      const fakeParent = makeEmbedded();
      vi.resetModules();
      await import('../error-client');
      const { getCurrentCycleId } = await import('../cycle-state');
      const cycleId = getCurrentCycleId();

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);
      expect(renderSuccessCalls(fakeParent).length).toBe(0);

      appEl.appendChild(document.createElement('main'));
      await Promise.resolve();
      expect(renderSuccessCalls(fakeParent).length).toBe(0);
      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);

      const calls = renderSuccessCalls(fakeParent);
      expect(calls.length).toBe(1);
      expect(calls[0][0]).toEqual({ type: 'render-success', cycleId });
    });

    it('does NOT post for a cycle superseded while waiting for mount', async () => {
      const appEl = emptyAppRoot();
      const fakeParent = makeEmbedded();
      vi.resetModules();
      await import('../error-client');
      const { advanceCycleId } = await import('../cycle-state');

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);
      advanceCycleId();
      appEl.appendChild(document.createElement('main'));
      await Promise.resolve();

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });

    it('does NOT post when the cycle errors before the late mount', async () => {
      const appEl = emptyAppRoot();
      const fakeParent = makeEmbedded();
      vi.resetModules();
      await import('../error-client');
      const { markCurrentCycleErrored } = await import('../cycle-state');

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);
      markCurrentCycleErrored();
      appEl.appendChild(document.createElement('main'));
      await Promise.resolve();

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });

    it('does NOT post when the cycle errors within the quiet window after a late mount', async () => {
      const appEl = emptyAppRoot();
      const fakeParent = makeEmbedded();
      vi.resetModules();
      await import('../error-client');
      const { markCurrentCycleErrored } = await import('../cycle-state');

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);
      appEl.appendChild(document.createElement('main'));
      await Promise.resolve();
      markCurrentCycleErrored();
      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });

    it('does NOT post when #app empties again within the quiet window after a late mount', async () => {
      const appEl = emptyAppRoot();
      const fakeParent = makeEmbedded();
      vi.resetModules();
      await import('../error-client');

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);
      appEl.appendChild(document.createElement('main'));
      await Promise.resolve();
      appEl.replaceChildren();
      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS);

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });

    it('stops waiting after RENDER_SUCCESS_MOUNT_WAIT_MS when #app never mounts', async () => {
      const appEl = emptyAppRoot();
      const fakeParent = makeEmbedded();
      vi.resetModules();
      await import('../error-client');

      vi.advanceTimersByTime(RENDER_SUCCESS_QUIET_WINDOW_MS + RENDER_SUCCESS_MOUNT_WAIT_MS);
      appEl.appendChild(document.createElement('main'));
      await Promise.resolve();

      expect(renderSuccessCalls(fakeParent).length).toBe(0);
    });
  });
});

function makeEvent(
  type: string,
  isProcessing: unknown,
  origin: string,
): MessageEvent {
  return new MessageEvent('message', {
    data: { type, isProcessing },
    origin,
  });
}

describe('hmrGateMessagePayload', () => {
  it('returns { active: true } for a valid AGENT_PROCESSING_STATE with isProcessing true', () => {
    const e = makeEvent('AGENT_PROCESSING_STATE', true, 'http://localhost:3000');
    expect(hmrGateMessagePayload(e)).toEqual({ active: true });
  });

  it('returns { active: false } for a valid AGENT_PROCESSING_STATE with isProcessing false', () => {
    const e = makeEvent('AGENT_PROCESSING_STATE', false, 'http://localhost:3000');
    expect(hmrGateMessagePayload(e)).toEqual({ active: false });
  });

  it('coerces isProcessing to boolean', () => {
    expect(hmrGateMessagePayload(makeEvent('AGENT_PROCESSING_STATE', 1, 'http://localhost:3000'))).toEqual({ active: true });
    expect(hmrGateMessagePayload(makeEvent('AGENT_PROCESSING_STATE', 0, 'http://localhost:3000'))).toEqual({ active: false });
  });

  it('returns null when the origin is empty', () => {
    const e = new MessageEvent('message', {
      data: { type: 'AGENT_PROCESSING_STATE', isProcessing: true },
      origin: '',
    });
    expect(hmrGateMessagePayload(e)).toBeNull();
  });

  it('returns null when the origin is not in the allowed set', () => {
    const e = makeEvent('AGENT_PROCESSING_STATE', true, 'https://evil.example.com');
    expect(hmrGateMessagePayload(e)).toBeNull();
  });

  it('returns null for an unrelated message type from an allowed origin', () => {
    const e = makeEvent('SOME_OTHER_TYPE', true, 'http://localhost:3000');
    expect(hmrGateMessagePayload(e)).toBeNull();
  });
});

describe('preview content changed', () => {
  afterEach(() => {
    Object.defineProperty(window, 'parent', { value: window, configurable: true });
  });

  it('posts PREVIEW_CONTENT_CHANGED on update and full-reload without the audit drawer', () => {
    const parent = makeEmbedded();
    handlePreviewBeforeUpdate();
    handlePreviewBeforeFullReload();
    const messages = parent.postMessage.mock.calls.map((call) => call[0] as { type?: string; kind?: string });
    expect(messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'PREVIEW_CONTENT_CHANGED', kind: 'update' }),
      expect.objectContaining({ type: 'PREVIEW_CONTENT_CHANGED', kind: 'full-reload' }),
    ]));
  });
});
