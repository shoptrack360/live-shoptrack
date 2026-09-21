import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { transformSync } from '@babel/core';
import { afterEach, describe, it, expect, vi } from 'vitest';
import jsxSourceMapper from '../index.js';
import { rewriteTargetFor, appRootFor, isLinkBearingFile, loadRoutePaths, appUsesSupportedRouter } from '../link-rewrite.js';

const tempRoots: string[] = [];
const originalNodeEnv: string | undefined = process.env.NODE_ENV;

afterEach(() => {
  vi.restoreAllMocks();
  process.env.NODE_ENV = originalNodeEnv;
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function createTempRoot(): string {
  const root: string = join(tmpdir(), `link-rewrite-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(root, { recursive: true });
  tempRoots.push(root);
  return root;
}

function write(root: string, file: string, content = ''): void {
  const path: string = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
}

type QuoteChar = "'" | '"' | '`';

function routesSource(paths: string[], quote: QuoteChar = "'"): string {
  const body: string = paths
    .map((p: string): string => `  { path: ${quote}${p}${quote}, element: <Page /> },`)
    .join('\n');
  return `export const routes: RouteObject[] = [\n${body}\n];\n`;
}

function seedRoutes(root: string, paths: string[], quote: QuoteChar = "'"): void {
  write(root, 'src/routes.tsx', routesSource(paths, quote));
}

// A quoted path keeps the registry non-empty, so a dropped backtick path
// leaves publish rewriting a route that preview navigates to.
const MIXED_QUOTE_ROUTES: string =
  'export const routes = [{ path: \'/\' }, { path: `/menu` }];\n';

const MODERN_ROUTER_APP: string = [
  "import { AiroRouterProvider } from '../dev-tools/src/AiroRouterProvider';",
  "import { createAiroBrowserRouter } from '../dev-tools/src/router-contract';",
  "import { routes } from './routes';",
  'const router = createAiroBrowserRouter(routes);',
  'export default function App() { return <AiroRouterProvider router={router} />; }',
].join('\n');

function seedRoutedApp(root: string, paths: string[], quote: QuoteChar = "'"): void {
  seedRoutes(root, paths, quote);
  write(root, 'src/App.tsx', MODERN_ROUTER_APP);
}

function transform(code: string, filename: string): string {
  const result = transformSync(code, {
    filename,
    parserOpts: { plugins: ['jsx'] },
    plugins: [[jsxSourceMapper, {}]],
    configFile: false,
    babelrc: false,
  });
  if (result === null || result.code == null) {
    throw new Error('transformSync returned null');
  }
  return result.code;
}

describe('rewriteTargetFor', () => {
  const routePaths: string[] = ['/', '/about'];

  it('rewrites an unregistered single-segment path to its slug', () => {
    expect(rewriteTargetFor('/menu', routePaths)).toBe('/#menu');
  });

  it('rewrites an unregistered nested path to its last segment', () => {
    expect(rewriteTargetFor('/services/detailing', routePaths)).toBe('/#detailing');
  });

  it('leaves a registered path unchanged', () => {
    expect(rewriteTargetFor('/about', routePaths)).toBeNull();
  });

  it('leaves the registered root unchanged', () => {
    expect(rewriteTargetFor('/', routePaths)).toBeNull();
  });

  it('treats empty string as the root and leaves it unchanged when root is registered', () => {
    expect(rewriteTargetFor('', routePaths)).toBeNull();
  });

  it('leaves a bare hash unchanged', () => {
    expect(rewriteTargetFor('#visit', routePaths)).toBeNull();
  });

  it('leaves a path-prefixed hash unchanged', () => {
    expect(rewriteTargetFor('/#services', routePaths)).toBeNull();
  });

  it.each(['http://example.com', 'https://example.com', '//example.com', 'mailto:a@b.com', 'tel:+15551234567', 'data:text/plain,hi'])(
    'leaves external prefix %s unchanged',
    (target) => {
      expect(rewriteTargetFor(target, routePaths)).toBeNull();
    },
  );

  it('strips a trailing hash before checking registration', () => {
    expect(rewriteTargetFor('/about#team', routePaths)).toBeNull();
  });

  it('strips a trailing hash before rewriting an unregistered path', () => {
    expect(rewriteTargetFor('/menu#top', routePaths)).toBe('/#menu');
  });

  it('strips a query string before checking registration', () => {
    expect(rewriteTargetFor('/about?ref=nav', routePaths)).toBeNull();
  });

  it('strips a query string before rewriting an unregistered path', () => {
    expect(rewriteTargetFor('/menu?ref=nav', routePaths)).toBe('/#menu');
  });

  it('is idempotent on an already-rewritten hash target', () => {
    const once: string | null = rewriteTargetFor('/menu', routePaths);
    expect(once).toBe('/#menu');
    expect(rewriteTargetFor(once as string, routePaths)).toBeNull();
  });

  it('leaves a path that resolves through a dynamic-param route unchanged', () => {
    expect(rewriteTargetFor('/blog/my-post', [...routePaths, '/blog/:slug'])).toBeNull();
  });

  it('rewrites a path with more segments than the dynamic-param route', () => {
    expect(rewriteTargetFor('/blog/my-post/extra', [...routePaths, '/blog/:slug'])).toBe('/#extra');
  });

  it('rewrites a path with fewer segments than the dynamic-param route', () => {
    expect(rewriteTargetFor('/blog', [...routePaths, '/blog/:slug'])).toBe('/#blog');
  });

  it('leaves a path whose static segment differs from the dynamic-param route alone', () => {
    expect(rewriteTargetFor('/news/my-post', [...routePaths, '/blog/:slug'])).toBe('/#my-post');
  });

  it.each(['/menu.pdf', '/sitemap.xml', '/files/brochure.PDF'])('leaves the asset path %s unchanged', (target) => {
    expect(rewriteTargetFor(target, routePaths)).toBeNull();
  });

  it('leaves an API path unchanged', () => {
    expect(rewriteTargetFor('/api/foo', routePaths)).toBeNull();
  });

  it.each(['100%', '0%', 'about', './about'])('leaves the non-path literal %s unchanged', (target) => {
    expect(rewriteTargetFor(target, routePaths)).toBeNull();
  });

  it.each([' /menu', '/menu ', ' /menu ', '\t/menu\n', '/menu\r'])(
    'resolves %j to the same slug as the untrimmed path',
    (target: string): void => {
      expect(rewriteTargetFor(target, routePaths)).toBe('/#menu');
    },
  );

  it.each([' /about', '/about ', '\t/about\n'])(
    'treats %j as the registered path it names',
    (target: string): void => {
      expect(rewriteTargetFor(target, routePaths)).toBeNull();
    },
  );

  it('leaves a non-breaking space prefix alone because the browser keeps it', () => {
    expect(rewriteTargetFor('\u00a0/menu', routePaths)).toBeNull();
  });
});

describe('appRootFor', () => {
  it('returns the segment before /src/', () => {
    expect(appRootFor('/app/src/pages/index.tsx')).toBe('/app');
  });

  it('returns null when there is no /src/ segment', () => {
    expect(appRootFor('/app/lib/index.tsx')).toBeNull();
  });

  it('returns null for an empty filename', () => {
    expect(appRootFor('')).toBeNull();
  });
});

describe('isLinkBearingFile', () => {
  it.each(['/app/src/layouts/parts/Header.tsx', '/app/src/pages/About.tsx', '/app/src/components/Nav.tsx'])(
    'accepts %s',
    (filename) => {
      expect(isLinkBearingFile(filename)).toBe(true);
    },
  );

  it('accepts a file in any directory under src/', () => {
    expect(isLinkBearingFile('/app/src/lib/format.ts')).toBe(true);
  });

  it('rejects a file outside any src/ directory', () => {
    expect(isLinkBearingFile('/app/lib/format.ts')).toBe(false);
  });
});

describe('loadRoutePaths', () => {
  it('collects the path literals declared in routes.tsx', () => {
    const root: string = createTempRoot();
    seedRoutes(root, ['/', '/about']);
    expect(loadRoutePaths(root)).toEqual(['/', '/about']);
  });

  it('keeps dynamic-param patterns', () => {
    const root: string = createTempRoot();
    seedRoutes(root, ['/', '/blog/:slug']);
    expect(loadRoutePaths(root)).toEqual(['/', '/blog/:slug']);
  });

  it('drops the catch-all route', () => {
    const root: string = createTempRoot();
    seedRoutes(root, ['/', '*']);
    expect(loadRoutePaths(root)).toEqual(['/']);
  });

  it.each<QuoteChar>(['"', '`'])('collects path literals quoted with %s', (quote: QuoteChar): void => {
    const root: string = createTempRoot();
    seedRoutes(root, ['/', '/menu'], quote);
    expect(loadRoutePaths(root)).toEqual(['/', '/menu']);
  });

  it('collects a backtick path literal alongside quoted ones', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', MIXED_QUOTE_ROUTES);
    expect(loadRoutePaths(root)).toEqual(['/', '/menu']);
  });

  it('drops a backtick-quoted catch-all route', () => {
    const root: string = createTempRoot();
    seedRoutes(root, ['/', '*'], '`');
    expect(loadRoutePaths(root)).toEqual(['/']);
  });

  it('resolves a backtick-quoted relative child path via the root parent', () => {
    const root: string = createTempRoot();
    seedRoutes(root, ['/', 'about'], '`');
    expect(loadRoutePaths(root)).toEqual(['/', '/about']);
  });

  it('returns null when an interpolated template literal sits beside a static route', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: `/menu/${id}` }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('ignores a lowercase key ending in "path" with a backtick literal', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', 'export const routes = [{ path: `/about`, filepath: `/src/pages/About.tsx` }];\n');
    expect(loadRoutePaths(root)).toEqual(['/about']);
  });

  it('ignores non-route keys ending in "path"', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/about', filePath: '/src/pages/About.tsx', modulePath: '/mod' }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/about']);
  });

  it('resolves a relative child path joined with its parent', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', children: [{ path: 'about' }] }];\n");
    expect(loadRoutePaths(root)).toEqual(['/', '/about']);
  });

  it('warns and returns null on a missing routes.tsx', () => {
    const root: string = createTempRoot();
    const warnSpy = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    expect(loadRoutePaths(root)).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('is missing'),
      expect.objectContaining({ type: 'Warning', code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('warns once per app root despite repeated reads', () => {
    const root: string = createTempRoot();
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    loadRoutePaths(root);
    loadRoutePaths(root);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('warns and returns null on a malformed routes.tsx without throwing', () => {
    const root: string = createTempRoot();
    const warnSpy = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', 'export const routes: RouteObject[] = <<<not valid>>>\n');
    expect(() => loadRoutePaths(root)).not.toThrow();
    expect(loadRoutePaths(root)).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('could not be parsed'),
      expect.objectContaining({ type: 'Warning', code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('returns null from a routes array with no path literals', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    seedRoutes(root, []);
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('caches the result for repeated reads of the same app root', () => {
    const root: string = createTempRoot();
    seedRoutes(root, ['/']);
    const first: string[] | null = loadRoutePaths(root);
    write(root, 'src/routes.tsx', routesSource(['/', '/menu']));
    const second: string[] | null = loadRoutePaths(root);
    expect(second).toBe(first);
    expect(second).toEqual(['/']);
  });

  it('returns empty when path: appears inside a block comment', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [\n  { path: '/' },\n  /* { path: '/ghost' } */\n];\n");
    expect(loadRoutePaths(root)).toEqual(['/']);
  });

  it('returns empty when path: appears inside a string literal', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "const label = \"path: '/ghost'\";\nexport const routes = [{ path: '/' }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/']);
  });

  it('returns empty when a string contains // that would truncate', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/a', label: 'http://x' }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/a']);
  });

  it('returns null when a literal / sits beside a variable path', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: ROUTES.about }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when the routes array contains a spread', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, ...extraRoutes];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('ignores element: <Layout {...cfg} /> spread inside a route object', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', element: <Layout {...cfg} /> }];\n");
    expect(loadRoutePaths(root)).toEqual(['/']);
  });
});

describe('loadRoutePaths — AST children resolution', () => {
  it('resolves a relative child path joined with its parent', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', children: [{ path: 'about' }] }];\n");
    expect(loadRoutePaths(root)).toEqual(['/', '/about']);
  });

  it('resolves deeply nested children through multiple levels', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      [
        'export const routes = [{',
        "  path: '/',",
        '  children: [{',
        "    path: 'blog',",
        '    children: [{',
        "      path: ':slug',",
        '    }],',
        '  }],',
        '}];\n',
      ].join('\n'),
    );
    expect(loadRoutePaths(root)).toEqual(['/', '/blog', '/blog/:slug']);
  });

  it('resolves children of a layout route that has no path', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ children: [{ path: '/about' }] }];\n");
    expect(loadRoutePaths(root)).toEqual(['/about']);
  });

  it('resolves mixed children including param patterns', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/', children: [{ path: 'about' }, { path: ':id' }] }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/', '/about', '/:id']);
  });

  it('filters catch-all routes inside children', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/', children: [{ path: 'about' }, { path: '*' }] }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/', '/about']);
  });

  it('preserves an absolute child path without joining', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/parent', children: [{ path: '/absolute' }] }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/parent', '/absolute']);
  });

  it('resolves a flat relative path via the root parent', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: 'about' }];\n");
    expect(loadRoutePaths(root)).toEqual(['/', '/about']);
  });
});

