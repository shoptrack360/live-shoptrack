import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NodePath } from '@babel/core';
import traverseDefault, { type Binding } from '@babel/traverse';
import type { JSXAttribute, ObjectProperty, StringLiteral, TemplateLiteral } from '@babel/types';
import { parse } from '@babel/parser';
import * as t from '@babel/types';
import { isBuildablePagePath } from './page-path.js';
import { matchesRoutePattern } from './route-pattern.js';

const traverse: typeof traverseDefault =
  (traverseDefault as unknown as { default?: typeof traverseDefault }).default ?? traverseDefault;

// Modern apps keep the mounted-router runtime fallback. This static model also
// rewrites resolvable links for SSR and no-JavaScript clients, while legacy
// App.tsx shapes rely on it as their only published fallback.

// Mirrors dev-tools/src/unbuilt-link-rule.ts's EXTERNAL_PREFIXES.
const EXTERNAL_PREFIXES: readonly string[] = ['http://', 'https://', '//', 'mailto:', 'tel:', 'data:'];
const LINK_ATTRIBUTE_NAMES: ReadonlySet<string> = new Set(['href', 'to']);

const routePathsCache: Map<string, string[] | null> = new Map();
const routesArrayCache: Map<string, t.ArrayExpression | null> = new Map();
const publishedRouteRegistryCache: Map<string, PublishedRouteRegistry | null> = new Map();

export interface PublishedRouteRegistry {
  routePaths: string[];
  basename: string;
}

type RouterKind = 'modern' | 'legacy';

interface MountedRouterArgument {
  argument: t.Expression;
  kind: RouterKind;
  basename: string | null;
}

// `unprovable` means the router contract is imported but no single mounted
// router could be tied to a const factory call; `absent` means no supported
// router symbol is imported at all.
type UnprovenRouter =
  | { outcome: 'unprovable'; kind: RouterKind }
  | { outcome: 'absent' };

type RouterDetection = { outcome: 'mounted'; router: MountedRouterArgument } | UnprovenRouter;

// HTML drops leading and trailing ASCII whitespace when it resolves a URL
// attribute; anything else (a non-breaking space) stays part of the URL.
const ASCII_WHITESPACE_EDGES: RegExp = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;

function trimAsciiWhitespace(target: string): string {
  return target.replace(ASCII_WHITESPACE_EDGES, '');
}

function isExternal(target: string): boolean {
  return EXTERNAL_PREFIXES.some((prefix) => target.startsWith(prefix));
}

function isHashOnly(target: string): boolean {
  return target.startsWith('#') || target.startsWith('/#');
}

function registeredPathFor(target: string): string {
  const withoutHash: string = target.split('#')[0].split('?')[0];
  return withoutHash === '' ? '/' : withoutHash;
}

// The rule (Data Flow transformations 1-5). Returns the replacement
// ("/#menu") or null to leave the literal alone.
export function rewriteTargetFor(to: string, routePaths: readonly string[], basename: string = '/'): string | null {
  const target: string = trimAsciiWhitespace(to);
  if (isExternal(target) || isHashOnly(target)) return null;

  const registeredPath: string = registeredPathFor(target);
  if (!isBuildablePagePath(registeredPath)) return null;
  const routePath: string | null = pathWithoutBasename(registeredPath, basename);
  if (routePath !== null) {
    for (const pattern of routePaths) {
      const matches: boolean | null = matchesRoutePattern(routePath, pattern);
      if (matches === null || matches) return null;
    }
  }

  const segments: string[] = registeredPath.split('/').filter(Boolean);
  const slug: string = segments[segments.length - 1] ?? '';
  return `/#${slug}`;
}

// React Router strips basenames case-insensitively at a segment boundary and
// retains the final slash as the start of the route-relative pathname.
function pathWithoutBasename(pathname: string, basename: string): string | null {
  if (basename === '/') return pathname;
  if (!pathname.toLowerCase().startsWith(basename.toLowerCase())) return null;
  const startIndex: number = basename.endsWith('/') ? basename.length - 1 : basename.length;
  const nextCharacter: string = pathname.charAt(startIndex);
  if (nextCharacter !== '' && nextCharacter !== '/') return null;
  return pathname.slice(startIndex) || '/';
}

// Derived from state.filename, not process.cwd() — immune to the publish
// container's working directory.
export function appRootFor(filename: string): string | null {
  const normalized: string = filename.replace(/\\/g, '/');
  const srcIndex: number = normalized.lastIndexOf('/src/');
  return srcIndex === -1 ? null : normalized.slice(0, srcIndex);
}

export function isLinkBearingFile(filename: string): boolean {
  return appRootFor(filename) !== null;
}

function parseModule(source: string): t.File | null {
  try {
    return parse(source, {
      sourceType: 'module',
      plugins: ['jsx', 'typescript'],
    });
  } catch {
    return null;
  }
}

