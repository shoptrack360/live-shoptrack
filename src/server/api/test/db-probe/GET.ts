import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';

const TABLES = [
  'users',
  'aircraft',
  'work_orders',
  'task_planning',
  'qa_inspections',
  'indirect_hours',
  'ncr_workflow',
  'tooling_certs',
  'employee_training',
  'inventory_tracker',
  'stockroom_items',
];

export default async function handler(req: Request, res: Response) {
  try {
    const results: Record<string, { count: number; sample: Record<string, unknown>[] }> = {};

    for (const table of TABLES) {
      try {
        const countResult = await db.execute(sql.raw(`SELECT COUNT(*) as cnt FROM \`${table}\``));
        const rows = countResult as unknown as Array<{ cnt: string | number }>;
        const count = Number(rows[0]?.cnt ?? 0);

        let sample: Record<string, unknown>[] = [];
        if (count > 0) {
          const sampleResult = await db.execute(
            sql.raw(`SELECT * FROM \`${table}\` LIMIT 3`)
          );
          sample = (sampleResult as unknown as Record<string, unknown>[]).slice(0, 3);
        }

        results[table] = { count, sample };
      } catch {
        results[table] = { count: -1, sample: [] };
      }
    }

    res.json({ ok: true, tables: results, probed_at: new Date().toISOString() });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error) });
  }
}
