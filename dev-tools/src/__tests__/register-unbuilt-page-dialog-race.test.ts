/**
 * @vitest-environment jsdom
 */
/* global Window, setTimeout */
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerUnbuiltPageDialogListener } from '../register-unbuilt-page-dialog';

type DialogModules = [
  typeof import('react'),
  typeof import('react-dom/client'),
  typeof import('../BuildPageDialog'),
];

class Deferred<T> {
  readonly promise: Promise<T>;
  resolve: (value: T) => void = (): void => {};
  reject: (reason: unknown) => void = (): void => {};

  constructor() {
    this.promise = new Promise<T>((resolve: (value: T) => void, reject: (reason: unknown) => void): void => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }
}

function dispatchUnbuiltPageClick(path: string): void {
  window.dispatchEvent(new CustomEvent('unbuilt-page-click', { detail: { path } }));
}

async function loadDialogModules(): Promise<DialogModules> {
  return Promise.all([
    import('react'),
    import('react-dom/client'),
    import('../BuildPageDialog'),
  ]);
}

async function flushMicrotasks(): Promise<void> {
  for (let tick: number = 0; tick < 5; tick += 1) {
    await Promise.resolve();
  }
}

describe('registerUnbuiltPageDialogListener import races', (): void => {
  let unregister: (() => void) | null;

  beforeEach((): void => {
    unregister = null;
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: { postMessage: vi.fn() } as unknown as Window,
    });
  });

  afterEach((): void => {
    unregister?.();
    document.getElementById('airo-build-page-dialog')?.remove();
    vi.restoreAllMocks();
  });

  it('does not mount after cleanup when a pending import resolves', async (): Promise<void> => {
    const modules: DialogModules = await loadDialogModules();
    const importGate: Deferred<DialogModules> = new Deferred<DialogModules>();
    const promiseAllSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(Promise, 'all')
      .mockReturnValueOnce(importGate.promise as never);
    unregister = registerUnbuiltPageDialogListener();
    dispatchUnbuiltPageClick('/about');
    expect(promiseAllSpy).toHaveBeenCalledTimes(1);
    promiseAllSpy.mockRestore();

    unregister();
    unregister = null;
    await act(async (): Promise<void> => {
      importGate.resolve(modules);
      await flushMicrotasks();
    });

    expect(document.getElementById('airo-build-page-dialog')).toBeNull();
  });

  it('does not let an older pending click replace a newer dialog', async (): Promise<void> => {
    const modules: DialogModules = await loadDialogModules();
    const olderImport: Deferred<DialogModules> = new Deferred<DialogModules>();
    const newerImport: Deferred<DialogModules> = new Deferred<DialogModules>();
    const promiseAllSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(Promise, 'all')
      .mockReturnValueOnce(olderImport.promise as never)
      .mockReturnValueOnce(newerImport.promise as never);
    const appendChildSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(document.body, 'appendChild');
    unregister = registerUnbuiltPageDialogListener();
    dispatchUnbuiltPageClick('/older');
    dispatchUnbuiltPageClick('/newer');
    expect(promiseAllSpy).toHaveBeenCalledTimes(2);
    promiseAllSpy.mockRestore();

    await act(async (): Promise<void> => {
      newerImport.resolve(modules);
      await flushMicrotasks();
    });
    await act(async (): Promise<void> => {
      olderImport.resolve(modules);
      await flushMicrotasks();
    });

    expect(appendChildSpy).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain('Newer is planned for your project');

    unregister();
    unregister = null;
    expect(document.getElementById('airo-build-page-dialog')).toBeNull();
  });

  it('does not report a rejected stale import after cleanup', async (): Promise<void> => {
    const importGate: Deferred<DialogModules> = new Deferred<DialogModules>();
    const promiseAllSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(Promise, 'all')
      .mockReturnValueOnce(importGate.promise as never);
    unregister = registerUnbuiltPageDialogListener();
    dispatchUnbuiltPageClick('/about');
    expect(promiseAllSpy).toHaveBeenCalledTimes(1);
    promiseAllSpy.mockRestore();
    const setTimeoutSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(globalThis, 'setTimeout').mockImplementation(
      (): ReturnType<typeof setTimeout> => 1 as unknown as ReturnType<typeof setTimeout>,
    );
    const observedRejection: Promise<void> = importGate.promise.then(
      (): void => {},
      (): void => {},
    );

    unregister();
    unregister = null;
    importGate.reject(new Error('late import failure'));
    await observedRejection;
    await flushMicrotasks();

    expect(setTimeoutSpy).not.toHaveBeenCalled();
  });

  it('reports a current import rejection asynchronously', async (): Promise<void> => {
    const importGate: Deferred<DialogModules> = new Deferred<DialogModules>();
    const promiseAllSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(Promise, 'all')
      .mockReturnValueOnce(importGate.promise as never);
    unregister = registerUnbuiltPageDialogListener();
    dispatchUnbuiltPageClick('/about');
    expect(promiseAllSpy).toHaveBeenCalledTimes(1);
    promiseAllSpy.mockRestore();
    const setTimeoutSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(globalThis, 'setTimeout').mockImplementation(
      (): ReturnType<typeof setTimeout> => 1 as unknown as ReturnType<typeof setTimeout>,
    );
    const observedRejection: Promise<void> = importGate.promise.then(
      (): void => {},
      (): void => {},
    );
    const importError: Error = new Error('current import failure');

    importGate.reject(importError);
    await observedRejection;
    await flushMicrotasks();

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
    const rethrow: () => void = setTimeoutSpy.mock.calls[0]?.[0] as () => void;
    expect(rethrow).toThrow(importError);
  });
});
