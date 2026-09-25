/**
 * featureFlags.ts
 *
 * Central feature-flag resolver. Flags are evaluated per-tenant based on
 * the tenant's plan tier. All values default to TRUE when the secret is
 * absent or unrecognised (fail-open keeps the portal alive).
 *
 * Plan tiers (ascending capability):
 *   starter      — single-tenant, core modules only
 *   professional — full module suite + reports + BigQuery sync (current Live-ShopTrack plan)
 *   enterprise   — everything + multi-tenant management + custom domains + advanced compliance
 */
import { getSecret } from '#airo/secrets';

// ── Utility ───────────────────────────────────────────────────────────────────

function parseBool(raw: string | object | null | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw === null) return defaultValue;
  const s = String(raw).trim();
  if (s === '') return defaultValue;
  return s.toLowerCase() !== 'false';
}

// ── Secret-gated flags (override any plan logic) ──────────────────────────────

/** WO Planner module — can be disabled via WO_TEMPLATE_ENABLED=false secret */
export function isWoTemplateEnabled(): boolean {
  return parseBool(getSecret('WO_TEMPLATE_ENABLED'), true);
}

// ── Plan-based flags ──────────────────────────────────────────────────────────

export interface PlanFlags {
  /** Core shop-floor modules (Timesheet, WO Tracker, QA, NCR, Receiving) */
  coreModulesEnabled: boolean;
  /** WO Planner 7-step workflow */
  woTemplateEnabled: boolean;
  /** Reports panel + compliance emails */
  reportsEnabled: boolean;
  /** BigQuery sync + Looker Studio dashboards */
  bigQueryEnabled: boolean;
  /** Tooling Cert Tracker */
  toolingCertEnabled: boolean;
  /** Employee Training Tracker */
  employeeTrainingEnabled: boolean;
  /** Planning Dashboard */
  planningEnabled: boolean;
  /** Multi-tenant management (tenant-admin portal, onboarding wizard) */
  multiTenantEnabled: boolean;
  /** Custom domain routing via tenant_domains table */
  customDomainEnabled: boolean;
  /** Advanced compliance: cross-tenant audit, extended retention */
  advancedComplianceEnabled: boolean;
  /** API data export endpoints (Datastream / BigQuery push) */
  dataExportEnabled: boolean;
}

const PLAN_FLAGS: Record<string, PlanFlags> = {
  starter: {
    coreModulesEnabled:        true,
    woTemplateEnabled:         false,
    reportsEnabled:            false,
    bigQueryEnabled:           false,
    toolingCertEnabled:        false,
    employeeTrainingEnabled:   false,
    planningEnabled:           false,
    multiTenantEnabled:        false,
    customDomainEnabled:       false,
    advancedComplianceEnabled: false,
    dataExportEnabled:         false,
  },
  professional: {
    coreModulesEnabled:        true,
    woTemplateEnabled:         true,
    reportsEnabled:            true,
    bigQueryEnabled:           true,
    toolingCertEnabled:        true,
    employeeTrainingEnabled:   true,
    planningEnabled:           true,
    multiTenantEnabled:        false,
    customDomainEnabled:       false,
    advancedComplianceEnabled: false,
    dataExportEnabled:         true,
  },
  enterprise: {
    coreModulesEnabled:        true,
    woTemplateEnabled:         true,
    reportsEnabled:            true,
    bigQueryEnabled:           true,
    toolingCertEnabled:        true,
    employeeTrainingEnabled:   true,
    planningEnabled:           true,
    multiTenantEnabled:        true,
    customDomainEnabled:       true,
    advancedComplianceEnabled: true,
    dataExportEnabled:         true,
  },
};

/**
 * Returns the full flag set for a given plan.
 * Unknown plans fall back to 'starter' (most restrictive).
 */
export function getFlagsForPlan(plan: string): PlanFlags {
  const flags = PLAN_FLAGS[plan.toLowerCase()] ?? PLAN_FLAGS.starter;
  // Apply secret-level overrides on top of plan flags
  return {
    ...flags,
    woTemplateEnabled: flags.woTemplateEnabled && isWoTemplateEnabled(),
  };
}
