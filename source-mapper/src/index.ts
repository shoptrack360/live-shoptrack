import type { PluginObj, PluginPass, types, NodePath } from '@babel/core';
import type { Binding } from '@babel/traverse';
import type {
  JSXElement,
  Program,
  ImportDeclaration,
  CallExpression,
  Expression,
  Identifier,
  JSXAttribute,
  ObjectProperty,
  SpreadElement,
} from '@babel/types';
import {
  buildGuardExpression,
  ensureFormattedBoundTextImport,
  getIntrinsicTextTagName,
  hashExpression,
  isFormatBoundTextRuntimeAvailable,
  type BoundTextCandidate,
} from './format-bound-text.js';
import { arrayDeclaratorLocId } from './loc-id.js';
import { copyKind, forgetProjectCopyImporter, projectCopyDependents, resetProjectCopyDependencies, traceProjectCopy, type CopyTrace } from './project-copy.js';
import type { Plugin } from 'vite';
import { createHmac, randomBytes } from 'node:crypto';
import {
  appRootFor,
  isLinkBearingFile,
  loadPublishedRouteRegistry,
  rewriteLinkLiterals,
  type PublishedRouteRegistry,
} from './link-rewrite.js';

// Per-process: record witnesses die with the process, so a stale draft fails closed.
const RECORD_WITNESS_SALT: Buffer = randomBytes(32);

interface PluginOptions {
  excludePaths?: string[];
  formatBoundTextRuntime?: boolean;
  formatBoundTextRoot?: string;
}

interface AncestorFrame {
  tagName: string;
  ownIndex: number;
  sameTagChildCount: Map<string, number>;
}

// A `.map()`/`.filter()` call in a chain that contains `?.` upstream is parsed
// by Babel as an OptionalCallExpression, even where the call itself carries no
// `?.` — optional chaining propagates to the rest of the chain. All call-call
// analysis below must treat the two node types identically.
type AnyCallExpression = CallExpression | types.OptionalCallExpression;

type PluginState = PluginPass & {
  opts?: PluginOptions;
  // Maps the LOCAL binding name to the canonical root it should render as.
  // A named import (`{ blog as posts }`) maps `posts` → `'blog'` (the export
  // name), so attribution is rooted at what the module exports, not at
  // whatever the importer happened to call it. A namespace import
  // (`* as content`) maps `content` → `null`, meaning "drop this segment —
  // the next one is the export name" (`content.pages.blog` → `pages.blog`).
  contentBindings: Map<string, { canonicalRoot: string | null; local: Identifier }>;
  commerceComponentLocals: Set<string>;
  commerceComponentNamespaces: Set<string>;
  hasCommerceDataUsage: boolean;
  mapStack: IterationFrame[];
  mapFrames: WeakMap<AnyCallExpression, IterationFrame>;
  genericMapDepth: number;
  genericMapFrames: WeakSet<AnyCallExpression>;
  ancestorStack: AncestorFrame[];
  fragmentChildCounts: WeakMap<object, Map<string, number>>;
  programPath: NodePath<Program> | null;
  formatBoundTextRuntimeAvailable: boolean;
};

interface IterationFrame {
  bindings: Map<string, { local: Identifier; path: (string | number)[] }>;
  pathBase: string;
  scope: NodePath['scope'];
  // Set only for a duplicated-array frame (see resolveDuplicatedSpreadListBase) — the base's `.length`.
  dupLengthExpr?: Expression;
  requiresItemId: boolean;
  item?: Expression;
  paramName?: string;
}

const CONTENT_MODULE = 'virtual:content';
const COMMERCE_MODULE = '@godaddy/react';
const COMMERCE_COMPONENTS = new Set(['ProductGrid', 'ProductDetails', 'ProductCard', 'Cart']);
const COMMERCE_DATA_ROOTS = new Set(['skuGroup', 'sku', 'product', 'node']);
// Array derive methods that change cardinality/order but NOT the base content path.
// A .filter().map() or .slice().map() iterates the same collection — the base path
// is unchanged, so we can peel through these to reach the content-rooted chain.
const DERIVE_METHODS = new Set(['filter', 'slice', 'sort', 'reverse', 'toSorted', 'toReversed']);
// In-place methods `binding.constant` can't catch, since it only blocks reassignment, not mutation.
const MUTATING_ARRAY_METHODS = new Set([
  'reverse',
  'sort',
  'splice',
  'push',
  'pop',
  'shift',
  'unshift',
  'fill',
  'copyWithin',
]);

function isDevBuild(): boolean {
  return process.env.NODE_ENV !== 'production';
}

/**
 * Dev-server companion of the project-copy markers. The Babel plugin reads imported copy files itself, outside
 * Vite's module graph, so Vite would reuse an importer's cached transform (and its markers) after such a file
 * changes, appears or disappears. This hard-invalidates every importer that read, or tried to read, that file
 * and returns it with the update. Dependency records are emptied when the server starts or closes, and an
 * importer's record is dropped when the importer is deleted.
 */
export function projectCopyInvalidation(): Plugin {
  return {
    name: 'jsx-source-mapper:project-copy-invalidation',
    apply: 'serve',
    configureServer(server) {
      resetProjectCopyDependencies();
      server.httpServer?.once('close', resetProjectCopyDependencies);
    },
    closeBundle: resetProjectCopyDependencies,
    hotUpdate(options) {
      if (options.type === 'delete') forgetProjectCopyImporter(options.file);
      const { moduleGraph } = this.environment;
      const modules = new Set(options.modules);
      for (const importer of projectCopyDependents(options.file)) {
        for (const mod of moduleGraph.getModulesByFile(importer) ?? []) {
          moduleGraph.invalidateModule(mod, new Set(), options.timestamp, true);
          modules.add(mod);
        }
      }
      return modules.size === options.modules.length ? undefined : [...modules];
    },
  };
}

export function hashStructuralKey(key: string): string {
  let hash = 5381;
  for (let i = 0; i < key.length; i++) {
    hash = ((hash << 5) + hash) + key.charCodeAt(i);
    hash |= 0; // Force 32-bit integer for overflow semantics
  }
  return (hash >>> 0).toString(16).slice(-6).padStart(6, '0');
}

