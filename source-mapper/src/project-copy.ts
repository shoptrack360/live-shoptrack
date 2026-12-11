// Decides whether displayed text is traceable to project source the agent can edit.
//
// A value is traceable only through a short whitelist: string/number literals, plain template
// literals, ternaries of traceable branches, a never-reassigned `const`, a local prop whose every
// render passes a traceable value, and a literal record of a `.map()` over a non-exported list of
// this file. A project-local import is followed only to an exported scalar `const` string/number:
// an exported object or array can be overwritten by any other module, so it is never trusted.
// Everything else (account data, props, hooks, calls, equal-looking words) is "not provable" and
// fails closed. Nothing here guesses from rendered text.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { parse } from '@babel/parser';
import type { Binding, NodePath, Scope } from '@babel/traverse';
import * as t from '@babel/types';
import { appRootFor } from './link-rewrite.js';

/**
 * Where one literal list record's text lives: the file-private array `list`, the record whose `id`
 * field equals the runtime value of `id`, and the dotted `field` inside that record. `id` is an
 * expression valid where the text is rendered. Only a record that supplies its own distinct,
 * literal `id` and field in every row has a target; an index alone never does.
 */
export interface RecordTarget {
  list: string;
  field: string;
  id: t.Expression;
  /** Every record's literal id, in source order. The id itself never reaches the DOM; the transform keys an opaque witness by it. */
  ids: string[];
  /** The array literal itself: the identity the transform caches its witness table by. */
  literal: t.ArrayExpression;
}

/**
 * What one element's text turned out to be. `shared`: some text comes from a literal that every
 * render of the element shares. `record`: some text is one record's own literal (at most one
 * field per element, so that a save has a single target).
 */
export interface CopyTrace {
  shared: boolean;
  record: RecordTarget | null;
}

/**
 * Value of `data-dev-project-copy`, or null when it cannot be one. `true`: every text part is a shared
 * project literal. `record`: the text is one literal list record's field, addressed by `trace.record`.
 * A mix of the two has no single owner to edit, so it is not marked.
 */
export function copyKind(trace: CopyTrace): 'true' | 'record' | null {
  return trace.shared === (trace.record !== null) ? null : trace.record ? 'record' : 'true';
}

type Key = string | number;
type ScalarExports = ReadonlyMap<string, t.Node>;

// `filename` belongs to the file the scope under inspection comes from; `depth` bounds alias hops;
// `modules` holds the imported files read for THIS transform only (see `traceProjectCopy`).
interface Ctx {
  filename: string;
  depth: number;
  modules: Map<string, ScalarExports | null>;
  // Files this transform's result depends on (see `projectCopyDependents`).
  deps: Set<string>;
}

interface Resolved {
  node: t.Node;
  scope: Scope;
  ctx: Ctx;
  // Bindings whose contents must never be written when the answer came from inside a structure.
  guards: Binding[];
}

const MAX_DEPTH = 8;
const SCRIPT_FILE: RegExp = /\.[mc]?[jt]sx?$/;
const SCRIPT_EXTENSIONS: readonly string[] = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];

function unwrap(node: t.Node): t.Node {
  let current: t.Node = node;
  while (
    t.isTSAsExpression(current) ||
    t.isTSSatisfiesExpression(current) ||
    t.isTSNonNullExpression(current) ||
    t.isTSTypeAssertion(current) ||
    t.isParenthesizedExpression(current)
  )
    current = current.expression;
  return current;
}

function leafText(node: t.Node): string | null {
  if (t.isStringLiteral(node)) return node.value;
  if (t.isNumericLiteral(node)) return String(node.value);
  if (t.isTemplateLiteral(node) && node.expressions.length === 0)
    return node.quasis[0].value.cooked ?? '';
  return null;
}