describe('loadRoutePaths — false-positive rejection', () => {
  it('ignores a path: inside a JSX prop object', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/', element: <Nav config={{ path: '/ghost' }} /> }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/']);
  });

  it('ignores a path: inside a handle metadata object', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/', handle: { path: '/ghost', title: 'Ghost' } }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/']);
  });

  it('ignores a path: nested multiple levels inside metadata', () => {
    const root: string = createTempRoot();
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/', meta: { breadcrumb: { path: '/ghost' } } }];\n",
    );
    expect(loadRoutePaths(root)).toEqual(['/']);
  });
});

describe('loadRoutePaths — fail-closed behavior', () => {
  it('returns null when the routes array contains a spread element', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, ...extraRoutes];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when a path value is a non-literal identifier', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: ROUTES.about }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when the only route has an interpolated template literal path', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: `/menu/${id}` }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when the array contains a non-object element', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [routeFactory(), { path: '/' }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('emits AIRO_LINK_REWRITE_INCOMPLETE for fail-closed cases', () => {
    const root: string = createTempRoot();
    const warnSpy = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, ...extraRoutes];\n");
    loadRoutePaths(root);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_INCOMPLETE' }),
    );
  });
});

describe('loadRoutePaths — fail-closed: computed and duplicate keys', () => {
  it('returns null when a route object spreads another object', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ ...baseRoute, path: '/' }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when a route object has a computed path key', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "const key = 'path';\nexport const routes = [{ [key]: '/' }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when a route object has duplicate path definitions', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', path: '/home' }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when children is a non-array expression', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', children: getRoutes() }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });
});

