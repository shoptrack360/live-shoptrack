import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { transformSync } from '@babel/core';
import { afterEach, describe, expect, it } from 'vitest';

import jsxSourceMapper from '../index.js';

const tempRoots: string[] = [];
const originalNodeEnv: string | undefined = process.env.NODE_ENV;

function createTempRoot(): string {
  const root: string = mkdtempSync(join(tmpdir(), 'legacy-publish-compatibility-'));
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

const LEGACY_ROUTER_APP: string = `import { createBrowserRouter } from 'react-router';
  import { RouterProvider } from 'react-router/dom';
  import { routes } from './routes';
  const router = createBrowserRouter(routes);
  export default function App() { return <RouterProvider router={router} />; }`;

const MODERN_ROUTER_APP: string = `import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';
  import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';
  import { routes } from './routes';
  const router = createAiroBrowserRouter(routes, { notFoundRouteId: 'airo-not-found' });
  export default function App() { return <AiroRouterProvider router={router} />; }`;

const ROUTES_WITH_HOURS: string = `export const routes = [
  { path: '/' },
  { path: '/hours' },
  { path: '*' },
];`;

// Mirrors the shipped src/layouts/parts/Header.tsx: nav data lives in an
// object-literal array and reaches the rendered link only through item.href.
const HEADER_NAV_SOURCE: string = `import { Link } from 'react-router';
const navItems = [
  { href: '/', label: 'Home' },
  { href: '/hours', label: 'Hours' },
  { href: '/menu', label: 'Menu' },
];
export default function Header() {
  return <nav>{navItems.map((item) => <Link key={item.href} to={item.href}>{item.label}</Link>)}</nav>;
}`;

describe('legacy published-link compatibility', (): void => {
  it('retains the static fallback for a customized App using the legacy router provider', (): void => {
    const root: string = createTempRoot();
    write(
      root,
      'src/App.tsx',
      `import { createBrowserRouter } from 'react-router';
       import { RouterProvider } from 'react-router/dom';
       import { routes } from './routes';
       const router = createBrowserRouter(routes);
       export default function App() { return <RouterProvider router={router} />; }`,
    );
    write(
      root,
      'src/routes.tsx',
      `export const routes = [
        { path: '/' },
        { path: '/hours' },
        { path: '*' },
      ];`,
    );

    const output: string = transformProduction(
      root,
      '<><a href="/hours">Hours</a><a href="/menu">Menu</a></>',
    );

    expect(output).toContain('href="/hours"');
    expect(output).toContain('href="/#menu"');
  });

  it('statically rewrites modern links while retaining the mounted-router runtime fallback', (): void => {
    const root: string = createTempRoot();
    write(
      root,
      'src/App.tsx',
      `import { AiroRouterProvider as MountedProvider } from '../dev-tools/src/AiroRouterProvider';
       import { createAiroBrowserRouter as createMountedRouter } from '../dev-tools/src/router-contract';
       import { routes } from './routes';
       const router = createMountedRouter(routes, { notFoundRouteId: 'airo-not-found' });
       export default function App() { return <MountedProvider router={router} />; }`,
    );
    write(
      root,
      'src/routes.tsx',
      `export const routes = [
        { path: '/' },
        { id: 'airo-not-found', path: '*' },
      ];`,
    );

    const output: string = transformProduction(root, '<a href="/menu">Menu</a>');

    expect(output).toContain('href="/#menu"');
  });

  it('rewrites the shipped Header nav data for a legacy router app', (): void => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', LEGACY_ROUTER_APP);
    write(root, 'src/routes.tsx', ROUTES_WITH_HOURS);

    const output: string = transformProduction(root, HEADER_NAV_SOURCE);

    expect(output).toContain("href: '/'");
    expect(output).toContain("href: '/hours'");
    expect(output).toContain('href: "/#menu"');
    expect(output).not.toContain("'/menu'");
    expect(output).toContain('to={item.href}');
  });

  it('rewrites the shipped Header nav data for a modern router app', (): void => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    write(root, 'src/routes.tsx', ROUTES_WITH_HOURS);

    const output: string = transformProduction(root, HEADER_NAV_SOURCE);

    expect(output).toContain("href: '/hours'");
    expect(output).toContain('href: "/#menu"');
    expect(output).not.toContain("'/menu'");
  });

  it('rewrites nav data declared with an as-const wrapper', (): void => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    write(root, 'src/routes.tsx', ROUTES_WITH_HOURS);

    const output: string = transformProduction(root, HEADER_NAV_SOURCE.replace('];', '] as const;'));

    expect(output).toContain('href: "/#menu"');
    expect(output).toContain("href: '/hours'");
  });

  it('retains the static fallback for an inline spread link in a legacy router app', (): void => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', LEGACY_ROUTER_APP);
    write(root, 'src/routes.tsx', ROUTES_WITH_HOURS);

    const output: string = transformProduction(
      root,
      `export default function Header() {
         return <a {...{ href: '/menu' }}>Menu</a>;
       }`,
    );

    expect(output).toContain('href: "/#menu"');
    expect(output).not.toContain("'/menu'");
  });

  it('leaves API descriptor objects untouched', (): void => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', LEGACY_ROUTER_APP);
    write(root, 'src/routes.tsx', ROUTES_WITH_HOURS);

    const output: string = transformProduction(
      root,
      "const endpoints = [{ href: '/api/menu' }, { to: '/api/orders', method: 'POST' }];",
    );

    expect(output).toContain("href: '/api/menu'");
    expect(output).toContain("to: '/api/orders'");
    expect(output).not.toContain('/#');
  });
});