/** `a.b[0].c` → root `a`, keys `['b', 0, 'c']`. Only identifier and numeric-index accesses are static. */
function memberChain(node: t.Node): { root: string; keys: Key[] } | null {
  const keys: Key[] = [];
  let current: t.Node = node;
  while (t.isMemberExpression(current)) {
    const { property, computed } = current;
    if (!computed && t.isIdentifier(property)) keys.unshift(property.name);
    else if (computed && t.isNumericLiteral(property)) keys.unshift(property.value);
    else return null;
    current = unwrap(current.object);
  }
  return t.isIdentifier(current) ? { root: current.name, keys } : null;
}

function keyName(key: t.Node): string | null {
  return t.isIdentifier(key) ? key.name : t.isStringLiteral(key) ? key.value : null;
}

/** The value at `keys` inside inline object/array literals, or null when a spread, computed key or duplicate makes it unprovable. */
function descend(node: t.Node, keys: Key[]): t.Node | null {
  let current: t.Node = unwrap(node);
  for (const key of keys) {
    if (t.isObjectExpression(current) && typeof key === 'string') {
      if (
        !current.properties.every(
          (p) => t.isObjectProperty(p) && !p.computed && keyName(p.key) !== null
        )
      )
        return null;
      const matches = current.properties.filter(
        (p) => t.isObjectProperty(p) && keyName(p.key) === key
      );
      if (matches.length !== 1) return null;
      current = unwrap((matches[0] as t.ObjectProperty).value);
    } else if (t.isArrayExpression(current) && typeof key === 'number') {
      if (current.elements.some((e) => t.isSpreadElement(e))) return null;
      const element = current.elements[key];
      if (!element) return null;
      current = unwrap(element);
    } else return null;
  }
  return current;
}

// ── project-local modules ────────────────────────────────────────────────────

// A new map per transformed file: nothing is kept between transforms, so an edit to an imported
// file can never leave a stale positive. Held weakly by the transformed file's Program node.
function normalizeSlashes(file: string): string {
  return file.replace(/\\/g, '/');
}

// Importer file → files its last transform read (or tried to read). Shared on globalThis via
// Symbol.for so the Babel mapper loaded from customer vite.config and the dev-tools invalidator
// loaded from dev-tools/vite.preview.config.mjs use the same registry even when Vite bundles each
// config file separately. One entry per transformed importer: a transform replaces its entry,
// `forgetProjectCopyImporter` prunes a deleted importer, and `resetProjectCopyDependencies` empties
// it when a dev server starts or closes.
const PROJECT_COPY_DEPS_KEY: unique symbol = Symbol.for(
  'airo.jsx-source-mapper.projectCopyDependenciesByImporter',
) as never;
const globalProjectCopyRegistry = globalThis as Record<symbol, Map<string, Set<string>> | undefined>;
const dependenciesByImporter: Map<string, Set<string>> =
  globalProjectCopyRegistry[PROJECT_COPY_DEPS_KEY] ??
  (globalProjectCopyRegistry[PROJECT_COPY_DEPS_KEY] = new Map());

/** Importers whose last transform read `changed` (or tried to): their markers may now be stale. */
export function projectCopyDependents(changed: string): string[] {
  const file: string = normalizeSlashes(changed);
  return [...dependenciesByImporter].filter(([, deps]) => deps.has(file)).map(([importer]) => importer);
}

export function forgetProjectCopyImporter(importer: string): void {
  dependenciesByImporter.delete(normalizeSlashes(importer));
}

export function resetProjectCopyDependencies(): void {
  dependenciesByImporter.clear();
}

const transformDeps: WeakMap<t.Node, Set<string>> = new WeakMap();
const transformModules: WeakMap<t.Node, Ctx['modules']> = new WeakMap();

