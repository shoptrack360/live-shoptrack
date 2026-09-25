/**
 * GET /api/feature-flags
 * Returns boolean feature flags for the current tenant's plan.
 * No auth required — flags are not sensitive.
 */
import type { Request, Response } from 'express';
import { getFlagsForPlan } from '../../lib/featureFlags.js';
import { getTenant } from '../../middleware/tenant.js';

export default function handler(req: Request, res: Response) {
  let plan = 'professional'; // safe default
  try {
    plan = getTenant(res).plan ?? 'professional';
  } catch {
    // tenantMiddleware not applied on this path — use default
  }

  const flags = getFlagsForPlan(plan);
  res.json(flags);
}