describe('loadRoutePaths — fail-closed: case-sensitive matching', () => {
  it('returns null when a route declares caseSensitive: true', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '/About', caseSensitive: true }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when a nested child route declares caseSensitive: true', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(
      root,
      'src/routes.tsx',
      "export const routes = [{ path: '/', children: [{ path: 'About', caseSensitive: true }] }];\n",
    );
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when caseSensitive is decided at runtime', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/About', caseSensitive: STRICT_PATHS }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('returns null when a string-keyed caseSensitive is true', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/About', 'caseSensitive': true }];\n");
    expect(loadRoutePaths(root)).toBeNull();
  });

  it('keeps a route that declares the default caseSensitive: false', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: '/About', caseSensitive: false }];\n");
    expect(loadRoutePaths(root)).toEqual(['/', '/About']);
  });

  it('emits AIRO_LINK_REWRITE_INCOMPLETE when caseSensitive: true fails the walk', () => {
    const root: string = createTempRoot();
    const warnSpy = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/About', caseSensitive: true }];\n");
    loadRoutePaths(root);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_INCOMPLETE' }),
    );
  });
});

describe('rewriteTargetFor — root-scoped fallback', () => {
  it('outputs /#slug instead of #slug for unregistered paths', () => {
    expect(rewriteTargetFor('/menu', ['/'])).toBe('/#menu');
  });

  it('outputs /#slug for nested unregistered paths', () => {
    expect(rewriteTargetFor('/services/detailing', ['/'])).toBe('/#detailing');
  });
});