/** The project file `source` names, or null. Only `./`, `../` and `@/` inside this app's `src/` are followed. */
function resolveLocalModule(source: string, fromFile: string, deps: Set<string>): string | null {
  const appRoot: string | null = appRootFor(fromFile);
  if (!appRoot || source.includes('?')) return null;
  const srcRoot: string = join(appRoot, 'src');
  let base: string;
  if (source.startsWith('./') || source.startsWith('../'))
    base = resolve(dirname(fromFile), source);
  else if (source.startsWith('@/')) base = join(srcRoot, source.slice(2));
  else return null;
  const candidates: string[] = SCRIPT_FILE.test(base)
    ? [base, base.replace(SCRIPT_FILE, '.ts'), base.replace(SCRIPT_FILE, '.tsx')]
    : [
        ...SCRIPT_EXTENSIONS.map((e) => base + e),
        ...SCRIPT_EXTENSIONS.map((e) => join(base, `index${e}`)),
      ];
  // Every candidate is a dependency, so creating or deleting one that outranks the current file re-transforms the importer.
  for (const candidate of candidates) deps.add(normalizeSlashes(candidate));
  // `existsSync` follows links, so a deleted file or a dangling link is simply not a candidate.
  const file: string | undefined = candidates.find((c) => existsSync(c) && statSync(c).isFile());
  if (!file) return null;
  const real: string = realpathSync(file);
  deps.add(normalizeSlashes(real));
  return real.startsWith(realpathSync(srcRoot) + sep) ? real : null; // a link must not leave the project's src
}

function loadModule(source: string, ctx: Ctx): ScalarExports | null {
  let filename: string | null;
  try {
    filename = resolveLocalModule(source, ctx.filename, ctx.deps);
  } catch {
    return null; // the file vanished or is unreadable between the checks: nothing to trace
  }
  if (!filename) return null;
  if (ctx.modules.has(filename)) return ctx.modules.get(filename) ?? null;
  let scalars: ScalarExports | null = null;
  try {
    const ast = parse(readFileSync(filename, 'utf8'), {
      sourceType: 'module',
      plugins: ['jsx', 'typescript'],
    });
    scalars = indexScalarExports(ast);
  } catch {
    // Neither the path nor the parser text is logged: both can carry customer project names and code.
    process.emitWarning(
      'Project copy was not traced through an imported file that could not be parsed',
      {
        code: 'AIRO_PROJECT_COPY_SKIPPED',
      }
    );
  }
  ctx.modules.set(filename, scalars);
  return scalars;
}

function scalarText(node: t.Node): t.Node | null {
  const value: t.Node = unwrap(node);
  return leafText(value) !== null ? value : null;
}

function indexScalarExports(ast: t.File): ScalarExports {
  const constants = new Map<string, t.Node>();
  const exports = new Map<string, t.Node>();
  for (const statement of ast.program.body) {
    const declaration: t.Node | null | undefined = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (!t.isVariableDeclaration(declaration) || declaration.kind !== 'const') continue;
    for (const declarator of declaration.declarations) {
      if (!t.isIdentifier(declarator.id) || !declarator.init) continue;
      const scalar = scalarText(declarator.init);
      if (!scalar) continue;
      constants.set(declarator.id.name, scalar);
      if (t.isExportNamedDeclaration(statement)) exports.set(declarator.id.name, scalar);
    }
  }
  for (const statement of ast.program.body) {
    if (t.isExportNamedDeclaration(statement) && !statement.source) {
      for (const specifier of statement.specifiers) {
        if (!t.isExportSpecifier(specifier)) continue;
        const name = keyName(specifier.exported);
        const scalar = constants.get(specifier.local.name);
        if (name !== null && scalar) exports.set(name, scalar);
      }
    } else if (t.isExportDefaultDeclaration(statement)) {
      const { declaration } = statement;
      const scalar = t.isIdentifier(declaration) ? constants.get(declaration.name) : scalarText(declaration);
      if (scalar) exports.set('default', scalar);
    }
  }
  return exports;
}

function constInit(binding: Binding): t.Expression | null {
  if (binding.kind !== 'const' || !binding.constant || !binding.path.isVariableDeclarator())
    return null;
  const { id, init } = binding.path.node;
  return t.isIdentifier(id) && init ? init : null;
}

