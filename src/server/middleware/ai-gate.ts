/**
 * ai-gate.ts
 * Express middleware that blocks /api/ai/* requests for tenants
 * where ai_enabled = 0. Apply before any AI route handlers.
 */
import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.js';
import { sql } from 'drizzle-orm';

export async function requireAiEnabled(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const tenantId: number = (req as Request & { tenantId?: number }).tenantId ?? 1;

    const result = await db.execute(sql.raw(
      `SELECT ai_enabled FROM tenants WHERE id = ${tenantId} LIMIT 1`
    )) as unknown;
    const rows: unknown[] = (Array.isArray(result) && Array.isArray(result[0]))
      ? result[0] as unknown[]
      : Array.isArray(result) ? result : [];

    const row = rows[0] as Record<string, unknown> | undefined;
    const aiEnabled = row ? Number(row.ai_enabled ?? 0) === 1 : false;

    if (!aiEnabled) {
      res.status(403).json({
        error: 'AI_NOT_ENABLED',
        message: 'AI features are not enabled for this tenant.',
      });
      return;
    }
    next();
  } catch (err) {
    res.status(500).json({ error: 'AI_GATE_ERROR', message: String(err) });
  }
}
