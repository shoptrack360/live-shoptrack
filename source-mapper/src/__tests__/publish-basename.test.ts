import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transformSync } from '@babel/core';
import { matchRoutes, type RouteObject } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import jsxSourceMapper from '../index.js';

const tempRoots: string[] = [];
const originalNodeEnv: string | undefined = process.env.NODE_ENV;
const routeObjects: RouteObject[] = [
  { path: '/' },
  { path: '/about' },
  { path: '/products/:id' },
  { path: '/help/*' },
];

function createApp(kind: string, options: string, declarations: string = ''): string {
  const root: string = mkdtempSync(join(tmpdir(), 'publish-basename-'));
  tempRoots.push(root);
  mkdirSync(join(root, 'src'));
  const imports: string = kind === 'modern'
    ? `import { createAiroBrowserRouter as createRouter } from '../dev-tools/src/router-contract';
       import { AiroRouterProvider as Provider } from '../dev-tools/src/AiroRouterProvider';`
    : `import { createBrowserRouter as createRouter, RouterProvider as Provider } from 'react-router';`;
  writeFileSync(join(root, 'src/App.tsx'), `${imports}
    ${declarations}
    const router = createRouter(${JSON.stringify(routeObjects)}${options === '' ? '' : `, ${options}`});
    export default function App() { return <Provider router={router} />; }`);
  return root;
}

function transformProduction(root: string, source: string): string {
  process.env.NODE_ENV = 'production';
  const result: ReturnType<typeof transformSync> = transformSync(source, {
    filename: join(root, 'src/Header.tsx'),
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
  vi.restoreAllMocks();
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe.each(['modern', 'legacy'])('published %s router basename', (kind: string): void => {
  it.each([
    ['/site', '/site/about'],
    ['/site', '/SITE/about/?source=nav#team'],
    ['/site', '/site'],
    ['/site/', '/site/'],
    ['/site/', '/site/products/123'],
    ['/site', '/site/help/contact'],
    ['/site/v2', '/site/v2/about'],
  ])('preserves registered hrefs with basename %s: %s', (basename: string, href: string): void => {
    const root: string = createApp(kind, `{ notFoundRouteId: null, basename: '${basename}' }`);
    expect(matchRoutes(routeObjects, href, basename)).not.toBeNull();

    const output: string = transformProduction(root, `<a href="${href}">About</a>`);

    expect(output).toContain(`href="${href}"`);
  });

  it('distinguishes native hrefs from router-relative to values', (): void => {
    const root: string = createApp(kind, "{ notFoundRouteId: null, basename: '/site' }");
    const output: string = transformProduction(root, `import { Link, NavLink as Nav } from 'react-router';
      <><a href="/site/about">About</a><Link to="/about">About</Link><Nav to="/about">About</Nav>
      <a href="/site/menu">Menu</a><Link to="/menu">Menu</Link>
      <a href="/sitewide/about">Elsewhere</a><a href="/about">Outside</a></>`);

    expect(output).toContain('href="/site/about"');
    expect(output).toContain('<Link to="/about">');
    expect(output).toContain('<Nav to="/about">');
    expect(output).toContain('href="/#menu"');
    expect(output).toContain('to="/#menu"');
    expect(output).not.toContain('href="/sitewide/about"');
    expect(output).not.toContain('href="/about"');
  });

  it('matches nav data using its rendered attribute instead of its property name', (): void => {
    const root: string = createApp(kind, "{ notFoundRouteId: null, basename: '/site' }");
    const output: string = transformProduction(root, `import { Link } from 'react-router';
      const anchors = [{ to: '/site/about' }, { to: '/site/menu' }];
      const links = [{ href: '/about' }, { href: '/menu' }];
      <>{anchors.map(item => <a href={item.to}>Page</a>)}
      {links.map(item => <Link to={item.href}>Page</Link>)}</>`);

    expect(output).toContain("to: '/site/about'");
    expect(output).toContain('to: "/#menu"');
    expect(output).toContain("href: '/about'");
    expect(output).toContain('href: "/#menu"');
  });

  it('preserves shared values with conflicting URL semantics and unknown components', (): void => {
    const root: string = createApp(kind, "{ notFoundRouteId: null, basename: '/site' }");
    const output: string = transformProduction(root, `import { Link } from 'react-router';
      const links = [{ href: '/site/menu' }];
      <>{links.map(item => <><a href={item.href}>Page</a><Link to={item.href}>Page</Link></>)}
      <CustomLink href="/site/menu" /><CustomLink to="/menu" /></>`);

    expect(output).toContain("href: '/site/menu'");
    expect(output).toContain('href="/site/menu"');
    expect(output).toContain('to="/menu"');
    expect(output).not.toContain('/#menu');
  });

  it('preserves registered destinations in spread attributes', (): void => {
    const root: string = createApp(kind, "{ notFoundRouteId: null, basename: '/site' }");
    const output: string = transformProduction(root, `import { Link } from 'react-router';
      <><a {...{ href: '/site/about' }}>About</a><Link {...{ to: '/about' }}>About</Link></>`);

    expect(output).toContain("href: '/site/about'");
    expect(output).toContain("to: '/about'");
  });

  it('retains rewriting of shared href/to values when the router uses the root basename', (): void => {
    const root: string = createApp(kind, '{ notFoundRouteId: null }');
    const output: string = transformProduction(root, `import { Link } from 'react-router';
      const links = [{ href: '/menu' }];
      <>{links.map(item => <><a href={item.href}>Menu</a><Link to={item.href}>Menu</Link></>)}</>`);

    expect(output).toContain('href: "/#menu"');
  });

  it.each([
    "{ notFoundRouteId: null, basename: getBasename() }",
    "{ notFoundRouteId: null, basename: '/site', ...extra }",
    "{ notFoundRouteId: null, ...extra, basename: '/site' }",
    "{ notFoundRouteId: null, ['basename']: '/site' }",
    "{ notFoundRouteId: null, get basename() { return '/site'; } }",
    "{ notFoundRouteId: null, basename: '/', basename: '/site' }",
    "{ notFoundRouteId: null, __proto__: { basename: '/site' } }",
    "{ notFoundRouteId: null, basename: 'site' }",
    'options',
    '...options',
  ])('skips rewriting when options are not provable: %s', (options: string): void => {
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation((): void => {});
    const root: string = createApp(kind, options, "const options = getOptions();");
    const output: string = transformProduction(root, '<a href="/site/about">About</a>');

    expect(output).toContain('href="/site/about"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('basename could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it.each([
    '({ notFoundRouteId: null, basename: `/site` as const } as const)',
    "{ notFoundRouteId: null, 'basename': '/site' }",
  ])('accepts static options: %s', (options: string): void => {
    const root: string = createApp(kind, options);
    const output: string = transformProduction(root, '<a href="/site/about">About</a>');

    expect(output).toContain('href="/site/about"');
  });

  it.each(['', "{ notFoundRouteId: null }", "{ notFoundRouteId: null, basename: '/' }", "{ notFoundRouteId: null, basename: '' }"])(
    'retains root-router matching and fallback with options: %s', (options: string): void => {
      const root: string = createApp(kind, options);
      const output: string = transformProduction(root, '<><a href="/about">About</a><a href="/menu">Menu</a></>');

      expect(output).toContain('href="/about"');
      expect(output).toContain('href="/#menu"');
    },
  );
});
