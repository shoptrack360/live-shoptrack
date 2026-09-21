import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from '@babel/core';
import { matchRoutes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { walkRouteObjects } from '../../../dev-tools/src/runtime-route-walker';
import { isRegisteredRoutePath } from '../../../dev-tools/src/unbuilt-link-rule';
import jsxSourceMapper from '../index.js';
import {
  appUsesSupportedRouter,
  loadPublishedRoutePaths,
  rewriteTargetFor,
} from '../link-rewrite.js';

const tempRoots: string[] = [];
const originalNodeEnv: string | undefined = process.env.NODE_ENV;
const SHIPPED_SRC_DIR: string = resolve(dirname(fileURLToPath(import.meta.url)), '../../../src');

function createTempRoot(): string {
  const root: string = mkdtempSync(join(tmpdir(), 'route-authority-regression-'));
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

function writeModernApp(root: string, routeArgument: string, declarations = ''): void {
  write(
    root,
    'src/App.tsx',
    `import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';
     import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';
     import { routes as siteRoutes } from './routes';
     ${declarations}
     const router = createAiroBrowserRouter(${routeArgument}, { notFoundRouteId: 'airo-not-found' });
     export default function App() { return <AiroRouterProvider router={router} />; }`,
  );
}

afterEach((): void => {
  process.env.NODE_ENV = originalNodeEnv;
  vi.restoreAllMocks();
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('published mounted-route authority', (): void => {
  it('applies wrapper paths from the route tree passed to the mounted router', (): void => {
    const root: string = createTempRoot();
    writeModernApp(
      root,
      'routeTree',
      "const routeTree = [{ path: '/:lang', children: siteRoutes }];",
    );
    write(root, 'src/routes.tsx', "export const routes = [{ path: 'about' }, { id: 'airo-not-found', path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toEqual(['/:lang', '/:lang/about']);
    expect(transformProduction(root, '<a href="/en/about">About</a>')).toContain('href="/en/about"');
  });

  it('resolves children beneath a splat without dropping the child walk', (): void => {
    const root: string = createTempRoot();
    writeModernApp(root, 'siteRoutes');
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/shop/*', children: [{ path: 'cart' }] }, { path: '*' }];",
    );

    expect(loadPublishedRoutePaths(root)).toEqual(['/shop/*', '/shop/cart']);
    expect(rewriteTargetFor('/shop/cart', loadPublishedRoutePaths(root) ?? [])).toBeNull();
  });

  it('fails closed when the mounted route array contains an unresolved spread', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    writeModernApp(root, 'routeTree', 'const routeTree = [...siteRoutes, { path: "/admin" }];');
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(appUsesSupportedRouter(root)).toBe(false);
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router detected but route paths could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('fails closed on mutually recursive route arrays without hanging', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    writeModernApp(
      root,
      'routeTree',
      `const routeTree = [{ path: '/shop', children: cartTree }];
       const cartTree = [{ path: 'cart', children: routeTree }];`,
    );
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/shop/cart">Cart</a>')).toContain('href="/shop/cart"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router detected but route paths could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('rejects a routes import that is not wired into a mounted router', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/App.tsx', "import { routes } from './routes'; export const count = routes.length;");
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(appUsesSupportedRouter(root)).toBe(false);
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('no supported mounted router was proven'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('rejects a mounted route import that does not map to src/routes.tsx', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(
      root,
      'src/App.tsx',
      `import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';
       import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';
       import { routes } from './other/routes';
       const router = createAiroBrowserRouter(routes, { notFoundRouteId: 'airo-not-found' });
       export default function App() { return <AiroRouterProvider router={router} />; }`,
    );
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");
    write(root, 'src/other/routes.tsx', "export const routes = [{ path: '/admin' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router detected but route paths could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });
});

describe('mounted router detection', (): void => {
  const LEGACY_MOUNT: string = `import { createBrowserRouter } from 'react-router';
    import { RouterProvider } from 'react-router/dom';
    import { routes } from './routes';
    const router = createBrowserRouter(routes);
    export default function App() { return <RouterProvider router={router} />; }`;

  const UNPROVABLE_MODERN_MOUNT: string = `import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';
    import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';
    const modernRoutes = [{ path: '/' }, { id: 'airo-not-found', path: '*' }];
    export function ModernApp() {
      return <AiroRouterProvider router={createAiroBrowserRouter(modernRoutes, { notFoundRouteId: 'airo-not-found' })} />;
    }`;

  it('fails closed when two modern routers are mounted', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(
      root,
      'src/App.tsx',
      `import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';
       import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';
       import { routes as siteRoutes } from './routes';
       const adminRoutes = [{ path: '/menu' }, { id: 'airo-not-found', path: '*' }];
       const router = createAiroBrowserRouter(siteRoutes, { notFoundRouteId: 'airo-not-found' });
       const adminRouter = createAiroBrowserRouter(adminRoutes, { notFoundRouteId: 'airo-not-found' });
       export function AdminApp() { return <AiroRouterProvider router={adminRouter} />; }
       export default function App() { return <AiroRouterProvider router={router} />; }`,
    );
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router imports found but no mounted router was proven'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('resolves the legacy mount on its own', (): void => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', LEGACY_MOUNT);
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toEqual(['/']);
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/#menu"');
  });

  it('fails closed when modern imports are unprovable instead of falling through to the legacy mount', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/App.tsx', `${UNPROVABLE_MODERN_MOUNT}\n${LEGACY_MOUNT}`);
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router imports found but no mounted router was proven'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('warns when modern router imports are present but unprovable without a routes import', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/App.tsx', UNPROVABLE_MODERN_MOUNT);

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router imports found but no mounted router was proven'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('warns when legacy router imports are present but unprovable without a routes import', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(
      root,
      'src/App.tsx',
      `import { createBrowserRouter } from 'react-router';
       import { RouterProvider } from 'react-router/dom';
       const routeTree = [{ path: '/' }, { path: '*' }];
       export default function App() { return <RouterProvider router={createBrowserRouter(routeTree)} />; }`,
    );

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('legacy router imports found but no mounted router was proven'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('stays silent for an App.tsx with neither router imports nor a routes import', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/App.tsx', 'export default function App() { return <main>Hello</main>; }');

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/menu"');
    expect(warnSpy).not.toHaveBeenCalled();
  });
});

describe('React Router static pattern matching', (): void => {
  it.each([
    ['/About', ['/about']],
    ['/users', ['/users/:id?']],
    ['/users/42', ['/users/:id?']],
    ['/files/report', ['/files/*']],
    ['/project/task-42', ['/project/task?/:taskId']],
  ])('leaves %s unchanged when React Router matches it', (target: string, patterns: string[]): void => {
    expect(rewriteTargetFor(target, patterns)).toBeNull();
    expect(isRegisteredRoutePath(target, patterns)).toBe(true);
  });

  it('fails closed on unsupported splat placement in preview and publish', (): void => {
    expect(rewriteTargetFor('/files/report', ['/files*'])).toBeNull();
    expect(isRegisteredRoutePath('/files/report', ['/files*'])).toBe(true);
  });
});

describe('case-sensitive route matching', (): void => {
  const LEGACY_APP: string = `import { createBrowserRouter } from 'react-router';
    import { RouterProvider } from 'react-router/dom';
    import { routes } from './routes';
    const router = createBrowserRouter(routes);
    export default function App() { return <RouterProvider router={router} />; }`;

  it('React Router rejects a wrong-cased path that the flattened registry accepts', (): void => {
    expect(matchRoutes([{ path: '/About', caseSensitive: true }], '/about')).toBeNull();
    expect(matchRoutes([{ path: '/Parent', caseSensitive: true, children: [{ path: 'child' }] }], '/Parent/CHILD'))
      .not.toBeNull();
    expect(rewriteTargetFor('/about', ['/About'])).toBeNull();
  });

  it('skips the legacy static rewrite instead of trusting a case-insensitive match', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/App.tsx', LEGACY_APP);
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/' }, { path: '/About', caseSensitive: true }, { path: '*' }];",
    );

    const output: string = transformProduction(root, '<><a href="/about">About</a><a href="/menu">Menu</a></>');

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(output).toContain('href="/about"');
    expect(output).toContain('href="/menu"');
    expect(output).not.toContain('/#');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('legacy router detected but route paths could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('keeps rewriting when a route declares the default caseSensitive: false', (): void => {
    const root: string = createTempRoot();
    writeModernApp(root, 'siteRoutes');
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/' }, { path: '/About', caseSensitive: false }, { id: 'airo-not-found', path: '*' }];",
    );

    expect(loadPublishedRoutePaths(root)).toEqual(['/', '/About']);
    expect(transformProduction(root, '<a href="/menu">Menu</a>')).toContain('href="/#menu"');
  });
});

describe('runtime route walking', (): void => {
  it('retains prefixed splats and resolves their children from the splat base', (): void => {
    expect(walkRouteObjects([
      { path: '/shop/*', children: [{ path: 'cart' }] },
      { path: '*' },
    ])).toEqual(['/shop/*', '/shop/cart']);
  });
});

describe('published route array immutability', (): void => {
  const MUTATION_CASES: ReadonlyArray<readonly [string, string]> = [
    [
      'array method call',
      "const routeTree = [{ children: siteRoutes }]; routeTree.push({ path: '/admin' });",
    ],
    [
      'nested member mutation',
      "const routeTree = [{ children: siteRoutes }]; routeTree[0].children.push({ path: '/admin' });",
    ],
    [
      'mutating the imported routes local',
      "const routeTree = [{ children: siteRoutes }]; siteRoutes.push({ path: '/admin' });",
    ],
    [
      'passed to a function',
      "const routeTree = [{ children: siteRoutes }]; registerAdminRoutes(routeTree);",
    ],
    [
      'aliased then mutated',
      "const routeTree = [{ children: siteRoutes }]; const adminTree = routeTree; adminTree.push({ path: '/admin' });",
    ],
    [
      're-exported',
      "const routeTree = [{ children: siteRoutes }]; export { routeTree };",
    ],
    [
      'let reassignment',
      "let routeTree = [{ children: siteRoutes }]; routeTree = [...routeTree, { path: '/admin' }];",
    ],
    [
      'var declaration',
      "var routeTree = [{ children: siteRoutes }];",
    ],
    [
      'getter route key',
      "const routeTree = [{ get path() { return '/admin'; } }, { children: siteRoutes }];",
    ],
  ];

  it.each(MUTATION_CASES)('fails closed on %s', (_label: string, declarations: string): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    writeModernApp(root, 'routeTree', declarations);
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/admin">Admin</a>')).toContain('href="/admin"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router detected but route paths could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('fails closed when the routes module is imported a second time under another name', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(
      root,
      'src/App.tsx',
      `import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';
       import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';
       import { routes as siteRoutes } from './routes';
       import { routes as extra } from './routes';
       extra.push({ path: '/admin' });
       const routeTree = [{ children: siteRoutes }];
       const router = createAiroBrowserRouter(routeTree, { notFoundRouteId: 'airo-not-found' });
       export default function App() { return <AiroRouterProvider router={router} />; }`,
    );
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/admin">Admin</a>')).toContain('href="/admin"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router detected but route paths could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  const ROUTES_MODULE_MUTATION_CASES: ReadonlyArray<readonly [string, string]> = [
    ['pushed after declaration', "export const routes = [{ path: '/' }, { path: '*' }]; routes.push({ path: '/admin' });"],
    ['re-exported under an alias', "export const routes = [{ path: '/' }, { path: '*' }]; export { routes as extra };"],
    ['exported as default', "export const routes = [{ path: '/' }, { path: '*' }]; export default routes;"],
  ];

  it.each(ROUTES_MODULE_MUTATION_CASES)('fails closed when routes.tsx is %s', (
    _label: string,
    routesSource: string,
  ): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    writeModernApp(root, 'siteRoutes');
    write(root, 'src/routes.tsx', routesSource);

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/admin">Admin</a>')).toContain('href="/admin"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('referenced after its declaration'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('fails closed when routes.tsx declares routes with let instead of const', (): void => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    writeModernApp(root, 'siteRoutes');
    write(root, 'src/routes.tsx', "export let routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(transformProduction(root, '<a href="/admin">Admin</a>')).toContain('href="/admin"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('no const routes array declared'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('resolves the shipped modern App.tsx and routes.tsx unchanged', (): void => {
    const root: string = createTempRoot();
    const appSource: string = readFileSync(join(SHIPPED_SRC_DIR, 'App.tsx'), 'utf8');
    const routesSource: string = readFileSync(join(SHIPPED_SRC_DIR, 'routes.tsx'), 'utf8');
    write(root, 'src/App.tsx', appSource);
    write(root, 'src/routes.tsx', routesSource);

    expect(loadPublishedRoutePaths(root)).toEqual(['/']);
    const output: string = transformProduction(root, '<><a href="/">Home</a><a href="/menu">Menu</a></>');
    expect(output).toContain('href="/"');
    expect(output).toContain('href="/#menu"');
  });

  it('resolves the pre-branch legacy App.tsx shape', (): void => {
    const root: string = createTempRoot();
    write(
      root,
      'src/App.tsx',
      `import { Outlet, createBrowserRouter, type RouteObject } from 'react-router';
       import { RouterProvider } from 'react-router/dom';
       import { routes } from './routes';
       const routeTree: RouteObject[] = [{ element: <Outlet />, children: routes }];
       const router = createBrowserRouter(routeTree);
       export default function App() { return <RouterProvider router={router} />; }`,
    );
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: 'about' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toEqual(['/', '/about']);
    const output: string = transformProduction(root, '<><a href="/about">About</a><a href="/menu">Menu</a></>');
    expect(output).toContain('href="/about"');
    expect(output).toContain('href="/#menu"');
  });

  it('does not block on positions that are not value references', (): void => {
    const root: string = createTempRoot();
    writeModernApp(
      root,
      'routeTree',
      `const routeTree = [{ children: siteRoutes }];
       const meta = { routeTree: 1 };
       const flag = meta.routeTree;
       interface Debug { routeTree: number }
       type Tree = typeof routeTree;
       type Len = typeof routeTree.length;
       export { router };
       router.navigate;`,
    );
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    expect(loadPublishedRoutePaths(root)).toEqual(['/']);
  });

  it('sees through satisfies, as, and non-null wrappers on both sides', (): void => {
    const root: string = createTempRoot();
    write(
      root,
      'src/App.tsx',
      `import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';
       import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';
       import type { RouteObject } from 'react-router';
       import { routes as siteRoutes } from './routes';
       const routeTree = [{ children: siteRoutes }];
       const router = createAiroBrowserRouter(routeTree as RouteObject[], { notFoundRouteId: 'airo-not-found' });
       export default function App() { return <AiroRouterProvider router={router} />; }`,
    );
    write(
      root,
      'src/routes.tsx',
      `import type { RouteObject } from 'react-router';
       export const routes = [{ path: '/' }, { path: '*' }] satisfies RouteObject[];
       export type P = (typeof routes)[number]['path'];`,
    );

    expect(loadPublishedRoutePaths(root)).toEqual(['/']);
  });

  it('allows another named export from routes.tsx alongside routes', (): void => {
    const root: string = createTempRoot();
    writeModernApp(root, 'siteRoutes', "import { adminRoutes } from './routes';");
    write(
      root,
      'src/routes.tsx',
      `export const routes = [{ path: '/' }, { path: '*' }];
       export const adminRoutes = [{ path: '/admin' }];`,
    );

    expect(loadPublishedRoutePaths(root)).toEqual(['/']);
  });
});

describe('published link literal scope', (): void => {
  it('rewrites JSX links without mutating redirect or API descriptor objects', (): void => {
    const root: string = createTempRoot();
    writeModernApp(root, 'siteRoutes');
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '*' }];");

    const output: string = transformProduction(
      root,
      `const redirects = [{ from: '/a', to: '/legacy-menu' }];
       const apiDescriptor = { href: '/v2/orders' };
       export const view = <a href="/menu">Menu</a>;`,
    );

    expect(output).toContain("to: '/legacy-menu'");
    expect(output).toContain("href: '/v2/orders'");
    expect(output).toContain('href="/#menu"');
  });
});