function importedLocals(
  ast: t.File,
  importedName: string,
  moduleSuffix: string,
): Set<string> {
  const locals: Set<string> = new Set();
  for (const statement of ast.program.body) {
    if (!t.isImportDeclaration(statement) || !statement.source.value.endsWith(moduleSuffix)) continue;
    for (const specifier of statement.specifiers) {
      if (!t.isImportSpecifier(specifier)) continue;
      const name: string = t.isIdentifier(specifier.imported)
        ? specifier.imported.name
        : specifier.imported.value;
      if (name === importedName) locals.add(specifier.local.name);
    }
  }
  return locals;
}

function isRoutesModule(source: string): boolean {
  return source === './routes' || source === './routes.tsx';
}

function importedLocalsFromModules(
  ast: t.File,
  importedName: string,
  moduleNames: ReadonlySet<string>,
): Set<string> {
  const locals: Set<string> = new Set();
  for (const statement of ast.program.body) {
    if (
      !t.isImportDeclaration(statement) ||
      statement.importKind === 'type' ||
      !moduleNames.has(statement.source.value)
    ) {
      continue;
    }

    for (const specifier of statement.specifiers) {
      if (t.isImportSpecifier(specifier) && specifier.importKind !== 'type') {
        const name: string = t.isIdentifier(specifier.imported)
          ? specifier.imported.name
          : specifier.imported.value;
        if (name === importedName) locals.add(specifier.local.name);
      }
    }
  }
  return locals;
}

function importedRoutesModuleDeclarations(ast: t.File): t.ImportDeclaration[] {
  const declarations: t.ImportDeclaration[] = [];
  for (const statement of ast.program.body) {
    if (!t.isImportDeclaration(statement) || statement.importKind === 'type') continue;
    if (!isRoutesModule(statement.source.value)) continue;
    declarations.push(statement);
  }
  return declarations;
}

function importsRoutesModule(ast: t.File): boolean {
  return importedRoutesModuleDeclarations(ast).length > 0;
}

// The local binding for the routes module's `routes` export, or null when
// more than one local name reaches it. A default or namespace specifier on
// any matching declaration, or a second `routes` specifier from a second
// declaration, mints another way to reach the same live array that a
// per-name reference count can't see — either disqualifies resolution
// outright rather than being resolved as an alias. A second declaration that
// imports an unrelated name from the same module is not a hazard and is left
// alone.
function importedRoutesBinding(ast: t.File): string | null {
  let routesLocal: string | null = null;
  for (const declaration of importedRoutesModuleDeclarations(ast)) {
    for (const specifier of declaration.specifiers) {
      if (t.isImportDefaultSpecifier(specifier) || t.isImportNamespaceSpecifier(specifier)) return null;
      if (specifier.importKind === 'type') continue;
      const importedName: string = t.isIdentifier(specifier.imported)
        ? specifier.imported.name
        : specifier.imported.value;
      if (importedName !== 'routes') continue;
      if (routesLocal !== null) return null;
      routesLocal = specifier.local.name;
    }
  }
  return routesLocal;
}

// `let`/`var` bindings are excluded: nothing here proves a route array wasn't
// replaced after this initializer ran, so only `const` (including `export
// const`) is trustworthy.
function constInitializers(ast: t.File): Map<string, t.Expression> {
  const initializers: Map<string, t.Expression> = new Map();
  for (const statement of ast.program.body) {
    const declaration: t.Declaration | null = t.isVariableDeclaration(statement)
      ? statement
      : t.isExportNamedDeclaration(statement) && statement.declaration !== null
        ? statement.declaration ?? null
        : null;
    if (!t.isVariableDeclaration(declaration) || declaration.kind !== 'const') continue;
    for (const declarator of declaration.declarations) {
      if (t.isIdentifier(declarator.id) && t.isExpression(declarator.init)) {
        initializers.set(declarator.id.name, declarator.init);
      }
    }
  }
  return initializers;
}

type TypeOnlyWrapper = t.TSAsExpression | t.TSSatisfiesExpression | t.TSTypeAssertion | t.TSNonNullExpression;

function isTypeOnlyWrapper(node: t.Node): node is TypeOnlyWrapper {
  return (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSTypeAssertion(node) ||
    t.isTSNonNullExpression(node)
  );
}

// `satisfies`/`as`/non-null wrappers can't mutate, so see through them to the
// value underneath before classifying it as an array or an identifier.
function unwrapTypeOnly(node: t.Node | null | undefined): t.Node | null {
  let current: t.Node | null = node ?? null;
  while (current !== null && isTypeOnlyWrapper(current)) {
    current = current.expression;
  }
  return current;
}

type Ancestor = t.TraversalAncestors[number];

