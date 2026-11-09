import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

function extractRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Record<string, unknown>[];
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const tenantId: number = tenant.id;
    const period = (req.query['period'] as string | undefined) ?? 'all';

    let dateFilter = '';
    const now = new Date();
    if (period === 'daily') {
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      dateFilter = `AND DATE(date_time_in) = '${y}-${m}-${d}'`;
    } else if (period === 'weekly') {
      dateFilter = `AND date_time_in >= DATE_SUB(NOW(), INTERVAL 7 DAY)`;
    }

    const result = await db.execute(sql.raw(
      `SELECT id, log_id, name, stamp_number, category, date_time_in, date_time_out, total_hours, status
       FROM indirect_hours
       WHERE tenant_id = ${tenantId} ${dateFilter}
       ORDER BY date_time_in DESC
       LIMIT 500`
    )) as unknown;

    const rows = extractRows(result);

    return res.json(rows.map(r => ({
      id: r['id'],
      logId: r['log_id'],
      name: r['name'],
      stampNumber: r['stamp_number'],
      category: r['category'],
      dateTimeIn: r['date_time_in'],
      dateTimeOut: r['date_time_out'] ?? null,
      totalHours: r['total_hours'] ?? null,
      status: r['status'],
    })));
  } catch (err) {
    console.error('[indirect-hours GET]', err);
    return res.status(500).json({ error: 'Failed to fetch indirect hours', message: String(err) });
  }
}
