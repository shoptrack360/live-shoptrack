import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const tables = [
      'aircraft', 'task_timesheets', 'task_planning', 'tasks',
      'inventory_tracker', 'employee_training', 'tooling_certs',
      'work_orders', 'wo_steps', 'wo_templates', 'users',
      'ncr_forms', 'rec_ncr_forms', 'qa_inspections',
      'receiving_inspection', 'stockroom_movements', 'tenants'
    ];
    const counts: Record<string, number> = {};
    for (const t of tables) {
      try {
        const result = await db.execute(sql.raw(`SELECT COUNT(*) as cnt FROM ${t}`));
        const rows = result[0] as { cnt: number }[];
        counts[t] = Number(rows[0]?.cnt ?? 0);
      } catch {
        counts[t] = -1; // table doesn't exist
      }
    }
    res.json(counts);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
}
