// Sole caller of the cache-keyed dynamic import of src/routes.tsx. Isolated so
// runtime-route-registry.ts's memoization logic is unit-testable without a
// live Vite dev server, which is what actually resolves this URL.
export async function importRoutesModule(key: string): Promise<Record<string, unknown>> {
  return (await import(/* @vite-ignore */ `/src/routes.tsx?t=${key}`)) as Record<string, unknown>;
}
