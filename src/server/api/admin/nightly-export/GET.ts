/**
 * GET /api/admin/nightly-export/status
 * Returns the nightly export status for the current tenant:
 * last export date, manifest summary, available archive dates, and next scheduled run.
 * Requires active admin session (enforced by frontend PinGate).
 */

import type { Request, Response } from 'express';
import { getTenant } from '../../../middleware/tenant.js';
import { getExportStatus } from './exporter.js';
import { getNextRunTime } from './scheduler.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const tenant = getTenant(res);
    const status = await getExportStatus(tenant.id);
    const nextRun = getNextRunTime();

    res.json({
      ...status,
      nextScheduledRun: nextRun.toISOString(),
      retentionDays: 90,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to read export status', message: String(err) });
  }
}
