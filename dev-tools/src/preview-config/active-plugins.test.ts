// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ConfigEnv, Plugin, UserConfig } from 'vite';
import { activeServePluginNames, type PreviewConfigLogger } from './active-plugins';

// Unit tests for the pure plugin-resolution mirror used by the preview
// launch wrapper. `vite-preview-config.test.ts` covers the wrapper
// end-to-end against real Vite, but several cases here have no real-Vite
// equivalent there at all — not only a throwing `apply` (Vite's own config
// resolution calls that same `apply` again later and the whole server boot
// fails regardless of what this helper decides, so no assertion could run
// after it), but also a non-Promise thenable entry, a truthy non-boolean
// `apply` return, `apply: false`, and `config.mode` precedence including an
// empty-string mode — real Vite's own equivalent behavior for several of
// these is awkward or impossible to force through `createServer` alone.

const emptyConfig: UserConfig = {};

// A stub logger for every case that doesn't assert on log output itself —
// `logger` is a required parameter (the one production caller always has
// one; an optional parameter let that caller silently drop the only trace
// of the apply()-threw fallback with no compile-time signal).
const noopLogger: PreviewConfigLogger = { warn: (): void => {} };

function makePlugin(name: string, apply?: Plugin['apply']): Plugin {
  return apply === undefined ? { name } : { name, apply };
}

