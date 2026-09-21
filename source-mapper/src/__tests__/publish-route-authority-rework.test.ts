import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { transformSync } from '@babel/core';
import { afterEach, describe, expect, it } from 'vitest';

import jsxSourceMapper from '../index.js';

const tempRoots: string[] = [];
const originalNodeEnv: string | undefined = process.env.NODE_ENV;

function createTempRoot(): string {
  const root: string = mkdtempSync(join(tmpdir(), 'publish-route-authority-'));
  tempRoots.push(root);
  return root;
}

function write(root: string, relativePath: string, source: string): void {
  const filePath: string = join(root, relativePath);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, source, 'utf8');
}

function transformProduction(root: string, source: string): string {
  process.env.NODE_ENV = 'production';
  const result: ReturnType<typeof transformSync> = transformSync(source, {
    filename: join(root, 'src/layouts/Header.tsx'),
    parserOpts: { plugins: ['jsx', 'typescript'] },
    plugins: [[jsxSourceMapper, {}]],
    configFile: false,
    babelrc: false,
  });
  if (result?.code == null) throw new Error('transformSync returned no code');
  return result.code;
}

afterEach((): void => {
  process.env.NODE_ENV = originalNodeEnv;
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('publish route authority', (): void => {
  it('does not destructively rewrite from a partial export-name registry', (): void => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      `export const routes = [{ path: '/' }, { path: '*' }];
       export const protectedPages = [{ path: '/admin/bookings' }];`,
    );
    write(
      root,
      'src/App.tsx',
      `import { routes, protectedPages } from './routes';
       const routeTree = [...routes, ...protectedPages];
       const router = createBrowserRouter(routeTree);`,
    );

    const output: string = transformProduction(
      root,
      "const nav = [{ href: '/admin/bookings' }, { href: '/menu' }];",
    );

    expect(output).toContain("href: '/admin/bookings'");
    expect(output).toContain("href: '/menu'");
    expect(output).not.toContain('/#');
  });

  it('fails closed for an app without the mounted router contract', (): void => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    const output: string = transformProduction(root, '<a href="/menu">Menu</a>');

    expect(output).toContain('href="/menu"');
    expect(output).not.toContain('/#menu');
  });
});