// Every Identifier named `name` that counts as a value reference: not a
// binding site (declarator id, import specifier), not a non-computed key or
// member property, and not inside a type position (`typeof name`, a type
// annotation). Exports count — they mint another name for the same value.
function valueReferences(ast: t.File, name: string): t.Identifier[] {
  const references: t.Identifier[] = [];
  t.traverse(ast, (node: t.Node, ancestors: t.TraversalAncestors): void => {
    if (!t.isIdentifier(node) || node.name !== name) return;
    if (ancestors.some((ancestor: Ancestor): boolean => t.isTSType(ancestor.node))) return;
    const parent: t.Node | undefined = ancestors[ancestors.length - 1]?.node;
    if (parent === undefined) return;
    const grandparent: t.Node | undefined = ancestors[ancestors.length - 2]?.node;
    if (t.isReferenced(node, parent, grandparent)) references.push(node);
  });
  return references;
}

// site === null proves zero references anywhere (routes.tsx's own `routes`);
// otherwise proves the one reference is exactly the node being consumed.
function isReferencedOnlyAt(ast: t.File, name: string, site: t.Identifier | null): boolean {
  const references: t.Identifier[] = valueReferences(ast, name);
  return site === null ? references.length === 0 : references.length === 1 && references[0] === site;
}

function effectiveRouterProp(opening: t.JSXOpeningElement): t.Identifier | null {
  // JSX applies props in source order. A spread after the last router prop
  // can replace it, but an earlier spread cannot override an explicit value.
  for (let index: number = opening.attributes.length - 1; index >= 0; index--) {
    const attribute: t.JSXAttribute | t.JSXSpreadAttribute = opening.attributes[index];
    if (t.isJSXSpreadAttribute(attribute)) return null;
    if (!t.isJSXIdentifier(attribute.name, { name: 'router' })) continue;
    return t.isJSXExpressionContainer(attribute.value) && t.isIdentifier(attribute.value.expression)
      ? attribute.value.expression : null;
  }
  return null;
}

function mountedRouterLocals(ast: t.File, providerLocals: ReadonlySet<string>): Set<string> | null {
  const result: { locals: Set<string>; unprovable: boolean } = { locals: new Set(), unprovable: false };
  traverse(ast, {
    JSXOpeningElement(path: NodePath<t.JSXOpeningElement>): void {
      const opening: t.JSXOpeningElement = path.node;
      if (!t.isJSXIdentifier(opening.name) || !providerLocals.has(opening.name.name)) return;

      const providerBinding: Binding | undefined = path.scope.getBinding(opening.name.name);
      const router: t.Identifier | null = effectiveRouterProp(opening);
      const routerBinding: Binding | undefined = router === null ? undefined : path.scope.getBinding(router.name);
      if (
        !providerBinding?.path.isImportSpecifier() ||
        providerBinding.path.node.importKind === 'type' ||
        !providerBinding.constant ||
        router === null ||
        routerBinding?.kind !== 'const' ||
        !routerBinding.constant ||
        !routerBinding.scope.path.isProgram()
      ) {
        result.unprovable = true;
        path.stop();
        return;
      }
      result.locals.add(router.name);
    },
  });
  return result.unprovable ? null : result.locals;
}

function findMountedRouterArgument(
  ast: t.File,
  kind: RouterKind,
  factoryLocals: ReadonlySet<string>,
  providerLocals: ReadonlySet<string>,
): MountedRouterArgument | null {
  if (factoryLocals.size === 0 || providerLocals.size === 0) return null;

  const initializers: Map<string, t.Expression> = constInitializers(ast);
  const mountedLocals: Set<string> | null = mountedRouterLocals(ast, providerLocals);
  if (mountedLocals === null) return null;
  const candidates: MountedRouterArgument[] = [];
  for (const routerLocal of mountedLocals) {
    const initializer: t.Expression | undefined = initializers.get(routerLocal);
    if (!t.isCallExpression(initializer) || !t.isIdentifier(initializer.callee)) return null;
    if (!factoryLocals.has(initializer.callee.name)) return null;
    const argument: t.CallExpression['arguments'][number] | undefined = initializer.arguments[0];
    if (!t.isExpression(argument)) return null;
    candidates.push({ argument, kind, basename: resolveRouterBasename(initializer.arguments[1]) });
  }
  return candidates.length === 1 ? candidates[0] : null;
}

function resolveRouterBasename(options: t.CallExpression['arguments'][number] | undefined): string | null {
  if (options === undefined) return '/';
  const object: t.Node | null = unwrapTypeOnly(options);
  if (!t.isObjectExpression(object)) return null;

  let basenameProperty: t.ObjectProperty | null = null;
  for (const property of object.properties) {
    // Spreads, computed keys and prototypes can supply or override basename.
    if (!t.isObjectProperty(property) || property.computed) return null;
    const key: string | null = t.isIdentifier(property.key)
      ? property.key.name : t.isStringLiteral(property.key) ? property.key.value : null;
    if (key === '__proto__') return null;
    if (key !== 'basename') continue;
    if (basenameProperty !== null) return null;
    basenameProperty = property;
  }
  if (basenameProperty === null) return '/';
  const basename: string | null = stringValue(unwrapTypeOnly(basenameProperty.value));
  if (basename === '') return '/';
  return basename !== null && basename.startsWith('/') ? basename : null;
}

