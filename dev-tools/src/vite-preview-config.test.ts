// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  build,
  createServer,
  resolveConfig,
  type Alias,
  type ConfigEnv,
  type Plugin,
  type ResolvedConfig,
  type UserConfig,
  type ViteDevServer,
} from 'vite';

// Real-Vite boundary tests for the preview launch wrapper. dev-supervisor
// passes the wrapper (`dev-tools/vite.preview.config.mjs`) as the preview
// dev server's `--config` target when `internal/previewlaunch` selects
// injection for a project — launching the dev server with
// `--config dev-tools/vite.preview.config.mjs` instead of the customer's
// own `vite.config`; the wrapper loads the customer config, adds dev tools
// and the HMR gate only when not already active, and hands Vite the
// customer config file to watch for restarts.
// Runs in CI through the blanket "Run v8 template unit tests" step in
// docker-build-v8-template.yml, which includes dev-tools/**; excluded from
// customer apps like every *.test.* file.
const templateRoot: string = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const wrapperConfigFile: string = path.join(templateRoot, 'dev-tools', 'vite.preview.config.mjs');

const createdFixtures: string[] = [];

/**
 * Imports the wrapper's default export directly, bypassing module caching
 * so each call re-evaluates the module's top-level `const root =
 * process.cwd()` against the caller's current cwd. A random query string
 * (not Date.now()) guarantees a unique import specifier on every call:
 * two calls landing in the same millisecond would otherwise collide and
 * silently reuse a stale module instance — in production this module is
 * loaded exactly once per process, so nothing exercises that collision
 * outside tests that import it more than once.
 */
async function importWrapperFresh(): Promise<{ default: (env: ConfigEnv) => Promise<UserConfig> }> {
  return import(`${pathToFileURL(wrapperConfigFile).href}?t=${randomUUID()}`);
}

afterEach(async () => {
  await Promise.all(
    createdFixtures.splice(0).map((dir: string): Promise<void> => rm(dir, { recursive: true, force: true }))
  );
});

/**
 * `mkdtemp` plus `realpath`: on macOS, `os.tmpdir()` resolves through a
 * `/var` -> `/private/var` symlink. Vite/Rollup re-resolve `root` internally
 * (forced by the symlinked `node_modules`/`dev-tools` fixtures below),
 * so passing the un-resolved path as `root` makes its relative-path math
 * disagree with itself. Always create fixtures through this helper.
 */
async function mkdtempReal(prefix: string): Promise<string> {
  const dir: string = await mkdtemp(path.join(tmpdir(), prefix));
  return realpath(dir);
}

/**
 * An isolated fixture app root with `node_modules` and `dev-tools` symlinked
 * back to the real template install, so the wrapper under test and the real
 * platform plugin factories resolve exactly as they do in production — never
 * a copy or a mock. Only `vite.config.<ext>` is unique per fixture.
 */
