/**
 * GET /api/receiving/log
 * List receiving inspection records with optional filters.
 * Query params: po, kit, part, result (APPROVED|REJECTED|QUARANTINE), from (ISO date), to (ISO date), limit (default 200)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { receivingLog } from '../../../db/schema.js';
import { eq, and, gte, lte, like, desc } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { po, kit, part, result, from, to, limit: limitStr } = req.query as Record<string, string>;
    const limit = Math.min(Number(limitStr) || 200, 500);

    const conditions: SQL[] = [];
    if (po) conditions.push(like(receivingLog.poNumber, `%${po.trim()}%`));
    if (kit) conditions.push(like(receivingLog.kitNumber, `%${kit.trim()}%`));
    if (part) conditions.push(like(receivingLog.partNumber, `%${part.trim()}%`));
    if (result && ['APPROVED', 'REJECTED', 'QUARANTINE', 'PASS', 'FAIL', 'HOLD'].includes(result)) {
      conditions.push(eq(receivingLog.result, result));
    }
    if (from) conditions.push(gte(receivingLog.createdAt, new Date(from)) as SQL);
    if (to) conditions.push(lte(receivingLog.createdAt, new Date(to)) as SQL);

    let query = db
      .select()
      .from(receivingLog)
      .orderBy(desc(receivingLog.createdAt))
      .limit(limit)
      .$dynamic();

    if (conditions.length) {
      query = query.where(conditions.length === 1 ? conditions[0] : and(...conditions));
    }

    const rows = await query;
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch receiving log', message: String(err) });
  }
}