function detectRouter(
  ast: t.File,
  kind: RouterKind,
  factoryLocals: ReadonlySet<string>,
  providerLocals: ReadonlySet<string>,
): RouterDetection {
  const mounted: MountedRouterArgument | null = findMountedRouterArgument(ast, kind, factoryLocals, providerLocals);
  if (mounted !== null) return { outcome: 'mounted', router: mounted };
  return factoryLocals.size > 0 || providerLocals.size > 0 ? { outcome: 'unprovable', kind } : { outcome: 'absent' };
}

// The modern contract takes precedence: once it is imported, an unprovable
// modern mount must not fall through to a legacy router.
function findMountedRouter(ast: t.File): RouterDetection {
  const modernFactoryLocals: Set<string> = importedLocals(
    ast,
    'createAiroBrowserRouter',
    '/router-contract',
  );
  const modernProviderLocals: Set<string> = importedLocals(
    ast,
    'AiroRouterProvider',
    '/AiroRouterProvider',
  );
  const modern: RouterDetection = detectRouter(ast, 'modern', modernFactoryLocals, modernProviderLocals);
  if (modern.outcome !== 'absent') return modern;

  const legacyFactoryLocals: Set<string> = importedLocalsFromModules(
    ast,
    'createBrowserRouter',
    new Set(['react-router', 'react-router-dom']),
  );
  const legacyProviderLocals: Set<string> = importedLocalsFromModules(
    ast,
    'RouterProvider',
    new Set(['react-router', 'react-router/dom', 'react-router-dom']),
  );
  return detectRouter(ast, 'legacy', legacyFactoryLocals, legacyProviderLocals);
}

function unprovenRouterReason(ast: t.File, detection: UnprovenRouter): string | null {
  if (detection.outcome === 'unprovable') {
    return `${detection.kind} router imports found but no mounted router was proven`;
  }
  return importsRoutesModule(ast) ? 'routes import found but no supported mounted router was proven' : null;
}

export function loadPublishedRouteRegistry(appRoot: string): PublishedRouteRegistry | null {
  const cached: PublishedRouteRegistry | null | undefined = publishedRouteRegistryCache.get(appRoot);
  if (cached !== undefined) return cached;

  const filePath: string = join(appRoot, 'src', 'App.tsx');
  if (!existsSync(filePath)) {
    publishedRouteRegistryCache.set(appRoot, null);
    return null;
  }

  let source: string;
  try {
    source = readFileSync(filePath, 'utf8');
  } catch (error: unknown) {
    const detail: string = error instanceof Error ? error.message : String(error);
    warnRewriteSkipped(appRoot, `${filePath} could not be read: ${detail}`);
    publishedRouteRegistryCache.set(appRoot, null);
    return null;
  }

  const ast: t.File | null = parseModule(source);
  if (ast === null) {
    warnRewriteSkipped(appRoot, `${filePath} could not be parsed`);
    publishedRouteRegistryCache.set(appRoot, null);
    return null;
  }

  const detection: RouterDetection = findMountedRouter(ast);
  if (detection.outcome !== 'mounted') {
    const reason: string | null = unprovenRouterReason(ast, detection);
    if (reason !== null) warnRewriteSkipped(appRoot, reason);
    publishedRouteRegistryCache.set(appRoot, null);
    return null;
  }

  const mountedRouter: MountedRouterArgument = detection.router;
  if (mountedRouter.basename === null) {
    warnRewriteSkipped(appRoot, `${mountedRouter.kind} router detected but basename could not be resolved`);
    publishedRouteRegistryCache.set(appRoot, null);
    return null;
  }
  const routePaths: string[] | null = resolveMountedRoutePaths(appRoot, ast, mountedRouter.argument);
  if (routePaths === null || routePaths.length === 0) {
    warnRewriteSkipped(appRoot, `${mountedRouter.kind} router detected but route paths could not be resolved`);
    publishedRouteRegistryCache.set(appRoot, null);
    return null;
  }

  const registry: PublishedRouteRegistry = { routePaths, basename: mountedRouter.basename };
  publishedRouteRegistryCache.set(appRoot, registry);
  return registry;
}

export function appUsesSupportedRouter(appRoot: string): boolean {
  return loadPublishedRouteRegistry(appRoot) !== null;
}

export function loadPublishedRoutePaths(appRoot: string): string[] | null {
  return loadPublishedRouteRegistry(appRoot)?.routePaths ?? null;
}