async function createFixture(configSource: string, ext: string): Promise<string> {
  const dir: string = await mkdtempReal('preview-config-');
  createdFixtures.push(dir);
  await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', type: 'module' }, null, 2));
  await symlink(path.join(templateRoot, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  await symlink(path.join(templateRoot, 'dev-tools'), path.join(dir, 'dev-tools'), 'dir');
  await writeFile(path.join(dir, `vite.config.${ext}`), configSource);
  return dir;
}

/**
 * Boots the wrapper against `fixtureDir` with Vite's real config resolution.
 * The wrapper reads `process.cwd()` (not Vite's `root` option) to anchor its
 * own `loadConfigFromFile` call — once dev-supervisor opts a project in, it
 * always starts the wrapper with cwd at the app root — so tests must
 * `chdir` into the fixture for the duration of the call. `vite` itself is a
 * plain import, which Node resolves independently of `process.cwd()`.
 */
async function withServer<T>(fixtureDir: string, fn: (server: ViteDevServer) => Promise<T>): Promise<T> {
  const previousCwd: string = process.cwd();
  process.chdir(fixtureDir);
  try {
    const server: ViteDevServer = await createServer({
      root: fixtureDir,
      configFile: wrapperConfigFile,
      mode: 'development',
      logLevel: 'silent',
      server: { middlewareMode: true },
    });
    try {
      return await fn(server);
    } finally {
      await server.close();
    }
  } finally {
    process.chdir(previousCwd);
  }
}

/**
 * Boots the wrapper against `fixtureDir` in a fresh child process and
 * returns its exit status and stderr. For assertions that need to observe
 * console output the wrapper itself produces (a deprecation warning, a
 * logger call): vitest's own tooling can already have the relevant module
 * loaded once per worker, so an in-process `vi.spyOn(console, 'warn')`
 * observes nothing for output coming from the wrapper's dynamically
 * bundled, freshly `import()`-ed module. A fresh process also matches how
 * dev-supervisor is intended to launch this wrapper once it opts a project
 * in: once per server start, never sharing a module cache.
 */
interface ChildBootResult {
  status: number | null;
  stderr: string;
  error?: Error;
}

async function bootInChildProcess(fixtureDir: string): Promise<ChildBootResult> {
  const bootScript: string =
    `import { createServer } from 'vite';\n` +
    `const server = await createServer({\n` +
    `  root: ${JSON.stringify(fixtureDir)},\n` +
    `  configFile: ${JSON.stringify(wrapperConfigFile)},\n` +
    `  mode: 'development',\n` +
    `  logLevel: 'silent',\n` +
    `  server: { middlewareMode: true },\n` +
    `});\n` +
    `await server.close();\n` +
    `process.exit(0);\n`;
  const bootScriptPath: string = path.join(fixtureDir, 'boot.mjs');
  await writeFile(bootScriptPath, bootScript);

  // A hung boot would otherwise block this worker's event loop forever:
  // spawnSync blocks synchronously, so vitest's own 60000 ms test timeout
  // can never fire to catch it. killSignal ensures a timed-out child is
  // actually gone, not left running past this process's own end.
  return spawnSync(process.execPath, [bootScriptPath], {
    cwd: fixtureDir,
    encoding: 'utf8',
    timeout: 50000,
    killSignal: 'SIGKILL',
  });
}

function platformPluginNames(server: ViteDevServer): string[] {
  return platformPluginNamesIn(server.config.plugins.map((plugin: Plugin): string => plugin.name));
}

function platformPluginNamesIn(names: readonly string[]): string[] {
  return names.filter((name: string): boolean => name === 'dev-tools-injector' || name === 'airo-hmr-gate');
}

describe('preview launch wrapper — vite resolution', () => {
  it('never prints the CJS build deprecation warning on preview dev-server start', async () => {
    // Vite's own `require('vite')` (its CJS entry, index.cjs) calls
    // warnCjsUsage() at module load and writes straight to console.warn,
    // bypassing Vite's own logLevel. A self-repair agent reads preview
    // output; this line has no business appearing in it. Node only runs a
    // CommonJS module's top-level code once per resolved path, which is why
    // this needs bootInChildProcess rather than an in-process spy.
    const fixtureDir: string = await createFixture(`export default {};\n`, 'js');
    const result: ChildBootResult = await bootInChildProcess(fixtureDir);

    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).not.toContain('CJS build');
  }, 60000);
});

describe('preview launch wrapper — config shapes', () => {
  const cases: ReadonlyArray<{ name: string; ext: string; source: string }> = [
    {
      name: 'plain object',
      ext: 'js',
      source: `export default { server: { port: 4321 }, resolve: { alias: { '@fixture': '/tmp' } } };\n`,
    },
    {
      name: 'defineConfig(fn)',
      ext: 'js',
      source:
        `import { defineConfig } from 'vite';\n` +
        `export default defineConfig(() => ({ server: { port: 4321 }, resolve: { alias: { '@fixture': '/tmp' } } }));\n`,
    },
    {
      name: 'async function',
      ext: 'js',
      source:
        `export default async () => ({ server: { port: 4321 }, resolve: { alias: { '@fixture': '/tmp' } } });\n`,
    },
    {
      name: 'Promise',
      ext: 'js',
      source:
        `export default Promise.resolve({ server: { port: 4321 }, resolve: { alias: { '@fixture': '/tmp' } } });\n`,
    },
    {
      name: 'mergeConfig result',
      ext: 'js',
      source:
        `import { mergeConfig } from 'vite';\n` +
        `export default mergeConfig({ server: { port: 1 } }, { server: { port: 4321 }, resolve: { alias: { '@fixture': '/tmp' } } });\n`,
    },
    {
      name: 'typed .ts',
      ext: 'ts',
      source:
        `import { defineConfig, type UserConfig } from 'vite';\n` +
        `const config: UserConfig = { server: { port: 4321 }, resolve: { alias: { '@fixture': '/tmp' } } };\n` +
        `export default defineConfig(config);\n`,
    },
    {
      name: '__dirname with a relative import',
      ext: 'js',
      source:
        `import path from 'node:path';\n` +
        `export default { server: { port: 4321 }, resolve: { alias: { '@fixture': path.resolve(import.meta.dirname, '.') } } };\n`,
    },
  ];

  for (const testCase of cases) {
    it(`preserves server.port, resolve.alias and root for ${testCase.name}`, async () => {
      const fixtureDir: string = await createFixture(testCase.source, testCase.ext);
      await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
        expect(server.config.server.port).toBe(4321);
        expect(server.config.resolve.alias.some((a: Alias): boolean => a.find === '@fixture')).toBe(true);
        expect(server.config.root).toBe(fixtureDir);
        expect(platformPluginNames(server)).toEqual(
          expect.arrayContaining(['dev-tools-injector', 'airo-hmr-gate'])
        );
        expect(platformPluginNames(server)).toHaveLength(2);
      });
    }, 60000);
  }
});

