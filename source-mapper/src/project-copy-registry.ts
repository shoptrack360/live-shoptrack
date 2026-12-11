// Process-wide registry and Vite dev-server invalidation plugin for project-copy markers.
//
// Kept separate from `project-copy.ts` and `index.ts` so `dev-tools/src/vite-plugin.ts` (loaded by
// `dev-tools/vite.preview.config.mjs` before Vite starts) can register `projectCopyInvalidation()`
// without pulling in `@babel/*` packages that a project's `node_modules` may not have installed.
import { realpathSync } from 'node:fs';
import type { Plugin } from 'vite';

export function normalizeProjectCopyPath(file: string): string {
  return file.replace(/\\/g, '/');
}

function toRootPrefix(root: string): string {
  const normalized: string = normalizeProjectCopyPath(root);
  if (normalized === '/') return '/';
  return `${normalized.replace(/\/+$/, '')}/`;
}

const SAFE_ROOT_ERRNO_CODES: ReadonlySet<string> = new Set([
  'EACCES',
  'EINVAL',
  'EIO',
  'ELOOP',
  'ENAMETOOLONG',
  'ENOTDIR',
  'EPERM',
]);

function readErrnoCode(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null || !('code' in err)) {
    return undefined;
  }
  const { code } = err as { code?: unknown };
  return typeof code === 'string' ? code : undefined;
}

function rootPrefixesFor(root: string): string[] {
  const prefixes = new Set<string>([toRootPrefix(root)]);
  try {
    prefixes.add(toRootPrefix(realpathSync(root)));
  } catch (err: unknown) {
    const code: string | undefined = readErrnoCode(err);
    // Root may not exist on disk in synthetic unit tests; the raw normalized path still applies.
    if (code === 'ENOENT') {
      return [...prefixes];
    }
    const safeCode: string = code !== undefined && SAFE_ROOT_ERRNO_CODES.has(code) ? code : 'UNKNOWN';
    // Never expose the raw filesystem error message: it embeds the customer-configured
    // Vite root path, which can contain customer-authored filenames (docs/privacy/pii.md).
    const wrapped: Error & { cause?: unknown } = new Error(
      `project_copy_registry.root_resolve_failed: unable to resolve project root (${safeCode})`,
    );
    wrapped.cause = err;
    throw wrapped;
  }
  return [...prefixes];
}

// Importer file → files its last transform read (or tried to read). Shared on globalThis via
// Symbol.for so the Babel mapper loaded from customer vite.config and the dev-tools invalidator
// loaded from dev-tools/vite.preview.config.mjs use the same registry even when Vite bundles each
// config file separately. One entry per transformed importer: a transform replaces its entry,
// `forgetProjectCopyImporter` prunes a deleted importer, and `resetProjectCopyDependencies` clears
// entries for a project root when its dev server starts or closes.
const PROJECT_COPY_DEPS_KEY: unique symbol = Symbol.for(
  'airo.jsx-source-mapper.projectCopyDependenciesByImporter',
) as never;
const globalProjectCopyRegistry = globalThis as Record<symbol, Map<string, Set<string>> | undefined>;

export const projectCopyDependenciesByImporter: Map<string, Set<string>> =
  globalProjectCopyRegistry[PROJECT_COPY_DEPS_KEY] ??
  (globalProjectCopyRegistry[PROJECT_COPY_DEPS_KEY] = new Map());

/** Importers whose last transform read `changed` (or tried to): their markers may now be stale. */
export function projectCopyDependents(changed: string): string[] {
  const file: string = normalizeProjectCopyPath(changed);
  return [...projectCopyDependenciesByImporter]
    .filter(([, deps]) => deps.has(file))
    .map(([importer]) => importer);
}

export function forgetProjectCopyImporter(importer: string): void {
  projectCopyDependenciesByImporter.delete(normalizeProjectCopyPath(importer));
}

/**
 * Clears tracked copy dependencies. When `root` is provided, only importers under that project
 * root are removed so other Vite servers in the same Node process keep their dependency records.
 */
function deleteProjectCopyPrefixes(prefixes: readonly string[]): void {
  for (const importer of [...projectCopyDependenciesByImporter.keys()]) {
    if (prefixes.some((prefix) => importer.startsWith(prefix))) {
      projectCopyDependenciesByImporter.delete(importer);
    }
  }
}

export function resetProjectCopyDependencies(root?: string): void {
  if (root === undefined) {
    projectCopyDependenciesByImporter.clear();
    return;
  }
  deleteProjectCopyPrefixes(rootPrefixesFor(root));
}

/**
 * Dev-server companion of the project-copy markers. The Babel plugin reads imported copy files itself, outside
 * Vite's module graph, so Vite would reuse an importer's cached transform (and its markers) after such a file
 * changes, appears or disappears. This hard-invalidates every importer that read, or tried to read, that file
 * and returns it with the update. Dependency records for the server's project root are emptied when the server
 * starts or closes, and an importer's record is dropped when the importer is deleted.
 */
export function projectCopyInvalidation(): Plugin {
  const serverState: { prefixes: readonly string[] | undefined } = { prefixes: undefined };
  const reset = (): void => {
    if (serverState.prefixes !== undefined) {
      deleteProjectCopyPrefixes(serverState.prefixes);
    }
  };
  return {
    name: 'jsx-source-mapper:project-copy-invalidation',
    apply: 'serve',
    configureServer(server) {
      // Resolve both raw and realpath prefixes while the root exists on disk, so
      // cleanup on close still clears resolved-path entries if a symlinked root is removed.
      serverState.prefixes = rootPrefixesFor(server.config.root);
      reset();
      server.httpServer?.once('close', reset);
    },
    closeBundle: reset,
    hotUpdate(options) {
      if (options.type === 'delete') forgetProjectCopyImporter(options.file);
      const { moduleGraph } = this.environment;
      const modules = new Set(options.modules);
      for (const importer of projectCopyDependents(options.file)) {
        for (const mod of moduleGraph.getModulesByFile(importer) ?? []) {
          moduleGraph.invalidateModule(mod, new Set(), options.timestamp, true);
          modules.add(mod);
        }
      }
      return modules.size === options.modules.length ? undefined : [...modules];
    },
  };
}