function getRoutesArray(ast: t.File): t.ArrayExpression | null {
  const initializer: t.Node | null = unwrapTypeOnly(constInitializers(ast).get('routes'));
  return t.isArrayExpression(initializer) ? initializer : null;
}

function getObjectProperty(object: t.ObjectExpression, keyName: string): t.ObjectProperty | null {
  for (const property of object.properties) {
    if (!t.isObjectProperty(property)) continue;
    if (t.isIdentifier(property.key) && property.key.name === keyName) return property;
    if (t.isStringLiteral(property.key) && property.key.value === keyName) return property;
  }
  return null;
}

function stringValue(node: t.Node | null | undefined): string | null {
  if (t.isStringLiteral(node)) return node.value;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }
  return null;
}

function joinRoutePath(parentPath: string, childPath: string): string {
  if (childPath.startsWith('/')) return childPath;
  if (parentPath === '' || parentPath === '/') return `/${childPath}`;
  return `${parentPath.replace(/\/+$/, '')}/${childPath}`;
}

function childRouteParentPath(path: string): string {
  return path.endsWith('/*') ? path.slice(0, -2) || '/' : path;
}

function isBareCatchAll(path: string): boolean {
  return path === '*' || path === '/*';
}

// Anything other than a plain, non-computed `path`/`children` property on a
// route object is treated as ambiguous and fails the walk closed: a spread
// can hide either key, and a getter (`get path() {...}`) computes its value
// at read time, which react-router's own route-object spread would still
// observe but this static walk cannot.
function hasAmbiguousRouteKeys(object: t.ObjectExpression): boolean {
  let pathCount: number = 0;
  let childrenCount: number = 0;

  for (const property of object.properties) {
    if (!t.isObjectProperty(property)) return true;
    if (property.computed) return true;

    const keyName: string | null =
      t.isIdentifier(property.key) ? property.key.name :
      t.isStringLiteral(property.key) ? property.key.value : null;

    if (keyName === 'path') pathCount++;
    if (keyName === 'children') childrenCount++;
  }

  return pathCount > 1 || childrenCount > 1;
}

// matchesRoutePattern applies React Router's default case-insensitive policy
// to every pattern, and the router applies `caseSensitive` per route segment,
// so a route that opts in has no representation in the flattened registry.
// Only the literal default is provably safe; anything else fails the walk closed.
function declaresCaseSensitiveMatching(object: t.ObjectExpression): boolean {
  return object.properties.some((property: t.ObjectExpression['properties'][number]): boolean => {
    if (!t.isObjectProperty(property)) return false;
    const keyName: string | null =
      t.isIdentifier(property.key) ? property.key.name :
      t.isStringLiteral(property.key) ? property.key.value : null;
    return keyName === 'caseSensitive' && !t.isBooleanLiteral(property.value, { value: false });
  });
}

interface ResolvedRouteArray {
  array: t.ArrayExpression;
  resolveChild: RouteArrayResolver | undefined;
}

type RouteArrayResolver = (reference: t.Identifier) => ResolvedRouteArray | null;

function collectRoutePathsFromArray(
  array: t.ArrayExpression,
  parentPath: string,
  resolveRouteArray?: RouteArrayResolver,
  ancestors: Set<t.ArrayExpression> = new Set(),
): string[] | null {
  if (ancestors.has(array)) return null;
  ancestors.add(array);
  const paths: string[] = [];

  try {
    for (const element of array.elements) {
      if (element === null || t.isSpreadElement(element) || !t.isObjectExpression(element)) return null;
      if (hasAmbiguousRouteKeys(element) || declaresCaseSensitiveMatching(element)) return null;

      const pathProp: t.ObjectProperty | null = getObjectProperty(element, 'path');
      let currentPath: string = parentPath;

      if (pathProp !== null) {
        const value: string | null = stringValue(pathProp.value);
        if (value === null) return null;
        if (value.includes('*') && value !== '*' && !value.endsWith('/*')) return null;
        currentPath = joinRoutePath(parentPath, value);
        if (!isBareCatchAll(value)) paths.push(currentPath);
      }

      const childrenProp: t.ObjectProperty | null = getObjectProperty(element, 'children');
      if (childrenProp === null) continue;

      const childrenValue: t.Node | null = unwrapTypeOnly(childrenProp.value);
      const resolvedChildren: ResolvedRouteArray | null =
        childrenValue !== null && t.isArrayExpression(childrenValue)
          ? { array: childrenValue, resolveChild: resolveRouteArray }
          : childrenValue !== null && t.isIdentifier(childrenValue) && resolveRouteArray !== undefined
            ? resolveRouteArray(childrenValue)
            : null;
      if (resolvedChildren === null) return null;

      const childPaths: string[] | null = collectRoutePathsFromArray(
        resolvedChildren.array,
        childRouteParentPath(currentPath),
        resolvedChildren.resolveChild,
        ancestors,
      );
      if (childPaths === null) return null;
      paths.push(...childPaths);
    }
  } finally {
    ancestors.delete(array);
  }

  return paths;
}