describe('preview launch wrapper — dedupe', () => {
  it('does not duplicate a plugin the customer already registers directly', async () => {
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `export default { plugins: [hmrGatePlugin()] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server)).toEqual(['dev-tools-injector', 'airo-hmr-gate']);
    });
  }, 60000);

  it('does not duplicate a plugin registered as Promise.resolve([plugin])', async () => {
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `export default { plugins: [Promise.resolve([hmrGatePlugin()])] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server)).toEqual(['dev-tools-injector', 'airo-hmr-gate']);
    });
  }, 60000);

  it('does not duplicate a plugin registered inside a nested array, beside a falsy entry', async () => {
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `export default { plugins: [[hmrGatePlugin(), false, null]] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server)).toEqual(['dev-tools-injector', 'airo-hmr-gate']);
    });
  }, 60000);

  it('still adds the platform plugin when the same-named entry only applies to build', async () => {
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `const buildOnly = { ...hmrGatePlugin(), apply: 'build' };\n` +
        `export default { plugins: [buildOnly] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      // Two entries named 'airo-hmr-gate': the customer's build-only one
      // (which Vite itself filters out for serve) and the platform one this
      // wrapper added because the build-only entry does not count as active.
      expect(platformPluginNames(server).filter((n: string): boolean => n === 'airo-hmr-gate')).toHaveLength(1);
      expect(platformPluginNames(server)).toContain('dev-tools-injector');
    });
  }, 60000);

  it('does not duplicate devToolsPlugin when the customer registers it directly', async () => {
    const fixtureDir: string = await createFixture(
      `import { devToolsPlugin } from './dev-tools/src/vite-plugin.ts';\n` +
        `export default { plugins: [devToolsPlugin()] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server)).toEqual(['dev-tools-injector', 'airo-hmr-gate']);
    });
  }, 60000);

  it('does not duplicate either plugin for the stock template config shape', async () => {
    // Mirrors app-templates/v8/vite.config.ts: both platform plugins
    // registered together inside a mode === 'development' branch — the
    // shape most already-injected projects actually have.
    const fixtureDir: string = await createFixture(
      `import { defineConfig } from 'vite';\n` +
        `import { devToolsPlugin } from './dev-tools/src/vite-plugin.ts';\n` +
        `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `export default defineConfig(({ mode }) => ({\n` +
        `  plugins: [...(mode === 'development' ? [hmrGatePlugin(), devToolsPlugin()] : [])],\n` +
        `}));\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server)).toEqual(['dev-tools-injector', 'airo-hmr-gate']);
    });
  }, 60000);

  it('does not duplicate a plugin registered through the restore-migration IIFE wrapper shape', async () => {
    // A deleted sync migration rewrote ~147,000 customer configs into
    // exactly this IIFE before being paused and removed — the shape most
    // already-migrated projects still carry today, and the one most likely
    // to produce a duplicate plugin registration. Vite's own
    // loadConfigFromFile already resolves
    // this down to a plain merged config (`await (typeof configExport ===
    // 'function' ? configExport(configEnv) : configExport)`) before this
    // wrapper ever sees it, so this collapses to the same `customer.plugins`
    // shape as direct registration above — kept anyway as an explicit,
    // verbatim regression guard against that Vite resolution behavior or
    // mergeConfig's array-merge semantics changing silently.
    const fixtureDir: string = await createFixture(
      `import { mergeConfig } from 'vite';\n` +
        `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `export default ((configValue, mergeResolvedConfig) =>\n` +
        `  typeof configValue === 'function'\n` +
        `    ? async (...configArgs) => mergeResolvedConfig(await configValue(...configArgs))\n` +
        `    : (async () => mergeResolvedConfig(await configValue))()\n` +
        `)({ server: { port: 4321 } }, (resolvedConfig) =>\n` +
        `  mergeConfig(resolvedConfig, { plugins: [hmrGatePlugin()] })\n` +
        `);\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server).filter((n: string): boolean => n === 'airo-hmr-gate')).toHaveLength(1);
      expect(platformPluginNames(server)).toContain('dev-tools-injector');
    });
  }, 60000);

  // A customer plugin whose own apply() throws is covered by
  // `active-plugins.test.ts`, not here: Vite's own config resolution calls
  // that same apply() again later regardless of what this wrapper decides,
  // so the whole server boot fails before this suite could observe anything
  // — that failure is pre-existing Vite behaviour, not something this
  // wrapper introduces or can prevent.

  it('still installs exactly one HMR gate when the customer apply() flips once this wrapper adds its own plugins', async () => {
    // Regression for a dedupe check run against the wrong config shape. The
    // customer's apply() here returns true only when it is the sole plugin —
    // true against the raw customer.plugins array this wrapper used to check
    // first, but false once this wrapper's own plugins are appended, which
    // is the array Vite's own plugin filter actually evaluates apply()
    // against. A naive single-pass check sees "customer's gate active" and
    // skips adding the platform one; Vite then independently re-evaluates
    // the same apply() against the longer array, gets false, and drops the
    // customer's copy too — installing zero HMR gates, which breaks Edit
    // mode. (apply: 'serve' alone could never reproduce this: only a
    // function apply whose result depends on the final plugin count can.)
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `const conditional = { ...hmrGatePlugin(), apply: (config) => config.plugins.filter(p => p.name !== 'airo-render-receipts').length === 1 };\n` +
        `export default { plugins: [conditional] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      const names: string[] = server.config.plugins.map((plugin: Plugin): string => plugin.name);
      expect(names.filter((name: string): boolean => name === 'airo-hmr-gate')).toHaveLength(1);
      expect(names.filter((name: string): boolean => name === 'dev-tools-injector')).toHaveLength(1);
    });
  }, 60000);

  it('still installs exactly one HMR gate when the customer apply() flips the other way, once this wrapper adds its own plugins', async () => {
    // The mirror of the test above. This customer apply() returns false
    // against the shorter raw customer.plugins array (one entry), so a
    // single pass against that array alone decides the customer's copy is
    // inactive and adds the platform one — but once the platform plugins
    // are actually appended, Vite's own final filter re-evaluates this same
    // apply() against the longer array and now returns true, activating the
    // customer's copy too. A fix that only re-checks the "customer active
    // in the raw config" direction (the test above) never revisits this
    // plugin, because the raw-config check already said "not active" and
    // moved on — so it still installs two HMR gates here.
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `const conditional = { ...hmrGatePlugin(), apply: (config) => config.plugins.filter(p => p.name !== 'airo-render-receipts').length > 1 };\n` +
        `export default { plugins: [conditional] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      const names: string[] = server.config.plugins.map((plugin: Plugin): string => plugin.name);
      expect(names.filter((name: string): boolean => name === 'airo-hmr-gate')).toHaveLength(1);
      expect(names.filter((name: string): boolean => name === 'dev-tools-injector')).toHaveLength(1);
    });
  }, 60000);

  it('reaches a fixed point only a search trying more than 3 decisions, following the path from "include both", can find', async () => {
    // Two customer plugins, named exactly like the platform plugins, whose
    // apply() predicates are each active at two specific final-array
    // lengths. Exhaustive enumeration of all 4 possible decisions (verified
    // by hand before writing this test) shows exactly one — "include only
    // airo-hmr-gate" — lands on a final array where each name has exactly
    // one surviving copy; the other 3 decisions each have a missing or
    // duplicated name. That one correct decision is reachable from "include
    // both," but only as the *fourth* round of the search (round 0 tries
    // "include both," which disagrees; round 1 tries what round 0's
    // disagreement implies, which also disagrees; round 2 tries what round
    // 1 implies, which still disagrees; round 3 tries what round 2 implies,
    // and only then agrees with itself). A search capped at 3 rounds
    // (`candidates.length` + 1) exhausts one round short of finding it and
    // falls back to "include both" instead — safe (no missing gate), but
    // produces an avoidable duplicate dev-tools-injector that the correct
    // decision does not have.
    const fixtureDir: string = await createFixture(
      `const customerHmrGate = {\n` +
        `  name: 'airo-hmr-gate',\n` +
        `  apply: (config) => [3, 5].includes(config.plugins.filter(p => p.name !== 'airo-render-receipts').length),\n` +
        `};\n` +
        `const customerDevTools = {\n` +
        `  name: 'dev-tools-injector',\n` +
        `  apply: (config) => [4, 5].includes(config.plugins.filter(p => p.name !== 'airo-render-receipts').length),\n` +
        `};\n` +
        `export default { plugins: [customerHmrGate, customerDevTools] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      const names: string[] = server.config.plugins.map((plugin: Plugin): string => plugin.name);
      expect(names.filter((name: string): boolean => name === 'airo-hmr-gate')).toHaveLength(1);
      expect(names.filter((name: string): boolean => name === 'dev-tools-injector')).toHaveLength(1);
    });
  }, 60000);

  it('falls back to including both platform plugins when two customer plugins oscillate with no fixed point at all', async () => {
    // A second two-plugin customer config, this one with no fixed point
    // reachable at all (verified by exhaustive enumeration of all 4
    // possible decisions: 3 have a missing gate, the 4th — "include
    // both" — has a duplicate dev-tools-injector; there is no decision
    // with exactly one of each). "Include both" is the only one of the 4
    // that avoids a missing gate entirely, so the search falling back to
    // it on a detected non-fixed-point cycle is the best available
    // outcome here, not a residual gap.
    const fixtureDir: string = await createFixture(
      `const customerHmrGate = { name: 'airo-hmr-gate', apply: () => false };\n` +
        `const customerDevTools = {\n` +
        `  name: 'dev-tools-injector',\n` +
        `  apply: (config) => config.plugins.filter(p => p.name !== 'airo-render-receipts').length === 5,\n` +
        `};\n` +
        `export default {\n` +
        `  plugins: [customerHmrGate, customerDevTools],\n` +
        `  customLogger: {\n` +
        `    hasWarned: false,\n` +
        `    hasErrorLogged: () => false,\n` +
        `    info: (msg) => { (globalThis.__wiringTestRecorder ??= []).push(msg); },\n` +
        `    warn: () => {},\n` +
        `    warnOnce: () => {},\n` +
        `    error: () => {},\n` +
        `    clearScreen: () => {},\n` +
        `  },\n` +
        `};\n`,
      'js'
    );
    (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder = [];
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      const names: string[] = server.config.plugins.map((plugin: Plugin): string => plugin.name);
      // Neither platform plugin is ever fully missing — the one property
      // every reachable decision for this config shares is "at least one
      // copy of each name survives Vite's final filter."
      expect(names.filter((name: string): boolean => name === 'airo-hmr-gate').length).toBeGreaterThanOrEqual(1);
      expect(names.filter((name: string): boolean => name === 'dev-tools-injector').length).toBeGreaterThanOrEqual(
        1
      );
    });
    const recorded: string[] = (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder ?? [];
    expect(
      recorded.some((msg: string): boolean => msg.includes('preview_config.plugins.resolved') && msg.includes('decision=fallback'))
    ).toBe(true);
  }, 60000);

  it('adds a plugin whose apply() returns false for serve', async () => {
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `const inactive = { ...hmrGatePlugin(), apply: () => false };\n` +
        `export default { plugins: [inactive] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server)).toContain('airo-hmr-gate');
    });
  }, 60000);

  it('does not duplicate a plugin whose apply() returns true for serve', async () => {
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `const active = { ...hmrGatePlugin(), apply: () => true };\n` +
        `export default { plugins: [active] };\n`,
      'js'
    );
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server).filter((n: string): boolean => n === 'airo-hmr-gate')).toHaveLength(1);
    });
  }, 60000);
});