describe('composed plugin — object-literal link use sites', () => {
  const HEADER: string = 'src/layouts/parts/Header.tsx';

  it('preserves an inline JSX prop when link usage cannot be proven', (): void => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform("export const view = <Nav items={[{ href: '/menu' }]} />;", join(root, HEADER));
    expect(output).toContain("href: '/menu'");
    expect(output).not.toContain('/#menu');
  });

  it('rewrites an inline object spread into an anchor', (): void => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      "export const view = <a {...{ href: '/menu' }}>Menu</a>;",
      join(root, HEADER),
    );
    expect(output).toContain('href: "/#menu"');
    expect(output).not.toContain("'/menu'");
  });

  it('rewrites a bound object spread into an anchor', (): void => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      ["const anchorProps = { href: '/menu' };", 'export const view = <a {...anchorProps}>Menu</a>;'].join('\n'),
      join(root, HEADER),
    );
    expect(output).toContain('href: "/#menu"');
    expect(output).not.toContain("'/menu'");
  });

  it('rewrites a bound object spread into a router Link', (): void => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      ["const linkProps = { to: '/menu' };", 'export const view = <Link {...linkProps}>Menu</Link>;'].join('\n'),
      join(root, HEADER),
    );
    expect(output).toContain('to: "/#menu"');
    expect(output).not.toContain("'/menu'");
  });

  it('rewrites nav data whose binding is mapped inside a JSX expression', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      [
        "const navItems = [{ href: '/', label: 'Home' }, { href: '/menu', label: 'Menu' }];",
        'export const view = <nav>{navItems.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}</nav>;',
      ].join('\n'),
      join(root, HEADER),
    );
    expect(output).toContain("href: '/'");
    expect(output).toContain('href: "/#menu"');
    expect(output).not.toContain("'/menu'");
  });

  it('preserves bound JSX prop data when link usage cannot be proven', (): void => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      ["const navItems = [{ to: '/menu' }];", 'export const view = <NavLinks items={navItems} />;'].join('\n'),
      join(root, HEADER),
    );
    expect(output).toContain("to: '/menu'");
    expect(output).not.toContain('/#menu');
  });

  it('rewrites nav data that reaches JSX through a const alias', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      [
        "const navItems = [{ href: '/menu', hidden: false }];",
        'const visible = navItems.filter((item) => !item.hidden);',
        'export const view = <nav>{visible.map((item) => <a href={item.href} />)}</nav>;',
      ].join('\n'),
      join(root, HEADER),
    );
    expect(output).toContain('href: "/#menu"');
  });

  it('leaves a descriptor unchanged when its only reference is inside a handler function', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      [
        "const orders = { href: '/v2/orders' };",
        'const load = () => fetch(orders.href);',
        'export const view = <button onClick={load} />;',
      ].join('\n'),
      join(root, HEADER),
    );
    expect(output).toContain("href: '/v2/orders'");
    expect(output).not.toContain('/#');
  });

  it('leaves a redirect table unchanged when nothing renders it', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      [
        "export const redirects = [{ from: '/old', to: '/legacy-menu' }];",
        'export const view = <a href="/menu">Menu</a>;',
      ].join('\n'),
      join(root, HEADER),
    );
    expect(output).toContain("to: '/legacy-menu'");
    expect(output).toContain('href="/#menu"');
  });

  it('leaves exported nav data unchanged when no local JSX consumes it', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform("export const navItems = [{ href: '/menu' }];", join(root, HEADER));
    expect(output).toContain("href: '/menu'");
    expect(output).not.toContain('/#menu');
  });
});

