/**
 * Walks a runtime route-object tree and extracts registered paths.
 *
 * Reads only own `path` and `children` at each route-object level so nested
 * metadata (handle, element.props) cannot produce false-positive routes.
 *
 * Returns string[] when the tree is fully resolved, or null when the tree
 * is malformed or contains a cycle.
 */
export function walkRouteObjects(routes: unknown): string[] | null {
  if (!Array.isArray(routes)) return null;

  const visited: Set<unknown> = new Set();
  const paths: string[] = [];

  const valid: boolean = walkLevel(routes, '', visited, paths);
  return valid ? paths : null;
}

function walkLevel(
  items: unknown[],
  parentPath: string,
  visited: Set<unknown>,
  paths: string[],
): boolean {
  for (const item of items) {
    if (visited.has(item)) return false;
    if (!isRouteObject(item)) return false;
    visited.add(item);

    const record: Record<string, unknown> = item as Record<string, unknown>;
    const pathValue: unknown = record.path;
    const childrenValue: unknown = record.children;

    if (pathValue !== undefined) {
      if (typeof pathValue !== 'string') return false;

      const resolved: string = resolvePath(parentPath, pathValue);

      if (!isBareCatchAll(pathValue)) {
        paths.push(resolved);
      }

      if (childrenValue !== undefined) {
        if (!Array.isArray(childrenValue)) return false;
        if (!walkLevel(childrenValue, childRouteParentPath(resolved), visited, paths)) return false;
      }
    } else if (childrenValue !== undefined) {
      if (!Array.isArray(childrenValue)) return false;
      if (!walkLevel(childrenValue, parentPath, visited, paths)) return false;
    }
  }
  return true;
}

function isRouteObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolvePath(parent: string, child: string): string {
  if (child.startsWith('/')) return child;
  if (parent === '' || parent === '/') return `/${child}`;
  return `${parent}/${child}`;
}

function childRouteParentPath(path: string): string {
  return path.endsWith('/*') ? path.slice(0, -2) || '/' : path;
}

function isBareCatchAll(path: string): boolean {
  return path === '*' || path === '/*';
}