describe('preview launch wrapper — dependencies', () => {
  it('adds the customer config and its import dependency to configFileDependencies', async () => {
    const dir: string = await mkdtempReal('preview-config-');
    createdFixtures.push(dir);
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', type: 'module' }, null, 2));
    await symlink(path.join(templateRoot, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
    await symlink(path.join(templateRoot, 'dev-tools'), path.join(dir, 'dev-tools'), 'dir');
    await writeFile(path.join(dir, 'imported.js'), `export const port = 4321;\n`);
    await writeFile(
      path.join(dir, 'vite.config.js'),
      `import { port } from './imported.js';\n` + `export default { server: { port } };\n`
    );

    await withServer(dir, async (server: ViteDevServer): Promise<void> => {
      const deps: readonly string[] = server.config.configFileDependencies;
      expect(deps.some((f: string): boolean => f.endsWith('vite.config.js'))).toBe(true);
      expect(deps.some((f: string): boolean => f.endsWith('imported.js'))).toBe(true);
      // Every entry is an absolute, normalized path.
      for (const dep of deps) {
        expect(path.isAbsolute(dep)).toBe(true);
      }
    });
  }, 60000);
});

describe('preview launch wrapper — build and no-config', () => {
  it('adds no platform plugin for the build command', async () => {
    const fixtureDir: string = await createFixture(`export default {};\n`, 'js');
    await writeFile(path.join(fixtureDir, 'index.html'), '<!doctype html><html><body></body></html>\n');
    // outDir stays under fixtureDir (not a separate mkdtemp sibling): a
    // symlinked root (node_modules, dev-tools point back into the real
    // template) combined with two independently-resolved tmp paths trips a
    // real-path mismatch in Rollup's relative-path computation for the
    // emitted index.html that has nothing to do with the wrapper under test.
    const outDir: string = path.join(fixtureDir, 'dist');

    // The wrapper anchors its own `root` on process.cwd(), not on the `root`
    // option passed to build()/resolveConfig() below — chdir into fixtureDir
    // for the duration of the call, exactly as withServer does, or this
    // silently loads the real template's own vite.config.ts (CI's cwd)
    // instead of this fixture's trivial one, defeating the test.
    const previousCwd: string = process.cwd();
    process.chdir(fixtureDir);
    try {
      const resolved: ResolvedConfig = await resolveConfig(
        { root: fixtureDir, configFile: wrapperConfigFile, logLevel: 'silent' },
        'build'
      );
      const pluginNames: string[] = resolved.plugins.map((plugin: Plugin): string => plugin.name);
      expect(platformPluginNamesIn(pluginNames)).toHaveLength(0);
      // 'vite:react-babel' only appears if @vitejs/plugin-react from the real
      // template's own vite.config.ts loaded instead of this fixture's bare
      // `export default {}` — proving the fixture, not the real app, was
      // actually resolved.
      expect(pluginNames).not.toContain('vite:react-babel');

      await build({
        root: fixtureDir,
        configFile: wrapperConfigFile,
        logLevel: 'silent',
        build: { outDir, emptyOutDir: true, copyPublicDir: false },
      });
      // The build itself must succeed with no platform plugin's dev-only hooks
      // (e.g. the HMR gate's configureServer) ever invoked — a thrown error
      // during the build step would already fail this test.
    } finally {
      process.chdir(previousCwd);
    }
  }, 60000);

  it("never calls a customer plugin's apply() with command: 'serve' during a build", async () => {
    // Both platform plugins declare apply: 'serve', so Vite drops them from
    // a build regardless of whether the wrapper's own
    // `if (env.command === 'serve')` guard exists — the test above cannot
    // tell the two cases apart. This records every command a customer
    // plugin's apply() actually observes: if that guard were removed,
    // activeServePluginNames would call it a second time with its own
    // hardcoded command: 'serve', which this test would then catch.
    const globalRecorder: { __buildModeApplyCommands?: string[] } = globalThis as typeof globalThis & {
      __buildModeApplyCommands?: string[];
    };
    globalRecorder.__buildModeApplyCommands = [];
    const fixtureDir: string = await createFixture(
      `const recordingPlugin = {\n` +
        `  name: 'command-recorder',\n` +
        `  apply: (_config, env) => {\n` +
        `    globalThis.__buildModeApplyCommands.push(env.command);\n` +
        `    return env.command === 'build';\n` +
        `  },\n` +
        `};\n` +
        `export default { plugins: [recordingPlugin] };\n`,
      'js'
    );

    const previousCwd: string = process.cwd();
    process.chdir(fixtureDir);
    try {
      await resolveConfig({ root: fixtureDir, configFile: wrapperConfigFile, logLevel: 'silent' }, 'build');
    } finally {
      process.chdir(previousCwd);
    }

    const seenCommands: string[] = globalRecorder.__buildModeApplyCommands ?? [];
    // Proves the recorder actually ran — Vite's own resolution calls every
    // plugin's apply() with the real command regardless of this wrapper.
    expect(seenCommands).toContain('build');
    expect(seenCommands).not.toContain('serve');
  }, 60000);

  it('yields both platform plugins exactly once when there is no customer config file', async () => {
    const dir: string = await mkdtempReal('preview-config-');
    createdFixtures.push(dir);
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', type: 'module' }, null, 2));
    await symlink(path.join(templateRoot, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
    await symlink(path.join(templateRoot, 'dev-tools'), path.join(dir, 'dev-tools'), 'dir');
    // No vite.config.* file written at all.

    await withServer(dir, async (server: ViteDevServer): Promise<void> => {
      expect(platformPluginNames(server)).toEqual(['dev-tools-injector', 'airo-hmr-gate']);
    });
  }, 60000);

  it('warns when there is no customer vite.config, instead of failing silently', async () => {
    const dir: string = await mkdtempReal('preview-config-');
    createdFixtures.push(dir);
    await writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', type: 'module' }, null, 2));
    await symlink(path.join(templateRoot, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
    await symlink(path.join(templateRoot, 'dev-tools'), path.join(dir, 'dev-tools'), 'dir');
    // No vite.config.* file written at all.

    // The wrapper's own logger is independent of the child boot script's
    // createServer call having logLevel: 'silent' — that option is never
    // visible to the wrapper's exported function, which receives only
    // ConfigEnv — so this warning is not suppressed by that unrelated
    // setting.
    const result: ChildBootResult = await bootInChildProcess(dir);

    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain('preview_config.customer_config.missing');
  }, 60000);

  it("wires the customer-derived logger into activeServePluginNames, not a bare default", async () => {
    // A real server boot cannot observe this: Vite's own config resolution
    // calls the same throwing apply() again later regardless of what this
    // wrapper decides, and that second call crashes the whole server boot
    // before any assertion could run (see active-plugins.test.ts's header
    // comment). Importing the wrapper's own default export directly and
    // calling it once skips that second call entirely, so the throw inside
    // activeServePluginNames is the only one that ever fires.
    const fixtureDir: string = await createFixture(
      `const throwing = { name: 'customer-throws', apply: () => { throw new Error('boom'); } };\n` +
        `export default {\n` +
        `  plugins: [throwing],\n` +
        `  customLogger: {\n` +
        `    hasWarned: false,\n` +
        `    hasErrorLogged: () => false,\n` +
        `    info: () => {},\n` +
        `    warn: (msg) => { (globalThis.__wiringTestRecorder ??= []).push(msg); },\n` +
        `    warnOnce: () => {},\n` +
        `    error: () => {},\n` +
        `    clearScreen: () => {},\n` +
        `  },\n` +
        `};\n`,
      'js'
    );

    (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder = [];
    const previousCwd: string = process.cwd();
    process.chdir(fixtureDir);
    try {
      const wrapperModule: { default: (env: ConfigEnv) => Promise<UserConfig> } = await importWrapperFresh();
      await wrapperModule.default({ command: 'serve', mode: 'development', isSsrBuild: false, isPreview: false });
    } finally {
      process.chdir(previousCwd);
    }

    const recorded: string[] = (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder ?? [];
    expect(recorded.some((msg: string): boolean => msg.includes('preview_config.plugin_apply.failed'))).toBe(true);
  }, 60000);

  // The following logging cases import the wrapper's default export directly
  // (bypassing a real server boot) specifically to capture its `info` log,
  // the same technique the logger-wiring test above uses for `warn` — a
  // real createServer run has no supported way to intercept a specific
  // customLogger call without also silencing or redirecting the rest of
  // Vite's own output.
  it('logs preview_config.plugins.resolved with all three plugins injected for an empty config', async () => {
    const fixtureDir: string = await createFixture(
      `export default {\n` +
        `  customLogger: {\n` +
        `    hasWarned: false,\n` +
        `    hasErrorLogged: () => false,\n` +
        `    info: (msg) => { (globalThis.__wiringTestRecorder ??= []).push(msg); },\n` +
        `    warn: () => {},\n` +
        `    warnOnce: () => {},\n` +
        `    error: () => {},\n` +
        `    clearScreen: () => {},\n` +
        `  },\n` +
        `};\n`,
      'js'
    );

    (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder = [];
    const previousCwd: string = process.cwd();
    process.chdir(fixtureDir);
    try {
      const wrapperModule: { default: (env: ConfigEnv) => Promise<UserConfig> } = await importWrapperFresh();
      await wrapperModule.default({ command: 'serve', mode: 'development', isSsrBuild: false, isPreview: false });
    } finally {
      process.chdir(previousCwd);
    }

    const recorded: string[] = (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder ?? [];
    expect(
      recorded.some(
        (msg: string): boolean =>
          msg.includes('preview_config.plugins.resolved') &&
          msg.includes('hmr_gate=injected') &&
          msg.includes('dev_tools=injected') &&
          msg.includes('render_receipts=injected') &&
          msg.includes('decision=fixed_point')
      )
    ).toBe(true);
  }, 60000);

  it.each([false, true])('logs skipped customer plugins and render receipt injection (customer receipts: %s)', async (customerReceipts: boolean) => {
    const fixtureDir: string = await createFixture(
      `import { hmrGatePlugin } from './dev-tools/src/vite-hmr-gate-plugin.ts';\n` +
        `import { renderReceiptPlugin } from './dev-tools/src/vite-plugin.ts';\n` +
        `export default {\n` +
        `  plugins: [hmrGatePlugin()${customerReceipts ? ', renderReceiptPlugin()' : ''}],\n` +
        `  customLogger: {\n` +
        `    hasWarned: false,\n` +
        `    hasErrorLogged: () => false,\n` +
        `    info: (msg) => { (globalThis.__wiringTestRecorder ??= []).push(msg); },\n` +
        `    warn: () => {},\n` +
        `    warnOnce: () => {},\n` +
        `    error: () => {},\n` +
        `    clearScreen: () => {},\n` +
        `  },\n` +
        `};\n`,
      'js'
    );

    (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder = [];
    const previousCwd: string = process.cwd();
    process.chdir(fixtureDir);
    try {
      const wrapperModule: { default: (env: ConfigEnv) => Promise<UserConfig> } = await importWrapperFresh();
      await wrapperModule.default({ command: 'serve', mode: 'development', isSsrBuild: false, isPreview: false });
    } finally {
      process.chdir(previousCwd);
    }

    const recorded: string[] = (globalThis as { __wiringTestRecorder?: string[] }).__wiringTestRecorder ?? [];
    expect(
      recorded.some(
        (msg: string): boolean =>
          msg.includes('preview_config.plugins.resolved') &&
          msg.includes('hmr_gate=skipped') &&
          msg.includes('dev_tools=injected') &&
          msg.includes(`render_receipts=${customerReceipts ? 'skipped' : 'injected'}`)
      )
    ).toBe(true);
  }, 60000);

  it('rethrows a rejecting customer plugin factory with a distinguishing message naming only the error class, not the customer-authored reason or subclass name', async () => {
    // A real server boot cannot isolate this from Vite's own rejection
    // handling the same way the throwing-apply test above does, but a
    // direct call of the wrapper's default export still exercises the real
    // await inside activeServePluginNames, not a mock of it.
    //
    // The rejection's own message is customer-authored text (a closure over
    // their own config), same hazard as active-plugins.ts's apply()-threw
    // path — so this asserts the message is absent from the rethrown error,
    // not present. Rejects with a customer-defined Error subclass, not a
    // plain Error: for a plain Error, safeErrorClassName(err) and the raw,
    // unchecked err.constructor.name both resolve to the same string
    // ('Error'), so that case alone would not catch a regression that
    // logs the raw class name unchecked — the subclass name is itself
    // customer-authored text (a customer can name their own subclass
    // anything), same hazard as the message. The error class name is still
    // folded into the message itself, not left only on `cause`: Vite's own
    // error printing never reads `cause`, so a cause-only detail would
    // never reach preview output at all.
    const reservedDetail: string = 'reserved-example@example.com customer factory boom';
    const fixtureDir: string = await createFixture(
      `class ContactReservedExampleAtExampleDotComError extends Error {}\n` +
        `export default {\n` +
        `  plugins: [Promise.reject(new ContactReservedExampleAtExampleDotComError(${JSON.stringify(reservedDetail)}))],\n` +
        `};\n`,
      'js'
    );

    const previousCwd: string = process.cwd();
    process.chdir(fixtureDir);
    try {
      const wrapperModule: { default: (env: ConfigEnv) => Promise<UserConfig> } = await importWrapperFresh();
      let caught: unknown;
      try {
        await wrapperModule.default({ command: 'serve', mode: 'development', isSsrBuild: false, isPreview: false });
      } catch (err) {
        caught = err;
      }
      expect(caught).toMatchObject({
        // Ends with the fixed fallback "Error", never the real subclass
        // name — a looser match (just "contains Error somewhere") would
        // also accept the unchecked subclass name leaking alongside it.
        message: expect.stringMatching(/preview_config\.customer_plugins\.resolve_failed.*: Error$/),
        // The original error is still the programmatic cause, for a caller
        // that needs the real reason (e.g. a future structured diagnostic
        // channel that isn't customer-facing preview output) — only the
        // printed message strips it.
        cause: expect.objectContaining({ message: reservedDetail }),
      });
      expect((caught as Error).message).not.toContain(reservedDetail);
      expect((caught as Error).message).not.toContain('ContactReservedExampleAtExampleDotComError');
    } finally {
      process.chdir(previousCwd);
    }
  }, 60000);

  it('loads the fixture app root config, never dev-tools/vite.config.ts or itself', async () => {
    const fixtureDir: string = await createFixture(`export default { server: { port: 4321 } };\n`, 'js');
    await withServer(fixtureDir, async (server: ViteDevServer): Promise<void> => {
      // The real dev-tools/vite.config.ts (a library build config, unrelated
      // to the app) would not declare server.port — if the wrapper had
      // self-loaded or loaded the wrong file, this would be undefined.
      expect(server.config.server.port).toBe(4321);
    });
  }, 60000);
});