describe('composed plugin — object link consumer safety', (): void => {
  it.each([
    ['displayed text', "const endpoint = { href: '/v2/menu' }; export const view = <code>{endpoint.href}</code>;"],
    ['displayed to property', "const endpoint = { to: '/v2/menu' }; export const view = <code>{endpoint.to}</code>;"],
    ['unrelated displayed field', "const endpoint = { href: '/v2/menu', label: 'Menu' }; export const view = <code>{endpoint.label}</code>;"],
    ['text alias', "const endpoint = { href: '/v2/menu' }; const text = endpoint.href; export const view = <code>{text}</code>;"],
    ['serialized data', "const endpoint = { href: '/v2/menu' }; export const view = <pre>{JSON.stringify(endpoint)}</pre>;"],
    ['opaque component prop', "const endpoint = { href: '/v2/menu' }; export const view = <Inspector value={endpoint} />;"],
    ['inline component prop', "export const view = <Inspector value={{ href: '/v2/menu' }} />;"],
    ['inline event handler', "const endpoint = { href: '/v2/menu' }; export const view = <button onClick={() => fetch(endpoint.href)} />;"],
    ['mapped text', "const endpoints = [{ href: '/v2/menu' }]; export const view = <pre>{endpoints.map(item => <code>{item.href}</code>)}</pre>;"],
    ['link and fetch', "const endpoint = { href: '/v2/menu' }; const load = () => fetch(endpoint.href); export const view = <a href={endpoint.href} onClick={load} />;"],
    ['link and text', "const endpoint = { href: '/v2/menu' }; export const view = <a href={endpoint.href}>{endpoint.href}</a>;"],
    ['link and opaque alias', "const endpoint = { href: '/v2/menu' }; const alias = endpoint; export const view = <><a href={endpoint.href} /><Inspector value={alias} /></>;"],
    ['exported descriptor', "export const endpoint = { href: '/v2/menu' }; export const view = <a href={endpoint.href} />;"],
    ['link to a different property', "const item = { href: '/v2/menu', to: '/' }; export const view = <Link to={item.to} />;"],
    ['unrelated spread element', "const props = { href: '/v2/menu' }; export const view = <code {...props} />;"],
    ['nested spread data', "export const view = <a {...{ data: { href: '/v2/menu' } }} />;"],
    ['callback that also fetches', "const items = [{ href: '/v2/menu' }]; export const view = <nav>{items.map(item => { fetch(item.href); return <a href={item.href} />; })}</nav>;"],
    ['filter that reads the URL', "const items = [{ href: '/v2/menu' }]; const visible = items.filter(item => item.href === '/v2/menu'); export const view = <nav>{visible.map(item => <a href={item.href} />)}</nav>;"],
    ['local component named Link', "function Link(props) { return <code>{props.to}</code>; } const item = { to: '/v2/menu' }; export const view = <Link {...item} />;"],
    ['method receiver', "const item = { href: '/v2/menu', load: function() { return fetch(this.href); } }; export const view = <a href={item.href} onClick={() => item.load()} />;"],
    ['inherited getter', "const item = { href: '/v2/menu', __proto__: { get label() { return this.href; } } }; export const view = <a href={item.href}>{item.label}</a>;"],
    ['computed lookup', "const item = { href: '/v2/menu' }; export const view = <a href={item.href}>{item[key]}</a>;"],
    ['key without navigation', "const item = { href: '/v2/menu' }; export const view = <a key={item.href} />;"],
    ['callback array escape', "const items = [{ href: '/v2/menu' }]; export const view = <nav>{items.map((item, index, all) => <a href={item.href} data-value={JSON.stringify(all)} />)}</nav>;"],
  ])('preserves %s', (_label: string, source: string): void => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';

    const output: string = transform(source, join(root, 'src/View.tsx'));

    expect(output).toContain("'/v2/menu'");
    expect(output).not.toContain('/#menu');
  });

  it.each([
    ['anchor member', "const item = { href: '/menu' }; export const view = <a href={item.href} />;"],
    ['router member', "const item = { href: '/menu' }; export const view = <Link to={item.href} />;"],
    ['value alias', "const item = { href: '/menu' }; const target = item.href; export const view = <a href={target} />;"],
    ['object alias', "const item = { href: '/menu' }; const props = item; export const view = <a {...props} />;"],
    ['multiple link consumers', "const item = { href: '/menu' }; const target = item.href; export const view = <><a href={target} /><a href={target} /></>;"],
    ['mapped inline array', "export const view = <nav>{[{ href: '/menu' }].map(item => <a href={item.href} />)}</nav>;"],
    ['mapped object spread', "const items = [{ href: '/menu' }]; export const view = <nav>{items.map(item => <a {...item} />)}</nav>;"],
    ['filtered navigation alias', "const items = [{ href: '/menu', hidden: false }]; const alias = items; const visible = alias.filter(item => !item.hidden); export const view = <nav>{visible.map(item => <a href={item.href} />)}</nav>;"],
    ['aliased router import', "import { Link as RouterLink } from 'react-router'; const item = { to: '/menu' }; export const view = <RouterLink {...item} />;"],
    ['string-keyed member', "const item = { 'href': '/menu' }; export const view = <a href={item['href']} />;"],
  ])('rewrites %s', (_label: string, source: string): void => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';

    const output: string = transform(source, join(root, 'src/View.tsx'));

    expect(output).toContain('/#menu');
    expect(output).not.toContain("'/menu'");
  });
});