function resolveMountedRoutePaths(
  appRoot: string,
  appAst: t.File,
  routeArgument: t.Expression,
): string[] | null {
  const routesBinding: string | null = importedRoutesBinding(appAst);
  const initializers: Map<string, t.Expression> = constInitializers(appAst);

  const resolveRouteArray: RouteArrayResolver = (reference: t.Identifier): ResolvedRouteArray | null => {
    if (!isReferencedOnlyAt(appAst, reference.name, reference)) return null;

    if (reference.name === routesBinding) {
      const array: t.ArrayExpression | null = readRoutesArray(appRoot);
      // routes.tsx is walked without this resolver: an App.tsx local must
      // never resolve an identifier that only makes sense inside routes.tsx.
      return array === null ? null : { array, resolveChild: undefined };
    }

    const initializer: t.Node | null = unwrapTypeOnly(initializers.get(reference.name));
    return t.isArrayExpression(initializer) ? { array: initializer, resolveChild: resolveRouteArray } : null;
  };

  const argument: t.Node | null = unwrapTypeOnly(routeArgument);
  const resolved: ResolvedRouteArray | null =
    argument !== null && t.isArrayExpression(argument)
      ? { array: argument, resolveChild: resolveRouteArray }
      : argument !== null && t.isIdentifier(argument)
        ? resolveRouteArray(argument)
        : null;
  if (resolved === null) return null;

  return collectRoutePathsFromArray(resolved.array, '', resolved.resolveChild);
}

function warnRewriteSkipped(appRoot: string, reason: string): void {
  process.emitWarning(`Skipping unbuilt-link rewrite: ${reason}`, {
    type: 'Warning',
    code: 'AIRO_LINK_REWRITE_SKIPPED',
    detail: appRoot,
  });
}

function warnRewriteIncomplete(appRoot: string, reason: string): void {
  process.emitWarning(`Incomplete route list: ${reason}`, {
    type: 'Warning',
    code: 'AIRO_LINK_REWRITE_INCOMPLETE',
    detail: appRoot,
  });
}

function readRoutesArray(appRoot: string): t.ArrayExpression | null {
  const cached: t.ArrayExpression | null | undefined = routesArrayCache.get(appRoot);
  if (cached !== undefined) return cached;

  const filePath: string = join(appRoot, 'src', 'routes.tsx');
  if (!existsSync(filePath)) {
    warnRewriteSkipped(appRoot, `${filePath} is missing`);
    routesArrayCache.set(appRoot, null);
    return null;
  }

  let source: string;
  try {
    source = readFileSync(filePath, 'utf8');
  } catch (error: unknown) {
    const detail: string = error instanceof Error ? error.message : String(error);
    warnRewriteSkipped(appRoot, `${filePath} could not be read: ${detail}`);
    routesArrayCache.set(appRoot, null);
    return null;
  }

  const ast: t.File | null = parseModule(source);
  if (ast === null) {
    warnRewriteSkipped(appRoot, `${filePath} could not be parsed`);
    routesArrayCache.set(appRoot, null);
    return null;
  }

  const routesArray: t.ArrayExpression | null = getRoutesArray(ast);
  if (routesArray === null) {
    warnRewriteSkipped(appRoot, `no const routes array declared in ${filePath}`);
    routesArrayCache.set(appRoot, null);
    return null;
  }

  if (!isReferencedOnlyAt(ast, 'routes', null)) {
    warnRewriteSkipped(
      appRoot,
      `routes in ${filePath} is referenced after its declaration, so the mounted array cannot be proven`,
    );
    routesArrayCache.set(appRoot, null);
    return null;
  }

  routesArrayCache.set(appRoot, routesArray);
  return routesArray;
}

function readRoutePaths(appRoot: string): string[] | null {
  const filePath: string = join(appRoot, 'src', 'routes.tsx');
  const routesArray: t.ArrayExpression | null = readRoutesArray(appRoot);
  if (routesArray === null) return null;

  const paths: string[] | null = collectRoutePathsFromArray(routesArray, '');
  if (paths === null) {
    warnRewriteIncomplete(appRoot, `not all paths in ${filePath} could be statically resolved`);
    return null;
  }

  if (paths.length === 0) {
    warnRewriteSkipped(appRoot, `no route paths found in ${filePath}`);
    return null;
  }

  return paths;
}

export function loadRoutePaths(appRoot: string): string[] | null {
  const cached: string[] | null | undefined = routePathsCache.get(appRoot);
  if (cached !== undefined) return cached;

  const routePaths: string[] | null = readRoutePaths(appRoot);
  routePathsCache.set(appRoot, routePaths);
  return routePaths;
}

