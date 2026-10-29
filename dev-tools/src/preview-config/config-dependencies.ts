import path from 'node:path';
import { normalizePath, type Plugin, type ResolvedConfig } from 'vite';

/**
 * Adds the customer's own `vite.config` and its import dependencies to
 * `config.configFileDependencies`, the list Vite's own file watcher uses to
 * decide when to restart the dev server (see Vite's `createServer`, which
 * builds its watcher from this list after `configResolved` hooks run, and
 * re-checks the list on every file-system change).
 *
 * This hands config-file restarts entirely to Vite — editing the customer
 * config, or a file it imports, restarts the server the same way editing
 * `vite.config.ts` directly always has. No custom `server.restart()` call is
 * needed, and none should be added here.
 *
 * `files` entries are relative paths exactly as `loadConfigFromFile`
 * returns them in `dependencies` — esbuild's metafile keys them relative to
 * its own `absWorkingDir`, which Vite sets to `process.cwd()` (not the
 * project's `root`). Vite's own `resolveConfig` resolves these same strings
 * with a bare `path.resolve(name)`, i.e. against `process.cwd()`; resolving
 * against `config.root` instead would disagree with Vite whenever the
 * customer's own `vite.config` sets a `root` other than the working
 * directory.
 */
export function configDependenciesPlugin(files: readonly string[]): Plugin {
  return {
    name: 'airo-preview-config-dependencies',
    apply: 'serve',
    configResolved(config: ResolvedConfig): void {
      for (const file of files) {
        const absolute: string = normalizePath(path.resolve(process.cwd(), file));
        if (!config.configFileDependencies.includes(absolute)) {
          config.configFileDependencies.push(absolute);
        }
      }
    },
  };
}