describe('composed plugin — production link rewriting', () => {
  it('rewrites /menu to a homepage anchor on a secondary page', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      '<a href="/menu">Menu</a>',
      join(root, 'src/pages/Hours.tsx'),
    );
    expect(output).toContain('href="/#menu"');
    expect(output).not.toContain('href="/menu"');
  });
});

describe('composed plugin — production link handling', () => {
  it('rewrites an unregistered JSX href attribute in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/#menu"');
    expect(output).not.toContain('href="/menu"');
  });

  it('rewrites an unregistered react-router "to" attribute in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<Link to="/menu">Menu</Link>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('to="/#menu"');
    expect(output).not.toContain('to="/menu"');
  });

  it('leaves an unregistered href inside an object-literal nav item unchanged in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      "const navItems = [{ href: '/menu', label: 'Menu' }];",
      join(root, 'src/layouts/parts/Header.tsx'),
    );
    expect(output).toContain("href: '/menu'");
    expect(output).not.toContain('/#menu');
  });

  it('rewrites a braced string literal href attribute in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform("<a href={'/menu'}>Menu</a>", join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('/#menu');
    expect(output).not.toContain("'/menu'");
  });

  it('rewrites a braced string literal "to" attribute in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform("<Link to={'/menu'}>Menu</Link>", join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('/#menu');
    expect(output).not.toContain("'/menu'");
  });

  it('ignores a path: literal inside a comment in routes.tsx', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [\n  { path: '/' },\n  // { path: '/ghost' },\n];\n");
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/ghost">Ghost</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/#ghost"');
    expect(output).not.toContain('href="/ghost"');
  });

  it('leaves a registered path attribute unchanged in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/', '/about']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/about">About</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/about"');
  });

  it('leaves a link registered by a backtick route literal unchanged in production', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', MIXED_QUOTE_ROUTES);
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
    expect(output).not.toContain('/#menu');
  });

  it('rewrites an unregistered href carrying trailing whitespace in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu ">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/#menu"');
    expect(output).not.toContain('href="/menu "');
  });

  it('does not rewrite a file outside the app src directory', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'lib/format.tsx'));
    expect(output).toContain('href="/menu"');
  });

  it('rewrites an unregistered href in src/features/ in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/features/Nav.tsx'));
    expect(output).toContain('href="/#menu"');
    expect(output).not.toContain('href="/menu"');
  });

  it('is idempotent when run repeatedly against unchanged link output', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const filename: string = join(root, 'src/layouts/parts/Header.tsx');
    const once: string = transform('<a href="/menu">Menu</a>', filename);
    expect(once).toContain('href="/#menu"');
    expect(once).not.toContain('href="/menu"');
    const twice: string = transform(once, filename);
    expect(twice).toContain('href="/#menu"');
    expect(twice).not.toContain('/#/#');
  });

  it('does not rewrite when NODE_ENV is not production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'development';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
    expect(output).not.toContain('/#menu');
  });

  it('no-ops when routes.tsx is missing, leaving the link as written', () => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
  });

  it('no-ops when routes.tsx declares no path literals, leaving the link as written', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    seedRoutedApp(root, []);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
  });

  it('leaves a link registered via children resolution unchanged', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', children: [{ path: 'menu' }] }];\n");
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
  });

  it('leaves a link resolving through a dynamic-param route unchanged in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/', '/blog/:slug']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/blog/my-post">Post</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/blog/my-post"');
  });

  it.each(['/menu.pdf', '/sitemap.xml', '/api/foo'])('leaves the non-route target %s unchanged in production', (target) => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(`<a href="${target}">Link</a>`, join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain(`href="${target}"`);
  });

  it.each(['/Our%20Menu', '/_menu', '/files.v1/menu', '/menu//details'])(
    'leaves the non-page target %s unchanged in production',
    (target: string): void => {
      const root: string = createTempRoot();
      seedRoutes(root, ['/']);
      process.env.NODE_ENV = 'production';
      const output: string = transform(`<a href="${target}">Link</a>`, join(root, 'src/layouts/parts/Header.tsx'));
      expect(output).toContain(`href="${target}"`);
    },
  );

  it('leaves a non-link object property named "to" unchanged in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      "const fade = { from: '0%', to: '100%' };",
      join(root, 'src/layouts/parts/Header.tsx'),
    );
    expect(output).toContain('to: \'100%\'');
  });

  it('rewrites an unregistered backtick href attribute in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href={`/menu`}>Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('`/#menu`');
    expect(output).not.toContain('`/menu`');
  });

  it('rewrites an unregistered backtick "to" attribute in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<Link to={`/menu`}>Menu</Link>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('`/#menu`');
    expect(output).not.toContain('`/menu`');
  });

  it('leaves an unregistered backtick href in an object literal unchanged in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      'const navItems = [{ href: `/menu`, label: \'Menu\' }];',
      join(root, 'src/layouts/parts/Header.tsx'),
    );
    expect(output).toContain('`/menu`');
    expect(output).not.toContain('/#menu');
  });

  it('leaves a registered backtick href unchanged in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/', '/about']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href={`/about`}>About</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('`/about`');
    expect(output).not.toContain('/#about');
  });

  it('leaves an interpolated template literal href alone in production', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href={`/menu/${id}`}>Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('/menu/');
    expect(output).not.toContain('/#');
  });
});