function linkLiteralNode(node: JSXAttribute | ObjectProperty): StringLiteral | TemplateLiteral | null {
  if (node.type === 'JSXAttribute') {
    if (node.name.type !== 'JSXIdentifier' || !LINK_ATTRIBUTE_NAMES.has(node.name.name)) return null;
    if (node.value?.type === 'StringLiteral') return node.value;
    if (node.value?.type === 'JSXExpressionContainer') {
      const expression: t.Expression | t.JSXEmptyExpression = node.value.expression;
      if (expression.type === 'StringLiteral') return expression;
      if (expression.type === 'TemplateLiteral' && expression.expressions.length === 0) return expression;
    }
    return null;
  }

  if (node.computed) return null;
  const keyName: string | null =
    node.key.type === 'Identifier' ? node.key.name : node.key.type === 'StringLiteral' ? node.key.value : null;
  if (keyName === null || !LINK_ATTRIBUTE_NAMES.has(keyName)) return null;
  if (node.value.type === 'StringLiteral') return node.value;
  if (node.value.type === 'TemplateLiteral' && node.value.expressions.length === 0) return node.value;
  return null;
}

type LinkValueKind = 'object' | 'array' | 'value';
type LinkAttributeName = 'href' | 'to';
type LinkUse = LinkAttributeName | 'mixed' | 'unrelated' | 'unsafe';

function throughTypeOnlyParents(path: NodePath): NodePath {
  let current: NodePath = path;
  while (current.parentPath !== null && isTypeOnlyWrapper(current.parentPath.node)) {
    current = current.parentPath;
  }
  return current;
}

function renderedLinkAttribute(opening: NodePath): LinkAttributeName | null {
  if (!opening.isJSXOpeningElement() || !t.isJSXIdentifier(opening.node.name)) return null;
  const name: string = opening.node.name.name;
  if (name === 'a' || name === 'area') return 'href';

  const binding: Binding | undefined = opening.scope.getBinding(name);
  if (binding === undefined) return name === 'Link' || name === 'NavLink' ? 'to' : null;
  if (!binding.path.isImportSpecifier() || binding.path.node.importKind === 'type') return null;
  const declaration: NodePath | null = binding.path.parentPath;
  if (!declaration?.isImportDeclaration() || declaration.node.importKind === 'type') return null;
  if (!['react-router', 'react-router-dom'].includes(declaration.node.source.value)) return null;
  const imported: t.Identifier | t.StringLiteral = binding.path.node.imported;
  const importedName: string = t.isIdentifier(imported) ? imported.name : imported.value;
  return importedName === 'Link' || importedName === 'NavLink' ? 'to' : null;
}

function bindingLinkUse(
  binding: Binding | undefined,
  kind: LinkValueKind,
  propertyName: string,
  visited: Set<Binding>,
): LinkUse {
  if (binding === undefined || !binding.constant || visited.has(binding)) return 'unsafe';
  if (binding.kind !== 'const' && binding.kind !== 'param') return 'unsafe';
  if (binding.path.parentPath?.parentPath?.isExportNamedDeclaration()) return 'unsafe';
  visited.add(binding);
  let result: LinkUse = 'unrelated';
  try {
    for (const reference of binding.referencePaths) {
      const use: LinkUse = expressionLinkUse(reference, kind, propertyName, visited);
      if (use === 'unsafe') return 'unsafe';
      if (use !== 'unrelated') result = result === 'unrelated' || result === use ? use : 'mixed';
    }
    return result;
  } finally {
    visited.delete(binding);
  }
}

function arrayLinkUse(
  member: NodePath<t.MemberExpression>,
  propertyName: string,
  visited: Set<Binding>,
): LinkUse {
  if (member.node.computed || !t.isIdentifier(member.node.property)) return 'unsafe';
  const method: string = member.node.property.name;
  if (method === 'length') return 'unrelated';
  if (method !== 'map' && method !== 'filter') return 'unsafe';
  const call: NodePath | null = member.parentPath;
  if (!call?.isCallExpression() || call.node.callee !== member.node || call.node.arguments.length !== 1) {
    return 'unsafe';
  }
  const callback: NodePath = call.get('arguments.0') as NodePath;
  if (!callback.isArrowFunctionExpression() && !callback.isFunctionExpression()) return 'unsafe';
  if (callback.node.async || callback.node.generator || callback.node.params.length > 2) return 'unsafe';
  const item: t.Function['params'][number] | undefined = callback.node.params[0];
  if (!t.isIdentifier(item)) return 'unsafe';
  const itemUse: LinkUse = bindingLinkUse(callback.scope.getBinding(item.name), 'object', propertyName, visited);
  if (method === 'map') return itemUse;
  // Rewriting a value used by the predicate could change which items survive.
  if (itemUse !== 'unrelated') return 'unsafe';
  return expressionLinkUse(call, 'array', propertyName, visited);
}

