/**
 * POST /api/admin/nightly-export/verify
 *
 * Owner-only one-shot verification of the nightly compliance export path.
 * Runs the full runNightlyExport() function (same code as the midnight scheduler)
 * and returns per-tenant outcome: recipient count, attachment count, and whether
 * the gateway accepted the send.
 *
 * Sends to the configured recipients only — no overrides.
 */

import type { Request, Response } from 'express';
import { validatePortalTokenAsync } from '../../../../lib/portal-sessions.js';
import { runNightlyExport } from '../exporter.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || session.role.toLowerCase() !== 'owner') {
      res.status(403).json({ error: 'Owner access required.' });
      return;
    }

    const results = await runNightlyExport();

    res.json({
      ok: true,
      tenants: results.map((r) => ({
        tenantId: r.tenantId,
        tenantName: r.tenantName,
        dateLabel: r.dateLabel,
        recipientCount: r.recipientCount,
        attachmentCount: r.attachmentCount,
        emailAccepted: r.emailAccepted,
        skippedEmail: r.skippedEmail,
        skipReason: r.skipReason ?? null,
        tableCount: r.tables.length,
        totalRows: r.totalRows,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: 'Verification failed', message: String(err) });
  }
}
