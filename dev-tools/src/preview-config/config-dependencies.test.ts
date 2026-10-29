// @vitest-environment node
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Plugin, ResolvedConfig } from 'vite';
import { configDependenciesPlugin } from './config-dependencies';

// Unit tests for the path-resolution rule this plugin depends on getting
// right: loadConfigFromFile's `dependencies` strings are relative to
// process.cwd() (esbuild's absWorkingDir), not to config.root, and Vite's
// own resolveConfig resolves them the same way. A real-Vite integration
// test cannot isolate this: createServer's inline `root` option generally
// overrides a customer config's own `root`, so an end-to-end fixture would
// never actually observe config.root diverging from process.cwd().

function makeResolvedConfig(root: string): ResolvedConfig {
  return { root, configFileDependencies: [] } as unknown as ResolvedConfig;
}

describe('configDependenciesPlugin', () => {
  it("resolves a relative dependency against process.cwd(), not config.root", () => {
    const config: ResolvedConfig = makeResolvedConfig(path.join(process.cwd(), 'src'));
    const plugin: Plugin = configDependenciesPlugin(['imported.js']);
    (plugin.configResolved as (config: ResolvedConfig) => void)(config);

    expect(config.configFileDependencies).toEqual([path.join(process.cwd(), 'imported.js')]);
  });

  it('does not duplicate an entry already present in configFileDependencies', () => {
    const config: ResolvedConfig = makeResolvedConfig(process.cwd());
    config.configFileDependencies.push(path.join(process.cwd(), 'imported.js'));
    const plugin: Plugin = configDependenciesPlugin(['imported.js']);
    (plugin.configResolved as (config: ResolvedConfig) => void)(config);

    expect(config.configFileDependencies).toEqual([path.join(process.cwd(), 'imported.js')]);
  });

  it('adds nothing for an empty dependency list', () => {
    const config: ResolvedConfig = makeResolvedConfig(process.cwd());
    const plugin: Plugin = configDependenciesPlugin([]);
    (plugin.configResolved as (config: ResolvedConfig) => void)(config);

    expect(config.configFileDependencies).toEqual([]);
  });
});
