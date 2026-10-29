// @vitest-environment node
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import launchList from '../preview-launch.json';
import templatePackageJson from '../../package.json';

// Guards the contract `dev-supervisor/internal/previewlaunch` reads on
// every preview start and restart: a wrong version, a missing wrapper, or a
// devScripts list that no longer lists this template's own scripts.dev
// would fall back to the customer's vite.config for every project built
// from this template. Only a runtime log line reports that; no compiler or
// test failure does, so this test is the guard.
const devToolsDir: string = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('preview-launch.json', () => {
  it('is schema version 1', () => {
    expect(launchList.version).toBe(1);
  });

  it('lists this template\'s own scripts.dev', () => {
    expect(launchList.devScripts).toContain(templatePackageJson.scripts.dev);
  });

  it('ships the wrapper config file vite.preview.config.mjs', async () => {
    await expect(access(path.join(devToolsDir, 'vite.preview.config.mjs'))).resolves.toBeUndefined();
  });
});
