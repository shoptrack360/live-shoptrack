const RAW_MODULE_PREFIX_RE: RegExp = /^\s*export default\s*"/;
const RAW_MODULE_STRING_RE: RegExp = /^\s*export default\s*("(?:[^"\\]|\\[\s\S])*")/;

/**
 * Vite's `?raw` loader serves `export default <JSON string>`, not file text, so
 * the escaped quotes would defeat a `path:` literal regex. Returns the source
 * unchanged when it is already plain text, and `null` when the wrapper is
 * present but unparseable (unknown, never "no routes").
 */
export function unwrapRawModule(source: string): string | null {
  if (!RAW_MODULE_PREFIX_RE.test(source)) return source;
  const match: RegExpExecArray | null = RAW_MODULE_STRING_RE.exec(source);
  if (!match) return null;
  try {
    const parsed: unknown = JSON.parse(match[1] ?? '');
    return typeof parsed === 'string' ? parsed : null;
  } catch {
    return null;
  }
}
