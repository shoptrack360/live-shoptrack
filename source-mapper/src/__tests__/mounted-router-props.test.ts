import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transformSync } from '@babel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import jsxSourceMapper from '../index.js';
import { loadPublishedRoutePaths } from '../link-rewrite.js';

const tempRoots: string[] = [];
const originalNodeEnv: string | undefined = process.env.NODE_ENV;
const routerContracts: { kind: string; imports: string }[] = [
  {
    kind: 'legacy',
    imports: "import { createBrowserRouter as factory, RouterProvider as Provider } from 'react-router-dom';",
  },
  {
    kind: 'modern',
    imports: `import { createAiroBrowserRouter as factory } from '../dev-tools/src/router-contract';
      import { AiroRouterProvider as Provider } from '../dev-tools/src/AiroRouterProvider';`,
  },
];

function writeApp(imports: string, component: string): string {
  const root: string = mkdtempSync(join(tmpdir(), 'mounted-router-props-'));
  tempRoots.push(root);
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/App.tsx'), `${imports}
    const rootRouter = factory([{ path: '/' }]);
    const menuRouter = factory([{ path: '/' }, { path: '/menu' }]);
    ${component}`);
  return root;
}

function transformProduction(root: string): string {
  process.env.NODE_ENV = 'production';
  const result: ReturnType<typeof transformSync> = transformSync(
    '<nav><a href="/menu">Menu</a><a href="/missing">Missing</a></nav>',
    {
      filename: join(root, 'src/Header.tsx'),
      parserOpts: { plugins: ['jsx', 'typescript'] },
      plugins: [[jsxSourceMapper, {}]],
      configFile: false,
      babelrc: false,
    },
  );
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

describe.each(routerContracts)('$kind mounted router props', ({ imports, kind }: (typeof routerContracts)[number]): void => {
  it.each<[string, string]>([
    ['an inline spread override', 'return <Provider router={rootRouter} {...{ router: menuRouter }} />;'],
    ['an opaque spread override', 'const providerProps = { router: menuRouter }; return <Provider router={rootRouter} {...providerProps} />;'],
    ['a trailing spread followed by an unrelated prop', 'return <Provider router={rootRouter} {...props} fallbackElement={null} />;'],
    ['a shadowed router const', 'const rootRouter = menuRouter; return <Provider router={rootRouter} />;'],
    ['a shadowed provider', 'const Provider = props => <div>{props.children}</div>; return <Provider router={rootRouter} />;'],
    ['a spread-only mount beside a resolved mount', 'return <><Provider router={rootRouter} /><Provider {...{ router: menuRouter }} /></>;'],
    ['an unresolved router beside a resolved mount', 'return <><Provider router={rootRouter} /><Provider router={externalRouter} /></>;'],
    ['an inline factory beside a resolved mount', "return <><Provider router={rootRouter} /><Provider router={factory([{ path: '/menu' }])} /></>;"],
    ['a non-identifier override', 'return <Provider router={rootRouter} router={props.router} />;'],
    ['a missing router beside a resolved mount', 'return <><Provider router={rootRouter} /><Provider /></>;'],
    ['two distinct resolved routers', 'return <><Provider router={rootRouter} /><Provider router={menuRouter} /></>;'],
  ])('preserves published links with %s', (_name: string, body: string): void => {
    const root: string = writeApp(imports, `export default function App(props) { ${body} }`);
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation((): void => {});

    const output: string = transformProduction(root);

    expect(output).toContain('href="/menu"');
    expect(output).toContain('href="/missing"');
    expect(loadPublishedRoutePaths(root)).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(`${kind} router imports found but no mounted router was proven`),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it.each<[string, string]>([
    ['an alias', 'menuRouter'],
    ['an unsupported factory', "externalFactory([{ path: '/menu' }])"],
    ['a factory without a route argument', 'factory()'],
  ])('rejects a second router initialized with %s', (_name: string, initializer: string): void => {
    const root: string = writeApp(imports, `const otherRouter = ${initializer};
      export default function App() { return <><Provider router={rootRouter} /><Provider router={otherRouter} /></>; }`);
    vi.spyOn(process, 'emitWarning').mockImplementation((): void => {});

    const output: string = transformProduction(root);

    expect(output).toContain('href="/menu"');
    expect(output).toContain('href="/missing"');
    expect(loadPublishedRoutePaths(root)).toBeNull();
  });

  it.each<[string, string]>([
    ['a router parameter', 'export default function App({ rootRouter }) { return <Provider router={rootRouter} />; }'],
    ['a provider parameter', 'export default function App({ Provider }) { return <Provider router={rootRouter} />; }'],
  ])('preserves published links with %s shadowing a module binding', (_name: string, component: string): void => {
    const root: string = writeApp(imports, component);
    vi.spyOn(process, 'emitWarning').mockImplementation((): void => {});

    const output: string = transformProduction(root);

    expect(output).toContain('href="/menu"');
    expect(output).toContain('href="/missing"');
    expect(loadPublishedRoutePaths(root)).toBeNull();
  });

  it.each<[string, string]>([
    ['an explicit router', '<Provider router={menuRouter} />'],
    ['an earlier inline spread', '<Provider {...{ router: rootRouter }} router={menuRouter} />'],
    ['an earlier opaque spread', '<Provider {...props} router={menuRouter} />'],
    ['an earlier explicit router', '<Provider router={rootRouter} router={menuRouter} />'],
    ['unrelated trailing attributes', '<Provider router={menuRouter} fallbackElement={null} />'],
    ['repeated mounts of the same router', '<><Provider router={menuRouter} /><Provider router={menuRouter} /></>'],
  ])('uses the effective value with %s', (_name: string, jsx: string): void => {
    const root: string = writeApp(imports, `export default function App(props) { return ${jsx}; }`);

    const output: string = transformProduction(root);

    expect(loadPublishedRoutePaths(root)).toEqual(['/', '/menu']);
    expect(output).toContain('href="/menu"');
    expect(output).toContain('href="/#missing"');
  });
});