// ── immutability ─────────────────────────────────────────────────────────────

function isMapMember(node: t.Node): boolean {
  return (
    t.isMemberExpression(node) && !node.computed && t.isIdentifier(node.property, { name: 'map' })
  );
}

/** `X.map(cb)`: `cb` only reads its record (`item.title`, or destructured `{ title }`) and takes at most (item, index). */
function mapCallbackReadOnly(call: NodePath): boolean {
  const callback = call.get('arguments.0') as NodePath;
  if (!callback.isArrowFunctionExpression() && !callback.isFunctionExpression()) return false;
  const [item, index, extra] = callback.node.params;
  // A rest parameter or a third parameter can hold the whole list (`(item, ...rest)` → `rest[1]`).
  if (extra || (index && !t.isIdentifier(index))) return false;
  if (!item) return true;
  const scope: Scope = callback.scope;
  if (t.isIdentifier(item)) {
    const binding: Binding | undefined = scope.getBinding(item.name);
    return !!binding && isReadOnly(binding);
  }
  return (
    t.isObjectPattern(item) &&
    item.properties.every((p) => {
      if (!t.isObjectProperty(p) || p.computed || !t.isIdentifier(p.value)) return false;
      const binding: Binding | undefined = scope.getBinding(p.value.name);
      return !!binding && isReadOnly(binding);
    })
  );
}

/**
 * True when `binding` is private to this file and every use only displays it or reads through it,
 * so its value cannot change. An export, write, alias, spread or argument makes it unprovable.
 */
function isReadOnly(binding: Binding): boolean {
  return (
    binding.constant &&
    binding.referencePaths.every((ref: NodePath): boolean => {
      let chain: NodePath = ref;
      while (chain.parentPath?.isMemberExpression() && chain.parentPath.node.object === chain.node)
        chain = chain.parentPath;
      const parent: NodePath | null = chain.parentPath;
      // An exported structure can be overwritten by any module that imports it (and `export const x`
      // registers its own declaration as a reference), so only a file-private one is provable.
      if (!parent || ref.isExportNamedDeclaration()) return false;
      if (parent.isCallExpression() && parent.node.callee === chain.node && isMapMember(chain.node))
        return mapCallbackReadOnly(parent);
      return isDisplayOnly(chain);
    })
  );
}

/**
 * True when `path`'s value only flows into rendered children: a JSX child container, an untagged template
 * literal, or a ternary branch, each followed outward. A prop (`list={items}`), a tag function, a member
 * write on a ternary, or any other parent could mutate or keep the value.
 */
function isDisplayOnly(path: NodePath): boolean {
  const parent: NodePath | null = path.parentPath;
  if (!parent) return false;
  if (parent.isJSXExpressionContainer()) {
    const owner: NodePath | null = parent.parentPath;
    if (owner?.isJSXElement() || owner?.isJSXFragment()) return true;
    // An attribute of a native tag (`key={item.id}`) only displays; on a component it hands the value away.
    const opening: NodePath | null | undefined = owner?.isJSXAttribute() ? owner.parentPath : null;
    return !!opening?.isJSXOpeningElement() && t.isJSXIdentifier(opening.node.name) && /^[a-z]/.test(opening.node.name.name);
  }
  if (parent.isTemplateLiteral()) return isDisplayOnly(parent);
  if (parent.isConditionalExpression()) return parent.node.test === path.node || isDisplayOnly(parent);
  return false;
}

// ── resolution ───────────────────────────────────────────────────────────────

