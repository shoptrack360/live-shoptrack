import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { workforceEvents } from '../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const currentYear = new Date().getFullYear().toString();
    const jan1 = `${currentYear}-01-01`;

    // 1. Active headcount + department breakdown
    //    department column is added by migration — use raw SQL to avoid schema mismatch
    const [deptResult] = await db.execute(sql`
      SELECT
        COALESCE(department, 'Unassigned') AS department,
        COUNT(*) AS count
      FROM users
      WHERE tenant_id = ${tenant.id} AND active = 1
      GROUP BY COALESCE(department, 'Unassigned')
    `) as unknown as [Array<{ department: string; count: string | number }>];

    const headcountRows = deptResult ?? [];
    const headcount = headcountRows.reduce((s, r) => s + Number(r.count), 0);
    const deptBreakdown = headcountRows.map(r => ({
      department: r.department,
      count: Number(r.count),
    }));

    // 2. New hires YTD from workforce_events
    const [newHiresRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(workforceEvents)
      .where(sql`
        ${workforceEvents.tenantId} = ${tenant.id}
        AND ${workforceEvents.eventType} = 'new_hire'
        AND ${workforceEvents.eventDate} >= ${jan1}
      `);
    const newHiresYTD = Number(newHiresRow?.count ?? 0);

    // 3. Separations YTD
    const [sepRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(workforceEvents)
      .where(sql`
        ${workforceEvents.tenantId} = ${tenant.id}
        AND ${workforceEvents.eventType} IN ('voluntary', 'involuntary', 'retirement')
        AND ${workforceEvents.eventDate} >= ${jan1}
      `);
    const separationsYTD = Number(sepRow?.count ?? 0);

    // 4. Attrition rate
    const attritionRate = headcount > 0
      ? Math.round((separationsYTD / headcount) * 1000) / 10
      : 0;

    // 5. Average tenure — hire_date column added by migration, use raw SQL
    const [tenureResult] = await db.execute(sql`
      SELECT AVG(DATEDIFF(CURDATE(), STR_TO_DATE(hire_date, '%Y-%m-%d'))) AS avgDays
      FROM users
      WHERE tenant_id = ${tenant.id}
        AND active = 1
        AND hire_date IS NOT NULL
        AND hire_date != ''
        AND hire_date REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    `) as unknown as [Array<{ avgDays: string | number | null }>];

    const avgDays = tenureResult?.[0]?.avgDays != null ? Number(tenureResult[0].avgDays) : null;
    const avgTenureYears = avgDays != null ? Math.round((avgDays / 365) * 10) / 10 : null;

    res.json({
      headcount,
      newHiresYTD,
      separationsYTD,
      attritionRate,
      avgTenureYears,
      deptBreakdown,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load workforce KPIs', message: String(err) });
  }
}
