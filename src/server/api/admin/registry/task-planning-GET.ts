import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskPlanning, tasks } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const [planningRows, taskRows] = await Promise.all([
      db.select().from(taskPlanning)
        .where(eq(taskPlanning.tenantId, tenant.id))
        .orderBy(asc(taskPlanning.aircraftNumber), asc(taskPlanning.taskNumber)),
      // #10 — Fetch master task registry revLevels so the frontend can flag lag
      db.select({ taskNumber: tasks.taskNumber, masterRevLevel: tasks.revLevel })
        .from(tasks)
        .where(eq(tasks.tenantId, tenant.id)),
    ]);

    // Build a lookup map: taskNumber → master revLevel
    const masterRevMap = new Map<string, string>(
      taskRows.map(t => [t.taskNumber, t.masterRevLevel ?? 'Rev A'])
    );

    // Annotate each planning row with masterRevLevel for rev-lag detection
    const annotated = planningRows.map(r => ({
      ...r,
      masterRevLevel: masterRevMap.get(r.taskNumber) ?? null,
    }));

    res.json(annotated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch task planning', message: String(err) });
  }
}