/** Follows identifiers, member chains and project-local imports to the expression they denote. */
function resolveExpression(
  expr: t.Node,
  scope: Scope,
  ctx: Ctx,
  structural: boolean
): Resolved | null {
  let current: Resolved = { node: unwrap(expr), scope, ctx, guards: [] };
  let descended: boolean = structural;
  while (t.isIdentifier(current.node) || t.isMemberExpression(current.node)) {
    if (current.ctx.depth > MAX_DEPTH) return null;
    const chain = memberChain(current.node);
    const binding: Binding | undefined = chain ? current.scope.getBinding(chain.root) : undefined;
    if (!chain || !binding) return null;
    let origin: Resolved | null;
    let keys: Key[] = chain.keys;
    const next: Ctx = { ...current.ctx, depth: current.ctx.depth + 1 };
    if (binding.kind === 'module') {
      const spec = binding.path.node;
      const declaration = binding.path.parentPath?.node;
      if (!t.isImportDeclaration(declaration) || declaration.importKind === 'type') return null;
      let name: string;
      if (t.isImportSpecifier(spec)) name = keyName(spec.imported)!;
      else if (t.isImportDefaultSpecifier(spec)) name = 'default';
      else if (t.isImportNamespaceSpecifier(spec) && typeof keys[0] === 'string')
        [name, keys] = [keys[0], keys.slice(1)];
      else return null;
      // Only an exported scalar is followed; reaching into an imported object or array is refused.
      const scalar = keys.length === 0 ? loadModule(declaration.source.value, next)?.get(name) ?? null : null;
      origin = scalar && { node: scalar, scope: current.scope, ctx: next, guards: [] };
    } else {
      const init: t.Expression | null = constInit(binding);
      origin = init && { node: unwrap(init), scope: binding.scope, ctx: next, guards: [binding] };
    }
    const leaf: t.Node | null = origin && descend(origin.node, keys);
    if (!origin || !leaf) return null;
    descended ||= keys.length > 0;
    current = {
      node: leaf,
      scope: origin.scope,
      ctx: origin.ctx,
      guards: [...current.guards, ...origin.guards],
    };
  }
  return !descended || current.guards.every((b) => isReadOnly(b)) ? current : null;
}

function mapCallOf(binding: Binding): NodePath | null {
  const fn: NodePath | null = binding.path.parentPath;
  const call: NodePath | null | undefined = fn?.parentPath;
  if (
    binding.path.listKey !== 'params' ||
    binding.path.key !== 0 ||
    !(fn?.isArrowFunctionExpression() || fn?.isFunctionExpression()) ||
    !call?.isCallExpression() ||
    call.node.arguments[0] !== fn.node ||
    !isMapMember(call.node.callee)
  )
    return null;
  return call;
}

/** The record keys a parameter binding stands for: `item` → [], `{ title }` → ['title'], anything else → null. */
function paramKeys(binding: Binding): string[] | null {
  const pattern: t.Node = binding.path.node;
  if (t.isIdentifier(pattern)) return [];
  if (!t.isObjectPattern(pattern)) return null;
  const property = pattern.properties.find(
    (p) => t.isObjectProperty(p) && !p.computed && p.value === binding.identifier
  );
  return property && t.isObjectProperty(property) && t.isIdentifier(property.key)
    ? [property.key.name]
    : null;
}

/** The identifier whose runtime value is this callback record's `id`: `item.id`, or a destructured `id`. */
function recordIdExpression(binding: Binding, ownKeys: string[], site: Scope): t.Expression | null {
  const pattern: t.Node = binding.path.node;
  if (t.isIdentifier(pattern))
    return t.memberExpression(t.identifier(pattern.name), t.identifier('id'));
  if (!t.isObjectPattern(pattern) || ownKeys.length !== 1) return null;
  const idProperty = pattern.properties.find(
    (p) =>
      t.isObjectProperty(p) && !p.computed && keyName(p.key) === 'id' && t.isIdentifier(p.value)
  ) as t.ObjectProperty | undefined;
  if (!idProperty) return null;
  const name: string = (idProperty.value as t.Identifier).name;
  // An inner `id` at the element would make the emitted attribute read another variable.
  return site.getBinding(name) === binding.scope.getOwnBinding(name) ? t.identifier(name) : null;
}

