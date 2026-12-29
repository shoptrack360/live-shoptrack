import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskPlanning } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select({ taskNumber: taskPlanning.taskNumber, team: taskPlanning.team })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id));

    // Build a map: taskNumber → comma-separated distinct teams (excluding nulls/blanks)
    const map: Record<string, Set<string>> = {};
    for (const row of rows) {
      if (!row.team?.trim()) continue;
      if (!map[row.taskNumber]) map[row.taskNumber] = new Set();
      map[row.taskNumber].add(row.team.trim());
    }

    const result: Record<string, string> = {};
    for (const [taskNumber, teams] of Object.entries(map)) {
      // eslint-disable-next-line security/detect-object-injection
      result[taskNumber] = [...teams].sort().join(', ');
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch task teams', message: String(err) });
  }
}
