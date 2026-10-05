const COMMERCE_SOURCE_SELECTOR: string =
  '[data-dev-source-origin="commerce"], .commerce-storefront [role="dialog"]';

export function findCommerceManagedContentRoot(element: HTMLElement | null): HTMLElement | null {
  return element?.closest<HTMLElement>(COMMERCE_SOURCE_SELECTOR) ?? null;
}

export function isCommerceManagedContent(element: HTMLElement | null): boolean {
  return findCommerceManagedContentRoot(element) !== null;
}