/** A displayed field of a record of a file-private literal list: every record has its own distinct literal id and text. */
function traceRecord(
  binding: Binding,
  call: NodePath,
  ownKeys: string[],
  keys: Key[],
  site: Scope,
  ctx: Ctx,
  trace: CopyTrace
): boolean {
  const field: Key[] = [...ownKeys, ...keys];
  if (trace.record || field.length === 0 || !mapCallbackReadOnly(call) || !call.isCallExpression())
    return false;
  const receiver: t.Node = (call.node.callee as t.MemberExpression).object;
  const receiverChain = memberChain(receiver);
  const list: Resolved | null = receiverChain
    ? resolveExpression(receiver, call.scope, ctx, true)
    : null;
  const id: t.Expression | null = recordIdExpression(binding, ownKeys, site);
  if (
    !receiverChain ||
    !list ||
    !id ||
    !t.isArrayExpression(list.node) ||
    list.node.elements.length === 0
  )
    return false;
  const texts: string[] = [];
  const ids: string[] = [];
  for (const element of list.node.elements) {
    if (!element || t.isSpreadElement(element)) return false;
    const text: string | null = leafText(descend(element, field) ?? t.nullLiteral());
    const recordId: string | null = leafText(descend(element, ['id']) ?? t.nullLiteral());
    if (text === null || !text.trim() || !recordId?.trim()) return false;
    texts.push(text);
    ids.push(recordId);
  }
  // Equal ids or equal words cannot be told apart in source, so neither is a target.
  if (new Set(texts).size !== texts.length || new Set(ids).size !== ids.length) return false;
  trace.record = {
    list: [receiverChain.root, ...receiverChain.keys].join('.'),
    field: field.join('.'),
    id,
    ids,
    literal: list.node,
  };
  return true;
}

/** `headline` of a file-local component, when EVERY render passes a traceable value for it. */
function traceComponentProp(
  binding: Binding,
  propName: string,
  ctx: Ctx,
  trace: CopyTrace
): boolean {
  if (!binding.constant || binding.path.listKey !== 'params' || binding.path.key !== 0)
    return false;
  const fn: NodePath = binding.path.parentPath as NodePath;
  let name: string | undefined;
  let exported: boolean = false;
  if (fn.isFunctionDeclaration()) {
    name = fn.node.id?.name;
    exported = !fn.parentPath?.isProgram();
  } else if (
    (fn.isArrowFunctionExpression() || fn.isFunctionExpression()) &&
    fn.parentPath.isVariableDeclarator() &&
    t.isIdentifier(fn.parentPath.node.id)
  ) {
    name = fn.parentPath.node.id.name;
    exported = !fn.parentPath.parentPath?.parentPath?.isProgram();
  }
  const component: Binding | undefined =
    name && /^[A-Z]/.test(name) && !exported ? fn.parentPath?.scope.getBinding(name) : undefined;
  if (!component || !component.constant || component.referencePaths.length === 0) return false;

  const callCtx: Ctx = { ...ctx, depth: ctx.depth + 1 };
  const traced: boolean = component.referencePaths.every((ref) => {
    const opening = ref.parentPath;
    if (opening?.isJSXClosingElement()) return true; // the paired `</Banner>`; its opening tag is judged on its own
    if (!ref.isJSXIdentifier() || !opening?.isJSXOpeningElement() || opening.node.name !== ref.node)
      return false;
    if (opening.node.attributes.some((a) => t.isJSXSpreadAttribute(a))) return false;
    const matches = opening.node.attributes.filter(
      (a) => t.isJSXAttribute(a) && t.isJSXIdentifier(a.name) && a.name.name === propName
    ) as t.JSXAttribute[];
    if (matches.length !== 1) return false; // missing or duplicated: the last one wins at runtime, so refuse
    const value = matches[0].value;
    if (t.isStringLiteral(value)) return true;
    if (!t.isJSXExpressionContainer(value) || !t.isExpression(value.expression)) return false;
    const callsite: CopyTrace = { shared: false, record: null };
    // A record value would make this component's text per-record, which only a `.map()` child can prove.
    return (
      traceProjectText(value.expression, opening.scope, callCtx, callsite) &&
      callsite.record === null
    );
  });
  if (traced) trace.shared = true;
  return traced;
}

