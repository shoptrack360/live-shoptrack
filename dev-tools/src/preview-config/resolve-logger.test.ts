// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Logger, UserConfig } from 'vite';
import { resolvePreviewLogger } from './resolve-logger';

function makeStubLogger(): Logger {
  return {
    info: (): void => {},
    warn: (): void => {},
    warnOnce: (): void => {},
    error: (): void => {},
    clearScreen: (): void => {},
    hasWarned: false,
    hasErrorLogged: (): boolean => false,
  };
}

describe('resolvePreviewLogger', () => {
  it("returns the customer's own customLogger unchanged when one is set", () => {
    const customLogger: Logger = makeStubLogger();
    const customer: UserConfig = { customLogger };
    expect(resolvePreviewLogger(customer)).toBe(customLogger);
  });

  it('builds a default logger when the customer sets no customLogger', () => {
    const customer: UserConfig = {};
    const logger: Logger = resolvePreviewLogger(customer);
    expect(typeof logger.warn).toBe('function');
  });

  it("silences warn output when the customer's logLevel is 'silent'", () => {
    const customer: UserConfig = { logLevel: 'silent' };
    const logger: Logger = resolvePreviewLogger(customer);
    const captured: unknown[][] = [];
    const original: typeof console.warn = console.warn;
    console.warn = (...args: unknown[]): void => {
      captured.push(args);
    };
    try {
      logger.warn('should not print under silent logLevel');
    } finally {
      console.warn = original;
    }
    expect(captured).toHaveLength(0);
  });
});
