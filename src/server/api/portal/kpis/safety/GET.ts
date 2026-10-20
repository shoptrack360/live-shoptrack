/**
 * GET /api/portal/kpis/safety
 *
 * Returns live safety KPIs computed from safety_events table.
 * All values are tenant-scoped.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { safetyEvents } from '../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const currentYear = new Date().getFullYear().toString();
    const jan1 = `${currentYear}-01-01`;

    // 1. Recordables YTD
    const [recRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(safetyEvents)
      .where(sql`
        ${safetyEvents.tenantId} = ${tenant.id}
        AND ${safetyEvents.eventType} = 'recordable'
        AND ${safetyEvents.eventDate} >= ${jan1}
      `);
    const recordablesYTD = Number(recRow?.count ?? 0);

    // 2. Lost-time cases YTD
    const [ltRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(safetyEvents)
      .where(sql`
        ${safetyEvents.tenantId} = ${tenant.id}
        AND ${safetyEvents.eventType} = 'lost_time'
        AND ${safetyEvents.eventDate} >= ${jan1}
      `);
    const lostTimeCasesYTD = Number(ltRow?.count ?? 0);

    // 3. Near misses YTD
    const [nmRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(safetyEvents)
      .where(sql`
        ${safetyEvents.tenantId} = ${tenant.id}
        AND ${safetyEvents.eventType} = 'near_miss'
        AND ${safetyEvents.eventDate} >= ${jan1}
      `);
    const nearMissesYTD = Number(nmRow?.count ?? 0);

    // 4. Training completions YTD
    const [trRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(safetyEvents)
      .where(sql`
        ${safetyEvents.tenantId} = ${tenant.id}
        AND ${safetyEvents.eventType} = 'training_complete'
        AND ${safetyEvents.eventDate} >= ${jan1}
      `);
    const trainingCompletionsYTD = Number(trRow?.count ?? 0);

    // 5. Days without incident — days since the last recordable or lost_time event
    //    If no such event exists, returns null (dashboard shows "—")
    const [lastIncidentRow] = await db
      .select({ lastDate: sql<string>`MAX(${safetyEvents.eventDate})` })
      .from(safetyEvents)
      .where(sql`
        ${safetyEvents.tenantId} = ${tenant.id}
        AND ${safetyEvents.eventType} IN ('recordable', 'lost_time')
      `);

    let daysWithoutIncident: number | null = null;
    if (lastIncidentRow?.lastDate) {
      const last = new Date(lastIncidentRow.lastDate);
      const today = new Date();
      const diffMs = today.getTime() - last.getTime();
      daysWithoutIncident = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    }

    res.json({
      recordablesYTD,
      lostTimeCasesYTD,
      nearMissesYTD,
      trainingCompletionsYTD,
      daysWithoutIncident,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load safety KPIs', message: String(err) });
  }
}