function traceParam(
  binding: Binding,
  keys: Key[],
  site: Scope,
  ctx: Ctx,
  trace: CopyTrace
): boolean {
  const own: string[] | null = binding.constant ? paramKeys(binding) : null;
  if (!own) return false;
  const full: Key[] = [...own, ...keys];
  const call: NodePath | null = mapCallOf(binding);
  if (call) return traceRecord(binding, call, own, keys, site, ctx, trace);
  if (full.length !== 1 || typeof full[0] !== 'string') return false;
  // `props.x` is trusted only when `props` is never written, aliased, passed on or read dynamically.
  if (
    keys.length === 1 &&
    !binding.referencePaths.every((r) => {
      const member = r.parentPath;
      if (!member?.isMemberExpression() || member.node.object !== r.node || member.node.computed)
        return false;
      const outer = member.parentPath;
      return !(
        (outer?.isAssignmentExpression() && outer.node.left === member.node) ||
        outer?.isUpdateExpression() ||
        (outer?.isUnaryExpression() && outer.node.operator === 'delete')
      );
    })
  )
    return false;
  return traceComponentProp(binding, full[0], ctx, trace);
}

function traceProjectText(expr: t.Node, scope: Scope, ctx: Ctx, trace: CopyTrace): boolean {
  if (ctx.depth > MAX_DEPTH) return false;
  const node: t.Node = unwrap(expr);
  const text: string | null = leafText(node);
  if (text !== null) {
    if (text.trim()) trace.shared = true;
    return true;
  }
  if (t.isBooleanLiteral(node) || t.isNullLiteral(node)) return true; // renders nothing
  if (t.isTemplateLiteral(node)) {
    if (node.quasis.some((q) => q.value.cooked?.trim())) trace.shared = true;
    return node.expressions.every((e) => traceProjectText(e, scope, ctx, trace));
  }
  // Which of two project literals shows is runtime state; either one is still project copy.
  if (t.isConditionalExpression(node)) {
    return (
      traceProjectText(node.consequent, scope, ctx, trace) &&
      traceProjectText(node.alternate, scope, ctx, trace)
    );
  }
  if (!t.isIdentifier(node) && !t.isMemberExpression(node)) return false;
  const chain = memberChain(node);
  const binding: Binding | undefined = chain ? scope.getBinding(chain.root) : undefined;
  if (!chain || !binding) return false;
  if (binding.kind === 'param') return traceParam(binding, chain.keys, scope, ctx, trace);
  const resolved: Resolved | null = resolveExpression(node, scope, ctx, false);
  return resolved !== null && traceProjectText(resolved.node, resolved.scope, resolved.ctx, trace);
}

/**
 * Whether `expr`, displayed from code in `filename`, is project-authored copy. Fills `trace`; the
 * caller combines every child of an element and asks `copyKind`.
 */
export function traceProjectCopy(
  expr: t.Node,
  scope: Scope,
  filename: string,
  trace: CopyTrace
): boolean {
  const program: t.Node = scope.getProgramParent().path.node;
  let modules = transformModules.get(program);
  if (!modules) transformModules.set(program, (modules = new Map()));
  const key: string = normalizeSlashes(filename);
  let deps: Set<string> | undefined = dependenciesByImporter.get(key);
  // One transform of this file sees one program node; earlier dependencies are replaced, not accumulated.
  if (!deps || transformDeps.get(program) !== deps) {
    deps = new Set();
    transformDeps.set(program, deps);
    dependenciesByImporter.set(key, deps);
  }
  const traced: boolean = traceProjectText(expr, scope, { filename, depth: 0, modules, deps }, trace);
  if (deps.size === 0) dependenciesByImporter.delete(key);
  return traced;
}