describe('activeServePluginNames', () => {
  it('counts a plugin with no apply as active', async () => {
    const names: Set<string> = await activeServePluginNames([makePlugin('a')], emptyConfig, 'development', noopLogger);
    expect(names.has('a')).toBe(true);
  });

  it("counts a plugin with apply: 'serve' as active", async () => {
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', 'serve')],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(true);
  });

  it("does not count a plugin with apply: 'build' as active", async () => {
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', 'build')],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(false);
  });

  it('counts a plugin whose apply() returns true for serve as active', async () => {
    const apply: (config: UserConfig, env: ConfigEnv) => boolean = (_config, env) => env.command === 'serve';
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', apply)],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(true);
  });

  it('does not count a plugin whose apply() returns false as active', async () => {
    const apply: () => boolean = () => false;
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', apply)],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(false);
  });

  it('does not count a plugin whose apply() throws as active — a duplicate beats a missing HMR gate', async () => {
    const apply: () => boolean = () => {
      throw new Error('boom');
    };
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', apply)],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(false);
  });

  it('logs through the given logger (not console.warn) when apply() throws, without naming the plugin', async () => {
    // plugin.name is customer-authored free text (the plugin's author, or
    // the customer for an inline plugin object, can set it to anything,
    // including an email address) — never logged, even as an otherwise
    // harmless-looking identifier like 'throwing-plugin' here.
    const apply: () => boolean = () => {
      throw new Error('boom');
    };
    const warnings: string[] = [];
    const logger: PreviewConfigLogger = { warn: (msg: string): void => void warnings.push(msg) };
    await activeServePluginNames([makePlugin('throwing-plugin', apply)], emptyConfig, 'development', logger);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('preview_config.plugin_apply.failed');
    expect(warnings[0]).not.toContain('throwing-plugin');
  });

  it('logs only an allowlisted error class, never the plugin name, message, stack or a non-Error fallback string — all four can be customer-authored text', async () => {
    // A customer's apply() is a closure over their own config, so a thrown
    // Error's message or stack can quote whatever the customer wrote there
    // — a comment, a value copied from an email, anything. plugin.name is
    // free text too: an inline plugin object's name field, or a published
    // plugin's own choice, can be set to anything. err.constructor.name is
    // the same hazard: a customer can define their own Error subclass named
    // however they like. Only a name on the fixed SAFE_ERROR_CLASS_NAMES
    // allowlist (built-in subclasses only) is safe to log verbatim.
    const reservedDetail: string = 'reserved-example@example.com boom detail with a stack trace';
    const apply: () => boolean = () => {
      throw new Error(reservedDetail);
    };
    const warnings: string[] = [];
    const logger: PreviewConfigLogger = { warn: (msg: string): void => void warnings.push(msg) };
    await activeServePluginNames(
      [makePlugin('contact-reserved-example@example.com-if-this-breaks', apply)],
      emptyConfig,
      'development',
      logger
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('Error');
    expect(warnings[0]).not.toContain(reservedDetail);
    expect(warnings[0]).not.toContain('boom');
    expect(warnings[0]).not.toContain('@');
    expect(warnings[0]).not.toMatch(/\bat\b/);
  });

  it('falls back to the fixed name Error for a customer-defined Error subclass, never the real constructor name', async () => {
    // A customer can name their own Error subclass anything, including
    // customer-identifying text — err.constructor.name is not a fixed,
    // code-defined set the way plain built-in subclasses are.
    class ContactReservedExampleAtExampleDotComError extends Error {}
    const apply: () => boolean = () => {
      throw new ContactReservedExampleAtExampleDotComError('boom');
    };
    const warnings: string[] = [];
    const logger: PreviewConfigLogger = { warn: (msg: string): void => void warnings.push(msg) };
    await activeServePluginNames([makePlugin('a', apply)], emptyConfig, 'development', logger);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('threw Error');
    expect(warnings[0]).not.toContain('ContactReservedExampleAtExampleDotComError');
    expect(warnings[0]).not.toContain('reserved-example');
  });

  it('logs a built-in Error subclass name verbatim when apply() throws one', async () => {
    const apply: () => boolean = () => {
      throw new TypeError('boom');
    };
    const warnings: string[] = [];
    const logger: PreviewConfigLogger = { warn: (msg: string): void => void warnings.push(msg) };
    await activeServePluginNames([makePlugin('a', apply)], emptyConfig, 'development', logger);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('TypeError');
  });

  it('logs typeof err, never String(err), when apply() throws a non-Error value', async () => {
    const reservedDetail: string = 'thrown-reserved-example@example.com';
    const apply: () => boolean = () => {
      // Deliberately a non-Error throw: String(err) on this value would
      // itself carry the reserved detail into the log, same hazard as the
      // Error.message case above.
      throw reservedDetail;
    };
    const warnings: string[] = [];
    const logger: PreviewConfigLogger = { warn: (msg: string): void => void warnings.push(msg) };
    await activeServePluginNames([makePlugin('a', apply)], emptyConfig, 'development', logger);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('string');
    expect(warnings[0]).not.toContain(reservedDetail);
    expect(warnings[0]).not.toContain('@');
  });

  it('awaits a Promise.resolve([plugin]) entry', async () => {
    const names: Set<string> = await activeServePluginNames(
      [Promise.resolve([makePlugin('a')])],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(true);
  });

  it('flattens a nested array and drops falsy entries', async () => {
    const names: Set<string> = await activeServePluginNames(
      [[makePlugin('a'), false, null, undefined]],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(true);
    expect(names.size).toBe(1);
  });

  it('calls apply() the same way Vite does: { ...config, mode } and the full ConfigEnv', async () => {
    // Vite's own resolveConfig calls `p.apply({ ...config, mode }, configEnv)`
    // with configEnv = { mode, command, isSsrBuild, isPreview } — mirroring
    // only { command, mode } here would wrongly skip a customer apply() that
    // reads config.mode or env.isSsrBuild/isPreview, counting an active
    // plugin as inactive and silently adding a duplicate.
    const customer: UserConfig = { base: '/custom/' };
    let seenConfig: (UserConfig & { mode?: string }) | undefined;
    let seenEnv: ConfigEnv | undefined;
    const apply: (config: UserConfig & { mode?: string }, env: ConfigEnv) => boolean = (config, env) => {
      seenConfig = config;
      seenEnv = env;
      return true;
    };
    await activeServePluginNames([makePlugin('a', apply)], customer, 'production', noopLogger);
    expect(seenConfig).toEqual({ base: '/custom/', mode: 'production' });
    expect(seenEnv).toEqual({ command: 'serve', mode: 'production', isSsrBuild: false, isPreview: false });
  });

  it('counts a plugin whose apply() returns a truthy non-boolean as active, matching Vite\'s plain filter', async () => {
    const apply: () => string = () => 'yes';
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', apply as unknown as Plugin['apply'])],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(true);
  });

  it('awaits a non-Promise thenable entry, matching Vite\'s asyncFlatten', async () => {
    const thenable: { then: (resolve: (value: Plugin[]) => void) => void } = {
      then: (resolve: (value: Plugin[]) => void): void => resolve([makePlugin('a')]),
    };
    const names: Set<string> = await activeServePluginNames([thenable], emptyConfig, 'development', noopLogger);
    expect(names.has('a')).toBe(true);
  });

  it('returns an empty set for undefined plugins', async () => {
    const names: Set<string> = await activeServePluginNames(undefined, emptyConfig, 'development', noopLogger);
    expect(names.size).toBe(0);
  });

  it('ignores an entry whose name is not a string', async () => {
    const names: Set<string> = await activeServePluginNames(
      [{ name: 123 } as unknown as Plugin],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.size).toBe(0);
  });

  it('counts a plugin with apply: false as active, matching Vite\'s plain !p.apply check', async () => {
    // Vite's filter is `if (!p.apply) return true;` — any falsy apply, not
    // only undefined, counts as active. A loosely-typed customer plugin
    // (plain JS, not vite's Plugin type) could set apply: false or null;
    // treating that as "call it" throws a TypeError and wrongly skips the
    // plugin as inactive, adding a silent duplicate.
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', false as unknown as Plugin['apply'])],
      emptyConfig,
      'development',
      noopLogger
    );
    expect(names.has('a')).toBe(true);
  });

  it("prefers the customer config's own mode over the mode this helper was called with", async () => {
    // Vite computes `mode = inlineConfig.mode || config.mode || mode` before
    // filtering plugins, so an unset config.mode falls through to mode and
    // a set one wins over it. This helper models only the config.mode-vs-
    // mode half of that (`config.mode || mode`) — it does not model
    // inlineConfig.mode (an explicit CLI --mode), which the wrapper has no
    // way to distinguish from its own default mode value.
    const customer: UserConfig = { mode: 'production' };
    let seenMode: string | undefined;
    const apply: (config: UserConfig & { mode?: string }, env: ConfigEnv) => boolean = (config, env) => {
      seenMode = env.mode;
      return config.mode === 'production';
    };
    const names: Set<string> = await activeServePluginNames(
      [makePlugin('a', apply)],
      customer,
      'development',
      noopLogger
    );
    expect(seenMode).toBe('production');
    expect(names.has('a')).toBe(true);
  });

  it('falls through an empty-string config.mode to the called-with mode, matching ||, not ??', async () => {
    const customer: UserConfig = { mode: '' };
    let seenMode: string | undefined;
    const apply: (config: UserConfig, env: ConfigEnv) => boolean = (_config, env) => {
      seenMode = env.mode;
      return true;
    };
    await activeServePluginNames([makePlugin('a', apply)], customer, 'development', noopLogger);
    expect(seenMode).toBe('development');
  });
});