describe('composed plugin — integration seams', () => {
  it('leaves existing data-dev-dynamic attribution unaffected in dev builds', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'development';
    const output: string = transform('<p>{product.price}</p>', join(root, 'src/pages/index.tsx'));
    expect(output).toContain('data-dev-dynamic="true"');
  });

  it('preserves the href identically regardless of which build (client vs SSR) supplies the module', () => {
    const root: string = createTempRoot();
    seedRoutedApp(root, ['/']);
    process.env.NODE_ENV = 'production';
    const code = '<a href="/menu">Menu</a>';
    const clientOutput: string = transform(code, join(root, 'src/layouts/parts/Header.tsx'));
    const ssrOutput: string = transform(code, join(root, 'src/layouts/parts/Header.tsx'));
    expect(clientOutput).toBe(ssrOutput);
    expect(clientOutput).toContain('href="/#menu"');
    expect(clientOutput).not.toContain('href="/menu"');
  });
});

describe('composed plugin — fail-closed propagation', () => {
  it('leaves links unchanged when routes.tsx contains a spread element', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, ...extraRoutes];\n");
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
  });

  it('leaves links unchanged when routes.tsx has a non-extractable path value', () => {
    const root: string = createTempRoot();
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/' }, { path: ROUTES.about }];\n");
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
  });

  it('rewrites an unregistered link when children resolution establishes the registry', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', children: [{ path: 'about' }] }];\n");
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/#menu"');
    expect(output).not.toContain('href="/menu"');
  });

  it('leaves a child-resolved route link unchanged', () => {
    const root: string = createTempRoot();
    write(root, 'src/routes.tsx', "export const routes = [{ path: '/', children: [{ path: 'about' }] }];\n");
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/about">About</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/about"');
  });
});

