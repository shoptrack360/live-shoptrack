/**
 * GET /api/tenant/features
 * Returns feature flags for the authenticated tenant.
 * Used by the frontend to conditionally render AI-gated UI.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenantId: number = (req as Request & { tenantId?: number }).tenantId ?? 1;

    // Use a COALESCE so the query still works if ai_enabled column doesn't exist yet
    // (migration may not have run on first boot). We catch and default to false.
    let aiEnabled = false;
    try {
      const result = await db.execute(sql.raw(
        `SELECT ai_enabled FROM tenants WHERE id = ${tenantId} LIMIT 1`
      )) as unknown;
      const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
        ? result[0] as unknown[]
        : Array.isArray(result) ? result : [];
      const row = rows[0] as Record<string, unknown> | undefined;
      aiEnabled = row ? Number(row.ai_enabled ?? 0) === 1 : false;
    } catch {
      // Column not yet migrated — default to false (AI disabled)
      aiEnabled = false;
    }

    res.json({ aiEnabled });
  } catch (err) {
    res.status(500).json({ error: 'FEATURES_ERROR', message: String(err) });
  }
}
