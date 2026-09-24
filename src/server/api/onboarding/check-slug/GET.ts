/**
 * GET /api/onboarding/check-slug
 * Query: ?slug=acme-aviation
 * Returns { available: boolean }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const raw = String(req.query.slug ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!raw || raw.length < 2) {
      return res.json({ available: false, reason: 'too_short' });
    }
    const rows = extractRows(await db.execute(sql.raw(
      `SELECT id FROM tenants WHERE slug = '${raw.replace(/'/g, "''")}' LIMIT 1`
    )));
    res.json({ available: rows.length === 0, slug: raw });
  } catch (err) {
    res.status(500).json({ error: 'CHECK_SLUG_ERROR', message: String(err) });
  }
}