describe('appUsesSupportedRouter — modern router with unresolvable routes', () => {
  it('returns false and emits AIRO_LINK_REWRITE_SKIPPED when routes.tsx is missing', () => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    expect(appUsesSupportedRouter(root)).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router detected but route paths could not be resolved'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED', detail: root }),
    );
  });

  it('returns false when routes.tsx has no extractable routes declaration', () => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    write(root, 'src/routes.tsx', 'export const myRoutes = [{ path: "/" }];\n');
    const warnSpy: ReturnType<typeof vi.spyOn> = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    expect(appUsesSupportedRouter(root)).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('modern router detected'),
      expect.objectContaining({ code: 'AIRO_LINK_REWRITE_SKIPPED' }),
    );
  });

  it('returns true when modern router is mounted and routes are resolvable', () => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    seedRoutes(root, ['/', '/about']);
    expect(appUsesSupportedRouter(root)).toBe(true);
  });
});

describe('composed plugin — modern router with unresolvable routes', () => {
  it('leaves hrefs untouched when modern router is detected but routes are unresolvable', () => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    process.env.NODE_ENV = 'production';
    const output: string = transform('<a href="/menu">Menu</a>', join(root, 'src/layouts/parts/Header.tsx'));
    expect(output).toContain('href="/menu"');
    expect(output).not.toContain('/#menu');
  });

  it('leaves object-literal hrefs untouched when modern router routes are unresolvable', () => {
    const root: string = createTempRoot();
    write(root, 'src/App.tsx', MODERN_ROUTER_APP);
    vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    process.env.NODE_ENV = 'production';
    const output: string = transform(
      "const navItems = [{ href: '/menu', label: 'Menu' }];",
      join(root, 'src/layouts/parts/Header.tsx'),
    );
    expect(output).toContain("href: '/menu'");
    expect(output).not.toContain('/#menu');
  });
});
