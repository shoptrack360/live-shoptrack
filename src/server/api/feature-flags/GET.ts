/**
 * GET /api/feature-flags
 * Returns boolean feature flags for the frontend.
 * No auth required — flags are not sensitive.
 */
import type { Request, Response } from 'express';
import { isWoTemplateEnabled } from '../../lib/featureFlags.js';

export default function handler(_req: Request, res: Response) {
  res.json({
    woTemplateEnabled: isWoTemplateEnabled(),
  });
}
