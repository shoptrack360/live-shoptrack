import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Keep compiler state outside the project so it cannot enter Git or app exports.
// Each compiler writes its own copy. Publishing with rename prevents concurrent
// checks from reading a partially written file; TypeScript validates the inputs
// again on every invocation, including when an older concurrent check finishes last.
// Any check the compiler finishes publishes its state, including one that reports type
// errors: the compiler records diagnostics, so the next check reports them again.
/** @returns {number} */
function typecheck() {
  /** @type {string} */
  const root = realpathSync(process.cwd());
  /** @type {string} */
  const workspaceKey = createHash('sha256').update(root).digest('hex');
  /** @type {string} */
  const workspaceCache = path.join(tmpdir(), 'airo-typecheck', workspaceKey);
  // Cleanup must not need an installed compiler or a valid project configuration.
  if (process.argv[2] === '--clear-cache') {
    rmSync(workspaceCache, { recursive: true, force: true });
    return 0;
  }
  /** @type {NodeRequire} */
  const require = createRequire(path.join(root, 'package.json'));
  /** @type {{ version: string; bin: { tsc: string } }} */
  const manifest = require('typescript/package.json');
  /** @type {string} */
  const compiler = path.resolve(path.dirname(require.resolve('typescript/package.json')), manifest.bin.tsc);
  /** @type {string} */
  const key = createHash('sha256').update(JSON.stringify([compiler, manifest.version, 'noEmit-v1'])).digest('hex');
  /** @type {string} */
  const directory = path.join(workspaceCache, key);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  /** @type {string} */
  const cache = path.join(directory, 'check.tsbuildinfo');
  /** @type {string} */
  const pending = path.join(directory, `${randomUUID()}.tsbuildinfo`);

  try {
    try {
      copyFileSync(cache, pending);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      // A missing cache is a normal cold check.
    }
    /** @type {import('node:child_process').SpawnSyncReturns<Buffer>} */
    const result = spawnSync(process.execPath, [
      compiler, '--noEmit', '--pretty', 'false', '--incremental', '--tsBuildInfoFile', pending,
    ], { cwd: root, stdio: 'inherit' });
    if (result.error) throw new Error('Could not start the TypeScript compiler', { cause: result.error });
    // A signal (null status) means the compiler was killed and may have left partial state.
    if (result.status !== null && existsSync(pending)) renameSync(pending, cache);
    return result.status ?? 1;
  } finally {
    rmSync(pending, { force: true });
  }
}

process.exitCode = typecheck();
