/**
 * GET /api/portal/aircraft-models
 *
 * Returns distinct active aircraft models for the tenant, sorted alphabetically.
 * When the authenticated user has a productLines restriction (comma-separated),
 * only models whose aircraft belong to those product lines are returned.
 * Used by the clock-in form to populate the model pill selector.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, users } from '../../../db/schema.js';
import { eq, and, isNotNull, asc, sql, inArray } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    // Resolve the calling user's productLines restriction from their DB record.
    // null = all lines allowed (admin bypass or no restriction set).
    let allowedLines: string[] | null = null;
    const rawToken = req.headers['x-portal-token'];
    const token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (token) {
      const session = await validatePortalTokenAsync(token);
      if (session) {
        const [userRow] = await db
          .select({ productLines: users.productLines })
          .from(users)
          .where(and(eq(users.tenantId, tenant.id), eq(users.username, session.username)))
          .limit(1);
        if (userRow?.productLines) {
          allowedLines = userRow.productLines
            .split(',')
            .map((s: string) => s.trim().toUpperCase())
            .filter(Boolean);
        }
      }
    }

    // Build the where clause — restrict to allowed product lines when set.
    const baseWhere = and(
      eq(aircraft.tenantId, tenant.id),
      eq(aircraft.active, 1 as unknown as boolean),
      isNotNull(aircraft.model),
      sql`TRIM(${aircraft.model}) != ''`,
    );

    const whereClause = allowedLines && allowedLines.length > 0
      ? and(baseWhere, inArray(sql`UPPER(TRIM(${aircraft.productLine}))`, allowedLines))
      : baseWhere;

    const rows = await db
      .selectDistinct({ model: aircraft.model, productLine: aircraft.productLine })
      .from(aircraft)
      .where(whereClause)
      .orderBy(asc(aircraft.model));

    // Return { model, productLine } pairs so the frontend can map model → product line
    // for task-number prefix filtering (task numbers are prefixed with product line, not model).
    res.json(rows.map(r => ({ model: r.model as string, productLine: r.productLine ?? '' })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch aircraft models', message: String(err) });
  }
}
