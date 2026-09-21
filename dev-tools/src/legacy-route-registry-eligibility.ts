type EligibilityResolver = () => boolean;

const FAIL_CLOSED: EligibilityResolver = (): boolean => false;

let resolveEligibility: EligibilityResolver = FAIL_CLOSED;

/** Installs the mounted-router-owned compatibility check. */
export function installLegacyRouteRegistryEligibilityResolver(
  resolver: EligibilityResolver,
): void {
  resolveEligibility = resolver;
}

/** Whether routes.tsx may safely stand in for the mounted router right now. */
export function canUseLegacyRouteRegistry(): boolean {
  return resolveEligibility();
}