function expressionLinkUse(
  path: NodePath,
  kind: LinkValueKind,
  propertyName: string,
  visited: Set<Binding>,
): LinkUse {
  const value: NodePath = throughTypeOnlyParents(path);
  const consumer: NodePath | null = value.parentPath;
  if (consumer === null) return 'unsafe';

  if (consumer.isVariableDeclarator() && consumer.node.init === value.node && t.isIdentifier(consumer.node.id)) {
    return bindingLinkUse(consumer.scope.getBinding(consumer.node.id.name), kind, propertyName, visited);
  }

  if (consumer.isMemberExpression() && consumer.node.object === value.node) {
    if (kind === 'array') return arrayLinkUse(consumer, propertyName, visited);
    if (kind !== 'object') return 'unsafe';
    const invocation: NodePath | null = consumer.parentPath;
    if (
      ((invocation?.isCallExpression() || invocation?.isOptionalCallExpression()) &&
        invocation.node.callee === consumer.node) ||
      (invocation?.isTaggedTemplateExpression() && invocation.node.tag === consumer.node)
    ) return 'unsafe';
    const key: t.Expression | t.PrivateName = consumer.node.property;
    const keyName: string | null = !consumer.node.computed && t.isIdentifier(key)
      ? key.name : t.isStringLiteral(key) ? key.value : null;
    if (keyName === null || keyName === '__proto__') return 'unsafe';
    return keyName === propertyName ? expressionLinkUse(consumer, 'value', propertyName, visited) : 'unrelated';
  }

  if (kind === 'object' && consumer.isJSXSpreadAttribute()) {
    const attribute: LinkAttributeName | null = renderedLinkAttribute(consumer.parentPath);
    return attribute !== null && attribute === propertyName ? attribute : 'unsafe';
  }
  if (kind !== 'value' || !consumer.isJSXExpressionContainer()) return 'unsafe';
  const attribute: NodePath | null = consumer.parentPath;
  if (!attribute?.isJSXAttribute() || !t.isJSXIdentifier(attribute.node.name)) return 'unsafe';
  const linkAttribute: LinkAttributeName | null = renderedLinkAttribute(attribute.parentPath);
  if (linkAttribute === null) return 'unsafe';
  if (attribute.node.name.name === linkAttribute) return linkAttribute;
  // Keys identify link elements but do not themselves prove navigation usage.
  return attribute.node.name.name === 'key' ? 'unrelated' : 'unsafe';
}

// Changing an initializer affects every consumer. Follow the specific property
// through const aliases and map/filter callbacks, and preserve it if any use is
// non-navigation or unknown. Nested objects and opaque component props stay intact.
function renderedObjectLinkUse(path: NodePath<ObjectProperty>): LinkUse {
  const object: NodePath | null = path.parentPath;
  if (!object?.isObjectExpression()) return 'unsafe';
  if (object.node.properties.some((property: t.ObjectExpression['properties'][number]): boolean => (
    !t.isObjectProperty(property) || property.computed ||
    t.isIdentifier(property.key, { name: '__proto__' }) || t.isStringLiteral(property.key, { value: '__proto__' })
  ))) return 'unsafe';
  const propertyName: string | null = t.isIdentifier(path.node.key)
    ? path.node.key.name : t.isStringLiteral(path.node.key) ? path.node.key.value : null;
  if (propertyName === null) return 'unsafe';
  const value: NodePath = throughTypeOnlyParents(object);
  const array: NodePath | null = value.parentPath;
  return array?.isArrayExpression()
    ? expressionLinkUse(array, 'array', propertyName, new Set())
    : expressionLinkUse(value, 'object', propertyName, new Set());
}

export function rewriteLinkLiterals(
  path: NodePath<JSXAttribute | ObjectProperty>,
  routePaths: readonly string[],
  basename: string = '/',
): void {
  const literal: StringLiteral | TemplateLiteral | null = linkLiteralNode(path.node);
  if (literal === null) return;

  const value: string =
    literal.type === 'StringLiteral' ? literal.value : (literal.quasis[0].value.cooked ?? '');
  const linkUse: LinkUse | null = path.isObjectProperty()
    ? renderedObjectLinkUse(path) : renderedLinkAttribute(path.parentPath);
  if (path.isObjectProperty() && (linkUse === 'unsafe' || linkUse === 'unrelated')) return;
  // A shared href/to value or an opaque component has no single URL space.
  if (basename !== '/' && linkUse !== 'href' && linkUse !== 'to') return;
  const replacement: string | null = rewriteTargetFor(value, routePaths, linkUse === 'href' ? basename : '/');
  if (replacement === null) return;

  if (literal.type === 'StringLiteral') {
    literal.value = replacement;
  } else {
    literal.quasis[0].value.raw = replacement;
    literal.quasis[0].value.cooked = replacement;
  }
}