export default function jsxSourceMapper(babel: { types: typeof types }): PluginObj<PluginState> {
  const t = babel.types;

  function hasAttr(attrs: JSXElement['openingElement']['attributes'], name: string): boolean {
    return attrs.some(
      (attr) => t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name) && attr.name.name === name,
    );
  }

  function effectiveImageSourceExpression(opening: JSXElement['openingElement']): Expression | null {
    for (let index: number = opening.attributes.length - 1; index >= 0; index -= 1) {
      const attribute: types.JSXAttribute | types.JSXSpreadAttribute = opening.attributes[index];
      if (t.isJSXSpreadAttribute(attribute)) return null;
      if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name, { name: 'src' })) continue;
      return t.isJSXExpressionContainer(attribute.value) && t.isExpression(attribute.value.expression)
        ? attribute.value.expression : null;
    }
    return null;
  }

  // Attribute only a single URL whose value is a content scalar. Transformed
  // URLs, multiple layers and style spreads cannot safely identify that scalar.
  function backgroundImageExpression(opening: JSXElement['openingElement']): Expression | null {
    if (opening.attributes.some((attr: types.JSXAttribute | types.JSXSpreadAttribute): boolean => t.isJSXSpreadAttribute(attr))) return null;
    const styles: types.JSXAttribute[] = opening.attributes.filter((attr: types.JSXAttribute | types.JSXSpreadAttribute): attr is types.JSXAttribute =>
      t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name, { name: 'style' }));
    if (styles.length !== 1) return null;
    const style: types.JSXAttribute = styles[0];
    if (!t.isJSXExpressionContainer(style.value) || !t.isObjectExpression(style.value.expression)) return null;
    const properties: types.ObjectExpression['properties'] = style.value.expression.properties;
    if (properties.some((prop: types.ObjectExpression['properties'][number]): boolean => !t.isObjectProperty(prop) || prop.computed)) return null;
    const backgrounds: types.ObjectProperty[] = properties.filter((prop: types.ObjectExpression['properties'][number]): prop is types.ObjectProperty =>
      t.isObjectProperty(prop) && (t.isIdentifier(prop.key, { name: 'backgroundImage' }) || t.isStringLiteral(prop.key, { value: 'backgroundImage' }) ||
        t.isIdentifier(prop.key, { name: 'background' }) || t.isStringLiteral(prop.key, { value: 'background' })));
    if (backgrounds.length !== 1) return null;
    const value: types.ObjectProperty['value'] = backgrounds[0].value;
    let prefix: string | null = null;
    let suffix: string | null = null;
    let source: types.Node | null = null;
    if (t.isTemplateLiteral(value) && value.expressions.length === 1) {
      prefix = value.quasis[0].value.cooked ?? null;
      suffix = value.quasis[1].value.cooked ?? null;
      source = value.expressions[0];
    } else if (t.isBinaryExpression(value, { operator: '+' }) && t.isStringLiteral(value.right) &&
      t.isBinaryExpression(value.left, { operator: '+' }) && t.isStringLiteral(value.left.left)) {
      prefix = value.left.left.value;
      suffix = value.right.value;
      source = value.left.right;
    }
    const isSingleUrl: boolean = (prefix === 'url(' && suffix === ')') ||
      (prefix === 'url("' && suffix === '")') || (prefix === "url('" && suffix === "')");
    return isSingleUrl && t.isExpression(source) ? source : null;
  }

  function ensurePreLineStyle(openingElement: JSXElement['openingElement']): void {
    const preLine = t.objectProperty(t.identifier('whiteSpace'), t.stringLiteral('pre-line'));
    const styleAttr = openingElement.attributes.find(
      (attr): attr is types.JSXAttribute =>
        t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name) && attr.name.name === 'style',
    );
    if (!styleAttr) {
      openingElement.attributes.push(
        t.jsxAttribute(t.jsxIdentifier('style'), t.jsxExpressionContainer(t.objectExpression([preLine]))),
      );
      return;
    }
    const value = styleAttr.value;
    if (!value || !t.isJSXExpressionContainer(value)) return;
    const expr = value.expression;
    if (t.isJSXEmptyExpression(expr)) return;
    if (t.isObjectExpression(expr)) {
      const hasWhiteSpace = expr.properties.some(
        (p) =>
          t.isObjectProperty(p) &&
          !p.computed &&
          ((t.isIdentifier(p.key) && p.key.name === 'whiteSpace') ||
            (t.isStringLiteral(p.key) && p.key.value === 'whiteSpace')),
      );
      if (!hasWhiteSpace) expr.properties.unshift(preLine);
      return;
    }
    value.expression = t.objectExpression([preLine, t.spreadElement(expr)]);
  }

  function getJsxTagName(opening: JSXElement['openingElement']): string {
    if (t.isJSXIdentifier(opening.name)) return opening.name.name;
    if (t.isJSXMemberExpression(opening.name)) {
      const parts: string[] = [];
      let cur: types.JSXMemberExpression | types.JSXIdentifier = opening.name;
      while (t.isJSXMemberExpression(cur)) {
        parts.unshift(cur.property.name);
        cur = cur.object;
      }
      if (t.isJSXIdentifier(cur)) parts.unshift(cur.name);
      return parts.join('.');
    }
    if (t.isJSXNamespacedName(opening.name)) {
      return `${opening.name.namespace.name}:${opening.name.name.name}`;
    }
    return 'unknown';
  }

  function isCommerceComponentTagName(tagName: string, state: PluginState): boolean {
    if (state.commerceComponentLocals.has(tagName)) return true;
    const [namespace, component] = tagName.split('.');
    return !!namespace &&
      !!component &&
      state.commerceComponentNamespaces.has(namespace) &&
      COMMERCE_COMPONENTS.has(component);
  }

  function getJsxAttribute(
    attrs: JSXElement['openingElement']['attributes'],
    name: string,
  ): types.JSXAttribute | null {
    return attrs.find(
      (attr): attr is types.JSXAttribute =>
        t.isJSXAttribute(attr) && t.isJSXIdentifier(attr.name) && attr.name.name === name,
    ) ?? null;
  }

  function buildCommerceWrapper(path: NodePath<JSXElement>, componentName: string): types.JSXElement {
    const child = t.cloneNode(path.node, true);
    const attrs = [
      t.jsxAttribute(t.jsxIdentifier('data-dev-source-origin'), t.stringLiteral('commerce')),
      t.jsxAttribute(t.jsxIdentifier('data-dev-commerce-component'), t.stringLiteral(componentName)),
      t.jsxAttribute(
        t.jsxIdentifier('style'),
        t.jsxExpressionContainer(
          t.objectExpression([
            t.objectProperty(t.identifier('display'), t.stringLiteral('contents')),
          ]),
        ),
      ),
    ];
    const productId = getJsxAttribute(child.openingElement.attributes, 'productId');
    if (productId?.value) {
      attrs.splice(2, 0, t.jsxAttribute(t.jsxIdentifier('data-dev-commerce-product-id'), productId.value));
    }
    return t.jsxElement(
      t.jsxOpeningElement(t.jsxIdentifier('div'), attrs, false),
      t.jsxClosingElement(t.jsxIdentifier('div')),
      [child],
      false,
    );
  }

  function isCommerceHelperModule(source: string): boolean {
    return source.includes('/lib/commerce/');
  }

  function expressionReferencesCommerceData(node: types.Node | null | undefined): boolean {
    if (!node || t.isJSXEmptyExpression(node)) return false;
    if (t.isIdentifier(node)) return COMMERCE_DATA_ROOTS.has(node.name);
    if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
      return expressionReferencesCommerceData(node.object) ||
        (node.computed && expressionReferencesCommerceData(node.property));
    }
    if (t.isCallExpression(node) || t.isOptionalCallExpression(node)) {
      return expressionReferencesCommerceData(node.callee) ||
        node.arguments.some((arg) => !t.isSpreadElement(arg) && expressionReferencesCommerceData(arg));
    }
    if (t.isLogicalExpression(node) || t.isBinaryExpression(node)) {
      return expressionReferencesCommerceData(node.left) || expressionReferencesCommerceData(node.right);
    }
    if (t.isConditionalExpression(node)) {
      return expressionReferencesCommerceData(node.test) ||
        expressionReferencesCommerceData(node.consequent) ||
        expressionReferencesCommerceData(node.alternate);
    }
    if (t.isTemplateLiteral(node)) {
      return node.expressions.some((expr) => expressionReferencesCommerceData(expr));
    }
    return false;
  }

  function jsxElementOwnReferencesCommerceData(jsxElement: JSXElement): boolean {
    return jsxElement.openingElement.attributes.some((attr) =>
      t.isJSXAttribute(attr) &&
      t.isJSXExpressionContainer(attr.value) &&
      expressionReferencesCommerceData(attr.value.expression),
    ) ||
      jsxElement.children.some((child) =>
        t.isJSXExpressionContainer(child) &&
        expressionReferencesCommerceData(child.expression),
      );
  }

  function normalizeFileName(raw: string): string {
    const normalized = raw.replace(/\\/g, '/');
    const srcIdx = normalized.indexOf('/src/');
    if (srcIdx !== -1) return normalized.slice(srcIdx + 1);
    const appIdx = normalized.indexOf('/app/');
    if (appIdx !== -1) return normalized.slice(appIdx + 1);
    return normalized;
  }

  // A "native-tag parent" is a lowercase JSX identifier (html element like
  // <span>, <h1>) or a member expression (like <motion.h1>). Capital-letter
  // JSX identifiers are React components — their `children` shape is part
  // of their prop contract, so we don't inject wrappers there.
  function isNativeTagParent(opening: JSXElement['openingElement']): boolean {
    if (t.isJSXMemberExpression(opening.name)) {
      // motion.h1 (lowercase root) → native, Heading.Primary (uppercase) → component
      let root: types.JSXMemberExpression['object'] = opening.name;
      while (t.isJSXMemberExpression(root)) root = root.object;
      return t.isJSXIdentifier(root) && /^[a-z]/.test(root.name);
    }
    if (t.isJSXIdentifier(opening.name)) {
      return /^[a-z]/.test(opening.name.name);
    }
    return false;
  }

  // Whitespace-only JSX text and empty expression containers ({/* comments */})
  // are structural noise — not meaningful children for the mixed-child gate.
  function isMeaningfulChild(c: JSXElement['children'][number]): boolean {
    if (t.isJSXText(c) && c.value.trim() === '') return false;
    if (t.isJSXExpressionContainer(c) && t.isJSXEmptyExpression(c.expression)) return false;
    return true;
  }

  // Walk a MemberExpression / Identifier chain and return `["root", "a", "b"]`
  // iff every hop is an identifier-typed, non-computed property access OR a
  // computed access whose property is a non-negative integer NumericLiteral
  // (captured as a numeric index segment, e.g. `stats[0]` → `["stats", 0]`).
  // Returns null for any other unsupported shape (string-literal/identifier/
  // expression computed indices, destructuring, etc.).
  function readChain(node: Expression): (string | number)[] | null {
    const parts: (string | number)[] = [];
    let cur: Expression = node;
    while (t.isMemberExpression(cur) || t.isOptionalMemberExpression(cur)) {
      if (cur.computed) {
        if (
          t.isNumericLiteral(cur.property) &&
          Number.isInteger(cur.property.value) &&
          cur.property.value >= 0
        ) {
          parts.unshift(cur.property.value);
          cur = cur.object as Expression;
          continue;
        }
        return null;
      }
      if (!t.isIdentifier(cur.property)) return null;
      parts.unshift(cur.property.name);
      cur = cur.object as Expression;
    }
    if (!t.isIdentifier(cur)) return null;
    parts.unshift(cur.name);
    return parts;
  }

  // Render a chain of name/index segments to canonical content-key form:
  // numeric segments become `[N]` with no leading dot, string segments are
  // dot-joined. e.g. `["home", "about", "stats", 0, "value"]` →
  // `home.about.stats[0].value`. The first segment is always a string (root).
  function renderChain(parts: (string | number)[]): string {
    let out = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (typeof part === 'number') {
        out += `[${part}]`;
      } else {
        out += i === 0 ? part : `.${part}`;
      }
    }
    return out;
  }

  function buildConcreteContentKey(
    template: string,
    frames: IterationFrame[],
    scope: NodePath['scope'],
  ): {
    key: Expression;
    readonly: Expression;
    itemIdInvalid: Expression;
  } {
    const segments: string[] = template.split('[]');
    const reversedFrames: IterationFrame[] = [...frames].reverse();
    const matchingFrames: (IterationFrame | undefined)[] = segments.slice(1).map(
      (_segment: string, index: number): IterationFrame | undefined => {
        const prefix: string = segments.slice(0, index + 1).join('[]');
        return reversedFrames.find((candidate: IterationFrame): boolean => candidate.pathBase === prefix);
      },
    );
    const hasUnavailableItem: boolean = matchingFrames.some((frame: IterationFrame | undefined): boolean => {
      if (!frame?.item) return true;
      const names: string[] = [];
      t.traverseFast(frame.item, (node: types.Node): void => {
        if (t.isIdentifier(node)) names.push(node.name);
      });
      return names.some((name: string): boolean => {
        const binding: Binding | undefined = scope.getBinding(name);
        return binding !== frame.scope.getBinding(name) || binding?.constant === false || (!!binding && isMutationUnsafe(binding));
      });
    });
    if (hasUnavailableItem) return {
      key: t.identifier('undefined'),
      readonly: t.stringLiteral('true'),
      itemIdInvalid: t.identifier('undefined'),
    };
    const items: Expression[] = matchingFrames.map((frame: IterationFrame | undefined): Expression =>
      frame?.item ? t.cloneNode(frame.item) : t.unaryExpression('void', t.numericLiteral(0)),
    );
    const ids: Expression[] = items.map((item: Expression): Expression =>
      t.isIdentifier(item) ? t.memberExpression(t.cloneNode(item), t.identifier('id'))
        : t.optionalMemberExpression(t.cloneNode(item), t.identifier('id'), false, true)
    );

    // Third copy of the id charset rule, and the only one a `ID_CHARSET` grep misses — here it is
    // a string argument. `agents/src/tools/content-editor.ts` owns it, `content-plugin/src/keys.ts`
    // holds the runtime copy; change all three together. This copy runs in the customer's browser
    // while the server re-verifies a repair against its own, so a stricter copy here stamps
    // `data-dev-item-id-invalid` on an id the server then refuses as already fine — a dead end.
    const validIds: Expression[] = ids.map((id: Expression): Expression =>
      t.logicalExpression(
        '&&',
        t.binaryExpression('===', t.unaryExpression('typeof', t.cloneNode(id)), t.stringLiteral('string')),
        t.callExpression(
          t.memberExpression(t.regExpLiteral('^[A-Za-z0-9_-]+$'), t.identifier('test')),
          [t.cloneNode(id)],
        ),
      )
    );
    const condition: Expression = validIds.slice(1).reduce<Expression>(
      (current: Expression, validId: Expression): Expression =>
        t.logicalExpression('&&', current, validId),
      validIds[0]!,
    );
    const invalidObjectIds: Expression[] = items.map((item: Expression, index: number): Expression =>
      t.logicalExpression(
        '&&',
        t.logicalExpression(
          '&&',
          t.binaryExpression('===', t.unaryExpression('typeof', t.cloneNode(item)), t.stringLiteral('object')),
          t.binaryExpression('!==', t.cloneNode(item), t.nullLiteral()),
        ),
        t.unaryExpression('!', t.cloneNode(validIds[index]!)),
      )
    );
    const readonlyCondition: Expression = invalidObjectIds.slice(1).reduce<Expression>(
      (current: Expression, invalidObjectId: Expression): Expression =>
        t.logicalExpression('||', current, invalidObjectId),
      invalidObjectIds[0]!,
    );
    const quasis: types.TemplateElement[] = segments.map((segment: string, index: number): types.TemplateElement => {
      const value: string = index === 0
        ? `${segment}[@`
        : `]${segment}${index < segments.length - 1 ? '[@' : ''}`;
      return t.templateElement({ raw: value, cooked: value }, index === segments.length - 1);
    });
    const key: types.TemplateLiteral = t.templateLiteral(quasis, ids.map((id: Expression): Expression =>
      t.cloneNode(id)
    ));
    // Same expression today, returned separately on purpose. `data-dev-content-readonly` is
    // multi-cause — Text.tsx also sets it for an unresolvable key, a non-string value, and slug or
    // derived keys — while `data-dev-item-id-invalid` means only that an id in this item's `.map()`
    // frames cannot anchor an `[@id]` segment. Anything added to the readonly causes must not
    // widen the repair trigger with it.
    return {
      key: t.conditionalExpression(t.cloneNode(condition), key, t.identifier('undefined')),
      readonly: t.conditionalExpression(t.cloneNode(readonlyCondition), t.stringLiteral('true'), t.identifier('undefined')),
      itemIdInvalid: t.conditionalExpression(t.cloneNode(readonlyCondition), t.stringLiteral('true'), t.identifier('undefined')),
    };
  }

  // If `node` is a `.map()` call on a content-rooted chain, return the frame
  // metadata; otherwise null.
  function analyzeMapCall(
    path: NodePath<AnyCallExpression>,
    s: PluginState,
  ): IterationFrame | null {
    const node = path.node;
    const scope = path.scope;
    if (!t.isMemberExpression(node.callee) && !t.isOptionalMemberExpression(node.callee)) return null;
    if (node.callee.computed) return null;
    if (!t.isIdentifier(node.callee.property, { name: 'map' })) return null;
    const cb = node.arguments[0];
    if (!cb || (!t.isArrowFunctionExpression(cb) && !t.isFunctionExpression(cb))) return null;
    const first: types.FunctionParameter | undefined = cb.params[0];
    if (!first || (!t.isIdentifier(first) && !t.isObjectPattern(first) && !t.isArrayPattern(first) && !t.isAssignmentPattern(first))) return null;
    // Resolve the iterated chain to a content path. This handles both a direct
    // content root (`menu.categories` → `menu.categories`) and a NESTED map over
    // an outer loop param (`cat.items` → `menu.categories[].items`), so nested
    // collections (categories → items → price) are attributable, not just one
    // level deep. The parent map's frame is already on the stack at this point.
    //
    const rawReceiver: Expression = node.callee.object as Expression;
    const iteratee: Expression = normalizeContentExpression(rawReceiver, s, scope);
    const pathBase = resolveContentKey(iteratee, s, scope);
    let duplicated: { pathBase: string; lengthExpr: Expression; receiverName: string } | null = pathBase
      ? null
      : resolveDuplicatedSpreadListBase(stripContentFallback(rawReceiver, s, scope), s, scope);
    // Scope equality, not name matching — catches any shadowing shape, not just params.
    if (duplicated) {
      const cbPath: NodePath = path.get('arguments.0') as NodePath;
      const outerBinding: Binding | undefined = scope?.getBinding(duplicated.receiverName);
      const innerBinding: Binding | undefined = cbPath.scope.getBinding(duplicated.receiverName);
      if (!outerBinding || outerBinding !== innerBinding || isMutationUnsafe(outerBinding)) {
        duplicated = null;
      }
    }
    const resolvedPathBase: string | undefined = pathBase ?? duplicated?.pathBase;
    if (!resolvedPathBase) return null;
    const bindings: IterationFrame['bindings'] = new Map();
    const pending: Array<{ node: types.Node; path: (string | number)[] }> = [{ node: first, path: [] }];
    // Visit each pattern node once. Rest/computed properties cannot identify a
    // single stored field; leave those bindings unattributed.
    while (pending.length > 0) {
      const entry: { node: types.Node; path: (string | number)[] } = pending.pop()!;
      if (t.isIdentifier(entry.node)) {
        bindings.set(entry.node.name, { local: entry.node, path: entry.path });
      } else if (t.isAssignmentPattern(entry.node)) {
        pending.push({ node: entry.node.left, path: entry.path });
      } else if (t.isObjectPattern(entry.node)) {
        for (const property of entry.node.properties) {
          if (!t.isObjectProperty(property) || property.computed) continue;
          const key: string | null = t.isIdentifier(property.key) ? property.key.name
            : t.isStringLiteral(property.key) ? property.key.value : null;
          if (key !== null && /^[A-Za-z_$][\w$]*$/.test(key)) {
            pending.push({ node: property.value, path: [...entry.path, key] });
          }
        }
      } else if (t.isArrayPattern(entry.node)) {
        entry.node.elements.forEach((element: types.ArrayPattern['elements'][number], index: number): void => {
          if (element) pending.push({ node: element, path: [...entry.path, index] });
        });
      }
    }
    return { bindings, pathBase: resolvedPathBase, scope: (path.get('arguments.0') as NodePath).scope, requiresItemId: isDerivedCollection(node.callee.object as Expression, scope),
      ...(t.isIdentifier(first) ? { paramName: first.name, item: t.identifier(first.name) } : {}),
      ...(duplicated ? { dupLengthExpr: duplicated.lengthExpr } : {}) };
  }

  // A displayed index cannot address storage after filtering/slicing,
  // including through a local alias. Keep attribution, but require an item ID.
  function isDerivedCollection(node: Expression, scope?: NodePath['scope'] | null, depth = 0): boolean {
    if (depth >= 8) return true;
    if (t.isCallExpression(node) || t.isOptionalCallExpression(node)) return true;
    if (t.isLogicalExpression(node)) return isDerivedCollection(node.left, scope, depth + 1);
    if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
      return isDerivedCollection(node.object as Expression, scope, depth + 1);
    }
    if (t.isIdentifier(node)) {
      const bindingPath: NodePath | undefined = scope?.getBinding(node.name)?.path;
      if (bindingPath?.isVariableDeclarator() && bindingPath.node.init) {
        return isDerivedCollection(bindingPath.node.init, bindingPath.scope, depth + 1);
      }
    }
    return false;
  }

  // Unlike isAnyMapCall below, matches a named-callback `.map()` too — a rendered list either way.
  function isMapMethodCall(node: AnyCallExpression): boolean {
    return (t.isMemberExpression(node.callee) || t.isOptionalMemberExpression(node.callee)) &&
      !node.callee.computed &&
      t.isIdentifier(node.callee.property, { name: 'map' }) &&
      node.arguments.length > 0;
  }

  function isAnyMapCall(node: AnyCallExpression): boolean {
    return isMapMethodCall(node) &&
      (t.isArrowFunctionExpression(node.arguments[0]) || t.isFunctionExpression(node.arguments[0]));
  }

  // Same unwrap shape as unwrapToJsxElements below, applied to detecting a `.map()` instead.
  function containsListRender(node: types.Expression): boolean {
    if (t.isCallExpression(node) || t.isOptionalCallExpression(node)) return isMapMethodCall(node);
    if (t.isLogicalExpression(node)) return containsListRender(node.left) || containsListRender(node.right);
    if (t.isConditionalExpression(node)) {
      return containsListRender(node.consequent) || containsListRender(node.alternate);
    }
    return false;
  }

  // Unwrap a conditional/logical expression down to a JSXElement, if possible.
  // LogicalExpression (&&) → right; ConditionalExpression (? :) → both branches.
  // Returns all reachable JSXElement leaves (may be empty if none found).
  function unwrapToJsxElements(node: types.Expression, includeFragments: boolean = false): types.JSXElement[] {
    const name: types.JSXElement['openingElement']['name'] | null = t.isJSXElement(node) ? node.openingElement.name : null;
    const namedFragment: boolean = !!name && (t.isJSXIdentifier(name, { name: 'Fragment' }) ||
      (t.isJSXMemberExpression(name) && t.isJSXIdentifier(name.object, { name: 'React' }) && t.isJSXIdentifier(name.property, { name: 'Fragment' })));
    if (includeFragments && (t.isJSXFragment(node) || (t.isJSXElement(node) && namedFragment))) {
      return node.children.flatMap((child): types.JSXElement[] => {
        if (t.isJSXElement(child) || t.isJSXFragment(child)) return unwrapToJsxElements(child, true);
        if (t.isJSXExpressionContainer(child) && t.isExpression(child.expression)) return unwrapToJsxElements(child.expression, true);
        return [];
      });
    }
    if (t.isJSXElement(node)) return [node];
    if (t.isLogicalExpression(node)) return unwrapToJsxElements(node.right, includeFragments);
    if (t.isConditionalExpression(node)) {
      return [
        ...unwrapToJsxElements(node.consequent, includeFragments),
        ...unwrapToJsxElements(node.alternate, includeFragments),
      ];
    }
    return [];
  }

  // Collect the per-item root JSXElement(s) that a map callback returns.
  // Handles: arrow with expression body (JSXElement), and arrow/function
  // with block body (top-level return statements, without descending into
  // nested functions). Only generic map boundaries include fragment children.
  function collectCallbackRootElements(
    cb: types.ArrowFunctionExpression | types.FunctionExpression,
    includeFragments: boolean = false,
  ): types.JSXElement[] {
    const body = cb.body;

    if (!t.isBlockStatement(body)) {
      // Arrow expression body: unwrap conditional/logical to JSXElement(s)
      return unwrapToJsxElements(body as types.Expression, includeFragments);
    }

    // Block body: collect JSX from top-level return statements only;
    // do not descend into nested arrow/function nodes.
    const roots: types.JSXElement[] = [];
    function visitStmts(stmts: types.Statement[]): void {
      for (const stmt of stmts) {
        if (t.isReturnStatement(stmt) && stmt.argument) {
          roots.push(...unwrapToJsxElements(stmt.argument, includeFragments));
        } else if (t.isIfStatement(stmt)) {
          visitStmts([stmt.consequent]);
          if (stmt.alternate) visitStmts([stmt.alternate]);
        } else if (t.isBlockStatement(stmt)) {
          visitStmts(stmt.body);
        }
        // Do NOT recurse into nested ArrowFunctionExpression / FunctionExpression
      }
    }
    visitStmts(body.body);
    return roots;
  }

  // Inject per-item list instrumentation onto each per-item root JSXElement.
  // This is the gap 2b contract: each element returned by a content-bound .map()
  // callback carries data-dev-content-list (frame.pathBase — the template-form path
  // of the iterated array) and data-dev-content-list-index (the map callback's index
  // param). This allows the 2a resolver to substitute concrete indices into the
  // leaf data-dev-content-key-template, resolving e.g.
  //   "menu.categories[].items[].price" → "menu.categories[0].items[0].price".
  function injectListAttrs(
    mapPath: NodePath<AnyCallExpression>,
    frame: IterationFrame,
  ): void {
    if (!isDevBuild()) return;

    const cb = mapPath.node.arguments[0];
    if (!t.isArrowFunctionExpression(cb) && !t.isFunctionExpression(cb)) return;

    // Find the per-item root element(s) first: a fragment/non-element return has
    // nothing to tag, so we must not synthesize an (orphaned) index param for it.
    const roots = collectCallbackRootElements(cb);
    if (roots.length === 0) return;

    // Determine index param name: reuse existing 2nd param if it's an identifier;
    // skip if 2nd param is a destructuring pattern (can't reference it by name);
    // otherwise generate a unique name and inject it as a new 2nd param.
    let idxParamName: string;
    const secondParam = cb.params[1];
    if (secondParam !== undefined) {
      if (!t.isIdentifier(secondParam)) {
        // Destructuring pattern — can't reference it; skip injection for this map
        return;
      }
      idxParamName = secondParam.name;
    } else {
      // No 2nd param: generate a unique name scoped to this callback to avoid
      // shadowing across nested maps (each map gets a distinct _airoIdx_N name).
      // generateUid reserves the name in the scope's uid registry, so successive
      // calls stay distinct even though we push the param directly without a
      // scope.crawl() to register the binding — uid uniqueness, not binding
      // lookup, is what guarantees no collision here.
      const cbPath = mapPath.get('arguments.0') as NodePath;
      idxParamName = cbPath.scope.generateUid('airoIdx');
      cb.params.push(t.identifier(idxParamName));
    }

    // Read the actual mapped item, independently of destructured fields/defaults.
    // Adding `id` to an object pattern would change the value of its rest binding.
    const firstParam: types.FunctionParameter = cb.params[0];
    const cbPath: NodePath = mapPath.get('arguments.0') as NodePath;
    if (!t.isIdentifier(firstParam) && cb.params.length === 2) {
      cb.params.push(t.identifier(cbPath.scope.generateUid('airoItems')));
    }
    const thirdParam: types.FunctionParameter | undefined = cb.params[2];
    const firstBinding: Binding | undefined = t.isIdentifier(firstParam) ? cbPath.scope.getBinding(firstParam.name) : undefined;
    const thirdBinding: Binding | undefined = t.isIdentifier(thirdParam) ? cbPath.scope.getBinding(thirdParam.name) : undefined;
    const hasStableItemIndex: boolean = cbPath.scope.getBinding(idxParamName)?.constant !== false;
    const hasStableItemAccess: boolean = t.isIdentifier(firstParam)
      ? firstBinding?.constant !== false && (!firstBinding || !isMutationUnsafe(firstBinding)) : (
      t.isIdentifier(thirdParam) &&
      hasStableItemIndex &&
      thirdBinding?.constant !== false &&
      (!thirdBinding || !isMutationUnsafe(thirdBinding))
    );
    frame.item = t.isIdentifier(firstParam) && hasStableItemAccess ? t.identifier(firstParam.name)
      : t.isIdentifier(thirdParam) && hasStableItemAccess ? t.memberExpression(t.identifier(thirdParam.name), t.identifier(idxParamName), true) : undefined;
    const itemId: Expression | null = t.isIdentifier(firstParam) && hasStableItemAccess
      ? t.memberExpression(t.identifier(firstParam.name), t.identifier('id'))
      : t.isIdentifier(thirdParam) && hasStableItemAccess
        ? t.optionalMemberExpression(
          t.memberExpression(t.identifier(thirdParam.name), t.identifier(idxParamName), true),
          t.identifier('id'), false, true,
        )
        : null;
    const itemIndex: Expression = !hasStableItemAccess || !hasStableItemIndex
      ? t.unaryExpression('void', t.numericLiteral(0)) : frame.requiresItemId
      ? itemId
        ? t.conditionalExpression(t.cloneNode(itemId), t.identifier(idxParamName), t.unaryExpression('void', t.numericLiteral(0)))
        : t.unaryExpression('void', t.numericLiteral(0))
      : t.identifier(idxParamName);

    for (const root of roots) {
      const attrs = root.openingElement.attributes;
      // Guard: skip if already carries data-dev-content-list (e.g. manual ContentListContext)
      if (hasAttr(attrs, 'data-dev-content-list')) continue;
      // Wrap a duplicated-array frame's index back into the real array's range, so both copies of an item share a key.
      const indexExpr: Expression = frame.dupLengthExpr && hasStableItemAccess && hasStableItemIndex
        ? t.binaryExpression('%', t.identifier(idxParamName), t.cloneNode(frame.dupLengthExpr))
        : t.cloneNode(itemIndex);
      attrs.push(
        t.jsxAttribute(t.jsxIdentifier('data-dev-content-list'), t.stringLiteral(frame.pathBase)),
        t.jsxAttribute(
          t.jsxIdentifier('data-dev-content-list-index'),
          t.jsxExpressionContainer(indexExpr),
        ),
      );
      if (itemId && !hasAttr(attrs, 'data-dev-item-id')) {
        attrs.push(
          t.jsxAttribute(
            t.jsxIdentifier('data-dev-item-id'),
            t.jsxExpressionContainer(
              t.cloneNode(itemId),
            ),
          ),
        );
      }
    }
  }

  /**
   * The content binding `name` refers to at this use site, or undefined.
   *
   * Matching on identifier text alone is not enough: a parameter or local of the same name shadows
   * the import, and canonicalizing it would turn an unrelated value into a writable content path.
   * The scope binding must be the very identifier the import declared.
   */
  function contentBindingFor(
    name: string,
    s: PluginState,
    scope?: NodePath['scope'] | null,
  ): { canonicalRoot: string | null; local: Identifier } | undefined {
    const entry = s.contentBindings.get(name);
    if (!entry) return undefined;
    if (!scope) return undefined;
    return scope.getBinding(name)?.identifier === entry.local ? entry : undefined;
  }

  // The VariableDeclarator for `name`'s binding, only when it's never reassigned (a stale alias otherwise).
  function resolveConstantDeclarator(
    name: string,
    scope: NodePath['scope'],
  ): types.VariableDeclarator | null {
    const binding: Binding | undefined = scope.getBinding(name);
    if (!binding?.constant) return null;
    const declaratorPath: NodePath | null | undefined = binding.path.isVariableDeclarator()
      ? binding.path
      : binding.path.findParent((p: NodePath): boolean => p.isVariableDeclarator());
    return declaratorPath?.isVariableDeclarator() ? (declaratorPath.node as types.VariableDeclarator) : null;
  }

  // `_aliasDepth` must be forwarded, not restarted at 0, or a mutual `??` alias cycle recurses forever.
  function isContentRooted(
    node: Expression,
    s: PluginState,
    scope?: NodePath['scope'] | null,
    _aliasDepth = 0,
    allowDerive: boolean = true,
  ): boolean {
    return resolveContentKey(node, s, scope, _aliasDepth, allowDerive) !== null;
  }

  function normalizeContentExpression(
    node: Expression,
    s: PluginState,
    scope?: NodePath['scope'] | null,
    _aliasDepth = 0,
  ): Expression {
    let cur: Expression = stripContentFallback(node, s, scope, _aliasDepth, true);
    for (;;) {
      if (
        (t.isCallExpression(cur) || t.isOptionalCallExpression(cur)) &&
        (t.isMemberExpression(cur.callee) || t.isOptionalMemberExpression(cur.callee)) &&
        !cur.callee.computed &&
        t.isIdentifier(cur.callee.property) &&
        DERIVE_METHODS.has(cur.callee.property.name)
      ) {
        cur = stripContentFallback(cur.callee.object as Expression, s, scope, _aliasDepth, true);
        continue;
      }
      return cur;
    }
  }

  // Given a child expression, try to resolve a content key.
  // Returns either `"site.brand"` (static path) or `"products[].name"` (template)
  // or null when it can't be statically attributed.
  //
  // `scope` is optional: when provided, alias-following is enabled — if the chain
  // root is a `const x = <content-resolvable MemberExpression>` binding, the init
  // is resolved recursively and `chain.slice(1)` is spliced onto the base.
  // `_aliasDepth` guards against pathological cyclic bindings (max 4 hops).
  function resolveContentKey(
    node: Expression,
    s: PluginState,
    scope?: NodePath['scope'] | null,
    _aliasDepth = 0,
    allowDerive: boolean = true,
  ): string | null {
    const chain = readChain(node);
    if (!chain) return null;
    const root = chain[0];
    // The root segment is the identifier name; a numeric root is impossible
    // (readChain always unshifts an Identifier name first), but narrow for type.
    if (typeof root !== 'string') return null;
    const binding = contentBindingFor(root, s, scope);
    if (binding) {
      const rest: (string | number)[] = chain.slice(1);
      // Namespace import: drop the local segment, the next one is the export name.
      if (binding.canonicalRoot === null) {
        return rest.length === 0 ? null : renderChain(rest);
      }
      // Named import: replace the local with the export name it aliases
      // (identity when unaliased, e.g. `import { site }` → root stays `site`).
      return renderChain([binding.canonicalRoot, ...rest]);
    }
    for (let i = s.mapStack.length - 1; i >= 0; i--) {
      const frame: IterationFrame = s.mapStack[i];
      const binding: { local: Identifier; path: (string | number)[] } | undefined = frame.bindings.get(root);
      const scopedBinding: Binding | undefined = scope?.getBinding(root);
      if (binding && scopedBinding?.identifier === binding.local && scopedBinding.constant) {
        const suffix: string = renderChain(['_', ...binding.path, ...chain.slice(1)]).slice(1);
        return `${frame.pathBase}[]${suffix}`;
      }
    }
    // Alias-following: `const book = catalog[0]; book.retailers.map(...)`
    // Walk the scope to find a VariableDeclarator whose init is a MemberExpression
    // that resolves to a content path, then splice the remaining chain segments on.
    if (scope && _aliasDepth < 4) {
      const declarator: types.VariableDeclarator | null = resolveConstantDeclarator(root, scope);
      if (declarator) {
        let destructuredKey: string | null = null;
        if (!t.isIdentifier(declarator.id)) {
          if (!t.isObjectPattern(declarator.id)) return null;
          const property: ObjectProperty | undefined = declarator.id.properties.find(
            (p: types.ObjectProperty | types.RestElement): p is ObjectProperty =>
              t.isObjectProperty(p) && !p.computed && t.isIdentifier(p.value) && p.value.name === root,
          );
          if (!property || !t.isIdentifier(property.key)) return null;
          destructuredKey = property.key.name;
        }
        const rawInit: Expression | null | undefined = declarator.init as Expression | null | undefined;
        const init = rawInit
          ? allowDerive
            ? normalizeContentExpression(rawInit, s, scope, _aliasDepth)
            : stripContentFallback(rawInit, s, scope, _aliasDepth, allowDerive, true)
          : null;
        if (init && (t.isMemberExpression(init) || t.isOptionalMemberExpression(init))) {
          const resolvedBase = resolveContentKey(init, s, scope, _aliasDepth + 1, allowDerive);
          if (resolvedBase) {
            const base = destructuredKey ? `${resolvedBase}.${destructuredKey}` : resolvedBase;
            const rest = chain.slice(1);
            return rest.length === 0 ? base : `${base}.${renderChain(rest)}`;
          }
        }
      }
    }
    return null;
  }

  // A nonempty fallback can render real items too — only a provably empty one is safe to peel.
  function isProvablyEmptyFallback(node: Expression): boolean {
    return (t.isArrayExpression(node) && node.elements.length === 0) ||
      t.isNullLiteral(node) ||
      t.isIdentifier(node, { name: 'undefined' });
  }

  function stripContentFallback(
    node: Expression,
    s: PluginState,
    scope?: NodePath['scope'] | null,
    _aliasDepth = 0,
    allowDerive: boolean = true,
    requireProvablyEmpty: boolean = false,
  ): Expression {
    let cur: Expression = node;
    while (
      t.isLogicalExpression(cur) &&
      (cur.operator === '??' || cur.operator === '||') &&
      !isContentRooted(cur.right, s, scope, _aliasDepth + 1, allowDerive) &&
      (!requireProvablyEmpty || isProvablyEmptyFallback(cur.right))
    ) {
      cur = cur.left;
    }
    return cur;
  }

  // Doesn't follow the value past this binding — passed into a call, stored on an object, or a destructuring target, is an accepted gap.
  function isMutationUnsafe(binding: Binding): boolean {
    return binding.referencePaths.some((ref: NodePath): boolean => {
      const parent = ref.parentPath;
      if (!parent) return false;
      if (parent.isVariableDeclarator() && parent.node.init === ref.node) return true;
      if (parent.isAssignmentExpression() && parent.node.right === ref.node) return true;
      const isMember = parent.isMemberExpression() || parent.isOptionalMemberExpression();
      if (!isMember || parent.node.object !== ref.node) return false;
      const computed: boolean = parent.node.computed;
      const propertyName: string | null = t.isIdentifier(parent.node.property) ? parent.node.property.name : null;

      // A computed call could be any method name, so treat it as unsafe outright.
      const isPotentialMutatorCall: boolean = computed || (propertyName !== null && MUTATING_ARRAY_METHODS.has(propertyName));
      const call = parent.parentPath;
      if (
        isPotentialMutatorCall &&
        (!!call?.isCallExpression() || !!call?.isOptionalCallExpression()) &&
        call.node.callee === parent.node
      ) {
        return true;
      }

      if (!computed && propertyName !== 'length' && propertyName !== 'id') return false;
      const writer = parent.parentPath;
      if (writer?.isAssignmentExpression() && writer.node.left === parent.node) return true;
      if (writer?.isUpdateExpression() && writer.node.argument === parent.node) return true;
      return !!writer?.isUnaryExpression() && writer.node.operator === 'delete' && writer.node.argument === parent.node;
    });
  }

  function resolveDuplicatedSpreadListBase(
    node: Expression,
    s: PluginState,
    scope?: NodePath['scope'] | null,
  ): { pathBase: string; lengthExpr: Expression; receiverName: string } | null {
    if (!t.isIdentifier(node) || !scope) return null;
    const declarator: types.VariableDeclarator | null = resolveConstantDeclarator(node.name, scope);
    if (!declarator || !t.isIdentifier(declarator.id)) return null;
    const init: Expression | null | undefined = declarator.init as Expression | null | undefined;
    if (!init || !t.isArrayExpression(init) || init.elements.length !== 2) return null;
    const [a, b]: (Expression | SpreadElement | null)[] = init.elements;
    if (!t.isSpreadElement(a) || !t.isSpreadElement(b)) return null;
    if (hashExpression(a.argument) !== hashExpression(b.argument)) return null;
    // An alias's own derived init breaks the modulo the same way a direct one does.
    const allowDeriveThroughAlias: boolean = false;
    const pathBase: string | null = resolveContentKey(
      stripContentFallback(a.argument, s, scope, 0, allowDeriveThroughAlias, true),
      s,
      scope,
      0,
      allowDeriveThroughAlias,
    );
    if (!pathBase) return null;
    // The receiver (not the spread operand) is what the caller can verify isn't shadowed.
    return {
      pathBase,
      lengthExpr: t.binaryExpression(
        '/',
        t.memberExpression(t.cloneNode(node), t.identifier('length')),
        t.numericLiteral(2),
      ),
      receiverName: node.name,
    };
  }

  // Resolve a content key reached indirectly through a call, e.g.
  // `const { display } = useCounter(home.about.stats[0].value)` rendered as
  // `<span>{display}</span>`. Conservative: only a bare Identifier bound to a
  // VariableDeclarator whose init is a CallExpression where exactly ONE argument
  // resolves to a NON-template content key (no `[]`); other args (durations,
  // options, flags) are ignored, and ≥2 content args is ambiguous → skip.
  // Indexed keys (`home.about.stats[0].value`) are allowed. Returns the key or null.
  //
  // This matches by call SHAPE, so it also attributes e.g. `const [v] =
  // useState(home.x)` — intentionally. Whether the value is a genuine
  // pass-through or a transform is decided at edit time by the server guard
  // (it writes only when the stored content still equals the rendered text),
  // NOT here. So a false match is safe: a transforming hook simply gets its
  // edit refused rather than corrupting content.
  function resolveDerivedContentKey(
    expression: Expression,
    path: NodePath<JSXElement>,
    s: PluginState,
  ): string | null {
    if (!t.isIdentifier(expression)) return null;
    const binding = path.scope.getBinding(expression.name);
    if (!binding) return null;
    const declarator: NodePath | null = binding.path.isVariableDeclarator()
      ? binding.path
      : binding.path.findParent((p: NodePath): boolean => p.isVariableDeclarator());
    if (!declarator || !declarator.isVariableDeclarator()) return null;
    const init = declarator.node.init;
    // Accept the OptionalCallExpression form too (`useCounter?.(home.x)`), for
    // consistency with the optional-chaining widening elsewhere in this plugin.
    if (!init || (!t.isCallExpression(init) && !t.isOptionalCallExpression(init))) return null;
    // Exactly ONE argument must resolve to a (non-template) content key; other
    // args (durations, options, flags — e.g. `useCountUp(home.x, 2000, started)`)
    // are ignored. Zero content args = nothing to attribute; two or more =
    // ambiguous which one the rendered value derives from, so skip.
    const contentKeys: string[] = init.arguments
      .filter(
        (a): a is Expression =>
          !t.isSpreadElement(a) && !t.isJSXNamespacedName(a) && !t.isArgumentPlaceholder(a),
      )
      .map((a: Expression): string | null => resolveContentKey(a, s, path.scope))
      .filter((k: string | null): k is string => k !== null && !k.includes('[]'));
    if (contentKeys.length !== 1) return null;
    return contentKeys[0]!;
  }

  function pickSoleExpressionContainer(jsxElement: JSXElement): types.JSXExpressionContainer | null {
    const meaningful = jsxElement.children.filter(isMeaningfulChild);
    if (meaningful.length !== 1) return null;
    const child = meaningful[0];
    if (!t.isJSXExpressionContainer(child)) return null;
    if (t.isJSXEmptyExpression(child.expression)) return null;
    if (t.isJSXElement(child.expression) || t.isJSXFragment(child.expression)) return null;
    return child;
  }

  function isFormattedBoundTextElement(jsxElement: JSXElement): boolean {
    return t.isJSXIdentifier(jsxElement.openingElement.name) &&
      jsxElement.openingElement.name.name === 'FormattedBoundText';
  }

  function hasFormattedBoundTextChild(jsxElement: JSXElement): boolean {
    return jsxElement.children.some((child) => t.isJSXElement(child) && isFormattedBoundTextElement(child));
  }

  function isStaticLiteralExpression(expression: Expression): boolean {
    return t.isStringLiteral(expression) ||
      t.isNumericLiteral(expression) ||
      t.isBooleanLiteral(expression) ||
      t.isNullLiteral(expression) ||
      (t.isTemplateLiteral(expression) && expression.expressions.length === 0);
  }

  // `{children}` / `{props.children}` / `{this.props.children}` render child nodes,
  // not editable text — so they must not taint the element as dynamic.
  function isStructuralPassthroughExpression(expression: Expression): boolean {
    if (t.isIdentifier(expression)) {
      return expression.name === 'children';
    }
    if (t.isMemberExpression(expression) || t.isOptionalMemberExpression(expression)) {
      return !expression.computed && t.isIdentifier(expression.property) && expression.property.name === 'children';
    }
    return false;
  }

  function hasDynamicChildExpression(jsxElement: JSXElement): boolean {
    return jsxElement.children.some(child =>
      t.isJSXExpressionContainer(child) &&
      !t.isJSXEmptyExpression(child.expression) &&
      !t.isStringLiteral(child.expression) &&
      !(t.isTemplateLiteral(child.expression) && child.expression.expressions.length === 0) &&
      !isStructuralPassthroughExpression(child.expression)
    );
  }

  // Inline-formatting tags that may appear as direct children of an editable
  // text element without disqualifying it. Mirrors the client's hasOnlyText
  // allowlist in dev-tools/element-detection.ts.
  const INLINE_FORMAT_TAGS = new Set(['span', 'strong', 'em', 'b', 'i', 'a', 'br']);

  // Resolve the intrinsic tag of an inline-formatting child element, or null if
  // it isn't statically knowable. `<span>` → "span"; a native-tag wrapper like
  // `<motion.span>`/`<motion.strong>` (lowercase member-expression root) → its
  // leaf property ("span"); a real component (`<Highlight>`, `<Foo.Bar>`) → null,
  // because we can't know what it renders.
  function inlineChildTagName(opening: JSXElement['openingElement']): string | null {
    const name = opening.name;
    if (t.isJSXIdentifier(name)) return name.name;
    if (t.isJSXMemberExpression(name)) {
      let root: types.JSXMemberExpression['object'] = name;
      while (t.isJSXMemberExpression(root)) root = root.object;
      const isNativeWrapper: boolean = t.isJSXIdentifier(root) && /^[a-z]/.test(root.name);
      return isNativeWrapper ? name.property.name : null;
    }
    return null;
  }

  // Authoritative editability predicate for the additive data-dev-editable="text"
  // marker. Direct-children-only. A CONSERVATIVE SUBSET of server-acceptance
  // (hasUnsupportedDynamicTextExpression, ast-text-editor.ts): it never marks a
  // node the server would reject, but it may withhold the marker on a node the
  // server WOULD accept — the server ignores element children entirely, whereas
  // this also requires every element child to resolve to an intrinsic inline tag
  // (so an unresolvable component child — unknown render — shuts editing off
  // rather than risk an accept-then-reject). A non-static JSXExpressionContainer
  // child (identifier/member/call/conditional/template-with-substitutions)
  // disqualifies; JSXText, static expression containers (string literal / empty
  // template / comment), and intrinsic inline-format child elements (incl.
  // `motion.*` wrappers, resolved to their leaf tag) are all editable.
  function isStaticallyTextEditable(jsxElement: JSXElement): boolean {
    return jsxElement.children.every((child) => {
      if (t.isJSXText(child)) return true;
      if (t.isJSXExpressionContainer(child)) {
        return t.isJSXEmptyExpression(child.expression) ||
          t.isStringLiteral(child.expression) ||
          (t.isTemplateLiteral(child.expression) && child.expression.expressions.length === 0);
      }
      if (t.isJSXElement(child)) {
        const tag: string | null = inlineChildTagName(child.openingElement);
        return tag !== null && INLINE_FORMAT_TAGS.has(tag);
      }
      // JSXFragment / JSXSpreadChild — not statically editable.
      return false;
    });
  }

  // Folds every child of one editable-looking element into `trace`; false when any child is not provably project copy.
  function collectProjectCopy(jsxElement: JSXElement, scope: NodePath['scope'], filename: string, trace: CopyTrace): boolean {
    const { name, attributes } = jsxElement.openingElement;
    if (!t.isJSXIdentifier(name) || !/^[a-z][a-z0-9]*$/.test(name.name) ||
      attributes.some(attr => t.isJSXSpreadAttribute(attr)) ||
      hasAttr(attributes, 'dangerouslySetInnerHTML') || hasAttr(attributes, 'children') || hasAttr(attributes, 'is')) return false;

    return jsxElement.children.every(child => {
      if (t.isJSXText(child)) {
        if (child.value.trim()) trace.shared = true;
        return true;
      }
      if (t.isJSXElement(child)) {
        const tag = inlineChildTagName(child.openingElement);
        if (tag === 'br') return true;
        return (tag !== null && INLINE_FORMAT_TAGS.has(tag) ||
          ((name.name === 'ul' || name.name === 'ol') && tag === 'li')) && collectProjectCopy(child, scope, filename, trace);
      }
      if (!t.isJSXExpressionContainer(child)) return false;
      return t.isJSXEmptyExpression(child.expression) || traceProjectCopy(child.expression, scope, filename, trace);
    });
  }

  // Replay can capture DOM attributes. Keep the authored IDs in code and expose only session-scoped tokens.
  const recordTables: WeakMap<object, Map<string, string>> = new WeakMap();
  function recordWitness(scope: NodePath['scope'], record: NonNullable<CopyTrace['record']>): Expression {
    const program = scope.getProgramParent();
    let tables = recordTables.get(record.literal);
    if (!tables) recordTables.set(record.literal, (tables = new Map()));
    let table = tables.get(record.list);
    if (!table) {
      table = program.generateUid('airoRecordIds');
      tables.set(record.list, table);
      const entries = record.ids.map(id => {
        const token = createHmac('sha256', RECORD_WITNESS_SALT).update(`${record.list}\0${id}`).digest('hex').slice(0, 16);
        return t.objectProperty(t.stringLiteral(id), t.stringLiteral(token), true);
      });
      program.push({
        id: t.identifier(table),
        kind: 'const',
        init: t.objectExpression([t.objectProperty(t.identifier('__proto__'), t.nullLiteral()), ...entries]),
      });
    }
    return t.memberExpression(t.identifier(table), record.id, true);
  }

  // The `data-dev-project-copy` attributes (see project-copy.ts `copyKind`), or none when the element's text is not provably project copy.
  // A `record` also names its source: the literal list, the field, and an opaque witness of the record's `id` — never an index or the id itself.
  function projectCopyAttributes(jsxElement: JSXElement, scope: NodePath['scope'], filename: string): JSXAttribute[] {
    const trace: CopyTrace = { shared: false, record: null };
    const kind = collectProjectCopy(jsxElement, scope, filename, trace) ? copyKind(trace) : null;
    if (!kind) return [];
    const attrs: JSXAttribute[] = [t.jsxAttribute(t.jsxIdentifier('data-dev-project-copy'), t.stringLiteral(kind))];
    if (trace.record) {
      attrs.push(
        t.jsxAttribute(t.jsxIdentifier('data-dev-record-list'), t.stringLiteral(trace.record.list)),
        t.jsxAttribute(t.jsxIdentifier('data-dev-record-field'), t.stringLiteral(trace.record.field)),
        t.jsxAttribute(t.jsxIdentifier('data-dev-record-id'), t.jsxExpressionContainer(recordWitness(scope, trace.record))),
      );
    }
    return attrs;
  }

  // Shared `CallExpression` / `OptionalCallExpression` enter handler — see the
  // visitor registration below for why both node types share this logic.
  function handleCallExpressionEnter(path: NodePath<AnyCallExpression>, state: PluginState): void {
    if (isAnyMapCall(path.node)) {
      state.genericMapFrames.add(path.node);
      state.genericMapDepth += 1;
      // Tag every map boundary, including unattributable/destructured nested maps.
      // Consumers must never borrow an outer collection's identity across this boundary.
      if (process.env.NODE_ENV !== 'production') {
        const cb: AnyCallExpression['arguments'][number] | undefined = path.node.arguments[0];
        if (t.isArrowFunctionExpression(cb) || t.isFunctionExpression(cb)) {
          const directRoots: types.JSXElement[] = collectCallbackRootElements(cb);
          const roots: types.JSXElement[] = collectCallbackRootElements(cb, true);
          const second: types.FunctionParameter | undefined = cb.params[1];
          const indexName: string | null = t.isIdentifier(second)
            ? second.name
            : second === undefined && cb.params.length === 1 && !t.isRestElement(cb.params[0])
              ? (path.get('arguments.0') as NodePath).scope.generateUid('airoIdx')
              : null;
          if (indexName && !second && directRoots.length > 0) cb.params.push(t.identifier(indexName));
          const callee: types.MemberExpression | types.OptionalMemberExpression = path.node.callee as types.MemberExpression | types.OptionalMemberExpression;
          for (const root of roots) {
            const attrs: types.JSXOpeningElement['attributes'] = root.openingElement.attributes;
            if (hasAttr(attrs, 'data-dev-map')) continue;
            attrs.push(t.jsxAttribute(t.jsxIdentifier('data-dev-map'), t.stringLiteral('true')));
            if (!directRoots.includes(root)) {
              attrs.push(t.jsxAttribute(t.jsxIdentifier('data-dev-map-fragment'), t.stringLiteral('true')));
              continue;
            }
            if (indexName) attrs.push(t.jsxAttribute(t.jsxIdentifier('data-dev-map-index'), t.jsxExpressionContainer(t.identifier(indexName))));
            if (t.isIdentifier(callee.object)) attrs.push(t.jsxAttribute(t.jsxIdentifier('data-dev-map-array'), t.stringLiteral(callee.object.name)));
          }
        }
      }
    }

    const frame = analyzeMapCall(path, state);
    if (frame) {
      if (isDevBuild()) {
        const cbPath: NodePath = path.get('arguments.0') as NodePath;
        const ancestorItemNames: Set<string> = new Set();
        for (const parent of state.mapStack) {
          if (!parent.item) continue;
          t.traverseFast(parent.item, (node: types.Node): void => {
            if (t.isIdentifier(node)) ancestorItemNames.add(node.name);
          });
        }
        for (const name of ancestorItemNames) {
          if (!cbPath.scope.getOwnBinding(name)) continue;
          const uniqueName: string = cbPath.scope.generateUid(name);
          cbPath.scope.rename(name, uniqueName);
          const binding: { local: Identifier; path: (string | number)[] } | undefined = frame.bindings.get(name);
          const renamed: Identifier | undefined = cbPath.scope.getOwnBinding(uniqueName)?.identifier;
          frame.bindings.delete(name);
          if (binding && renamed) frame.bindings.set(uniqueName, { ...binding, local: renamed });
          if (frame.paramName === name) {
            frame.paramName = uniqueName;
            frame.item = t.identifier(uniqueName);
          }
        }
      }
      state.mapFrames.set(path.node, frame);
      state.mapStack.push(frame);
      // Inject per-item list instrumentation onto the callback's root JSX element(s).
      // Must happen in enter (before child JSX visitors run) so the attrs are present
      // when the JSX visitor checks for existing content-list attributes.
      injectListAttrs(path, frame);
    } else if (isDevBuild() && isAnyMapCall(path.node)) {
      const callee = path.node.callee as types.MemberExpression | types.OptionalMemberExpression;
      if (t.isIdentifier(callee.object)) {
        const ident: types.Identifier = callee.object;
        const binding = path.scope.getBinding(ident.name);
        const init = binding?.path.isVariableDeclarator() ? binding.path.node.init : null;
        const isLocalObjectArray: boolean =
          !!init && t.isArrayExpression(init) &&
          init.elements.length > 0 &&
          init.elements.every((e) => t.isObjectExpression(e));
        if (isLocalObjectArray) {
          const cb = path.node.arguments[0];
          if (t.isArrowFunctionExpression(cb) || t.isFunctionExpression(cb)) {
            const pageRel: string = normalizeFileName(state.filename ?? state.file.opts.filename ?? '');
            const locId: string | null = arrayDeclaratorLocId(binding?.path.node.loc);
            for (const root of collectCallbackRootElements(cb)) {
              const attrs = root.openingElement.attributes;
              if (hasAttr(attrs, 'data-dev-conformable-array')) continue;
              attrs.push(
                t.jsxAttribute(t.jsxIdentifier('data-dev-conformable-array'), t.stringLiteral(ident.name)),
                t.jsxAttribute(t.jsxIdentifier('data-dev-conformable-page'), t.stringLiteral(pageRel)),
              );
              if (locId) attrs.push(t.jsxAttribute(t.jsxIdentifier('data-dev-conformable-id'), t.stringLiteral(locId)));
            }
          }
        }
      }
    }
  }

  function handleCallExpressionExit(path: NodePath<AnyCallExpression>, state: PluginState): void {
    if (state.genericMapFrames.has(path.node)) {
      state.genericMapDepth -= 1;
    }

    if (state.mapFrames.has(path.node)) {
      state.mapStack.pop();
    }
  }

  function rewritePublishedLink(
    path: NodePath<JSXAttribute | ObjectProperty>,
    state: PluginState,
  ): void {
    if (process.env.NODE_ENV !== 'production') return;

    const fileName: string = state.filename || state.file.opts.filename || 'unknown';
    if (!isLinkBearingFile(fileName)) return;

    const appRoot: string | null = appRootFor(fileName);
    if (appRoot === null) return;

    const registry: PublishedRouteRegistry | null = loadPublishedRouteRegistry(appRoot);
    if (registry === null) return;

    rewriteLinkLiterals(path, registry.routePaths, registry.basename);
  }

  return {
    name: 'jsx-source-mapper',
    visitor: {
      Program: {
        enter(_path: NodePath<Program>, state: PluginState) {
          state.contentBindings = new Map();
          state.commerceComponentLocals = new Set();
          state.commerceComponentNamespaces = new Set();
          state.hasCommerceDataUsage = false;
          state.mapStack = [];
          state.mapFrames = new WeakMap();
          state.genericMapDepth = 0;
          state.genericMapFrames = new WeakSet();
          state.ancestorStack = [];
          state.fragmentChildCounts = new WeakMap();
          state.programPath = _path;
          state.formatBoundTextRuntimeAvailable = isFormatBoundTextRuntimeAvailable(
            state.filename || state.file.opts.filename || undefined,
            {
              enabled: state.opts?.formatBoundTextRuntime,
              rootDir: state.opts?.formatBoundTextRoot,
            },
          );
        },
      },

      ImportDeclaration(path: NodePath<ImportDeclaration>, state: PluginState) {
        if (path.node.source.value === CONTENT_MODULE) {
          for (const spec of path.node.specifiers) {
            if (t.isImportSpecifier(spec) && t.isIdentifier(spec.local)) {
              const importedName: string = t.isIdentifier(spec.imported)
                ? spec.imported.name
                : spec.imported.value;
              state.contentBindings.set(spec.local.name, { canonicalRoot: importedName, local: spec.local });
            } else if (t.isImportNamespaceSpecifier(spec) && t.isIdentifier(spec.local)) {
              state.contentBindings.set(spec.local.name, { canonicalRoot: null, local: spec.local });
            }
          }
          return;
        }

        if (typeof path.node.source.value === 'string' && isCommerceHelperModule(path.node.source.value)) {
          state.hasCommerceDataUsage = true;
        }

        if (path.node.source.value === COMMERCE_MODULE) {
          for (const spec of path.node.specifiers) {
            if (
              t.isImportSpecifier(spec) &&
              t.isIdentifier(spec.imported) &&
              COMMERCE_COMPONENTS.has(spec.imported.name) &&
              t.isIdentifier(spec.local)
            ) {
              state.commerceComponentLocals.add(spec.local.name);
            } else if (t.isImportNamespaceSpecifier(spec) && t.isIdentifier(spec.local)) {
              state.commerceComponentNamespaces.add(spec.local.name);
            }
          }
        }
      },

      // A `.map()`/`.filter()` call in a chain that contains `?.` upstream is parsed
      // as an OptionalCallExpression even where the call itself carries no `?.` —
      // optional chaining propagates to the rest of the chain (see AnyCallExpression).
      // Both node types run through the same enter/exit logic below.
      CallExpression: { enter: handleCallExpressionEnter, exit: handleCallExpressionExit },
      OptionalCallExpression: { enter: handleCallExpressionEnter, exit: handleCallExpressionExit },

      JSXAttribute: rewritePublishedLink,
      ObjectProperty: rewritePublishedLink,

      JSXElement: {
        enter(path: NodePath<JSXElement>, state: PluginState) {
          const openingElement = path.node.openingElement;
          const rawTagName = getJsxTagName(openingElement);
          const textTagName = getIntrinsicTextTagName(openingElement, t);

          if (
            isDevBuild() &&
            isCommerceComponentTagName(rawTagName, state) &&
            !hasAttr(openingElement.attributes, 'data-dev-source-origin')
          ) {
            path.replaceWith(buildCommerceWrapper(path, rawTagName));
            path.skip();
            return;
          }

          if (
            isDevBuild() &&
            state.hasCommerceDataUsage &&
            isNativeTagParent(openingElement) &&
            !hasAttr(openingElement.attributes, 'data-dev-source-origin') &&
            jsxElementOwnReferencesCommerceData(path.node)
          ) {
            openingElement.attributes.push(
              t.jsxAttribute(t.jsxIdentifier('data-dev-source-origin'), t.stringLiteral('commerce')),
            );
          }

          // Track this element in the ancestor stack for structural ID computation
          const parentFrame = state.ancestorStack[state.ancestorStack.length - 1];
          let siblingIndex = 0;
          if (parentFrame) {
            siblingIndex = parentFrame.sameTagChildCount.get(rawTagName) || 0;
            parentFrame.sameTagChildCount.set(rawTagName, siblingIndex + 1);
          } else if (t.isJSXFragment(path.parent)) {
            const fragmentCounts: Map<string, number> = state.fragmentChildCounts.get(path.parent) ?? new Map<string, number>();
            state.fragmentChildCounts.set(path.parent, fragmentCounts);
            siblingIndex = fragmentCounts.get(rawTagName) || 0;
            fragmentCounts.set(rawTagName, siblingIndex + 1);
          }

          // Push frame for this element's children
          state.ancestorStack.push({ tagName: rawTagName, ownIndex: siblingIndex, sameTagChildCount: new Map() });

          // Get source information
          const fileName = state.filename || state.file.opts.filename || 'unknown';
          const normalizedFileName = normalizeFileName(fileName);

          // Default excluded paths (component libraries)
          const defaultExcludePaths = [
            'components/ui/',
            '/components/ui/',
            'src/components/ui/',
            '/src/components/ui/',
            'src/components/FormattedBoundText.tsx',
            '/src/components/FormattedBoundText.tsx',
          ];

          const excludePaths = state.opts?.excludePaths || defaultExcludePaths;
          const fileNameForExclusion = fileName.replace(/\\/g, '/');

          // Skip if file is in excluded paths (component libraries)
          if (excludePaths.some(excludePath => fileNameForExclusion.includes(excludePath))) {
            return;
          }

          if (isFormattedBoundTextElement(path.node)) {
            return;
          }

          // Pre-pass: when the element has mixed children AND one or more of
          // them is a content-rooted expression (e.g., `<span>{home.a} · {home.b}</span>`),
          // wrap each content expression in a single-child <span data-dev-content-key="...">.
          if (isDevBuild() && isNativeTagParent(openingElement)) {
            const meaningfulCount = path.node.children.filter(isMeaningfulChild).length;
            if (meaningfulCount >= 2) {
              for (let i = 0; i < path.node.children.length; i++) {
                const child = path.node.children[i];
                if (!child || !t.isJSXExpressionContainer(child)) continue;
                if (t.isJSXEmptyExpression(child.expression)) continue;
                const childKey = resolveContentKey(child.expression as Expression, state, path.scope);
                if (!childKey) continue;
                const wrapAttr = childKey.includes('[]')
                  ? 'data-dev-content-key-template'
                  : 'data-dev-content-key';
                const opening = t.jsxOpeningElement(
                  t.jsxIdentifier('span'),
                  [t.jsxAttribute(t.jsxIdentifier(wrapAttr), t.stringLiteral(childKey))],
                  false,
                );
                opening.loc = child.loc;
                const wrapper = t.jsxElement(
                  opening,
                  t.jsxClosingElement(t.jsxIdentifier('span')),
                  [child],
                  false,
                );
                wrapper.loc = child.loc;
                path.node.children[i] = wrapper;
              }
            }
          }

          // Content key attribution
          const backgroundExpression: Expression | null = isDevBuild() && isNativeTagParent(openingElement)
            ? backgroundImageExpression(openingElement) : null;
          const backgroundKey: string | null = backgroundExpression
            ? resolveContentKey(backgroundExpression, state, path.scope, 0, false) : null;
          if (backgroundKey && backgroundExpression && !hasAttr(openingElement.attributes, 'data-dev-background-image-key')) {
            openingElement.attributes.push(
              t.jsxAttribute(t.jsxIdentifier('data-dev-background-image-key'), t.stringLiteral(backgroundKey)),
              t.jsxAttribute(t.jsxIdentifier('data-dev-background-image-value'), t.jsxExpressionContainer(t.cloneNode(backgroundExpression))),
            );
          }
          const expressionContainer = pickSoleExpressionContainer(path.node);
          const expression = expressionContainer?.expression as Expression | undefined;
          const imageExpression: Expression | null = rawTagName === 'img'
            ? effectiveImageSourceExpression(openingElement) : null;
          const contentKey: string | null = imageExpression
            ? resolveContentKey(imageExpression, state, path.scope, 0, false)
            : expression ? resolveContentKey(expression, state, path.scope) : null;
          const derivedContentKey =
            isDevBuild() && !contentKey && expression
              ? resolveDerivedContentKey(expression, path, state)
              : null;
          const hasDynamic = hasDynamicChildExpression(path.node);
          const copyMarkers: JSXAttribute[] = isDevBuild() ? projectCopyAttributes(path.node, path.scope, fileName) : [];
          // A record has one editing surface: its outermost marked element. A formatting child repeating the witness would make the runtime see two matches. Only a record marker pays for the ancestor search.
          const isRecordMarker = (attrs: JSXElement['openingElement']['attributes']): boolean => hasAttr(attrs, 'data-dev-record-id');
          const projectCopy: JSXAttribute[] = isRecordMarker(copyMarkers) &&
            path.findParent((p) => p.isJSXElement() && isRecordMarker(p.node.openingElement.attributes)) !== null ? [] : copyMarkers;
          const lineNumber = openingElement.loc ? openingElement.loc.start.line : 0;

          // Compute structural ID from ancestor chain
          const ancestorChain = state.ancestorStack.slice(0, -1).map(f => `${f.tagName}#${f.ownIndex}`).join('>');
          const structuralKey = `${normalizedFileName}:${ancestorChain}${ancestorChain ? '>' : ''}${rawTagName}#${siblingIndex}`;
          const devId = hashStructuralKey(structuralKey);
          const sourceKind = contentKey
            ? contentKey.includes('[]') ? 'content-key-template' : 'content-key'
            : 'bound-expression';
          // A `.map()` renders a list, not one bound-text node, even behind a `&&`/ternary guard.
          const isListRenderExpression: boolean = !!expression && containsListRender(expression);
          const candidate: BoundTextCandidate | null =
            textTagName &&
            expression &&
            !isStaticLiteralExpression(expression) &&
            !derivedContentKey &&
            !isListRenderExpression &&
            state.formatBoundTextRuntimeAvailable &&
            state.genericMapDepth === 0
              ? {
                  devId,
                  file: normalizedFileName,
                  tagName: textTagName,
                  sourceKind,
                  contentKey: sourceKind === 'content-key' ? contentKey : null,
                  contentKeyTemplate: sourceKind === 'content-key-template' ? contentKey : null,
                  expressionHash: sourceKind === 'bound-expression' ? hashExpression(expression) : null,
                }
              : null;

          if (candidate && expressionContainer && !hasFormattedBoundTextChild(path.node)) {
            const wrapper = t.jsxElement(
              t.jsxOpeningElement(t.jsxIdentifier('FormattedBoundText'), [
                t.jsxAttribute(t.jsxIdentifier('devId'), t.stringLiteral(candidate.devId)),
                t.jsxAttribute(t.jsxIdentifier('guard'), buildGuardExpression(candidate, t)),
              ], false),
              t.jsxClosingElement(t.jsxIdentifier('FormattedBoundText')),
              [t.jsxExpressionContainer(expression as Expression)],
              false,
            );
            path.node.children = path.node.children.map((child) => child === expressionContainer ? wrapper : child);
            if (state.programPath) ensureFormattedBoundTextImport(state.programPath, t);
          }

          if (contentKey && textTagName) {
            ensurePreLineStyle(openingElement);
          }

          if (!isDevBuild()) return;

          if (projectCopy.length > 0 && !hasAttr(openingElement.attributes, 'data-dev-project-copy')) {
            openingElement.attributes.push(...projectCopy);
          }

          if (contentKey) {
            const isTemplate: boolean = contentKey.includes('[]');
            const attrName: string = isTemplate
              ? 'data-dev-content-key-template'
              : 'data-dev-content-key';
            if (!hasAttr(openingElement.attributes, attrName)) {
              openingElement.attributes.push(
                t.jsxAttribute(t.jsxIdentifier(attrName), t.stringLiteral(contentKey)),
              );
            }
            if (
              isTemplate &&
              !hasAttr(openingElement.attributes, 'data-dev-content-key') &&
              !hasAttr(openingElement.attributes, 'data-dev-content-readonly')
            ) {
              const concrete: ReturnType<typeof buildConcreteContentKey> = buildConcreteContentKey(
                contentKey,
                state.mapStack,
                path.scope,
              );
              openingElement.attributes.push(
                t.jsxAttribute(
                  t.jsxIdentifier('data-dev-content-key'),
                  t.jsxExpressionContainer(concrete.key),
                ),
                t.jsxAttribute(
                  t.jsxIdentifier('data-dev-content-readonly'),
                  t.jsxExpressionContainer(concrete.readonly),
                ),
                t.jsxAttribute(
                  t.jsxIdentifier('data-dev-item-id-invalid'),
                  t.jsxExpressionContainer(concrete.itemIdInvalid),
                ),
              );
            }
          } else if (derivedContentKey) {
            if (!hasAttr(openingElement.attributes, 'data-dev-content-key')) {
              openingElement.attributes.push(
                t.jsxAttribute(t.jsxIdentifier('data-dev-content-key'), t.stringLiteral(derivedContentKey)),
                t.jsxAttribute(t.jsxIdentifier('data-dev-content-derived'), t.stringLiteral('true')),
              );
            }
          } else {
            if (hasDynamic && !hasAttr(openingElement.attributes, 'data-dev-dynamic')) {
              openingElement.attributes.push(
                t.jsxAttribute(
                  t.jsxIdentifier('data-dev-dynamic'),
                  t.stringLiteral('true')
                )
              );
            } else if (
              textTagName &&
              !hasDynamic &&
              state.genericMapDepth === 0 &&
              isStaticallyTextEditable(path.node) &&
              !hasAttr(openingElement.attributes, 'data-dev-editable')
            ) {
              // Authoritative per-node signal: this intrinsic text element is
              // statically editable by the same rule the server uses to accept a
              // save. Purely additive — never emitted for content-keyed or
              // dynamic nodes. The client trusts this only to shut OFF editing.
              openingElement.attributes.push(
                t.jsxAttribute(
                  t.jsxIdentifier('data-dev-editable'),
                  t.stringLiteral('text')
                )
              );
            }
          }

          if (candidate) {
            openingElement.attributes.push(
              t.jsxAttribute(t.jsxIdentifier('data-dev-bound-text'), t.stringLiteral('true')),
              t.jsxAttribute(t.jsxIdentifier('data-dev-bound-source-kind'), t.stringLiteral(candidate.sourceKind)),
            );
            if (candidate.expressionHash) {
              openingElement.attributes.push(
                t.jsxAttribute(t.jsxIdentifier('data-dev-bound-expression-hash'), t.stringLiteral(candidate.expressionHash)),
              );
            }
          }

          // Skip if already attributed
          if (hasAttr(openingElement.attributes, 'data-dev-file')) {
            return;
          }

          // Add source attributes
          openingElement.attributes.push(
            t.jsxAttribute(
              t.jsxIdentifier('data-dev-file'),
              t.stringLiteral(fileName)
            ),
            t.jsxAttribute(
              t.jsxIdentifier('data-dev-line'),
              t.jsxExpressionContainer(t.numericLiteral(lineNumber))
            ),
            t.jsxAttribute(
              t.jsxIdentifier('data-dev-id'),
              t.stringLiteral(devId)
            )
          );
        },

        exit(_path: NodePath<JSXElement>, state: PluginState) {
          state.ancestorStack.pop();
        },
      },
    }
  };
}
